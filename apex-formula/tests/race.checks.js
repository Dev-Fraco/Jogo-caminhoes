import { describe, expect, it } from 'vitest';
import { RACE } from '../src/config/race.js';
import { defaultSettings } from '../src/config/settings.js';
import { TEAMS } from '../src/config/teams.js';
import { EventBus } from '../src/core/EventBus.js';
import { Entrant } from '../src/race/Entrant.js';
import { LapTimer } from '../src/race/LapTimer.js';
import { RaceWeekend } from '../src/race/RaceWeekend.js';
import { seededRandom } from '../src/render/textures.js';
import { fullField } from './support/fullField.js';
import { readTrack } from './support/readTrack.js';

const track = readTrack();
const DT = 1 / 20;

/** Regras sem física: cada carro anda pelo eixo da pista na velocidade que o teste mandar. */
function paperRace({ player = 5, pace = (i) => 60 - i * 0.4 } = {}) {
  const events = [];
  const bus = new EventBus();
  for (const type of ['race:phase', 'race:notice', 'race:finish', 'race:start']) bus.on(type, (e) => events.push([type, e]));
  const entrants = TEAMS.flatMap((team) => team.drivers.map((driver) => ({ team, driver }))).map(({ team, driver }, i) => {
    const vehicle = { s: 0, telemetry: { forward: 0 }, active: true, setActive(v) { this.active = v; }, body: { translation: () => { const f = track.point(vehicle.s, 0); return { x: f.px, y: 0, z: f.pz }; } } };
    return new Entrant({ team, driver, vehicle, player: i === player, ai: { reset() {}, lateral: () => 0, estimate: () => 75 + i * 0.1 } });
  });
  const weekend = new RaceWeekend({ track, bus, random: seededRandom(4), place: (e, s) => { e.vehicle.s = track.wrap(s); } });
  const run = (seconds, until = () => false, move = (e) => ['race', 'qualifying', 'over'].includes(weekend.phase)) => {
    for (let t = 0; t < seconds && !until(); t += DT) {
      entrants.forEach((e, i) => {
        if (e.out) return;
        e.vehicle.telemetry.forward = move(e) ? pace(i) : 0;
        e.vehicle.s = track.wrap(e.vehicle.s + e.vehicle.telemetry.forward * DT);
      });
      weekend.step(DT);
    }
  };
  return { weekend, entrants, events, run, player: entrants[player] };
}

describe('equipes', () => {
  it('são 11 com 22 pilotos de números, siglas e pinturas diferentes', () => {
    const drivers = TEAMS.flatMap((t) => t.drivers);
    expect([TEAMS.length, drivers.length]).toEqual([11, 22]);
    for (const key of ['number', 'code', 'name']) expect(new Set(drivers.map((d) => d[key])).size).toBe(22);
    expect(new Set(TEAMS.map((t) => t.livery.base)).size).toBe(11);
  });
});

