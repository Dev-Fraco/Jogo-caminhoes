import { Client, handle_file } from '@gradio/client';
import { fullPhoto } from '../../motor/src/scan/capture';
import type { ScanView } from '../../motor/src/scan/reconstruct';

/**
 * IA que imagina o objeto inteiro, inclusive o lado que a foto não mostra. Roda nos computadores do Hugging Face:
 * TRELLIS.2 (uma foto, melhor qualidade, pede 240 s de cota e por isso só com conta) e TRELLIS (até 4 fotos, 120 s).
 */
const BEST = 'https://microsoft-trellis-2.hf.space', MULTI = 'https://trellis-community-trellis.hf.space', KEY = 'fotos3d.chave';
export class QuotaError extends Error {}
/** No claude.ai a página não pode chamar outros sites; no app e no computador de quem desenvolve, pode. */
export const cloudReady = () => !(window as any).claude && ['localhost', '127.0.0.1'].includes(location.hostname);
export const getKey = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const setKey = (k: string) => { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); };

/** Liga e abre a sessão enquanto a pessoa olha a foto. Nenhuma foto vai junto: só depois de tocar em Criar com IA. */
const open = new Map<string, { client: Promise<Client>; at: number }>();
function connect(url: string, key: string) {
  const id = `${url} ${key}`, old = open.get(id); if (old && Date.now() - old.at < 240000) return old.client;
  const client = Client.connect(url, { events: ['data', 'status'], ...(key ? { token: key as `hf_${string}` } : {}) }).then(async (c) => { await c.predict('/start_session', {}); return c; });
  open.set(id, { client, at: Date.now() }); client.catch(() => open.delete(id)); return client;
}
export const warm = () => { const k = getKey(); void connect(k ? BEST : MULTI, k).catch(() => {}); };

