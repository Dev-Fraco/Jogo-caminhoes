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
    return new Entrant({ team, driver, vehicle, player: i === player, ai: { reset() {}, lateral: () => 0, speedAt: () => pace(i), estimate: () => 75 + i * 0.1 } });
  });
  const weekend = new RaceWeekend({ track, bus, random: seededRandom(4), place: (e, s) => { e.vehicle.s = track.wrap(s); }, park: (e) => { e.parked = true; } });
  const run = (seconds, until = () => false, move = (e) => ['race', 'over'].includes(weekend.phase)) => {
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
  const format = { laps: 2, difficulty: 'elite', qualifying: 'none', start: 'middle' };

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
  const format = { laps: 1, difficulty: 'elite', qualifying: 'short', start: 'middle' };
  const skipAll = (r) => { for (let i = 0; i < 60 && r.weekend.phase === 'qualifying'; i += 1) r.weekend.skipTime(60); };

  it('começa com os 22 nos boxes, cada um na sua garagem', () => {
    const r = paperRace();
    r.weekend.begin(r.entrants, format);
    expect(r.weekend.inBox).toBe(true);
    expect(r.entrants.every((e) => e.parked && e.run.stage === 'box' && e.pit !== null)).toBe(true);
    expect(new Set(r.entrants.map((e) => e.garage)).size).toBe(22);
    // Rival parado não gasta cálculo de física.
    expect(r.entrants.filter((e) => e.vehicle.active)).toEqual([r.player]);
  });

  it('pular um minuto adianta a sessão e quem fecha volta recebe o tempo previsto dele', () => {
    const r = paperRace({ player: -1 });
    r.weekend.begin(r.entrants, format);
    expect(r.weekend.skipTime(60)).toBe(60);
    expect(r.weekend.remaining).toBe(300);
    expect(r.entrants.some((e) => e.run.stage === 'out')).toBe(true);
    for (let i = 0; i < 3; i += 1) r.weekend.skipTime(60);
    const timed = r.entrants.filter((e) => e.quickLap !== null);
    expect(timed.length).toBeGreaterThan(5);
    for (const e of timed) expect(Math.abs(e.quickLap / e.ai.estimate() - 1)).toBeLessThan(0.04);
  });

  it('na pista não dá para pular o tempo', () => {
    const r = paperRace();
    r.weekend.begin(r.entrants, format);
    r.weekend.leaveBox();
    expect(r.weekend.inBox).toBe(false);
    expect(r.weekend.skipTime(60)).toBe(0);
  });

  it('Q1 elimina seis, Q2 mais seis, e o Q3 decide os dez primeiros do grid', () => {
    const r = paperRace({ player: -1 });
    r.weekend.begin(r.entrants, format);
    skipAll(r);
    const { grid } = r.weekend;
    expect(new Set(grid).size).toBe(22);
    const best = (list, q) => list.map((e) => e.quali[q]);
    const sorted = (list) => [...list].sort((a, b) => a - b);
    for (const [from, to, q] of [[0, 10, 'q3'], [10, 16, 'q2'], [16, 22, 'q1']]) {
      const part = best(grid.slice(from, to), q);
      expect(part.every((x) => x > 60)).toBe(true);
      expect(part).toEqual(sorted(part));
    }
    expect(Object.keys(grid[21].quali)).toEqual(['q1']);
    expect(Object.keys(grid[12].quali)).toEqual(['q1', 'q2']);
  });

  it('jogador sem volta marcada larga em último, sem tempo inventado, e vê o grid antes das luzes', () => {
    const r = paperRace({ player: 0 });
    r.weekend.begin(r.entrants, format);
    r.weekend.finishQualifying();
    expect(r.weekend.phase).toBe('grid');
    expect(r.weekend.grid.at(-1)).toBe(r.player);
    expect(r.player.quali.q1).toBe(null);
    r.run(20);
    expect(r.weekend.phase).toBe('grid');
    r.weekend.toLights();
    r.run(20, () => r.weekend.phase === 'lights');
    expect(r.weekend.phase).toBe('lights');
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
  expect([s.raceLaps, s.raceOpponents, s.raceSeat, s.qualifying]).toEqual([3, 21, 'solara:1', 'short']);
});

it('doze carros com a física completa largam, fazem o S do Senna sem acidente e continuam correndo', async () => {
  const r = await fullField({ format: { difficulty: 'professional', laps: 1 }, cars: 12 });
  let contacts = 0;
  r.bus.on('physics:impact', ({ a, b }) => { if (a?.car && b?.car) contacts += 1; });
  r.weekend.begin(r.entrants, { laps: 1, difficulty: 'professional', qualifying: 'none', start: 'last' });
  while (r.time < 45) r.step();
  expect(r.weekend.phase).toBe('race');
  for (const e of r.entrants) {
    expect(e.out).toBe(false);
    expect(e.progress).toBeGreaterThan(900);
    expect(e.speed).toBeGreaterThan(8);
  }
  expect(contacts).toBeLessThan(60); // passos com contato, não batidas: no máximo meio segundo de raspão somado
}, 60000);

it('sai da garagem pela faixa sem passar de 80 km/h, aquece e abre a volta rápida', async () => {
  const r = await fullField({ format: { difficulty: 'elite', laps: 3 }, cars: 1 });
  r.weekend.begin(r.entrants, { laps: 3, difficulty: 'elite', qualifying: 'short', start: 'last' });
  const [e] = r.entrants;
  let fastest = 0;
  while (r.time < 160 && e.quickLap === null) {
    r.step();
    if (e.run?.pit.mode && e.pit > r.track.pit.limitFrom && e.pit < r.track.pit.limitTo) fastest = Math.max(fastest, e.speed);
    if (r.time > 120 && e.run.stage === 'box') break;
  }
  expect(fastest).toBeGreaterThan(18);
  expect(fastest * 3.6).toBeLessThan(82);
}, 60000);

it('piloto mais rápido passa o mais lento sem bater', async () => {
  const r = await fullField({ format: { difficulty: 'professional', laps: 9 }, cars: 2, damage: 'off' });
  r.weekend.begin(r.entrants, { laps: 9, difficulty: 'professional', qualifying: 'none', start: 'last' });
  const [slow, fast] = r.weekend.grid;
  const { grip } = fast.ai;
  for (const e of [slow, fast]) {
    Object.assign(e.vehicle, { power: 0.99, downforce: 0.99 });
    Object.assign(e.ai, { skill: 0.9, lapses: 0 });
    e.vehicle.service({ compound: 'medium', fuel: 20, charge: 1 });
  }
  fast.ai.setPace(grip);
  slow.ai.setPace(grip * 0.93);
  let worst = 0;
  r.bus.on('physics:impact', ({ a, b, force = 0 }) => { if (a?.car && b?.car) worst = Math.max(worst, force || 1); });
  while (r.time < 170 && !(fast.progress > slow.progress + 30)) r.step();
  expect(fast.progress).toBeGreaterThan(slow.progress);
  expect(worst).toBe(0);
}, 60000);
