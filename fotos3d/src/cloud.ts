import { Client, handle_file } from '@gradio/client';
import { canvas } from '../../motor/src/scan/capture';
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

/**
 * De quem é a chave e quantos segundos de IA sobram hoje. `left` fica null se a chave não deixa ver a cota (a do tipo Read deixa).
 * Só fala com huggingface.co, sem gastar cota nem mandar foto.
 */
export async function account(key: string): Promise<{ name: string; left: number | null }> {
  const ask = (path: string) => fetch(`https://huggingface.co/api/${path}`, { headers: { Authorization: `Bearer ${key}` } });
  let who: Response; try { who = await ask('whoami-v2'); } catch { throw new Error('Não consegui falar com o Hugging Face. Confira a internet e tente de novo.'); }
  if (who.status === 401 || who.status === 403) throw new Error('O Hugging Face não aceitou esta chave. Crie outra do tipo Read e copie inteira.');
  if (!who.ok) throw new Error('O Hugging Face não respondeu agora. Tente de novo daqui a pouco.');
  const name = String((await who.json()).name ?? ''); let left: number | null = null;
  try { const q = await ask('spaces/zero-gpu/quota'); if (q.ok) { const v = (await q.json()).current; if (typeof v === 'number') left = v; } } catch { /* a cota é só um aviso */ }
  return { name, left };
}

/** Liga e abre a sessão enquanto a pessoa olha a foto. Nenhuma foto vai junto: só depois de tocar em Criar com IA. */
const open = new Map<string, { client: Promise<Client>; at: number }>();
// A chave vai em X-HF-Authorization: o Hugging Face lê, conta na cota da conta e apaga. A opção `token` do cliente manda Authorization, que chega ao código do Space.
function connect(url: string, key: string) {
  const id = `${url} ${key}`, old = open.get(id); if (old && Date.now() - old.at < 240000) return old.client;
  const client = Client.connect(url, { events: ['data', 'status'], ...(key ? { headers: { 'X-HF-Authorization': `Bearer ${key}` } } : {}) }).then(async (c) => { await c.predict('/start_session', {}); return c; });
  open.set(id, { client, at: Date.now() }); client.catch(() => open.delete(id)); return client;
}
export const warm = () => { const k = getKey(); void connect(k ? BEST : MULTI, k).catch(() => {}); };

/** Retângulo do objeto na foto reduzida: x, y, largura e altura. null se o recorte está vazio. */
export function bounds(mask: Uint8Array, w: number): [number, number, number, number] | null {
  let x0 = w, y0 = -1, x1 = -1, y1 = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) { const x = i % w; if (y0 < 0) y0 = (i / w) | 0; y1 = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
/** A foto recortada, com fundo transparente, só com a área do objeto e 6% de folga. `max`: maior lado; Infinity guarda a resolução da foto. Só a área do objeto vai para a memória. */
export async function cutPNG(s: ScanView, max = 1024): Promise<Blob> {
  const box = bounds(s.mask, s.w); if (!box) throw new Error('Uma das fotos está sem objeto recortado. Ajuste o recorte dela.');
  let src: ImageBitmap | HTMLCanvasElement;
  if (s.file) src = await createImageBitmap(s.file); else { const [cv, g] = canvas(s.w, s.h); g.putImageData(new ImageData(s.rgba as any, s.w, s.h), 0, 0); src = cv; }
  try {
    const k = src.width / s.w, m = Math.max(box[2], box[3]) * 0.06, X = Math.round((box[0] - m) * k), Y = Math.round((box[1] - m) * k), W = Math.round((box[2] + 2 * m) * k), H = Math.round((box[3] + 2 * m) * k), z = Math.min(1, max / Math.max(W, H));
    const [c, g] = canvas(Math.max(1, Math.round(W * z)), Math.max(1, Math.round(H * z))); g.imageSmoothingQuality = 'high'; g.drawImage(src, X, Y, W, H, 0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height), at = (x: number, y: number) => (x < 0 || y < 0 || x >= s.w || y >= s.h ? 0 : soft[y * s.w + x]);
    // O recorte é da foto reduzida: alisa os degraus e entra um pouco no objeto, para não sobrar um fio da cor do fundo
    const soft = new Float32Array(s.mask.length), M = s.mask, w = s.w;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, l = x ? 1 : 0, r = x < w - 1 ? 1 : 0, row = (j: number) => M[j - l] + 2 * M[j] + M[j + r], here = row(i); soft[i] = ((y ? row(i - w) : here) + 2 * here + (y < s.h - 1 ? row(i + w) : here)) / 16; }
    // Capturas de tela têm um recorte fino, na resolução do arquivo. Onde a pessoa corrigiu, vale a correção
    const fine = s.fine?.mask && s.fine.w === src.width ? s.fine : null, touched = new Uint8Array(fine ? M.length : 0), step = Math.max(1, Math.round(1 / z));
    if (fine) for (let i = 0; i < M.length; i++) if (M[i] !== fine.mask![i]) { const x = i % w, y = (i / w) | 0; for (let b = Math.max(0, y - 1); b <= Math.min(s.h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) touched[b * w + a] = 1; }
    const delicate = (x: number, y: number) => { const f = fine!, x0 = Math.round(x), y0 = Math.round(y); let t = 0; for (let b = y0; b < y0 + step; b++) for (let a = x0; a < x0 + step; a++) if (a >= 0 && b >= 0 && a < f.w && b < f.h) t += f.alpha[b * f.w + a]; return t / (255 * step * step); };
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const u = (X + (x + 0.5) / z) / k - 0.5, v = (Y + (y + 0.5) / z) / k - 0.5, a = Math.floor(u), b = Math.floor(v), fx = u - a, fy = v - b, o = (y * c.width + x) * 4 + 3;
      const inside = (at(a, b) * (1 - fx) + at(a + 1, b) * fx) * (1 - fy) + (at(a, b + 1) * (1 - fx) + at(a + 1, b + 1) * fx) * fy, hand = Math.max(0, Math.min(1, (inside - 0.4) * 2.5));
      const q = fine && !touched[Math.max(0, Math.min(s.h - 1, Math.round(v))) * w + Math.max(0, Math.min(w - 1, Math.round(u)))] ? delicate(X + x / z, Y + y / z) : hand; img.data[o] *= q;
    }
    g.putImageData(img, 0, 0);
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Faltou memória para preparar a foto.'))), 'image/png'));
  } finally { if ('close' in src) src.close(); }
}

