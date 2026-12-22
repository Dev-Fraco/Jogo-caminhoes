/** Ruído 3D periódico para as nuvens: Worley invertido (tufos) modulado por ruído de valor. Lógica pura. */
export const NOISE_SIZE = 48;
const h3 = (x, y, z, s) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(s, 0x9e3779b1); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mod = (a, n) => ((a % n) + n) % n;

function worley(x, y, z, n) {
  const i = Math.floor(x * n), j = Math.floor(y * n), k = Math.floor(z * n);
  let best = 9;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
    const X = mod(i + a, n), Y = mod(j + b, n), Z = mod(k + c, n);
    const dx = i + a + h3(X, Y, Z, n) - x * n, dy = j + b + h3(X, Y, Z, n + 101) - y * n, dz = k + c + h3(X, Y, Z, n + 202) - z * n;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < best) best = d;
  }
  return 1 - Math.min(1, Math.sqrt(best));
}
function value(x, y, z, n) {
  const X = x * n, Y = y * n, Z = z * n, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z);
  const s = (t) => t * t * (3 - 2 * t), f = s(X - i), g = s(Y - j), h = s(Z - k), at = (a, b, c) => h3(mod(i + a, n), mod(j + b, n), mod(k + c, n), n + 303);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(at(0, 0, 0), at(1, 0, 0), f), l(at(0, 1, 0), at(1, 1, 0), f), g), l(l(at(0, 0, 1), at(1, 0, 1), f), l(at(0, 1, 1), at(1, 1, 1), f), g), h);
}
/** RG8: R = forma (grandes tufos), G = erosão fina. */
export function buildCloudNoise(n = NOISE_SIZE) {
  const out = new Uint8Array(n * n * n * 2);
  for (let k = 0, p = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, p += 2) {
    const x = (i + 0.5) / n, y = (j + 0.5) / n, z = (k + 0.5) / n;
    const w = worley(x, y, z, 4) * 0.62 + worley(x, y, z, 8) * 0.26 + value(x, y, z, 3) * 0.32;
    out[p] = Math.round(255 * Math.min(1, w * 0.95));
    out[p + 1] = Math.round(255 * Math.min(1, worley(x, y, z, 8) * 0.55 + worley(x, y, z, 14) * 0.45));
  }
  return out;
}