describe('regras da corrida', () => {
  const format = { laps: 2, difficulty: 'elite', qualifying: false, start: 'middle' };

  it('larga no meio do grid, acende cinco luzes e só então vale', () => {
    const r = paperRace();
    r.weekend.begin(r.entrants, format);
    expect(r.player.gridSlot).toBe(11);
    expect(r.weekend.holds(r.player)).toBe(true);
    r.run(30, () => r.weekend.phase === 'lights');
    r.run(30, () => r.weekend.lights === 5);
    expect(r.weekend.phase).toBe('lights');
    r.run(5, () => r.weekend.phase === 'race');
    expect(r.weekend.phase).toBe('race');
  });

  it('andar antes de as luzes apagarem custa 5 s, uma vez só', () => {
    const r = paperRace();
    r.weekend.begin(r.entrants, format);
    r.run(30, () => r.weekend.phase === 'race', (e) => e.player && r.weekend.phase === 'lights' && r.weekend.lights === 2);
    expect(r.player.penalty).toBe(RACE.jumpStart);
    expect(r.events.filter(([type]) => type === 'race:notice')).toHaveLength(1);
  });

  it('termina com o número certo de voltas, pontos para dez e a ordem dos mais rápidos', () => {
    const r = paperRace();
    r.weekend.begin(r.entrants, format);
    r.run(400, () => r.weekend.phase === 'over');
    const { results } = r.weekend;
    expect(results).toHaveLength(22);
    expect(results[0].laps).toBe(2);
    expect(results.map((x) => x.points).filter(Boolean)).toEqual(RACE.points);
    expect(results.every((x) => !x.retired)).toBe(true);
    // Tempo conferido com distância ÷ velocidade.
    const first = results[0];
    const at = track.grid.poleAt - (first.grid - 1) * track.grid.spacing - 3.2;
    const speed = 60 - r.entrants.indexOf(first.entrant) * 0.4;
    expect(first.time).toBeCloseTo((2 * track.length - at) / speed, 0);
    for (let i = 1; i < 22; i += 1) if (results[i].time && results[i].laps === results[i - 1].laps) expect(results[i].time).toBeGreaterThanOrEqual(results[i - 1].time);
  });

  it('cortar caminho não conta como distância', () => {
    const r = paperRace();
    r.weekend.begin(r.entrants, format);
    r.run(40, () => r.weekend.phase === 'race' && r.weekend.clock > 5);
    const before = r.player.progress;
    r.player.vehicle.s = track.wrap(r.player.vehicle.s + 2000);
    r.run(DT * 2);
    expect(r.player.progress - before).toBeLessThan(10);
  });
});

describe('classificação', () => {
  const format = { laps: 1, difficulty: 'elite', qualifying: true, start: 'middle' };

  it('Q1 elimina seis, Q2 mais seis, e o Q3 decide os dez primeiros do grid', () => {
    const r = paperRace();
    r.weekend.begin(r.entrants, format);
    r.run(900, () => r.weekend.phase === 'grid');
    const grid = r.weekend.grid.map((e) => r.entrants.indexOf(e));
    // Todos andam em ritmo constante, então o grid tem de sair na ordem dos mais rápidos.
    expect(grid).toEqual(Array.from({ length: 22 }, (_, i) => i));
    expect(r.entrants[21].quali).toEqual({ q1: expect.any(Number) });
    expect(r.entrants[12].quali).toEqual({ q1: expect.any(Number), q2: expect.any(Number) });
    expect(r.entrants[0].quali.q3).toBeCloseTo(track.length / 60, 1);
  });

  it('jogador sem volta marcada larga em último, sem tempo inventado', () => {
    const r = paperRace({ player: 0 });
    r.weekend.begin(r.entrants, format);
    r.run(5, () => false, () => false);
    r.weekend.finishQualifying();
    expect(r.weekend.phase).toBe('grid');
    expect(r.weekend.grid.at(-1)).toBe(r.player);
    expect(r.player.quali.q1).toBe(null);
  });
});

it('partir de trás da linha não marca uma volta de poucos segundos', () => {
  const timer = new LapTimer(4000);
  let lap = null;
  for (let s = 3950; s < 4100; s += 1) lap ??= timer.step(0.02, s % 4000, 50);
  expect(lap).toBe(null);
});

it('as opções de corrida têm valores válidos', () => {
  const s = defaultSettings();
  expect([s.raceLaps, s.raceOpponents, s.raceSeat]).toEqual([3, 21, 'solara:1']);
});

it('doze carros com a física completa largam, fazem o S do Senna sem acidente e continuam correndo', async () => {
  const r = await fullField({ format: { difficulty: 'professional', laps: 1 }, cars: 12 });
  let contacts = 0;
  r.bus.on('physics:impact', ({ a, b }) => { if (a?.car && b?.car) contacts += 1; });
  r.weekend.begin(r.entrants, { laps: 1, difficulty: 'professional', qualifying: false, start: 'last' });
  while (r.time < 45) r.step();
  expect(r.weekend.phase).toBe('race');
  for (const e of r.entrants) {
    expect(e.out).toBe(false);
    expect(e.progress).toBeGreaterThan(900);
    expect(e.speed).toBeGreaterThan(8);
  }
  expect(contacts).toBeLessThan(60); // passos com contato, não batidas: no máximo meio segundo de raspão somado
}, 60000);