/** A foto recortada, com fundo transparente, só com a área do objeto. */
async function cutPNG(s: ScanView): Promise<Blob> {
  const big = await fullPhoto(s), k = big.w / s.w, img = new ImageData(new Uint8ClampedArray(big.rgba), big.w, big.h);
  let x0 = s.w, y0 = s.h, x1 = -1, y1 = -1;
  for (let i = 0; i < s.mask.length; i++) if (s.mask[i]) { const x = i % s.w, y = (i / s.w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) throw new Error('Uma das fotos está sem objeto recortado. Ajuste o recorte dela.');
  const at = (x: number, y: number) => s.mask[Math.max(0, Math.min(s.h - 1, y)) * s.w + Math.max(0, Math.min(s.w - 1, x))];
  for (let y = 0; y < big.h; y++) for (let x = 0; x < big.w; x++) { // borda suave entre os pontos do recorte
    const u = (x + 0.5) / k - 0.5, v = (y + 0.5) / k - 0.5, a = Math.floor(u), b = Math.floor(v), fx = u - a, fy = v - b;
    img.data[(y * big.w + x) * 4 + 3] = 255 * ((at(a, b) * (1 - fx) + at(a + 1, b) * fx) * (1 - fy) + (at(a, b + 1) * (1 - fx) + at(a + 1, b + 1) * fx) * fy);
  }
  const m = Math.max(x1 - x0, y1 - y0) * 0.06, W = (x1 - x0 + 2 * m) * k, H = (y1 - y0 + 2 * m) * k, z = Math.min(1, 1024 / Math.max(W, H)), a = document.createElement('canvas'), c = document.createElement('canvas');
  a.width = big.w; a.height = big.h; a.getContext('2d')!.putImageData(img, 0, 0); c.width = Math.round(W * z); c.height = Math.round(H * z);
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(a, (x0 - m) * k, (y0 - m) * k, W, H, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Faltou memória para preparar a foto.'))), 'image/png'));
}

const words = (e: unknown): string => (typeof e === 'string' ? e : (e as any)?.message ?? (e as any)?.detail ?? JSON.stringify(e) ?? '');
function explain(e: unknown, key: string): Error {
  const t = words(e);
  if (/quota|runs limit|zerogpu/i.test(t)) {
    const wait = t.match(/try again in (\d+):(\d+)/i), h = wait ? Number(wait[1]) : 0, m = wait ? Number(wait[2]) : 0, when = h || m ? ` Volta em ${h ? `${h} h ` : ''}${m} min.` : '';
    return new QuotaError(key ? `A cota gratuita da sua conta acabou por hoje.${when} Se ela não foi usada hoje, a chave pode estar errada.` : `A cota gratuita sem conta acabou.${when} Com uma conta grátis do Hugging Face a cota é maior e a qualidade também.`);
  }
  if (/401|403|invalid (user )?token|unauthorized/i.test(t)) return new QuotaError('O Hugging Face não aceitou a sua chave. Confira se copiou inteira, começando com hf_.');
  if (/demorou demais/.test(t)) return new Error(t);
  if (/fetch|network|resolve|metadata|connection/i.test(t)) return new Error('Não consegui falar com a IA. Confira a internet e tente de novo daqui a pouco.');
  return new Error(`A IA não conseguiu criar este modelo. ${t.slice(0, 160)}`);
}

export interface Made { glb: ArrayBuffer; by: string }
export async function imagine(shots: ScanView[], fast: boolean, tick: (text: string, f: number) => void): Promise<Made> {
  const key = getKey(), pics: Blob[] = [];
  for (const [i, s] of shots.entries()) { tick(`Preparando a foto ${i + 1} de ${shots.length}`, 0); pics.push(await cutPNG(s)); }
  let text = 'Ligando para a IA', since = Date.now(), heard = Date.now(), job: { cancel?: () => Promise<void> } | null = null;
  // O relógio mostra que está vivo e percebe o botão Cancelar mesmo com a IA calada
  let timer = 0; const stopped = new Promise<never>((_, no) => { timer = window.setInterval(() => { const s = Math.round((Date.now() - since) / 1000); if (Date.now() - heard > 300000) { void job?.cancel?.().catch(() => {}); no(new Error('A IA demorou demais para responder. Tente de novo.')); return; } try { tick(`${text}, ${s} s`, 1 - Math.exp(-s / 60)); } catch (e) { void job?.cancel?.().catch(() => {}); no(e); } }, 500); });
  stopped.catch(() => {});
  const wait = <T,>(p: Promise<T>) => Promise.race([p, stopped]);
  const call = (c: Client, path: string, data: Record<string, unknown> = {}) => wait((async () => {
    const run = c.submit(path, data); job = run as any;
    for await (const m of run as AsyncIterable<any>) {
      heard = Date.now();
      if (m.type === 'data') return m.data as any[];
      if (m.type !== 'status') continue;
      if (m.stage === 'error') throw m;
      if (path === '/generate_glb' || path === '/generate_and_extract_glb') text = m.stage === 'pending' && m.position > 0 ? `Na fila, ${m.position} na frente` : 'A IA está criando o 3D';
    }
    throw new Error('A IA terminou sem resposta.');
  })());
  const grab = async (f: any): Promise<ArrayBuffer> => {
    const url = f?.url ?? f?.value?.url; if (!url) throw new Error('A IA respondeu sem o arquivo.');
    text = 'Baixando o modelo'; since = Date.now(); const r = await wait(fetch(url)); if (!r.ok) throw new Error(`O modelo não baixou (${r.status}).`); return wait(r.arrayBuffer());
  };
  const best = async (): Promise<Made> => {
    const c = await wait(connect(BEST, key)); text = 'Mandando a foto';
    const [img] = await call(c, '/preprocess_image', { input: handle_file(pics[0]) });
    text = 'A IA está criando o 3D'; since = Date.now();
    const [f] = await call(c, '/generate_glb', { image: img, seed: 1, resolution: fast ? '512' : '1024', decimation_target: 100000, texture_size: fast ? 1024 : 2048 });
    return { glb: await grab(f), by: 'TRELLIS.2' };
  };
  const multi = async (): Promise<Made> => {
    const c = await wait(connect(MULTI, key)); text = 'Mandando as fotos';
    const imgs: any[] = []; for (const p of pics) imgs.push((await call(c, '/preprocess_image', { image: handle_file(p) }))[0]); // uma por vez: em paralelo o serviço às vezes perde uma resposta
    if (imgs.length > 1) await call(c, '/lambda_1'); else await call(c, '/lambda'); // liga ou desliga o modo de várias fotos nesta sessão
    text = 'A IA está criando o 3D'; since = Date.now();
    const out = await call(c, '/generate_and_extract_glb', { image: imgs[0], multiimages: imgs.length > 1 ? imgs.map((image) => ({ image, caption: null })) : [], seed: 1, mesh_simplify: 0.95, texture_size: 1024 });
    return { glb: await grab([...out].reverse().find((f) => /\.glb/i.test(f?.url ?? f?.value?.url ?? ''))), by: 'TRELLIS' };
  };
  try {
    if (key && pics.length === 1) try { return await best(); } catch (e) { tick('Tentando a segunda IA', 0); if (explain(e, key) instanceof QuotaError) throw e; } // cancelou: o tick interrompe
    return await multi();
  } catch (e) { tick('Encerrando', 0); throw explain(e, key); } finally { clearInterval(timer); open.clear(); }
}
