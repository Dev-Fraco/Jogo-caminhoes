import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETUP, sanitizeSetup } from '../src/config/car.js';
import { SETUP_GROUPS, SETUP_PRESETS, setupChanges } from '../src/config/setupGuide.js';
import { sanitizeSettings } from '../src/config/settings.js';
import { BRAKES, COOLING, ENERGY } from '../src/config/powertrain.js';
import { BrakeState, Cooling } from '../src/vehicle/systems/Cooling.js';
import { Damage } from '../src/vehicle/systems/Damage.js';
import { EnergyStore } from '../src/vehicle/systems/EnergyStore.js';
import { TyreState } from '../src/vehicle/systems/TyreState.js';
import { DRY, Weather } from '../src/weather/Weather.js';
import { flatRun } from './support/flatRun.js';
import { seededRandom } from '../src/render/textures.js';

const runs = [];
afterEach(() => { for (const r of runs.splice(0)) r.dispose(); });
const start = async (options) => { const r = await flatRun(options); runs.push(r); r.for(0.5); return r; };
const wetSky = (mm) => ({ ...DRY, water: mm, line: mm, rain: 5, wet: true, waterAt: () => mm });

describe('pneus', () => {
  const roll = (tyre, seconds, power, { water = 0, rate = 1 } = {}) => {
    for (let i = 0; i < seconds * 60; i += 1) tyre.update(1 / 60, power, 4000, 55, water, 22, 34, 300, rate);
    return tyre;
  };

  it('trabalho esquenta, água esfria e a pressão acompanha a temperatura', () => {
    const [idle, busy, wet] = [roll(new TyreState(true), 60, 0), roll(new TyreState(true), 60, 25e3), roll(new TyreState(true), 60, 25e3, { water: 1 })];
    expect(busy.temperature).toBeGreaterThan(idle.temperature + 15);
    expect(wet.temperature).toBeLessThan(busy.temperature - 10);
    expect(busy.pressure).toBeGreaterThan(idle.pressure);
  });

  it('fora da janela, com pressão errada ou gasto, segura menos', () => {
    const tyre = new TyreState(true);
    tyre.fit('medium', 1.62);
    const best = tyre.grip(0, 50, 'asphalt');
    tyre.setPressure(2.1);
    expect(tyre.grip(0, 50, 'asphalt')).toBeLessThan(best * 0.93);
    tyre.setPressure(1.62);
    tyre.surface = tyre.core = 25;
    tyre.setPressure(1.62);
    expect(tyre.grip(0, 50, 'asphalt')).toBeLessThan(best * 0.8);
    const old = new TyreState(true);
    old.fit('medium', 1.62);
    old.wear = 0.95;
    old.setPressure(1.62);
    expect(old.grip(0, 50, 'asphalt')).toBeLessThan(best * 0.82);
  });

  it('o macio gasta mais que o duro, e o desgaste pode ser desligado', () => {
    const wear = (id, rate = 1) => { const t = new TyreState(false); t.fit(id, 1.45); return roll(t, 60, 20e3, { rate }).wear; };
    expect(wear('soft')).toBeGreaterThan(wear('hard') * 1.8);
    expect(wear('soft', 0)).toBe(0);
  });

  it('cada pneu tem a sua faixa: liso no seco, intermediário no úmido, de chuva no encharcado', () => {
    const grip = (id, water, speed = 60) => { const t = new TyreState(true); t.fit(id, 1.62); return t.grip(water, speed, 'asphalt'); };
    const winner = (water) => ['medium', 'intermediate', 'wet'].sort((a, b) => grip(b, water) - grip(a, water))[0];
    expect([winner(0), winner(0.3), winner(2.2)]).toEqual(['medium', 'intermediate', 'wet']);
    expect(grip('medium', 1, 85)).toBeLessThan(grip('medium', 1, 40) * 0.75); // aquaplanagem
    expect(new TyreState(true).grip(1, 40, 'kerb')).toBeLessThan(new TyreState(true).grip(1, 40, 'asphalt'));
  });

  it('pneu furado perde aderência e puxa o carro', async () => {
    const drift = async (flat) => {
      const run = await start();
      run.rolling(120, 4);
      if (flat) run.car.tyres[0].puncture();
      run.for(2.5, () => { run.car.controls.throttle = 0.2; });
      return Math.abs(run.car.body.translation().x);
    };
    const [good, bad] = [await drift(false), await drift(true)];
    expect(bad).toBeGreaterThan(good + 0.5);
  });
});

