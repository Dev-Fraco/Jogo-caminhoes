/**
 * Relevo PROCEDURAL abaixo da resolução dos dados. Não é geografia real: só continua a rugosidade
 * medida no bloco para escalas menores (docs/DADOS.md). Determinístico: malha e colisão usam a mesma função.
 */
function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** Ruído de valor suave (quíntico), −1…1. */
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const f = x - i, g = y - j, h = z - k, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10), w = h * h * h * (h * (h * 6 - 15) + 10);
  const a = hash(i, j, k), b = hash(i + 1, j, k), c = hash(i, j + 1, k), d = hash(i + 1, j + 1, k);
  const e = hash(i, j, k + 1), l = hash(i + 1, j, k + 1), m = hash(i, j + 1, k + 1), n = hash(i + 1, j + 1, k + 1);
  const p = a + (b - a) * u, q = c + (d - c) * u, r = e + (l - e) * u, s = m + (n - m) * u;
  const t = p + (q - p) * v, o = r + (s - r) * v;
  return (t + (o - t) * w) * 2 - 1;
}

/** Montanhoso onde o dado é íngreme, liso onde é plano. */
export function fbmDetail(px, py, pz, spacing, minWave, rough) {
  let sum = 0;
  for (let w = spacing * 1.6, o = 0; w >= minWave && o < 6; w *= 0.47, o++) {
    const ridge = 1 - Math.abs(noise3(px / w + o * 17.3, py / w, pz / w));
    sum += (ridge * ridge - 0.42) * w * 0.17 * rough;
  }
  return sum;
}

/** Crateras simples: tigela + borda + manto, com densidade maior nas pequenas. */
export function craterDetail(px, py, pz, spacing, minWave) {
  let sum = 0;
  for (let w = spacing * 2.2, o = 0; w >= minWave * 1.5 && o < 5; w *= 0.45, o++) {
    const x = px / w + o * 31.7, y = py / w, z = pz / w, i = Math.floor(x - 0.5), j = Math.floor(y - 0.5), k = Math.floor(z - 0.5);
    for (let c = 0; c < 8; c++) {
      const a = i + (c & 1), b = j + ((c >> 1) & 1), d = k + (c >> 2), seed = hash(a, b, d);
      if (seed > 0.55) continue;
      const r = 0.12 + 0.36 * (seed / 0.55) ** 2;
      const dx = x - a - 0.5 - (hash(b, d, a) - 0.5) * 0.3, dy = y - b - 0.5 - (hash(d, a, b) - 0.5) * 0.3, dz = z - d - 0.5 - (hash(a + 7, d, b) - 0.5) * 0.3;
      const t = Math.sqrt(dx * dx + dy * dy + dz * dz) / r;
      if (t >= 1.35) continue;
      const age = 0.35 + 0.65 * hash(a, d + 5, b);
      const bowl = t < 1 ? (t * t - 1) * 0.36 + 0.07 * t * t : 0.07 * (1 - (t - 1) / 0.35) ** 2;
      sum += bowl * r * w * age;
    }
  }
  return sum;
}