/**
 * Até 4 fotos que mostram todos os lados. `wide`: largura dividida pela altura de cada recorte, na ordem da volta; 0 se não há objeto.
 * As duas mais largas longe uma da outra são os lados; as duas mais estreitas, a frente e a traseira.
 */
export function pickSides(wide: number[]): number[] {
  const all = wide.map((_, i) => i).filter((i) => wide[i] > 0), n = all.length; if (n <= 4) return all;
  const v = all.map((i) => wide[i]), low = Math.min(...v), range = Math.max(...v) - low || 1, out: number[] = [], far = (a: number, b: number) => { const d = Math.abs(a - b); return Math.min(d, n - d); };
  for (const sign of [1, -1]) {
    let best = -Infinity, pair = [0, 0];
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      if (out.includes(a) || out.includes(b) || far(a, b) < Math.ceil(n / 3)) continue;
      const apart = Math.min(...out.map((o) => Math.min(far(a, o), far(b, o))), n), score = (sign * (v[a] + v[b] - 2 * low)) / range + (0.6 * far(a, b)) / n + (out.length ? (0.8 * apart) / n : 0);
      if (score > best) { best = score; pair = [a, b]; }
    }
    out.push(...pair);
  }
  return out.sort((a, b) => a - b).map((k) => all[k]);
}

const words = (e: unknown): string => (typeof e === 'string' ? e : (e as any)?.message ?? (e as any)?.detail ?? JSON.stringify(e) ?? '');
function explain(e: unknown, key: string): Error {
  const t = words(e);
  if (key && /authenticate with a hugging face token|ip-based quotas/i.test(t)) return new QuotaError('O Hugging Face não reconheceu a sua conta, e a cota sem conta acabou. Crie uma chave nova do tipo Read e cole aqui.');
  if (/larger than the maximum allowed/i.test(t)) return new QuotaError(key ? 'Sua conta não tem cota para esta IA. Escolha mais de uma foto para usar a outra.' : 'Sem conta não dá para usar esta IA. Entre com a sua conta grátis do Hugging Face.');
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
    if (key && pics.length === 1) try { return await best(); } catch (e) { tick('Tentando a segunda IA', 0); const left = words(e).match(/vs\. (\d+)s left/), room = left ? Number(left[1]) >= 120 : /larger than the maximum allowed/i.test(words(e)); if (explain(e, key) instanceof QuotaError && !room) throw e; } // cancelou: o tick interrompe. A segunda IA pede 120 s, metade da primeira: pode caber no que sobrou
    return await multi();
  } catch (e) { tick('Encerrando', 0); throw explain(e, key); } finally { clearInterval(timer); open.clear(); }
}
