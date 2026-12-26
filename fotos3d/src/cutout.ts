import type { Photo } from '../../motor/src/scan/mask';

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
  return c.getImageData(0, 0, N, N).data;
}

/** Para cada foto, de 0 (fundo) a 255 (objeto) por pixel. */
export async function cutout(photos: Photo[], tick: (text: string, fraction: number) => void): Promise<Uint8Array[]> {
  const data = await (model ??= load((f) => tick(`Carregando a IA de recorte, ${Math.round(f * 100)}%`, f)).catch((e) => { model = null; throw e; }));
  tick('Ligando a IA de recorte', 0);
  // Cada trabalhador ocupa centenas de MB: no celular vai um, ou dois quando há memória de sobra
  const memory = (navigator as any).deviceMemory ?? 4, phone = matchMedia('(pointer: coarse)').matches, most = phone ? (memory >= 8 ? 2 : 1) : memory >= 8 ? 4 : 2;
  const count = Math.min(photos.length, most, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
  const team = Array.from({ length: count }, () => new Worker('recorte.js')), out: Uint8Array[] = [];
  const ask = (w: Worker, msg: object, move: Transferable[] = []) => new Promise<any>((ok, no) => {
    w.onmessage = (e) => (e.data.error ? no(new Error(e.data.error)) : ok(e.data)); w.onerror = (e) => no(new Error(e.message || 'A IA de recorte parou.')); w.postMessage(msg, move);
  });
  const pass = async (box: (p: Photo) => Box, text: string) => {
    let next = 0, ready = 0; tick(`${text}, 1 de ${photos.length}`, 0);
    await Promise.all(team.map(async (w) => {
      while (next < photos.length) {
        const i = next++, p = photos[i], b = box(p), pixels = square(p, b), { alpha } = await ask(w, { id: i, pixels }, [pixels.buffer]), a = new Uint8Array(p.w * p.h);
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const u = Math.floor(((x + 0.5 - b[0]) / b[2]) * N), v = Math.floor(((y + 0.5 - b[1]) / b[3]) * N); if (u >= 0 && v >= 0 && u < N && v < N) a[y * p.w + x] = alpha[v * N + u]; }
        out[i] = a; tick(`${text}, ${++ready} de ${photos.length}`, ready / photos.length);
      }
    }));
  };
  try {
    await Promise.all(team.map((w) => ask(w, { model: data })));
    await pass((p) => [0, 0, p.w, p.h], 'IA removendo o fundo');
    // Objeto pequeno na foto perde detalhe: olha de novo, de perto, a área onde ele aparece em todas
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    photos.forEach((p, i) => { for (let y = 0; y < p.h; y += 2) for (let x = 0; x < p.w; x += 2) if (out[i][y * p.w + x] > 127) { x0 = Math.min(x0, x / p.w); x1 = Math.max(x1, x / p.w); y0 = Math.min(y0, y / p.h); y1 = Math.max(y1, y / p.h); } });
    const side = (p: Photo) => Math.max((x1 - x0) * p.w, (y1 - y0) * p.h) * 1.24;
    if (x1 > x0 && side(photos[0]) < Math.max(photos[0].w, photos[0].h) * 0.75) await pass((p) => { const s = side(p); return [((x0 + x1) / 2) * p.w - s / 2, ((y0 + y1) / 2) * p.h - s / 2, s, s]; }, 'Olhando de perto');
  } finally { for (const w of team) w.terminate(); }
  return out;
}
