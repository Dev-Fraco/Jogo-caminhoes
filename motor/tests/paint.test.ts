import { expect, it, vi } from 'vitest';
import { paint, type PaintCamera, type PaintInput } from '../src/scan/paint';

vi.setConfig({ testTimeout: 60000 });
type RGB = [number, number, number];
/** Câmera olhando para o centro, de `yaw` e `pitch` graus. */
function camera(yaw: number, pitch: number, w: number, d = 5): PaintCamera {
  const a = (yaw * Math.PI) / 180, e = (pitch * Math.PI) / 180, F = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], R = [Math.cos(a), 0, -Math.sin(a)], U = [-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)], f = w * 1.5;
  return { matrix: [...R.map((r, i) => r * f - (F[i] * w) / 2), (d * w) / 2, ...U.map((u, i) => -u * f - (F[i] * w) / 2), (d * w) / 2, ...F.map((v) => -v), d] };
}
const at = (m: ArrayLike<number>, x: number, y: number, z: number) => { const w = m[8] * x + m[9] * y + m[10] * z + m[11]; return [(m[0] * x + m[1] * y + m[2] * z + m[3]) / w, (m[4] * x + m[5] * y + m[6] * z + m[7]) / w, w]; };
function sphere(n: number, r: number, c: RGB = [0, 0, 0]) {
  const P: number[] = [], I: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n * 2; i++) { const a = (i / n) * Math.PI, b = (j / n) * Math.PI; P.push(c[0] + r * Math.sin(b) * Math.sin(a), c[1] + r * Math.cos(b), c[2] + r * Math.sin(b) * Math.cos(a)); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n * 2; i++) { const a = j * (n * 2 + 1) + i, b = a + n * 2 + 1; if (j) I.push(a, b, a + 1); if (j < n - 1) I.push(a + 1, b, b + 1); }
  return { P, I };
}
const join = (...m: { P: number[]; I: number[] }[]) => { const P: number[] = [], I: number[] = []; for (const q of m) { const o = P.length / 3; P.push(...q.P); I.push(...q.I.map((i) => i + o)); } return { positions: Float32Array.from(P), indices: Uint32Array.from(I) }; };
/** Fotografa a malha: a cor vem do ponto da superfície. */
function shoot(m: { positions: Float32Array; indices: Uint32Array }, cam: PaintCamera, w: number, color: (x: number, y: number, z: number, t: number) => RGB) {
  const z = new Float32Array(w * w).fill(Infinity), rgba = new Uint8ClampedArray(w * w * 4), mask = new Uint8Array(w * w), { positions: P, indices: I } = m;
  for (let i = 0; i < w * w; i++) rgba.set([255, 0, 255, 255], i * 4); // fundo rosa: se vazar, aparece
  for (let t = 0; t < I.length; t += 3) {
    const v = [0, 1, 2].map((j) => [P[I[t + j] * 3], P[I[t + j] * 3 + 1], P[I[t + j] * 3 + 2]]), [a, b, c] = v.map((p) => at(cam.matrix, p[0], p[1], p[2])), det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(det) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(w - 1, Math.max(a[1], b[1], c[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(w - 1, Math.max(a[0], b[0], c[0])); x++) {
      const X = x + 0.5 - a[0], Y = y + 0.5 - a[1], s = (X * (c[1] - a[1]) - Y * (c[0] - a[0])) / det, q = ((b[0] - a[0]) * Y - (b[1] - a[1]) * X) / det, r = 1 - s - q; if (s < 0 || q < 0 || r < 0) continue;
      const d = r * a[2] + s * b[2] + q * c[2], o = y * w + x; if (d >= z[o]) continue; z[o] = d; mask[o] = 1;
      const p = [0, 1, 2].map((k) => r * v[0][k] + s * v[1][k] + q * v[2][k]); rgba.set(color(p[0], p[1], p[2], t), o * 4);
    }
  }
  return { w, h: w, rgba, mask };
}
/** Diferença média entre a pintura e a cor verdadeira, nos pontos que passam no filtro. */
function error(r: Awaited<ReturnType<typeof paint>>, color: (x: number, y: number, z: number) => RGB, keep: (x: number, y: number, z: number) => boolean) {
  let e = 0, n = 0, worst = 0; const { positions: P, uvs, indices: I, image } = r;
  for (let t = 0; t < I.length; t += 3) {
    const g = (A: Float32Array, k: number, s: number) => (A[I[t] * s + k] + A[I[t + 1] * s + k] + A[I[t + 2] * s + k]) / 3, p: RGB = [g(P, 0, 3), g(P, 1, 3), g(P, 2, 3)]; if (!keep(...p)) continue;
    const o = (Math.floor(g(uvs, 1, 2) * image.h) * image.w + Math.floor(g(uvs, 0, 2) * image.w)) * 4, c = color(...p), d = (Math.abs(image.rgba[o] - c[0]) + Math.abs(image.rgba[o + 1] - c[1]) + Math.abs(image.rgba[o + 2] - c[2])) / 3; e += d; worst = Math.max(worst, d); n++;
  }
  return { mean: e / n, worst, n };
}
const smooth = (x: number, y: number, z: number): RGB => [128 + 90 * Math.sin(3 * x), 128 + 90 * Math.sin(3 * y + 1), 128 + 90 * Math.sin(3 * z + 2)];
const scene = (m: ReturnType<typeof join>, yaws: number[], w: number, color: (x: number, y: number, z: number, t: number) => RGB, pitch = 10): PaintInput => { const cameras = yaws.map((y) => camera(y, pitch, w)); return { ...m, cameras, views: cameras.map((c) => shoot(m, c, w, color)) }; };
const round = Array.from({ length: 8 }, (_, i) => i * 45);

it('devolve a cor certa em volta do objeto, sem fundo vazando nem degrau nas emendas', async () => {
  const s = scene(join(sphere(48, 1)), round, 200, smooth), r = await paint(s, { size: 512 }), e = error(r, smooth, (_, y) => Math.abs(y) < 0.75);
  expect(e.n).toBeGreaterThan(5000); expect(e.mean).toBeLessThan(4); expect(e.worst).toBeLessThan(25);
  expect(r.uvs.every((v) => v >= 0 && v <= 1)).toBe(true); expect(r.normals.length).toBe(r.positions.length); expect(r.indices.length / 3).toBeLessThan(80000);
});

it('uma peça na frente não é pintada no que está atrás', async () => {
  const small = sphere(20, 0.25, [0, 0.2, 1.7]), m = join(sphere(48, 1), small), n = sphere(48, 1).I.length, red: RGB = [230, 20, 20], blue: RGB = [30, 60, 200];
  const s = scene(m, round, 240, (_x, _y, _z, t) => (t >= n ? red : blue)), r = await paint(s, { size: 512 });
  const e = error(r, () => blue, (x, y, z) => Math.hypot(x, y, z) < 1.01 && Math.abs(y) < 0.8), f = error(r, () => red, (x, y, z) => Math.hypot(x, y - 0.2, z - 1.7) < 0.26 && Math.abs(y - 0.2) < 0.15);
  expect(e.worst).toBeLessThan(20); expect(f.mean).toBeLessThan(12);
});

it('o que nenhuma foto vê recebe a cor dos vizinhos', async () => {
  const r = await paint(scene(join(sphere(40, 1)), [-40, 0, 40], 200, () => [40, 160, 90]), { size: 256, mirror: false });
  expect(error(r, () => [40, 160, 90], () => true).worst).toBeLessThan(6); expect(r.stats.filled).toBeGreaterThan(0.2);
});

it('objeto simétrico: o lado sem foto copia o outro lado', async () => {
  const body = join(sphere(36, 0.8, [-0.35, 0, 0]), sphere(36, 0.8, [0.35, 0, 0]), sphere(30, 0.5, [0, 0.5, 0.7])), color = (x: number, y: number): RGB => [Math.abs(x) > 0.6 ? 220 : 60, 128 + 80 * Math.sin(5 * y), 90], s = scene(body, [20, 55, 90, 125, 160], 220, color);
  const seen = (x: number, y: number, z: number) => x < -0.75 && Math.abs(y) < 0.5 && Math.abs(z) < 0.5, a = error(await paint(s, { size: 512 }), color, seen), b = error(await paint(s, { size: 512, mirror: false }), color, seen);
  expect(a.mean).toBeLessThan(10); expect(b.mean).toBeGreaterThan(a.mean * 2);
});

it('malha de poucos triângulos também recebe a mistura, e a foto grande é pedida uma por vez', async () => {
  const w = 160, P = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], m = { positions: Float32Array.from(P), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]) }, stripes = (x: number): RGB => ('0110100111010001011100101101000110100101'[Math.floor((x + 1) * 20)] === '1' ? [240, 240, 240] : [20, 20, 20]);
  const s = scene(m, [-20, 20], w, stripes, 0), asked: number[] = []; let open = 0, most = 0;
  const r = await paint(s, { size: 1024, photo: async (k) => { asked.push(k); most = Math.max(most, ++open); await Promise.resolve(); const c = s.cameras[k].matrix, big = shoot(m, { matrix: Array.from(c, (v, i) => (i < 8 ? v * 4 : v)) }, w * 4, stripes); open--; return big; } });
  expect(r.indices.length).toBeGreaterThan(1000); expect(most).toBe(1); expect(new Set(asked).size).toBe(asked.length);
  const e = error(r, stripes, (x) => { const f = ((x + 1) * 20) % 1; return f > 0.25 && f < 0.75 && Math.abs(x) < 0.9; }); // listras de 3 pixels na foto pequena
  expect(e.mean).toBeLessThan(25);
});

it('recusa câmera faltando e malha vazia', async () => {
  const s = scene(join(sphere(8, 1)), round, 60, smooth);
  await expect(paint({ ...s, cameras: s.cameras.slice(1) })).rejects.toThrow('câmera'); await expect(paint({ ...s, indices: new Uint32Array(0) })).rejects.toThrow('vazia');
});
