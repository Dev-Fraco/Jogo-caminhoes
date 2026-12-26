import { expect, it } from 'vitest';
import { autoTolerance, backgroundDistance, buildMask, distanceTo } from '../src/scan/mask';
import { reconstruct, writeGLB, type ScanView } from '../src/scan/reconstruct';
import { parseGLB } from '../src/engine/assets';

/** Fotos sintéticas de um "L": caixa larga embaixo e torre num canto. Cada foto sai deslocada, como na mão. `turn`: ângulo de cada foto, em graus. */
function photos(n: number, dir: 1 | -1, el = 0, shake = 1, turn?: number[]): ScanView[] {
  const inside: number[][] = [], S = 34;
  for (let i = 0; i <= S; i++) for (let j = 0; j <= S; j++) for (let k = 0; k <= S; k++) { const x = i / S * 1.2 - 0.6, y = j / S - 0.5, z = k / S * 0.6 - 0.3; if (y < 0 || x > 0.2) inside.push([x, y, z]); }
  const e = el * Math.PI / 180;
  return Array.from({ length: n }, (_, k) => {
    const w = 200, h = 200, a = dir * 2 * Math.PI * (turn ? turn[k] / 360 : k / n), mask = new Uint8Array(w * h), rgba = new Uint8ClampedArray(w * h * 4).fill(200), s = 70, cx = 100 + shake * 9 * Math.sin(k * 2.3), cy = 100 + shake * 6 * Math.cos(k * 1.7);
    for (const [x, y, z] of inside) {
      const X = x * Math.cos(a) - z * Math.sin(a), d = x * Math.sin(a) + z * Math.cos(a), Y = y * Math.cos(e) - d * Math.sin(e), Z = d * Math.cos(e) + y * Math.sin(e), f = 2.6 / (2.6 - Z), px = Math.round(100 + (cx - 100 + X * s) * f), py = Math.round(100 + (cy - 100 - Y * s) * f);
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) mask[(py + v) * w + px + u] = 1;
    }
    return { w, h, rgba, mask };
  });
}
const opt = { elevation: 2, resolution: 64, height: 2, direction: 1 as const };

it.each([[1, 0], [-1, 0], [1, 8]] as const)('reconstrói a forma em L (direção %i, câmera a %i graus)', async (direction, elevation) => {
  const { mesh } = await reconstruct(photos(16, direction, elevation), { ...opt, direction, elevation: elevation + 2 });
  expect(mesh.size[0] / mesh.size[1]).toBeGreaterThan(1.08); expect(mesh.size[0] / mesh.size[1]).toBeLessThan(1.36);
  expect(mesh.size[2] / mesh.size[1]).toBeGreaterThan(0.5); expect(mesh.size[2] / mesh.size[1]).toBeLessThan(0.8);
  expect(mesh.agreement).toBeGreaterThan(0.93);
  // A torre está do lado +X; o volume (assinado) é positivo só com as faces para fora
  const P = mesh.positions, I = mesh.indices; let vol = 0, right = 0, left = 0;
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > 1.5) { if (P[i] > 0.2) right++; if (P[i] < 0) left++; }
  for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]; vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; }
  expect(right).toBeGreaterThan(50); expect(left).toBeLessThan(right * 0.05);
  expect(vol).toBeGreaterThan(0.72 * 0.667 * 8 * 0.8); expect(vol).toBeLessThan(0.72 * 0.667 * 8 * 1.45);
  expect(Math.min(...mesh.uvs)).toBeGreaterThanOrEqual(0); expect(Math.max(...mesh.uvs)).toBeLessThanOrEqual(1);
}, 30000);

it('o GLB gerado abre no importador do motor', async () => {
  const { mesh } = await reconstruct(photos(8, 1), { ...opt, resolution: 32 });
  (globalThis as any).createImageBitmap = async () => ({ width: 1, height: 1 });
  const g = await parseGLB(writeGLB(mesh, new Uint8Array([1, 2, 3]), 'image/jpeg', 'Teste'), 'x');
  expect(g.meshes.get('glb:x:0:0')!.indices.length).toBe(mesh.indices.length); expect(g.root.children[0].components[0].props.texture).toBe('glb:x:img0');
});

