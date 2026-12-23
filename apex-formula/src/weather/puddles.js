import { seededRandom } from '../render/textures.js';

/** Irregularidades do asfalto onde a água empoça: mapa repetido que a física e o desenho leem igual. */
export const PUDDLE_SIZE = 64;
export const PUDDLE_METERS = 46;

let map = null;
export function puddleMap() {
  if (map) return map;
  const n = PUDDLE_SIZE;
  const random = seededRandom(77);
  const out = new Float32Array(n * n);
  for (const [cells, weight] of [[8, 0.6], [16, 0.4]]) {
    const grid = Float32Array.from({ length: cells * cells }, random);
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const [u, v] = [(x * cells) / n, (y * cells) / n];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const s = (t) => t * t * (3 - 2 * t);
        const [fu, fv] = [s(u - i), s(v - j)];
        const g = (a, b) => grid[(b % cells) * cells + (a % cells)];
        out[y * n + x] += weight * ((g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv);
      }
    }
  }
  return (map = out.map((v) => Math.min(1, Math.max(0, (v - 0.5) * 3))));
}

/** 0 = asfalto alto; 1 = fundo de poça. Leitura bilinear, como a textura na placa de vídeo. */
export function puddleAt(x, z) {
  const m = puddleMap();
  const n = PUDDLE_SIZE;
  const u = (((x / PUDDLE_METERS) % 1) + 1) * n - 0.5 + n;
  const v = (((z / PUDDLE_METERS) % 1) + 1) * n - 0.5 + n;
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [fu, fv] = [u - i, v - j];
  const at = (a, b) => m[(b % n) * n + (a % n)];
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
}
