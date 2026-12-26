import { expect, it } from 'vitest';
import { primitive } from '../src/engine/geometry';
import { M4, Vec3 } from '../src/engine/math';
import { truckProject } from '../src/samples';
import { Scene } from '../src/engine/scene';
import { fitMesh, type FitCam } from '../src/scan/fit';
import { signedDistance } from '../src/scan/mask';

type Part = (x: number, y: number, z: number) => number[];
interface Solid { p: Float32Array; tri: Uint32Array }
/** O cavalo mecânico do exemplo numa malha só, com altura 1 e centrado. */
function truck(): Solid {
  const scene = Scene.from(truckProject().scene), p: number[] = [], tri: number[] = [];
  scene.find('Caminhão')!.walk((g) => {
    const mesh = primitive(g.getComponent('MeshRenderer')?.props.mesh ?? ''); if (!mesh) return;
    const m = g.worldMatrix(), at = p.length / 3;
    for (let i = 0; i < mesh.vertices.length; i += 8) p.push(...M4.point(m, new Vec3(mesh.vertices[i], mesh.vertices[i + 1], mesh.vertices[i + 2])).toArray());
    for (const i of mesh.indices) tri.push(at + i);
  });
  return unit({ p: Float32Array.from(p), tri: Uint32Array.from(tri) });
}
function unit({ p, tri }: Solid): Solid {
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; p.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  return { p: p.map((v, i) => (v - (lo[i % 3] + hi[i % 3]) / 2) / (hi[1] - lo[1])), tri };
}
function box(w: number, h: number, d: number): Solid {
  const b = primitive('Cubo')!, p: number[] = []; for (let i = 0; i < b.vertices.length; i += 8) p.push(b.vertices[i] * w, b.vertices[i + 1] * h, b.vertices[i + 2] * d);
  return { p: Float32Array.from(p), tri: b.indices };
}
/** Oito fotos em volta, com a silhueta exata. */
function cameras({ p, tri }: Solid, n = 8): FitCam[] {
  return Array.from({ length: n }, (_, k) => {
    const a = (2 * Math.PI * k) / n + 0.2, e = 0.17, w = 420, h = 300, d = 3.2, s = 130, cx = 214, cy = 146, mask = new Uint8Array(w * h);
    const R = [Math.cos(a), 0, -Math.sin(a)], U = [-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)], F = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
    const q = (i: number) => { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], m = d / (d - F[0] * x - F[1] * y - F[2] * z); return [w / 2 + (cx - w / 2 + (R[0] * x + R[2] * z) * s) * m, h / 2 + (cy - h / 2 - (U[0] * x + U[1] * y + U[2] * z) * s) * m]; };
    for (let t = 0; t < tri.length; t += 3) {
      const [A, B, C] = [q(tri[t]), q(tri[t + 1]), q(tri[t + 2])], ar = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (!ar) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))); y <= Math.min(h - 1, Math.max(A[1], B[1], C[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))); x <= Math.min(w - 1, Math.max(A[0], B[0], C[0])); x++) {
        const u = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / ar, v = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / ar; if (u >= 0 && v >= 0 && u + v <= 1) mask[y * w + x] = 1;
      }
    }
    let x0 = w, x1 = 0, y0 = h, y1 = 0; mask.forEach((m, i) => { if (m) { x0 = Math.min(x0, i % w); x1 = Math.max(x1, (i % w) + 1); y0 = Math.min(y0, (i / w) | 0); y1 = Math.max(y1, ((i / w) | 0) + 1); } });
    return { w, h, sd: signedDistance(mask, w, h).sd, box: [x0, x1, y0, y1], R, U, F, cx, cy, s, d };
  });
}
const change = (m: Solid, f: Part): Solid => { const p = m.p.slice(); for (let i = 0; i < p.length; i += 3) p.set(f(p[i], p[i + 1], p[i + 2]), i); return { p, tri: m.tri }; };
/** Distância média de cada vértice até o lugar verdadeiro, em alturas do objeto. */
const error = (a: Float32Array, b: Float32Array) => { let t = 0; for (let i = 0; i < a.length; i += 3) t += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]); return (t * 3) / a.length; };

const real = truck(), cams = cameras(real);
/** O que a IA costuma fazer: outro tamanho e proporção, virado, fora do centro. */
const turned: [string, Part][] = [
  ['de frente para o outro lado', (x, y, z) => [-x * 5 + 3, y * 5.6 + 1, -z * 4.4]],
  ['de lado', (x, y, z) => [z * 0.8, y, -x * 1.1]],
  ['Z para cima', (x, y, z) => [x * 1.1, -z * 0.9, y + 2]],
  ['torta e girada 50 graus', (x, y, z) => { const c = Math.cos(0.87), s = Math.sin(0.87), Y = y * Math.cos(0.1) - z * Math.sin(0.1), Z = z * Math.cos(0.1) + y * Math.sin(0.1); return [x * c + Z * s, Y, Z * c - x * s]; }],
];
it.each(turned)('acha a posição da malha: %s', async (_, f) => {
  const m = change(real, f), r = (await fitMesh(m.p, m.tri, cams))!;
  expect(r).not.toBeNull(); expect(r.each).toHaveLength(8); expect(Math.min(...r.each)).toBeGreaterThan(0.95); expect(error(r.positions, real.p)).toBeLessThan(0.02);
}, 30000);

it('a deformação leve fecha as proporções que a IA inventou', async () => {
  const m = change(real, (x, y, z) => [x * (1 + 0.12 * z), y + 0.05 * Math.sin(z * 3), z + 0.06 * Math.cos(y * 4)]);
  const stiff = (await fitMesh(m.p, m.tri, cams, { bend: 0 }))!, r = (await fitMesh(m.p, m.tri, cams))!;
  expect(r.agreement).toBeGreaterThan(stiff.agreement + 0.01); expect(r.agreement).toBeGreaterThan(0.95);
  expect(error(r.positions, real.p)).toBeLessThan(error(stiff.positions, real.p) * 0.8); expect(r.moved.max).toBeLessThan(0.2);
}, 30000);

it('recusa outro objeto e malha inválida', async () => {
  const b = box(1, 1, 2.5); expect(await fitMesh(b.p, b.tri, cams)).toBeNull();
  expect(await fitMesh(new Float32Array(9), new Uint32Array([0, 1, 2]), cams)).toBeNull();
  const bad = real.p.slice(); bad[4] = NaN; expect(await fitMesh(bad, real.tri, cams)).toBeNull();
}, 30000);
