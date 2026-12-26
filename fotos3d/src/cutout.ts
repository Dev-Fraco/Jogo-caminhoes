import { canvas, shrink } from '../../motor/src/scan/capture';
import type { Photo } from '../../motor/src/scan/mask';
import { align, backdropFor, cleanBackdrop, flatBackdrop, greens, isScreen, mainBlock, movingArea, refine, resize, sample, type Matte, type Pixels, type RGB, type Rect } from '../../motor/src/scan/screen';
import { isApp, nativeCut } from './native';

/** IA que separa o objeto do fundo (ISNet). Roda no aparelho, com várias fotos ao mesmo tempo. */
const N = 1024, SIZE = 44_229_662;
let model: Promise<ArrayBuffer> | null = null;

async function load(tick: (f: number) => void) {
  const out = new Uint8Array(SIZE); let at = 0;
  for (const i of [0, 1]) {
    const r = await fetch(`ia/isnet.${i}.bin`);
    if (!r.ok || !r.body) throw new Error('A IA de recorte não carregou.');
    const reader = r.body.getReader();
    for (;;) { const { done, value } = await reader.read(); if (done) break; out.set(value, at); at += value.length; tick(at / SIZE); }
  }
  if (at !== SIZE) throw new Error('A IA de recorte veio incompleta.');
  return out.buffer;
}

type Box = [x: number, y: number, side: number, height: number];
function square(p: Photo, [x, y, w, h]: Box) {
  const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = p.w; a.height = p.h; b.width = b.height = N;
  a.getContext('2d')!.putImageData(new ImageData(p.rgba as any, p.w, p.h), 0, 0);
  const c = b.getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high'; c.fillStyle = '#808080'; c.fillRect(0, 0, N, N); c.drawImage(a, x, y, w, h, 0, 0, N, N);
  return b;
}

type Tick = (text: string, fraction: number) => void;
/** `alpha`: de 0 (fundo) a 255 (objeto) por pixel de `photo`. Numa captura de tela, `photo` passa a ser só a área do objeto. */
export interface Cut { photo: Photo; alpha: Uint8Array }
export async function cutout(photos: Photo[], show: Tick): Promise<Cut[]> {
  let last: [string, number] = ['', 0]; const tick: Tick = (t, f) => { last = [t, f]; show(t, f); };
  // A IA fica segundos calada: repete o aviso para o Cancelar valer na hora
  const timers = new Set<ReturnType<typeof setInterval>>(), quiet = () => { timers.forEach(clearInterval); timers.clear(); }; // trabalhador encerrado nunca responde: sem isto o aviso dele voltaria para sempre
  const alive = (cut: Cutter): Cutter => (c, raw) => new Promise((ok, no) => { const timer = setInterval(() => { try { show(...last); } catch (e) { clearInterval(timer); no(e); } }, 250); timers.add(timer); cut(c, raw).then(ok, no).finally(() => clearInterval(timer)); });
  tick('Olhando as fotos', 0); await rest();
  const screens = new Set(photos.filter((p) => p.file && isScreen({ w: p.w, h: p.h, px: p.rgba })));
  const work = async (cutters: Cutter[]) => {
    const team = cutters.map(alive);
    const done = screens.size ? await cutScreens([...screens], tick, team) : new Map<Photo, Cut>(), others = photos.filter((p) => !done.has(p));
    const alpha = others.length ? await cutAll(others, tick, team) : []; others.forEach((photo, i) => done.set(photo, { photo, alpha: alpha[i] }));
    return photos.map((p) => done.get(p)!);
  };
  if (isApp) try { return await work([nativeCut]); } catch (e) { quiet(); tick('Tentando o recorte de reserva', 0); console.warn(e); } // cancelou: o tick interrompe aqui
  const data = await (model ??= load((f) => tick(`Carregando a IA de recorte, ${Math.round(f * 100)}%`, f)).catch((e) => { model = null; throw e; }));
  tick('Ligando a IA de recorte', 0);
  // Cada trabalhador ocupa centenas de MB: no celular vai um, ou dois quando há memória de sobra
  const memory = (navigator as any).deviceMemory ?? 4, phone = matchMedia('(pointer: coarse)').matches, most = phone ? (memory >= 8 ? 2 : 1) : memory >= 8 ? 4 : 2;
  const count = Math.min(photos.length, most, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
  const team = Array.from({ length: count }, () => new Worker('recorte.js'));
  const ask = (w: Worker, msg: object, move: Transferable[] = []) => new Promise<any>((ok, no) => {
    w.onmessage = (e) => (e.data.error ? no(new Error(e.data.error)) : ok(e.data)); w.onerror = (e) => no(new Error(e.message || 'A IA de recorte parou.')); w.postMessage(msg, move);
  });
  try {
    await Promise.all(team.map((w) => ask(w, { model: data })));
    return await work(team.map((w) => async (c: HTMLCanvasElement, raw = false) => { const pixels = c.getContext('2d')!.getImageData(0, 0, N, N).data; return (await ask(w, { id: 0, pixels, raw }, [pixels.buffer])).alpha as Uint8Array; }));
  } finally { quiet(); for (const w of team) w.terminate(); }
}

/** `raw`: a nota da IA como veio; sem ele, esticada para ir de 0 a 255. */
type Cutter = (c: HTMLCanvasElement, raw?: boolean) => Promise<Uint8Array>;
async function cutAll(photos: Photo[], tick: Tick, team: Cutter[]) {
  const out: Uint8Array[] = [];
  const pass = async (box: (p: Photo) => Box, text: string) => {
    let next = 0, ready = 0; tick(`${text}, 1 de ${photos.length}`, 0);
    await Promise.all(team.map(async (cut) => {
      while (next < photos.length) {
        const i = next++, p = photos[i], b = box(p), alpha = await cut(square(p, b)), a = new Uint8Array(p.w * p.h);
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const u = Math.floor(((x + 0.5 - b[0]) / b[2]) * N), v = Math.floor(((y + 0.5 - b[1]) / b[3]) * N); if (u >= 0 && v >= 0 && u < N && v < N) a[y * p.w + x] = alpha[v * N + u]; }
        out[i] = a; tick(`${text}, ${++ready} de ${photos.length}`, ready / photos.length);
      }
    }));
  };
  await pass((p) => [0, 0, p.w, p.h], 'IA removendo o fundo');
  // Objeto pequeno na foto perde detalhe: olha de novo, de perto, a área onde ele aparece em todas
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  photos.forEach((p, i) => { for (let y = 0; y < p.h; y += 2) for (let x = 0; x < p.w; x += 2) if (out[i][y * p.w + x] > 127) { x0 = Math.min(x0, x / p.w); x1 = Math.max(x1, x / p.w); y0 = Math.min(y0, y / p.h); y1 = Math.max(y1, y / p.h); } });
  const side = (p: Photo) => Math.max((x1 - x0) * p.w, (y1 - y0) * p.h) * 1.24;
  if (x1 > x0 && side(photos[0]) < Math.max(photos[0].w, photos[0].h) * 0.75) await pass((p) => { const s = side(p); return [((x0 + x1) / 2) * p.w - s / 2, ((y0 + y1) / 2) * p.h - s / 2, s, s]; }, 'Olhando de perto');
  return out;
}

