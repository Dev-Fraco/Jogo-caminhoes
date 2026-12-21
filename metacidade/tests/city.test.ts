import { describe, expect, it } from 'vitest';
import { CITY, HALF } from '../src/config';
import { buildLayout, lineIsContinuous, lotAt } from '../src/city/layout';
import { CYCLE, lightFor } from '../src/city/signals';
import { carWorld, spawnCars, stepCars, type Car } from '../src/city/trafficSim';

const layout = buildLayout();

describe('mapa', () => {
  it('tem 4 terrenos por quarteirão comum e um Lote Central gigante', () => {
    const megaBlocks = (CITY.MEGA.to - CITY.MEGA.from + 1) ** 2;
    expect(layout.lots.filter((l) => !l.mega)).toHaveLength((CITY.BLOCKS ** 2 - megaBlocks) * 4);
    expect(layout.mega.w).toBeGreaterThan(130);
    expect(new Set(layout.lots.map((l) => l.id)).size).toBe(layout.lots.length);
  });
  it('terrenos não se sobrepõem e lotAt acha o terreno certo', () => {
    for (const l of layout.lots) expect(lotAt(layout, l.cx, l.cz)?.id).toBe(l.id);
    expect(lotAt(layout, 0, -HALF)).toBeNull(); // no meio de uma rua
  });
  it('ruas que cortariam o Lote Central não existem; as outras são contínuas', () => {
    expect(lineIsContinuous('ns', 6)).toBe(false);
    expect(lineIsContinuous('ew', 6)).toBe(false);
    expect(lineIsContinuous('ns', 5)).toBe(true);
    expect(layout.intersections.find((i) => i.k === 6 && i.l === 6)).toBeUndefined();
    const t = layout.intersections.find((i) => i.k === 6 && i.l === 5)!;
    expect(t.arms).toEqual({ n: true, s: false, e: true, w: true });
  });
  it('preço cai do centro para a borda', () => {
    const center = layout.lots.filter((l) => !l.mega).sort((a, b) => Math.hypot(a.cx, a.cz) - Math.hypot(b.cx, b.cz));
    expect(center[0].price).toBeGreaterThan(center[center.length - 1].price);
  });
});

describe('semáforos', () => {
  it('nunca abre verde (ou amarelo) para os dois eixos ao mesmo tempo', () => {
    for (const it of layout.intersections) for (let t = 0; t < CYCLE; t += 0.25) {
      const ns = lightFor('ns', it.k, it.l, t), ew = lightFor('ew', it.k, it.l, t);
      expect(ns === 'red' || ew === 'red').toBe(true);
    }
  });
  it('cada eixo passa por verde, amarelo e vermelho no ciclo', () => {
    const seen = new Set<string>();
    for (let t = 0; t < CYCLE; t += 0.5) seen.add(lightFor('ns', 3, 4, t));
    expect([...seen].sort()).toEqual(['green', 'red', 'yellow']);
  });
});

describe('trânsito', () => {
  it('carro para antes da faixa de pedestres no vermelho', () => {
    // Procura um instante em que o cruzamento (3, 4) está vermelho por muito tempo para o eixo ns.
    let t0 = 0;
    while (!(lightFor('ns', 3, 4, t0) === 'red' && lightFor('ns', 3, 4, t0 + 15) === 'red')) t0 += 0.25;
    const stopZ = -HALF + 4 * (CITY.BLOCK + CITY.ROAD) - CITY.STOP_LINE;
    const car: Car = { axis: 'ns', k: 3, dir: 1, lane: 0, s: stopZ - 40, v: 10, vmax: 10, color: 0 };
    for (let t = t0; t < t0 + 15; t += 1 / 60) stepCars([car], 1 / 60, t);
    expect(car.v).toBeLessThan(0.2);
    expect(car.s + 2.2).toBeLessThanOrEqual(stopZ + 0.05);
    expect(car.s + 2.2).toBeGreaterThan(stopZ - 3);
  });
  it('carro não bate no da frente e para para o jogador na faixa', () => {
    const a: Car = { axis: 'ew', k: 2, dir: -1, lane: 1, s: 100, v: 0, vmax: 0, color: 0 };
    const b: Car = { axis: 'ew', k: 2, dir: -1, lane: 1, s: 140, v: 12, vmax: 12, color: 0 };
    for (let i = 0; i < 600; i++) stepCars([a, b], 1 / 60, 0);
    expect(b.s - a.s).toBeGreaterThan(4.4);
    const c: Car = { axis: 'ns', k: 1, dir: -1, lane: 0, s: 0, v: 10, vmax: 10, color: 0 };
    const w = carWorld(c);
    const person = { x: w.x, z: w.z - 20 };
    for (let i = 0; i < 300; i++) stepCars([c], 1 / 60, 0, [person]);
    expect(c.s - person.z).toBeGreaterThan(2);
  });
  it('carros andam na mão direita', () => {
    const cars = spawnCars(40, () => 0.5);
    for (const c of cars) {
      const w = carWorld(c);
      if (c.axis === 'ns' && c.dir === 1) expect(w.x).toBeLessThan(-HALF + c.k * (CITY.BLOCK + CITY.ROAD));
      if (c.axis === 'ew' && c.dir === 1) expect(w.z).toBeGreaterThan(-HALF + c.k * (CITY.BLOCK + CITY.ROAD));
    }
  });
});