describe('energia, combustível e temperatura', () => {
  it('entrega em aceleração, recupera na freada e respeita os limites', () => {
    const e = new EnergyStore();
    e.reset(0.5);
    e.mode = 2;
    expect(e.update(0.01, 1, 0, 1100, 50, 1) * 1100).toBeCloseTo(ENERGY.deploy, -3);
    const before = e.charge;
    e.update(1, 0, 1e6, 1100, 50, 1);
    expect(e.charge - before).toBeLessThanOrEqual(ENERGY.harvest);
    expect(e.charge).toBeGreaterThan(before);
    for (let i = 0; i < 100; i += 1) e.update(1, 1, 0, 1100, 50, 1);
    expect(e.charge).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 400; i += 1) e.update(1, 0, 1e6, 1100, 50, 1);
    expect(e.charge).toBe(ENERGY.capacity);
  });

  it('atacar anda mais e gasta mais que recarregar', async () => {
    const go = async (mode) => {
      const run = await start();
      run.car.energy.mode = mode;
      run.rolling(180, 5).for(5, () => { run.car.controls.throttle = 1; });
      return [run.kmh, run.car.energy.level];
    };
    const [[fast, low], [slow, high]] = [await go(2), await go(0)];
    expect(fast).toBeGreaterThan(slow + 5);
    expect(low).toBeLessThan(high - 0.05);
  });

  it('tanque cheio pesa e acelera menos; vazio, o motor para', async () => {
    const go = async (fuel) => {
      const run = await start();
      run.car.service({ fuel, charge: 0 });
      run.car.useFuel = true;
      run.rolling(120, 4).for(4, () => { run.car.controls.throttle = 1; });
      return run;
    };
    const [light, heavy, empty] = [await go(5), await go(100), await go(0.001)];
    expect(heavy.car.mass).toBeGreaterThan(light.car.mass + 90);
    expect(light.kmh).toBeGreaterThan(heavy.kmh + 5);
    expect(light.car.fuel).toBeLessThan(5);
    expect(empty.kmh).toBeLessThan(125);
  });

  it('motor sem ar esquenta e perde força; radiador aberto esfria e arrasta', () => {
    const heat = (flow) => { const c = new Cooling(); for (let i = 0; i < 1200; i += 1) c.update(0.25, { engine: 600e3, gearbox: 500e3, battery: 60e3 }, 55, 25, flow); return c; };
    const [closed, open] = [heat(0.35), heat(1.2)];
    expect(closed.engine).toBeGreaterThan(COOLING.engine.limit);
    expect(closed.factor('engine')).toBeLessThan(1);
    expect(open.engine).toBeLessThan(closed.engine - 15);
  });

  it('freio frio e freio fervendo param menos', () => {
    const at = (t) => { const b = new BrakeState(); b.temperature = t; b.update(1e-6, 0, 0, 22, 0, 1); return b.friction; };
    expect(at(500)).toBeGreaterThan(at(60));
    expect(at(500)).toBeGreaterThan(at(BRAKES.hot + 250));
  });
});

describe('danos', () => {
  it('toque leve não quebra; pancada quebra a peça atingida; desligado não quebra nada', () => {
    const d = new Damage(() => 1);
    expect(d.hit(3, 0.5)).toBeNull();
    d.hit(3, 5);
    expect(d.frontWing).toBeGreaterThan(0.6);
    expect(d.rearWing + d.floor).toBe(0);
    d.level = 'off';
    d.repair();
    expect(d.hit(3, 50)).toBeNull();
    d.level = 'light';
    for (let i = 0; i < 9; i += 1) d.hit(5, 20);
    expect(d.wrecked).toBe(false);
    expect(d.worst).toBeLessThanOrEqual(0.5);
  });

  it('asa dianteira quebrada tira pressão e muda o equilíbrio', async () => {
    const look = async (damage) => {
      const run = await start();
      run.car.damage.frontWing = damage;
      run.rolling(220, 6).for(0.6, () => { run.car.controls.throttle = 0.6; });
      return run.car.aero;
    };
    const [good, bad] = [await look(0), await look(1)];
    expect(bad.downforce).toBeLessThan(good.downforce * 0.85);
    expect(bad.frontShare).toBeLessThan(good.frontShare - 0.08);
  });
});