// ---- Capturas de tela ----
const rest = () => new Promise<void>((r) => setTimeout(r));
/** Roda as contas em etapas, para a tela não travar e o Cancelar funcionar. */
async function steps<T>(g: Generator<void, T>, beat: () => void): Promise<T> { for (;;) { const r = g.next(); if (r.done) return r.value; await rest(); beat(); } }
/** Os pixels do arquivo original. Um por vez: uma captura aberta ocupa mais de 10 MB. */
async function open(p: Photo): Promise<Pixels> {
  const b = await createImageBitmap(p.file!); try { const [, g] = canvas(b.width, b.height); g.drawImage(b, 0, 0); return { w: b.width, h: b.height, px: g.getImageData(0, 0, b.width, b.height).data }; } finally { b.close(); }
}
function draw({ w, h, px }: Pixels) { const [c, g] = canvas(w, h); g.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer, px.byteOffset, px.length), w, h), 0, 0); return c; }
async function look(p: Pixels, cut: Cutter) {
  const [c, g] = canvas(N, N); g.imageSmoothingQuality = 'high'; g.drawImage(draw(p), 0, 0, N, N); return resize(await cut(c, true), N, N, p.w, p.h);
}
/** O recorte pronto vira uma foto: a cor num arquivo e a transparência à parte, para dar para trazer pedaços de volta. */
async function pack(m: Matte, w: number, h: number): Promise<Cut | null> {
  let on = 0; for (const a of m.alpha) if (a > 127) on++; if (on < w * h * 0.005) return null; // não sobrou objeto: melhor o caminho comum
  const c = draw({ w, h, px: m.color }), file = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png')); if (!file) throw new Error('Faltou memória para recortar a captura de tela.');
  const s = shrink(c, w, h); return { photo: { ...s, file, fine: { w, h, alpha: m.alpha } }, alpha: resize(m.alpha, w, h, s.w, s.h) };
}

