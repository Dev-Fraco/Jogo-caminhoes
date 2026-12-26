import { describe, expect, it } from 'vitest';
import { GOOD, grade, measure, sharpness, studyAngles, studyPhotos, strangers, suspects, usual } from '../../fotos3d/src/team';

const W = 60, H = 80, box = (x0: number, y0: number, x1: number, y1: number) => { const m = new Uint8Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * W + x] = 1; return m; };
const photo = (f: (x: number, y: number) => number) => { const rgba = new Uint8ClampedArray(W * H * 4).fill(255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgba.fill(f(x, y), (y * W + x) * 4, (y * W + x) * 4 + 3); return { w: W, h: H, rgba }; };

describe('equipe', () => {
  it('gerente aprova recorte bom e reprova vazio, fundo inteiro, fundo na borda e tamanho fora do comum', () => {
    const good = measure(box(15, 15, 45, 65), W, H), mid = usual([good, good, good]);
    expect(grade(good, mid).score).toBeGreaterThanOrEqual(GOOD);
    for (const m of [box(0, 0, 0, 0), box(0, 0, W, H), box(0, 30, W, H), box(28, 38, 33, 43)]) expect(grade(measure(m, W, H), mid).score).toBeLessThan(GOOD);
  });
  it('estudo acha a foto escura e a sem nitidez', () => {
    const sharp = photo((x, y) => ((x >> 2) + (y >> 2)) % 2 ? 220 : 60), soft = photo((x) => 60 + x * 2), dark = photo((x, y) => ((x >> 2) + (y >> 2)) % 2 ? 30 : 0);
    expect(sharpness(sharp)).toBeGreaterThan(sharpness(soft));
    const s = studyPhotos([sharp, soft, sharp, dark]); expect(s.warn).toBe(true); expect(s.text).toContain('Foto tremida: 2.'); expect(s.text).toContain('Foto escura: 4.');
    expect(studyPhotos([sharp, sharp]).warn).toBe(false);
  });
  it('ângulos: aponta o vão entre as fotos certas', () => {
    expect(studyAngles([0, 60, 120, 180, 240, 300]).warn).toBe(false);
    expect(studyAngles([0, 40, 80, 200, 260, 310]).text).toContain('fotos 3 e 4');
    expect(studyAngles([0, -40, -80, -200, -260, -310]).text).toContain('fotos 4 e 3');
  });
  it('gerente acha a foto de outro objeto pela cor', () => {
    const shot = (r: number, g: number, b: number) => { const p = photo((x, y) => (x + y) % 9); const mask = box(10, 10, 50, 70); for (let i = 0; i < mask.length; i++) if (mask[i]) p.rgba.set([r + (i % 5), g, b], i * 4); return { ...p, mask }; };
    expect(strangers([shot(200, 30, 30), shot(190, 35, 30), shot(30, 60, 200), shot(205, 28, 33), shot(198, 30, 36)])).toEqual([2]);
    expect(strangers([shot(200, 30, 30), shot(190, 35, 30), shot(205, 28, 33), shot(198, 30, 36)])).toEqual([]);
  });
  it('supervisor só aponta fotos que destoam', () => { expect(suspects([0.99, 0.98, 0.7, 0.99])).toEqual([2]); expect(suspects([0.99, 0.98, 0.97])).toEqual([]); expect(suspects([0.8, 0.8, 0.79])).toEqual([]); });
});
