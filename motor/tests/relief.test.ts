import { expect, it } from 'vitest';
import { relief, reliefPicks, type ReliefCam, type ReliefGrid, type ReliefView } from '../src/scan/relief';

// Bloco com um nicho na frente: nenhuma silhueta mostra o nicho
const box = (p: number[], c: number[], b: number[]) => { const q = p.map((v, i) => Math.abs(v - c[i]) - b[i]); return Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(0, Math.max(...q)); };
const block = (p: number[]) => box(p, [0, 0, 0], [0.55, 0.5, 0.3]), niche = (p: number[]) => box(p, [0, 0, 0.3], [0.3, 0.28, 0.24]);
const shape = (p: number[]) => Math.max(block(p), -niche(p));
const W = 200, D = 3;
function shot(k: number, n: number) {
  const a = (2 * Math.PI * k) / n, e = 0.17, sa = Math.sin(a), ca = Math.cos(a), se = Math.sin(e), ce = Math.cos(e);
  const c: ReliefCam = { w: W, h: W, R: [ca, 0, -sa], U: [-sa * se, ce, -ca * se], F: [sa * ce, se, ca * ce], cx: W / 2, cy: W / 2, s: 105, d: D };
  const v: ReliefView = { w: W, h: W, mask: new Uint8Array(W * W), depth: new Float32Array(W * W) }, O = c.F.map((f) => f * D);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - W / 2) / (c.s * D), t = -(y + 0.5 - W / 2) / (c.s * D), r = c.F.map((f, i) => u * c.R[i] + t * c.U[i] - f), l = Math.hypot(...r); let q = 1.5;
    for (let i = 0; i < 90 && q < 5; i++) { const s = shape(O.map((o, j) => o + r[j] * q)); if (s < 0.001) { v.mask[y * W + x] = 1; v.depth[y * W + x] = (3 + k) / q + k * 0.7 + 0.01 * Math.sin(x * 0.3 + y * 0.2); break; } q += (s / l) * 0.95; }
  }
  return { c, v };
}
const shots = Array.from({ length: 8 }, (_, k) => shot(k, 8)), cams = shots.map((s) => s.c), views = shots.map((s) => s.v);
const h = 0.022, grid: ReliefGrid = { nx: 56, ny: 52, nz: 34, ox: -27 * h, oy: -25 * h, oz: -16 * h, h, vol: new Float32Array(56 * 52 * 34) };
const each = (f: (p: number[], i: number) => void) => { for (let j = 0; j < grid.ny; j++) for (let k = 0; k < grid.nz; k++) for (let i = 0; i < grid.nx; i++) f([grid.ox + (i - 0.5) * h, grid.oy + (j - 0.5) * h, grid.oz + (k - 0.5) * h], (j * grid.nz + k) * grid.nx + i); };
each((p, i) => { grid.vol[i] = -block(p); });

it('escava o nicho que as silhuetas não mostram, sem furar o resto', async () => {
  const seen: number[] = [], r = await relief({ grid, cams, views, onProgress: (f) => { seen.push(f); } });
  expect(r.used).toBe(true); expect(seen[seen.length - 1]).toBe(1); expect([...seen].sort((a, b) => a - b)).toEqual(seen);
  let hole = 0, gone = 0, body = 0, kept = 0, out = 0;
  each((p, i) => { if (niche(p) < -0.05 && block(p) < -0.05) { hole++; if (r.vol[i] <= 0) gone++; } if (shape(p) < -0.05) { body++; if (r.vol[i] > 0) kept++; } if (r.vol[i] > 0 && grid.vol[i] <= 0) out++; });
  expect(gone / hole).toBeGreaterThan(0.7); expect(kept / body).toBeGreaterThan(0.97); expect(out).toBeLessThan(body * 0.01);
}, 60000);

it('profundidades sem sentido não estragam o casco', async () => {
  const bad = views.map((v, k) => ({ ...v, depth: v.depth.map((_, i) => Math.sin((i % W) * (0.05 + k * 0.03)) * Math.cos(((i / W) | 0) * (0.11 - k * 0.01)) * (k % 2 ? 1 : -1)) }));
  const r = await relief({ grid, cams, views: bad });
  expect(r.used).toBe(false); expect(r.vol).toBe(grid.vol);
}, 60000);

it('com muitas fotos, só algumas precisam de profundidade', () => {
  expect(reliefPicks(8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  const p = reliefPicks(24); expect(p.length).toBe(10); expect(new Set(p).size).toBe(10); expect(Math.max(...p)).toBeLessThan(24);
});
