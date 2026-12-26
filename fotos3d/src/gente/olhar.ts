import type { Detectors, BodyDetection } from './aberto/scan/detect.ts';

/** O que a IA viu numa foto: juntas do corpo, rosto e o que é pele, cabelo e roupa. Daqui em diante é só conta, sem IA. */
export interface Shot { w: number; h: number; rgba: Uint8ClampedArray; alpha: Uint8Array }
export interface Seen { body: BodyDetection; box: [x: number, y: number, w: number, h: number]; kinds: Kinds }
/** Classe de cada ponto, numa malha de `step` pixels: 0 nada, 1 cabelo, 2 pele do corpo, 3 rosto, 4 roupa, 5 outra coisa. */
export interface Kinds { x: number; y: number; w: number; h: number; step: number; of: Uint8Array }

export function bounds(alpha: Uint8Array, w: number, h: number): [number, number, number, number] {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < x0 ? [0, 0, 0, 0] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

export function look(ai: Detectors, image: ImageBitmap, alpha: Uint8Array): Seen | null {
  const { width: w, height: h } = image, box = bounds(alpha, w, h); if (!box[2]) return null;
  const body = ai.detectBody(image); if (!body) return null;
  // Olha o corpo em quadrados: de perto a IA separa bem melhor a roupa da pele
  const [bx, by, bw, bh] = box, side = Math.max(bw, bh * 0.45) * 1.08, rows = Math.max(1, Math.ceil(((bh * 1.05) / side - 1) / 0.6) + 1), step = 2, W = Math.ceil(bw / step), H = Math.ceil(bh / step), sum = new Float32Array(W * H * 6);
  for (let r = 0; r < rows; r++) {
    const top = rows > 1 ? by - bh * 0.025 + (r * (bh * 1.05 - side)) / (rows - 1) : by + bh / 2 - side / 2, left = bx + bw / 2 - side / 2, p = ai.detectSquare(image, { left, top, side }), n = p.size;
    for (let y = 0; y < H; y++) {
      const v = Math.floor(((by + y * step - top) / side) * n); if (v < 0 || v >= n) continue;
      const near = 0.05 + Math.min(v, n - v) / n;
      for (let x = 0; x < W; x++) { const u = Math.floor(((bx + x * step - left) / side) * n); if (u >= 0 && u < n) for (let k = 0; k < 6; k++) sum[(y * W + x) * 6 + k] += near * p.classes[k][v * n + u]; }
    }
  }
  const of = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { const x = Math.min(w - 1, bx + (i % W) * step), y = Math.min(h - 1, by + Math.floor(i / W) * step); if (alpha[y * w + x] < 128) continue; let b = 1; for (let k = 2; k < 6; k++) if (sum[i * 6 + k] > sum[i * 6 + b]) b = k; of[i] = b; }
  return { body, box, kinds: { x: bx, y: by, w: W, h: H, step, of } };
}

/** De 0 a 1: as juntas aparecem, caem dentro do recorte e ocupam a altura dele. Brinquedo e bicho falham em uma das três. */
export function personOf({ body, box, kinds }: Seen): number {
  const main = [0, 11, 12, 13, 14, 23, 24, 25, 26], [bx, by, bw, bh] = box; let bare = 0, seen = 0, inside = 0, y0 = 1e9, y1 = -1e9, skin = 0, all = 0;
  for (const j of main) { const x = body.landmarks[j * 4] * body.width, y = body.landmarks[j * 4 + 1] * body.height; seen += body.landmarks[j * 4 + 3]; const k = Math.floor((y - kinds.y) / kinds.step) * kinds.w + Math.floor((x - kinds.x) / kinds.step); if (x >= bx && x < bx + bw && y >= by && y < by + bh && kinds.of[k]) inside++; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (const k of kinds.of) if (k) { all++; if (k < 5) skin++; if (k < 4) bare++; }
  return (seen / main.length) * (inside / main.length) * Math.min(1, (y1 - y0) / (bh * 0.55)) * (skin / Math.max(1, all)) * Math.min(1, (y1 - y0) / (bw * 0.6)) * Math.min(1, bare / Math.max(1, all * 0.03)); // de pé, e com um pouco de pele ou cabelo à mostra
}