it('separa o objeto de um fundo com sombra e tira sujeira', () => {
  const w = 80, h = 60, rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, obj = (x > 25 && x < 50 && y > 15 && y < 45) || (x === 70 && y === 10); rgba.set(obj ? [190, 40, 30, 255] : [150 + y, 150 + y, 145 + y, 255], i * 4); }
  const m = buildMask(backgroundDistance({ w, h, rgba }), w, h, 14); expect(m.reduce((a, b) => a + b, 0)).toBeGreaterThan(24 * 29 - 10); expect(m[30 * w + 35]).toBe(1); expect(m[10 * w + 70]).toBe(0); expect(m[50 * w + 35]).toBe(0);
});
it('distância euclidiana', () => { const { dist, src } = distanceTo((i) => i === 0, 5, 5); expect(dist[4 * 5 + 3]).toBeCloseTo(5); expect(src[24]).toBe(0); });
it('avisa quando faltam fotos', async () => { await expect(reconstruct(photos(4, 1), opt)).rejects.toThrow('6 fotos'); });
it.each([1, -1] as const)('descobre sozinho o lado da volta (%i)', async (dir) => { expect((await reconstruct(photos(16, dir, 15), { ...opt, elevation: 'auto', resolution: 32, direction: 0 })).direction).toBe(dir); }, 30000);
it('câmera de cima não deixa bico embaixo do objeto', async () => {
  const { mesh } = await reconstruct(photos(16, 1, 20), { ...opt, elevation: 20 }), P = mesh.positions; let x0 = 9, x1 = -9;
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] < 0.1) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); }
  expect(x1 - x0).toBeGreaterThan(mesh.size[0] * 0.75);
}, 30000);
it('aperta o recorte quando o fundo vaza para um objeto de cor parecida', () => {
  const w = 100, h = 100, rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, v = x > 25 && x < 75 && y > 25 && y < 75 ? (y < 50 || x < 42 || x > 58 ? 150 : Math.max(48, 150 - (y - 50) * 6)) : 24; rgba.set([v, v, v, 255], i * 4); }
  const d = backgroundDistance({ w, h, rgba }), t = autoTolerance(d, w, h); expect(t).toBeLessThan(14); expect(buildMask(d, w, h, 14)[70 * w + 50]).toBe(0); expect(buildMask(d, w, h, t)[70 * w + 50]).toBe(1);
});
it.each([1, -1] as const)('acha o ângulo de cada foto quando o giro é desigual (lado %i)', async (dir) => {
  // Passos de 20 a 67 graus, como nas fotos de um visor 360 de loja
  const turn = [0, 60, 104, 170, 239, 266, 284, 306];
  const { mesh, direction, yaw } = await reconstruct(photos(8, dir, 8, 0, turn), { ...opt, elevation: 'auto', direction: 0 });
  expect(direction).toBe(dir); expect(mesh.agreement).toBeGreaterThan(0.97);
  yaw.forEach((y, k) => expect(Math.abs(((y - dir * turn[k] + 900) % 360) - 180)).toBeLessThan(20)); // com passos iguais o erro passa de 50
}, 30000);
it('com passos iguais devolve os ângulos iguais, e mostra o progresso sem voltar atrás', async () => {
  let last = 0, back = 0;
  const { yaw } = await reconstruct(photos(8, 1), { ...opt, resolution: 32, onProgress: (f) => { if (f < last - 1e-9) back++; last = f; } });
  yaw.forEach((y, k) => expect(y).toBeCloseTo(k * 45, 3)); expect(back).toBe(0);
}, 30000);
it('objeto alto e fino sai com a altura inteira', async () => {
  // Um poste: a caixa justa do volume não pode cortar as pontas
  const w = 120, h = 240, mask = new Uint8Array(w * h).map((_, i) => (i % w >= 54 && i % w < 66 && i >= 20 * w && i < 220 * w ? 1 : 0)), rgba = new Uint8ClampedArray(w * h * 4).fill(200);
  const { mesh } = await reconstruct(Array.from({ length: 8 }, () => ({ w, h, rgba, mask })), { ...opt, elevation: 0 });
  expect(mesh.size[0] / mesh.size[1]).toBeLessThan(0.09); expect(mesh.agreement).toBeGreaterThan(0.97);
}, 30000);
