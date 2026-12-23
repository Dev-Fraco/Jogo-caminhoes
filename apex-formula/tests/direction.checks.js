import { describe, expect, it } from 'vitest';
import { DRS, FLAGS, PENALTIES } from '../src/config/rules.js';
import { EventBus } from '../src/core/EventBus.js';
import { DrsControl } from '../src/race/DrsControl.js';
import { RaceControl } from '../src/race/RaceControl.js';
import { chooseCompound, fuelFor, lapsLeft } from '../src/race/strategy.js';
import { DRY } from '../src/weather/Weather.js';
import { readTrack } from './support/readTrack.js';

const track = readTrack();
const DT = 1 / 30;
const fake = (over) => ({
  s: 1000, pit: null, laps: 2, lateral: 0, speed: 60, progress: 9000, drift: 0, out: false, finished: false, player: false, driver: { name: 'Rival' },
  vehicle: { controls: { throttle: 1, brake: 0 }, wake: 0, mass: 800, fuel: 20, damage: { wrecked: false, failed: false } }, here: null, ...over,
});
const at = (s, lateral = 0) => ({ s, lateral, here: { s, lateral, inside: true } });

function stage(cars, { weather = DRY, phase = 'race', laps = 5 } = {}) {
  const bus = new EventBus();
  const log = { flags: [], penalties: [], notices: [] };
  bus.on('race:flag', (e) => log.flags.push(e.flag));
  bus.on('race:penalty', (e) => log.penalties.push(e));
  bus.on('race:notice', (e) => log.notices.push(e.text));
  const control = new RaceControl({ track, bus, weather, random: () => 0.5 });
  const weekend = { phase, clock: 100, format: { laps }, retire: (e, reason) => Object.assign(e, { out: true, retired: true, retirement: reason }) };
  const run = (seconds, each) => { for (let t = 0; t < seconds; t += DT) { each?.(t); weekend.clock += DT; control.step(DT, cars, weekend); } };
  return { bus, control, weekend, log, run };
}

describe('DRS', () => {
  const zone = DRS.zones.interlagos[0];
  const pass = (rival, { race = true, enabled = true } = {}) => {
    const drs = new DrsControl(track);
    const me = fake({ s: zone.detect - 20 });
    const cars = [me, rival].filter(Boolean);
    const step = (ds) => { for (const c of cars) c.s = track.wrap(c.s + ds); drs.step(cars, { race, enabled }); };
    drs.step(cars, { race, enabled });
    while (me.s < zone.from + 50) step(5);
    const open = me.vehicle.drsOpen;
    me.vehicle.controls.brake = 0.5;
    step(5);
    const braking = me.vehicle.drsOpen;
    me.vehicle.controls.brake = 0;
    while (me.s < zone.to + 10) step(5);
    return [open, braking, me.vehicle.drsOpen];
  };

  it('na corrida abre só a menos de 1 s, fecha ao frear e no fim da zona', () => {
    expect(pass(fake({ s: zone.detect + 20 }))).toEqual([true, false, false]);
    expect(pass(fake({ s: zone.detect + 120 }))[0]).toBe(false);
    expect(pass(null)[0]).toBe(false);
  });

  it('livre em treino e proibido na chuva', () => {
    expect(pass(null, { race: false })[0]).toBe(true);
    expect(pass(null, { race: false, enabled: false })[0]).toBe(false);
  });
});

describe('direção de prova', () => {
  it('limites de pista: três avisos e depois punição; em treino, volta anulada', () => {
    const me = fake({ player: true });
    const { run, log } = stage([me]);
    for (let i = 0; i < 4; i += 1) {
      Object.assign(me, at(1000, 14));
      run(0.6);
      Object.assign(me, at(1000, 0));
      run(2);
    }
    expect(me.control.warnings).toBe(4);
    expect(me.penalty).toBe(PENALTIES.limits);
    expect(log.notices.filter((t) => t.includes('aviso'))).toHaveLength(3);
    const quali = fake({ player: true, ...at(1000, 14) });
    stage([quali], { phase: 'qualifying' }).run(0.6);
    expect(quali.lapVoid).toBe(true);
    expect(quali.penalty ?? 0).toBe(0);
  });

  it('carro parado levanta amarela atrás dele, e passar nela é punido', () => {
    const stopped = fake({ s: 1100, speed: 0, progress: 9100 });
    const slow = fake({ s: 1040, speed: 40, progress: 9040 });
    const me = fake({ player: true, ...at(1000), progress: 9000 });
    const { run, log } = stage([stopped, slow, me]);
    run(2);
    expect(log.flags.at(-1)).toBe('yellow');
    run(1, () => { me.progress += 2; });
    expect(me.penalty).toBe(PENALTIES.yellow);
  });

  it('retardatário vê azul e é punido se insistir', () => {
    const me = fake({ player: true, ...at(1000), progress: 5000 });
    const { run, log } = stage([me, fake({ s: 960, progress: 5000 + track.length - 40 })]);
    run(1);
    expect(log.flags.at(-1)).toBe('blue');
    run(FLAGS.blueLimit);
    expect(me.penalty).toBe(PENALTIES.blue);
  });

  it('quebra de adversário neutraliza a corrida e depois volta a verde', () => {
    const me = fake({ player: true, ...at(1000), ai: { speedAt: () => 80 }, speed: 40 });
    const broken = fake({ s: 2500, speed: 5, progress: 10000, breaksAt: 0.1 });
    const { run, log, control } = stage([me, broken]);
    broken.vehicle.damage = { get wrecked() { return this.failed; }, failed: false };
    run(5);
    expect(broken.retirement).toBe('motor quebrado');
    expect(control.vsc).toBeGreaterThan(0);
    expect(log.flags.at(-1)).toBe('vsc');
    run(FLAGS.vsc[0] + FLAGS.vsc[1]);
    expect(log.flags.at(-1)).toBe('green');
    expect(me.penalty ?? 0).toBe(0);
  });

  it('correr no safety car virtual é punido', () => {
    const me = fake({ player: true, ...at(1000), ai: { speedAt: () => 80 }, speed: 80 });
    const { run, control } = stage([me]);
    run(0.1);
    control.neutralize();
    run(FLAGS.vscTolerance + 1);
    expect(me.penalty).toBe(PENALTIES.vsc);
  });

  it('quem bate atrás é culpado; regras desligadas não punem ninguém', () => {
    const crash = (enabled) => {
      const [a, b] = [fake({ s: 990 }), fake({ s: 996 })];
      const { run, bus, control } = stage([a, b]);
      control.enabled = enabled;
      run(0.1);
      bus.emit('physics:impact', { a: { car: a.vehicle }, b: { car: b.vehicle }, force: 800 * 120 * 4 });
      run(1);
      return [a.penalty ?? 0, b.penalty ?? 0];
    };
    expect(crash(true)).toEqual([PENALTIES.contact.minorTime, 0]);
    expect(crash(false)).toEqual([0, 0]);
  });
});

describe('estratégia', () => {
  it('escolhe pneu e combustível que dão para a prova', () => {
    const pick = (o) => chooseCompound({ laps: 3, wear: 1, weather: DRY, random: () => 0, ...o });
    expect(pick({})).toBe('soft');
    expect(pick({ laps: 30 })).toBe('hard');
    expect(pick({ weather: { wet: true, line: 0.3, rain: 3 } })).toBe('intermediate');
    expect(pick({ weather: { wet: true, line: 2, rain: 16 } })).toBe('wet');
    expect(lapsLeft(fuelFor(10))).toBeGreaterThan(10.3);
  });
});