/** Devolve só as que deram certo; as outras seguem pelo caminho das fotos comuns. */
async function cutScreens(photos: Photo[], tick: Tick, team: Cutter[]): Promise<Map<Photo, Cut>> {
  const out = new Map<Photo, Cut>(), groups = new Map<string, Photo[]>();
  for (const p of photos) { const k = `${p.w} ${p.h}`; groups.set(k, [...(groups.get(k) ?? []), p]); }
  for (const list of groups.values()) {
    if (list.length > 3) await cutTogether(list, tick, team, out);
    const left = list.filter((p) => !out.has(p)); if (left.length) await cutApart(left, tick, team, out);
  }
  return out;
}

/** Várias capturas da mesma página: o que muda de uma para outra é o objeto, e o que uma esconde a outra mostra. */
async function cutTogether(all: Photo[], tick: Tick, team: Cutter[], out: Map<Photo, Cut>) {
  let ref: Uint8Array | null = null, w = 0, h = 0; const same: { photo: Photo; dy: number; small: Pixels }[] = [];
  for (const [i, photo] of all.entries()) {
    tick(`Comparando as capturas de tela, ${i + 1} de ${all.length}`, i / all.length); await rest();
    const p = await open(photo); if (!ref) { ref = greens(p); w = p.w; h = p.h; } if (p.w !== w || p.h !== h) continue;
    const a = align(ref, greens(p), h); if (a.differ <= 0.2) same.push({ photo, dy: a.dy, small: sample(p, 3, a.dy) });
  }
  if (same.length < 4) return;
  const beat = () => tick('Procurando o objeto na tela', 1), area = await steps(movingArea(same.map((s) => s.small), 3, { w, h }), beat); if (!area) return;
  const crops: Pixels[] = [], ai: Uint8Array[] = []; let next = 0, ready = 0;
  for (const s of same) { beat(); crops.push(sample(await open(s.photo), 1, s.dy, area)); s.small.px = new Uint8Array(0); await rest(); }
  tick(`IA separando o objeto da tela, 1 de ${same.length}`, 0);
  await Promise.all(team.map(async (cut) => { while (next < crops.length) { const i = next++; ai[i] = await look(crops[i], cut); tick(`IA separando o objeto da tela, ${++ready} de ${same.length}`, ready / same.length); } }));
  const few = Math.min(12, crops.length), some = Array.from({ length: few }, (_, i) => Math.floor((i * crops.length) / few)); // 12 fotos já mostram o fundo todo
  const back = await steps(cleanBackdrop(some.map((i) => crops[i]), some.map((i) => ai[i])), () => tick('Reconstruindo o fundo', 1));
  for (const [i, s] of same.entries()) {
    const now = () => tick(`Acabando as bordas, ${i + 1} de ${same.length}`, i / same.length); now(); await rest();
    const c = await pack(await steps(refine(crops[i], ai[i], backdropFor(crops[i], back)), now), area.w, area.h); if (c) out.set(s.photo, c);
    crops[i] = { w: 0, h: 0, px: new Uint8Array(0) };
  }
}

/** Poucas capturas, ou de páginas diferentes: acha o objeto em cada uma. Se elas têm o mesmo tamanho, o corte final é igual em todas. */
async function cutApart(photos: Photo[], tick: Tick, team: Cutter[], out: Map<Photo, Cut>) {
  const found: { photo: Photo; area: Rect; colors: RGB[]; w: number; h: number }[] = [];
  for (const [i, photo] of photos.entries()) { tick(`Procurando o objeto na tela, ${i + 1} de ${photos.length}`, i / photos.length); await rest(); const p = await open(photo), b = mainBlock(p); if (b) found.push({ photo, ...b, w: p.w, h: p.h }); }
  let next = 0;
  await Promise.all(team.map(async (cut) => {
    while (next < found.length) {
      const i = next++, { photo, area: a, colors, w, h } = found[i], now = () => tick(`IA separando o objeto da tela, ${i + 1} de ${found.length}`, i / found.length); now(); await rest();
      const mates = found.filter((f) => f.w === w && f.h === h).map((f) => f.area), x = Math.min(...mates.map((r) => r.x)), y = Math.min(...mates.map((r) => r.y)), W = Math.max(...mates.map((r) => r.x + r.w)) - x, H = Math.max(...mates.map((r) => r.y + r.h)) - y;
      const full = await open(photo), p = sample(full, 1, 0, a), big = sample(full, 1, 0, { x, y, w: W, h: H }), m = await steps(refine(p, await look(p, cut), flatBackdrop(p, colors), true), now);
      const alpha = new Uint8Array(W * H), color = new Uint8ClampedArray(big.px); // o resto da área comum fica como fundo
      for (let r = 0; r < a.h; r++) { const o = (a.y - y + r) * W + a.x - x; alpha.set(m.alpha.subarray(r * a.w, (r + 1) * a.w), o); color.set(m.color.subarray(r * a.w * 4, (r + 1) * a.w * 4), o * 4); }
      const c = await pack({ alpha, color }, W, H); if (c) out.set(photo, c);
    }
  }));
}
