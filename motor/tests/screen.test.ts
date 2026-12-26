import { describe, expect, it } from 'vitest';
import { align, backdropFor, cleanBackdrop, finish, flatBackdrop, greens, grow, isScreen, mainBlock, movingArea, pieces, refine, resize, sample, shrinkMask, type Pixels } from '../src/scan/screen';
import { buildMask } from '../src/scan/mask';

const W = 360, H = 720, GREY = [238, 238, 238], RED = [253, 2, 43];
let seed = 7; const noise = () => { seed = (seed * 16807) % 2147483647; return (seed % 3) - 1; };
/** Página cinza com um disco vermelho e, em cima, um objeto escuro com haste fina, um vão e um logo da cor da página. */
const parts = (x: number, y: number, cx: number, cy: number) => {
  const u = x - cx, v = y - cy, body = Math.abs(u) < 60 && Math.abs(v) < 40, rod = Math.abs(u) < 2 && v <= -40 && v > -90, knob = u * u + (v + 95) ** 2 < 100;
  const gap = u > 20 && u < 45 && v > -15 && v < 15, logo = u > -45 && u < -20 && v > -25 && v < 25 && ((v + 25) % 10) < 6; // o logo é listrado
  return { on: (body || rod || knob) && !gap, gap, logo, filled: body || rod || knob };
};
function shot(cx: number, down = 0): Pixels & { on: Uint8Array; gap: Uint8Array; logo: Uint8Array; ai: Uint8Array } {
  const n = W * H, px = new Uint8Array(n * 4), on = new Uint8Array(n), gap = new Uint8Array(n), logo = new Uint8Array(n), ai = new Uint8Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, q = parts(x, y, cx, 400), yy = y - down, disc = ((x - 180) / 150) ** 2 + ((yy - 430) / 40) ** 2 < 1, line = yy % 97 === 0 || (x * 3 + yy) % 211 === 0;
    const c = q.on ? (q.logo ? GREY : [30 + ((x * 7 + y * 3) % 40), 35 + ((x * 5) % 30), 50 + (y % 50)]) : disc ? RED : line ? [220, 90, 110] : GREY;
    for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.max(0, Math.min(255, c[k] + noise())); px[i * 4 + 3] = 255;
    on[i] = q.on ? 1 : 0; gap[i] = q.gap ? 1 : 0; logo[i] = q.logo ? 1 : 0; ai[i] = q.gap ? 60 : q.filled ? 250 : 0;
  }
  return { w: W, h: H, px, on, gap, logo, ai };
}
/** Fração dos pixels de `where` que ficaram como objeto. */
const share = (alpha: Uint8Array, where: Uint8Array) => { let a = 0, n = 0; for (let i = 0; i < alpha.length; i++) if (where[i]) { n++; if (alpha[i] > 127) a++; } return a / n; };
const crop = (a: Uint8Array, r: { x: number; y: number; w: number; h: number }) => { const o = new Uint8Array(r.w * r.h); for (let y = 0; y < r.h; y++) o.set(a.subarray((r.y + y) * W + r.x, (r.y + y) * W + r.x + r.w), y * r.w); return o; };

describe('captura de tela', () => {
  it('reconhece a página chapada e deixa a foto comum em paz', () => {
    expect(isScreen(shot(180))).toBe(true);
    const photo = shot(180); for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) photo.px[i * 4 + k] = 60 + ((i % W) * 130) / W + noise() * 6;
    expect(isScreen(photo)).toBe(false);
    expect(isScreen({ w: 100, h: 100, px: new Uint8Array(40000).fill(255) })).toBe(false); // quadrada
    expect(isScreen({ w: 100, h: 300, px: new Uint8Array(120000) })).toBe(false); // PNG já transparente
  });
  it('acha o desencontro vertical', () => {
    const a = shot(120), b = shot(120, 3), s = align(greens(a), greens(b), H); expect(s.dy).toBe(-3); expect(s.differ).toBeLessThan(0.02);
  });
  it('com várias capturas: tira a página, mantém haste, abre o vão e não fura o logo', () => {
    const all = [100, 140, 180, 220, 260].map((x) => shot(x)), area = finish(movingArea(all.map((p) => sample(p, 3)), 3, { w: W, h: H }))!;
    expect(area.y).toBeGreaterThan(200); expect(area.h).toBeLessThan(300);
    const crops = all.map((p) => sample(p, 1, 0, area)), ai = all.map((p) => crop(p.ai, area)), back = finish(cleanBackdrop(crops, ai));
    for (const [i, p] of all.entries()) {
      const m = finish(refine(crops[i], ai[i], backdropFor(crops[i], back))), on = crop(p.on, area), off = on.map((v) => 1 - v);
      expect(share(m.alpha, on)).toBeGreaterThan(0.98); expect(share(m.alpha, off)).toBeLessThan(0.01);
      expect(share(m.alpha, crop(p.gap, area))).toBeLessThan(0.05); expect(share(m.alpha, crop(p.logo, area))).toBeGreaterThan(0.98);
      for (let k = 3; k < m.color.length; k += 4) if (m.color[k] !== 255) throw new Error('a cor não pode perder pixels');
    }
  });
  it('com uma captura só', () => {
    const p = shot(180), b = mainBlock(p)!, c = sample(p, 1, 0, b.area), on = crop(p.on, b.area);
    const m = finish(refine(c, crop(p.ai, b.area), flatBackdrop(c, b.colors), true));
    expect(share(m.alpha, on)).toBeGreaterThan(0.97); expect(share(m.alpha, on.map((v) => 1 - v))).toBeLessThan(0.02);
  });
});

describe('contas de máscara', () => {
  it('engorda e afina como a versão direta', () => {
    const w = 23, h = 17, m = Uint8Array.from({ length: w * h }, (_, i) => ((i * 7919) % 13 === 0 ? 1 : 0));
    for (const r of [1, 2, 4]) { const g = grow(m, w, h, r); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let b = Math.max(0, y - r); b <= Math.min(h - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(w - 1, x + r); a++) v |= m[b * w + a]; expect(g[y * w + x]).toBe(v); } }
    expect([...shrinkMask(grow(m, w, h, 1), w, h, 1)].every((v, i) => v >= m[i])).toBe(true);
    expect(pieces(Uint8Array.from([1, 0, 1, 0, 1, 1]), 3, 2).count).toBe(2);
  });
  it('muda o tamanho sem mudar a média', () => {
    const a = Uint8Array.from({ length: 64 * 64 }, (_, i) => (i % 64 < 32 ? 255 : 0)), b = resize(a, 64, 64, 20, 30), mean = b.reduce((s, v) => s + v, 0) / b.length;
    expect(mean).toBeCloseTo(127.5, 0); expect(resize(a, 64, 64, 64, 64)).toEqual(a);
  });
  it('buildMask com `whole` guarda a peça fina que a abertura apagaria', () => {
    const d = new Float32Array(400), line = 10; for (let y = 2; y < 18; y++) d[y * 20 + line] = 60;
    expect(buildMask(d, 20, 20, 30, undefined, true).some((v) => v)).toBe(false);
    expect(buildMask(d, 20, 20, 30, undefined, true, true).reduce((a, b) => a + b, 0)).toBe(16);
  });
});
