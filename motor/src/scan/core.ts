import { distanceTo, type Photo } from './mask';
import { project, smooth, surfaceNets, type Cam } from './reconstruct';

/** Distância ao quadrado, em células, até a célula marcada mais próxima (Felzenszwalb, um eixo de cada vez). */
function squared(on: Uint8Array, dims: [number, number, number]): Float32Array {
  const D = new Float32Array(on.length), [nx, , nz] = dims, step = [1, nx * nz, nx], big = 1e9; for (let i = 0; i < D.length; i++) D[i] = on[i] ? 0 : big;
  const L = Math.max(...dims), f = new Float64Array(L), v = new Int32Array(L), z = new Float64Array(L + 1);
  for (let a = 0; a < 3; a++) {
    const n = dims[a], st = step[a];
    for (let o = 0; o < D.length; o++) {
      if (Math.floor(o / st) % n) continue;
      for (let q = 0; q < n; q++) f[q] = D[o + q * st];
      let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let q = 1; q < n; q++) { let s = 0; for (;;) { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * (q - p)); if (s > z[k]) break; k--; } v[++k] = q; z[k] = s; z[k + 1] = Infinity; }
      k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; D[o + q * st] = (q - v[k]) ** 2 + f[v[k]]; }
    }
  }
  return D;
}

/**
 * O miolo que a IA deixou oco. Fecha os vãos estreitos da malha, guarda só o que TODAS as fotos mostram como objeto
 * e recua um pouco, para ficar escondido atrás das peças que já existem. Devolve a malha com o miolo junto.
 */
export function fillCore(pos: Float32Array, tri: Uint32Array, cams: Cam[], cells = 144): { positions: Float32Array; indices: Uint32Array; added: number } {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i++) { const a = i % 3; if (pos[i] < lo[a]) lo[a] = pos[i]; if (pos[i] > hi[a]) hi[a] = pos[i]; }
  const span = [0, 1, 2].map((a) => hi[a] - lo[a]), h = Math.max(...span) / cells, tall = span[1] / h, R = Math.max(3, tall * 0.1), pad = Math.ceil(R) + 2, [nx, ny, nz] = span.map((s) => Math.ceil(s / h) + 2 * pad), at = (i: number, j: number, k: number) => (j * nz + k) * nx + i;
  const o = lo.map((v) => v - (pad - 0.5) * h);
  // Dentro da malha: soma das voltas ao longo de x. Peça sobre peça continua cheia
  const turn = new Int16Array(nx * ny * nz), g = (i: number, a: number) => (pos[i * 3 + a] - o[a]) / h - 0.5 + (a === 1 ? 1e-4 : a === 2 ? 1.7e-4 : 0);
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]], ay = g(a, 1), az = g(a, 2), by = g(b, 1), bz = g(b, 2), cy = g(c, 1), cz = g(c, 2), area = (by - ay) * (cz - az) - (bz - az) * (cy - ay); if (!area) continue;
    for (let j = Math.ceil(Math.min(ay, by, cy)); j <= Math.max(ay, by, cy); j++) for (let k = Math.ceil(Math.min(az, bz, cz)); k <= Math.max(az, bz, cz); k++) {
      const u = ((j - ay) * (cz - az) - (k - az) * (cy - ay)) / area, w = ((by - ay) * (k - az) - (bz - az) * (j - ay)) / area; if (u < 0 || w < 0 || u + w >= 1) continue;
      const x = Math.ceil(g(a, 0) * (1 - u - w) + g(b, 0) * u + g(c, 0) * w); if (x >= 0 && x < nx) turn[at(x, j, k)] += area > 0 ? -1 : 1;
    }
  }
  const on = new Uint8Array(turn.length); for (let r = 0; r < turn.length; r += nx) { let s = 0; for (let i = 0; i < nx; i++) { s += turn[r + i]; on[r + i] = s ? 1 : 0; } }
  const far = squared(on, [nx, ny, nz]), out = new Uint8Array(on.length); for (let i = 0; i < out.length; i++) out[i] = far[i] > R * R ? 1 : 0;
  const deep = squared(out, [nx, ny, nz]), vol = new Float32Array(on.length).fill(-1), sink = 1.3; let gap = 0;
  for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
    const q = at(i, j, k); let m = Math.sqrt(deep[q]) - R - sink; if (m <= -2) continue;
    const x = o[0] + (i + 0.5) * h, y = o[1] + (j + 0.5) * h, z = o[2] + (k + 0.5) * h;
    for (const c of cams) { const p = project(c, x, y, z), X = Math.max(0, Math.min(c.w - 1, Math.round(p[0]))), Y = Math.max(0, Math.min(c.h - 1, Math.round(p[1]))); m = Math.min(m, c.sd[Y * c.w + X] / c.s / h - sink); if (m <= -2) break; }
    vol[q] = Math.max(-1, Math.min(1, m)); if (m > 0 && !on[q]) gap++;
  }
  if (gap < 30) return { positions: pos, indices: tri, added: 0 };
  const s = surfaceNets(vol, nx, ny, nz); smooth(s.pos, s.tri, 2);
  const n = pos.length / 3, positions = new Float32Array(pos.length + s.pos.length), indices = new Uint32Array(tri.length + s.tri.length); positions.set(pos); indices.set(tri);
  for (let i = 0; i < s.pos.length; i++) positions[pos.length + i] = o[i % 3] + (s.pos[i] + 0.5) * h; for (let i = 0; i < s.tri.length; i++) indices[tri.length + i] = s.tri[i] + n;
  return { positions, indices, added: s.tri.length / 3 };
}

/** Troca o fundo, e a borda misturada com ele, pela cor do objeto mais próxima. Usa o recorte fino quando existe: assim o fundo que aparece entre os raios não vira tinta. */
export function onlyObject(p: Photo, from: Photo & { mask: Uint8Array }): Photo {
  const { w, h } = p, f = from.fine, ok = new Uint8Array(w * h), M = from.mask;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const m = M[Math.min(from.h - 1, ((y + 0.5) * from.h / h) | 0) * from.w + Math.min(from.w - 1, ((x + 0.5) * from.w / w) | 0)];
    ok[y * w + x] = m && (!f || f.alpha[Math.min(f.h - 1, ((y + 0.5) * f.h / h) | 0) * f.w + Math.min(f.w - 1, ((x + 0.5) * f.w / w) | 0)] > 225) ? 1 : 0;
  }
  const nearest = distanceTo((i) => !!ok[i], w, h).src, rgba = new Uint8ClampedArray(p.rgba.length);
  for (let i = 0; i < ok.length; i++) { const n = nearest[i]; for (let c = 0; c < 3; c++) rgba[i * 4 + c] = p.rgba[n * 4 + c]; rgba[i * 4 + 3] = 255; }
  return { w, h, rgba };
}
