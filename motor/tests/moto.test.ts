import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BASE, GRID, findWheels, fitBike, stamp, type Shape } from '../src/scan/moto';
import { buildBike, gather, numbersOf, openGlb, saveGlb, skinIndex } from '../src/scan/moto-cor';

const file = (n: string) => new Uint8Array(readFileSync(new URL(`../../fotos3d/public/moto/${n}`, import.meta.url))), glb = () => file('moto-leve.glb').buffer as ArrayBuffer, mold = JSON.parse(new TextDecoder().decode(file('molde.json')));
/** A própria moto-base vista de lado, como se fosse o recorte de uma foto. `bend` muda o formato. */
function side(flip = false, bend = (x: number, y: number) => [x, y]): Shape {
  const m = gather(openGlb(glb())), p = m.pos.slice(); for (let i = 0, v = 0; i < p.length; i += 3, v++) if (!m.wheel[v]) [p[i], p[i + 1]] = bend(p[i], p[i + 1]);
  const g = new Uint8Array(GRID.w * GRID.h), out = new Uint8Array(GRID.w * GRID.h); stamp(g, p, m.tri); for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) out[(GRID.h - 1 - y) * GRID.w + (flip ? GRID.w - 1 - x : x)] = g[y * GRID.w + x]; return { w: GRID.w, h: GRID.h, mask: out };
}
const flat = (w: number, h: number, c: number[]) => ({ w, h, rgba: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => c[i % 4]) });

describe('modelador de motos', () => {
  it('acha as rodas no lugar certo', () => { const w = findWheels(side())!, r = BASE.wheel / GRID.step; expect(w.score).toBeGreaterThan(0.9); expect(Math.abs(w.left.r - r)).toBeLessThan(2); expect(Math.abs(w.right.r - r)).toBeLessThan(2); expect(Math.abs(w.right.x - w.left.x - BASE.axles / GRID.step)).toBeLessThan(3); });
  it('não vê rodas onde não há', () => {
    const box: Shape = { w: 300, h: 200, mask: new Uint8Array(60000) }; for (let y = 60; y < 150; y++) for (let x = 40; x < 260; x++) box.mask[y * 300 + x] = 1; expect(findWheels(box)?.score ?? 0).toBeLessThan(0.6);
    const oval: Shape = { w: 300, h: 200, mask: new Uint8Array(60000) }; for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) if (((x - 150) / 120) ** 2 + ((y - 100) / 70) ** 2 < 1) oval.mask[y * 300 + x] = 1; expect(findWheels(oval)?.score ?? 0).toBeLessThan(0.6);
  });
  it('descobre para que lado está a frente', () => { const m = gather(openGlb(glb())); for (const flip of [false, true]) { const v = side(flip), w = findWheels(v)!, [a, b] = [false, true].map((f) => fitBike(m.pos, m.tri, m.wheel, v, w, f).match); expect(flip ? b : a).toBeGreaterThan(flip ? a : b); expect(Math.max(a, b)).toBeGreaterThan(0.95); } });
  it('molda a moto quando o tanque e a traseira são mais altos', () => { const m = gather(openGlb(glb())), v = side(false, (x, y) => [x, y > 0.6 ? y + (y - 0.6) * 0.25 : y]), f = fitBike(m.pos, m.tri, m.wheel, v, findWheels(v)!, false); expect(f.match).toBeGreaterThan(f.before + 0.04); expect(f.warp.move(0.8, 0.95)[1]).toBeGreaterThan(1); });
  it('devolve um arquivo inteiro, com os eixos das rodas no lugar e a cor da foto', async () => {
    const v = side(), red = flat(v.w, v.h, [200, 20, 20, 255]), r = await buildBike({ glb: glb(), mold, skin: flat(256, 256, [36, 39, 54, 255]), shade: flat(16, 16, [255, 255, 255, 255]), views: [{ shape: v, photo: red, wheels: findWheels(v)! }] });
    r.glb.swap.set(skinIndex(r.glb), { data: new Uint8Array([1, 2, 3]), mime: 'image/jpeg' }); const g = openGlb(saveGlb(r.glb)), node = (n: string) => g.json.nodes.find((x: any) => x.name === n), m = gather0(g);
    expect(r.triangles).toBeGreaterThan(40000); expect(m.low).toBeGreaterThan(-0.01); expect(m.low).toBeLessThan(0.01); expect(m.bad).toBe(0);
    const at = (n: string) => { let o = [0, 0, 0], i = g.json.nodes.indexOf(node(n)); while (i >= 0) { o = o.map((q, k) => q + g.json.nodes[i].translation[k]); i = g.json.nodes.findIndex((x: any) => x.children?.includes(i)); } return o; };
    expect(at('roda_traseira')[0]).toBeCloseTo(0, 3); expect(at('roda_dianteira')[0]).toBeCloseTo(BASE.axles, 1);
    let reds = 0; for (let i = 0; i < r.skin.rgba.length; i += 4) if (r.skin.rgba[i] > r.skin.rgba[i + 1] * 2.5) reds++; expect(reds).toBeGreaterThan(5000);
  }, 60000);
});
function gather0(g: ReturnType<typeof openGlb>) {
  let low = 1e9, bad = 0; const up = new Map<number, number>(); g.json.nodes.forEach((n: any, i: number) => (n.children ?? []).forEach((c: number) => up.set(c, i)));
  g.json.nodes.forEach((n: any, i: number) => { let y = 0; for (let k: number | undefined = i; k !== undefined; k = up.get(k)) y += g.json.nodes[k].translation[1]; for (const p of g.json.meshes[n.mesh].primitives) { const q = numbersOf(g, p.attributes.POSITION); for (let v = 0; v < q.length; v++) { if (!Number.isFinite(q[v])) bad++; if (v % 3 === 1) low = Math.min(low, q[v] + y); } } }); return { low, bad };
}
