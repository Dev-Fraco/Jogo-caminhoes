import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { FlightModel, NEUTRAL_INPUT } from '../src/travel/FlightModel.js';
import { LaunchSequence } from '../src/travel/LaunchSequence.js';
import { DEFAULT_SITE } from '../src/data/launchSites.js';
import { mixFor } from '../src/audio/mix.js';
import { dot } from '../src/core/vec3.js';

const system = new CelestialSystem(Date.UTC(2026, 11, 22, 13));
function setup() {
  const bus = new EventBus(), f = new FlightModel(system, bus), seq = new LaunchSequence(bus, DEFAULT_SITE), log = { voice: [], phase: [] };
  bus.on('audio:voice', (e) => log.voice.push([e.clip, seq.T])); bus.on('launch:phase', (e) => log.phase.push(e.phase));
  f.placeOnPad(DEFAULT_SITE, 4.2, 0);
  let t = 0;
  const run = (seconds, player = NEUTRAL_INPUT, each) => { for (let i = 0; i < seconds * 60; i++) { f.step(t, 1 / 60, seq.update(1 / 60, f, t, player)); t += 1 / 60; each?.(t); } return t; };
  return { bus, f, seq, log, run };
}

test('contagem: dez a um, um por segundo, e a nave só se move depois do zero', () => {
  const { f, seq, log, run } = setup();
  assert.ok(seq.start(f)); assert.ok(!seq.start(f), 'não reinicia no meio');
  run(16);
  assert.ok(f.landed, 'parada até o zero');
  const n = log.voice.filter(([c]) => /^n\d+$/.test(c));
  assert.deepEqual(n.map(([c]) => c), Array.from({ length: 10 }, (_, i) => `n${10 - i}`));
  for (let i = 1; i < 10; i++) assert.ok(Math.abs(n[i][1] - n[i - 1][1] - 1) < 0.03);
  run(2); assert.equal(f.landed, null);
});
test('subida: contínua, nunca volta ao chão, nariz sobe e entrega os comandos a 9 km', () => {
  const { f, seq, log, run } = setup();
  seq.start(f);
  let last = -Infinity, peak = 0, shots = new Set();
  const t = run(95, NEUTRAL_INPUT, (now) => {
    const h = f.altitude(now); assert.ok(h >= last - 0.05, `desceu em T${seq.T.toFixed(1)}`); last = h;
    peak = Math.max(peak, f.properAcceleration); shots.add(seq.shot()?.index ?? 'cabine');
  });
  assert.deepEqual(log.phase, ['contagem', 'subida', 'concluida']);
  assert.equal(log.voice.at(-1)[0], 'comandos');
  assert.ok(f.altitude(t) > 9000 && seq.T < 75, `${f.altitude(t)} m, T+${seq.T}`);
  const { up } = system.localTriad('earth', f.offset.toMeters(), t);
  assert.ok(dot(f.forward(), up) > 0.9);
  assert.ok(peak < 61); assert.ok(shots.has('cabine') && shots.size >= 4);
});
test('o jogador assume a qualquer momento e a contagem pode ser interrompida', () => {
  const a = setup(); a.seq.start(a.f); a.run(5); a.seq.abort(a.f);
  assert.equal(a.log.phase.at(-1), 'interrompida'); a.run(20); assert.ok(a.f.landed); assert.ok(a.seq.start(a.f));
  const b = setup(); b.seq.start(b.f); b.run(30); assert.ok(b.seq.active);
  b.run(0.1, { ...NEUTRAL_INPUT, yaw: 1 }); assert.ok(!b.seq.active); assert.equal(b.f.alignDirection, null);
});
test('som: o vácuo é silencioso por fora; por dentro os motores chegam pela estrutura', () => {
  const s = { interior: false, power: 1, lift: 0, density: 0, pressure: 0, airSpeed: 0, distance: 30 };
  const out = mixFor(s);
  for (const k of ['rumble', 'roar', 'tone', 'wind', 'cabin']) assert.equal(out[k], 0, k);
  const inside = mixFor({ ...s, interior: true });
  assert.ok(inside.rumble > 0.3); assert.equal(inside.wind, 0); assert.equal(inside.roar, 0);
  assert.ok(mixFor({ ...s, density: 1.2 }).rumble > 0.5);
  assert.ok(mixFor({ ...s, interior: true, density: 1.2, pressure: 3e4, airSpeed: 300 }).wind > 0.3);
});