describe('clima', () => {
  it('chove, acumula água e depois o trilho seca antes do resto', () => {
    const w = new Weather({ sky: 'heavy', random: seededRandom(1) });
    expect(w.wet).toBe(true);
    expect(w.water).toBeGreaterThan(1.5);
    w.phases = [{ sky: 'sun', until: Infinity }];
    let gap = 0;
    for (let i = 0; i < 1500; i += 1) { w.step(1); gap = Math.max(gap, w.water - w.line); }
    expect(gap).toBeGreaterThan(0.4);
    expect(w.water).toBe(0);
    expect(w.wet).toBe(false);
  });

  it('o tempo variável muda um passo por vez e avisa antes', () => {
    const w = new Weather({ sky: 'variable', random: seededRandom(4) });
    const order = ['sun', 'cloudy', 'light', 'heavy'];
    w.phases.slice(1).forEach((p, i) => expect(Math.abs(order.indexOf(p.sky) - order.indexOf(w.phases[i].sky))).toBe(1));
    const { sky, in: wait } = w.forecast;
    for (let i = 0; i <= wait + 1; i += 1) w.step(1);
    expect(w.sky).toBe(sky);
  });

  it('com pista molhada, a freada fica mais longa', async () => {
    const stop = async (weather) => {
      const run = await start({ weather });
      run.rolling(200, 6);
      const from = run.car.body.translation().z;
      run.until((r) => r.kmh < 20, 15, () => { run.car.controls.brake = 0.85; });
      return run.car.body.translation().z - from;
    };
    expect(await stop(wetSky(0.6))).toBeGreaterThan((await stop(DRY)) * 1.25);
  });
});

describe('garagem', () => {
  it('todo ajuste tem explicação e fica dentro dos limites', () => {
    for (const g of SETUP_GROUPS) for (const i of g.items) {
      expect(i.hint.length, i.key).toBeGreaterThan(20);
      expect(i.key in DEFAULT_SETUP, i.key).toBe(true);
      expect(typeof i.format(DEFAULT_SETUP[i.key])).toBe('string');
    }
    const offered = new Set(SETUP_GROUPS.flatMap((g) => g.items.map((i) => i.key)));
    expect(Object.keys(DEFAULT_SETUP).filter((k) => !offered.has(k) && k !== 'gears')).toEqual([]);
    for (const p of SETUP_PRESETS) expect(setupChanges(sanitizeSetup(p.setup)), p.name).toEqual(p.setup);
  });

  it('acertos guardados voltam iguais; lixo é descartado', () => {
    const { setups, setup } = sanitizeSettings({ setups: [{ name: ' Seco ', setup: { frontWing: 30 } }, { name: 5 }, null, { name: '', setup: {} }], setup: { rearWing: 9999, invadir: 1 } });
    expect(setups).toEqual([{ name: 'Seco', setup: { frontWing: 30 } }]);
    expect(setup.invadir).toBeUndefined();
    expect(sanitizeSetup(setup).rearWing).toBeLessThan(100);
  });

  it('mais asa dá mais pressão e menos velocidade', async () => {
    const run = async (wing) => {
      const r = await start({ setup: sanitizeSetup({ frontWing: wing, rearWing: wing }) });
      r.rolling(290, 8).for(12, () => { r.car.controls.throttle = 1; });
      return [r.kmh, r.car.aero.downforce / r.car.telemetry.forward ** 2];
    };
    const [low, high] = [await run(8), await run(45)];
    expect(low[0]).toBeGreaterThan(high[0] + 8);
    expect(high[1]).toBeGreaterThan(low[1] * 1.15);
  });

  it('DRS e vácuo aumentam a velocidade no fim da reta', async () => {
    const top = async (change) => {
      const r = await start();
      r.car.energy.enabled = false;
      r.rolling(290, 8).for(8, () => { r.car.controls.throttle = 1; change(r.car); });
      return r.kmh;
    };
    const plain = await top(() => {});
    expect(await top((c) => { c.drsOpen = true; })).toBeGreaterThan(plain + 5);
    expect(await top((c) => { c.wake = 0.7; })).toBeGreaterThan(plain + 4);
  });
});
