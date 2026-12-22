import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { AU, C } from '../src/core/constants.js';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { FlightModel, NEUTRAL_INPUT } from '../src/travel/FlightModel.js';
import { Navigation } from '../src/travel/Navigation.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { WORMHOLES } from '../src/data/wormholes.js';
import { DEFAULT_SITE } from '../src/data/launchSites.js';
import { add, addScaled, length, normalize, quatLookAlong, scale, sub } from '../src/core/vec3.js';
import { formatSpeed } from '../src/ui/format.js';

const system = new CelestialSystem(Date.UTC(2026, 11, 22, 13));
const aim = (f, d) => { f.orientation = quatLookAlong(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]); };
function space(id, offset) {
  const bus = new EventBus(), f = new FlightModel(system, bus), nav = new Navigation(system, bus), log = [];
  bus.on('flight:warp-changed', (e) => log.push(e.reason)); bus.on('flight:wormhole', (e) => log.push(e));
  f.frameId = id; f.offset = UniversalPosition.fromMeters(offset); f.velocity = [0, 0, 0];
  return { f, nav, log };
}

test('dobra: recusa no chão, baixo demais e com astro à frente', () => {
  const { f } = space('earth', [7e6, 0, 0]);
  f.placeOnPad(DEFAULT_SITE, 4, 0); assert.equal(f.setWarp(true, 0), 'pouso');
  f.landed = null; f.offset = UniversalPosition.fromMeters([6.44e6, 0, 0]); aim(f, [1, 0, 0]); assert.equal(f.setWarp(true, 0), 'altitude');
  f.offset = UniversalPosition.fromMeters([8e6, 0, 0]); aim(f, [-1, 0, 0]); assert.equal(f.setWarp(true, 0), 'obstaculo');
  aim(f, [1, 0, 0]); assert.equal(f.setWarp(true, 0), null); assert.ok(f.warp);
});
test('dobra: vai da Terra a Júpiter, chega a 5c, não passa disso e para antes do planeta', () => {
  const { f, nav, log } = space('earth', [2e7, 0, 0]); nav.setTarget('jupiter');
  let up = normalize(sub(f.offset.toMeters(), [0, 0, 0])); aim(f, up); assert.equal(f.setWarp(true, 0), null);
  let t = 0, peak = 0;
  for (; t < 1800 && f.warp; t += 1 / 30) {
    if (length(f.offset.toMeters()) > 2e8 || f.frameId !== 'earth') aim(f, nav.solution(f, t).direction);
    f.step(t, 1 / 30); if (f.warp) peak = Math.max(peak, f.warp.speed);
    assert.ok(length(f.velocity) < C, 'a velocidade própria segue abaixo de c');
  }
  assert.equal(log.at(-1), 'chegada'); assert.ok(Math.abs(peak / C - 5) < 1e-9);
  const R = system.body('jupiter').radius, d = length(f.offsetFrom('jupiter', t));
  assert.equal(f.frameId, 'jupiter'); assert.ok(d > 2.4 * R && d < 2.7 * R, `${d / R} raios`);
  // Tempo coerente com a distância real a 5c.
  const dist = system.state('jupiter', 0).position.distanceTo(system.state('earth', 0).position);
  assert.ok(t > dist / (5 * C) && t < dist / (5 * C) + 90, `${t} s para ${dist / AU} UA`);
  assert.ok(f.localSpeed(t) < 10, 'chega parada em relação ao planeta');
});
test('dobra: freio e novo toque desligam; o motor comum continua limitado a c', () => {
  const { f, log } = space('sun', [3e12, 0, 1e12]); aim(f, [0, 0, 1]); f.setWarp(true, 0);
  for (let t = 0; t < 8; t += 1 / 60) f.step(t, 1 / 60);
  assert.ok(f.warp.speed > 4.99 * C);
  f.step(8, 1 / 60, { ...NEUTRAL_INPUT, brake: true }); assert.equal(f.warp, null); assert.equal(log.at(-1), 'desligada');
  assert.equal(length(f.warpVelocity()), 0); assert.equal(formatSpeed(5 * C), '5,00 c'); assert.match(formatSpeed(C * (1 - 1e-5)), /^0,99999/);
});
test('buracos de minhoca: pares coerentes, fora dos astros e marcados como ficção', () => {
  for (const w of WORMHOLES) {
    const twin = system.place(w.twin); assert.equal(twin.twin, w.id); assert.equal(w.category, 'ficticio');
    const p = system.wormholePosition(w.id, 0);
    for (const b of system.bodies) assert.ok(p.distanceTo(system.state(b.id, 0).position) > b.radius * 20);
    assert.ok(length(w.offset) < system.soi[w.anchor]);
  }
});
test('travessia nos dois sentidos: sai pela gêmea, no mesmo rumo e velocidade; errar a boca não atravessa', () => {
  for (const w of WORMHOLES) {
    const dir = normalize([0.3, 0.8, -0.5]), { f, nav, log } = space(w.anchor, addScaled(w.offset, dir, -w.radius * 12)); nav.setTarget(w.id);
    aim(f, dir); f.setRegime(2); f.throttle = 1;
    let t = 0; for (; t < 120 && !log.length; t += 1 / 60) { f.step(t, 1 / 60); }
    assert.deepEqual(log[0], { from: w.id, to: w.twin, duration: 15, system: null });
    // 15 s dentro do túnel: parada junto da saída, sem responder aos comandos.
    const held = f.offset.toMeters(); let inside = 0;
    for (; f.transit; t += 1 / 60, inside += 1 / 60) { f.step(t, 1 / 60, { ...NEUTRAL_INPUT, yaw: 1 }); assert.deepEqual(f.offset.toMeters(), held); }
    assert.ok(Math.abs(inside - 15) < 0.05, `${inside} s`);
    const twin = system.place(w.twin), rel = sub(f.offset.toMeters(), twin.offset);
    assert.equal(f.frameId, twin.anchor); assert.ok(length(rel) > w.radius && length(rel) < w.radius * 1.1);
    assert.ok(length(sub(normalize(f.velocity), dir)) < 1e-3);
    for (let i = 0; i < 300; i++, t += 1 / 60) f.step(t, 1 / 60);
    assert.equal(log.length, 1, 'não volta sozinha'); assert.ok(length(sub(f.offset.toMeters(), twin.offset)) > w.radius * 1.5);
  }
  const w = WORMHOLES[0], { f, log } = space('earth', add(w.offset, [0, 2 * w.radius, -12 * w.radius])); aim(f, [0, 0, 1]); f.setRegime(2); f.throttle = 1;
  for (let t = 0; t < 60; t += 1 / 60) f.step(t, 1 / 60);
  assert.equal(log.length, 0);
});
test('dobra até a boca: para antes dela, com o destino à frente', () => {
  const w = WORMHOLES[0], { f, nav, log } = space('earth', scale(normalize(w.offset), 3e7)); nav.setTarget(w.id);
  aim(f, nav.solution(f, 0).direction); assert.equal(f.setWarp(true, 0), null);
  let t = 0; for (; t < 120 && f.warp; t += 1 / 60) f.step(t, 1 / 60);
  assert.equal(log.at(-1), 'chegada'); const s = nav.solution(f, t); assert.ok(s.surfaceDistance > 5 * w.radius && s.surfaceDistance < 12 * w.radius);
});
