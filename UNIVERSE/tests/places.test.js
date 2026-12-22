import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { EventBus } from '../src/core/EventBus.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { add, dot, length, normalize, quatLookAlong, scale, sub } from '../src/core/vec3.js';
import { DEPOT, STATION } from '../src/data/places.js';
import { FlightModel, NEUTRAL_INPUT } from '../src/travel/FlightModel.js';
import { Mission } from '../src/travel/Mission.js';
import { Navigation } from '../src/travel/Navigation.js';

const EPOCH = Date.UTC(2026, 11, 22, 12);
/** Nave perto da estação; p nos eixos dela (m). */
function near(p) {
  const system = new CelestialSystem(EPOCH), bus = new EventBus(), flight = new FlightModel(system, bus), f = system.stationFrame(0);
  flight.landed = null; flight.climbing = false; flight.frameId = 'earth';
  flight.offset = UniversalPosition.fromMeters(add(f.offset, add(add(scale(f.x, p[0]), scale(f.y, p[1])), scale(f.z, p[2]))));
  flight.velocity = f.velocity; flight.orientation = quatLookAlong(f.y, f.z);
  return { system, bus, flight };
}
const fly = (flight, from, seconds, input = NEUTRAL_INPUT, until = () => false) => { let t = from; while (t < from + seconds && !until()) { flight.step(t, 1 / 30, input); t += 1 / 30; } return t; };

test('a estação dá uma volta em cerca de 92 minutos, na altitude e inclinação reais', () => {
  const s = new CelestialSystem(EPOCH), f = s.stationFrame(0), period = (2 * Math.PI) / f.rate / 60;
  assert.ok(period > 92 && period < 93.5, String(period));
  assert.ok(Math.abs(length(f.velocity) - 7660) < 20);
  const v = (s.stationFrame(1).offset.map((c, i) => c - s.stationFrame(-1).offset[i]));
  assert.ok(length(sub(scale(v, 0.5), f.velocity)) < 0.01, 'a velocidade é a derivada da posição');
  const normal = normalize([f.offset[1] * f.velocity[2] - f.offset[2] * f.velocity[1], f.offset[2] * f.velocity[0] - f.offset[0] * f.velocity[2], f.offset[0] * f.velocity[1] - f.offset[1] * f.velocity[0]]);
  assert.ok(Math.abs(Math.acos(normal[2]) * 180 / Math.PI - 51.64) < 0.01);
});
test('perto da estação, a nave parada fica parada em relação a ela', () => {
  const { flight } = near([0, 0, 300]), before = flight.stationView(0).at, t = fly(flight, 0, 60), after = flight.stationView(t).at;
  assert.ok(length(sub(after, before)) < 25, `${before} → ${after}`);     // a estação gira 4° por minuto; a nave não
});
test('acopla sozinha vindo da frente, de lado e de trás, sem invadir a zona de proteção', () => {
  for (const from of [[5, -8, 400], [500, 100, 0], [3, 2, -600]]) {
    const { flight } = near(from); assert.equal(flight.dock(0), null);
    let t = 0, min = Infinity;
    while (t < 400 && !flight.docked) {
      flight.step(t, 1 / 30, NEUTRAL_INPUT); t += 1 / 30;
      const s = flight.stationView(t), corridor = s.gap[2] > -0.5 && s.lateral < 3 + 0.5 * Math.max(0, s.gap[2]); if (!corridor) min = Math.min(min, length(s.at));
    }
    assert.equal(flight.docked, 'iss', `vindo de ${from}`); assert.ok(min > STATION.keepOut - 1, `passou a ${min} m`);
    const s = flight.stationView(t); assert.ok(s.distance < 1e-3 && s.aim < 1e-6);
    t = fly(flight, t, 30); assert.ok(flight.stationView(t).distance < 1e-3, 'continua presa');
    assert.equal(flight.warpBlock(t), 'acoplada');
    assert.ok(flight.undock()); t = fly(flight, t, 60); assert.equal(flight.docking, null); assert.ok(flight.stationView(t).gap[2] > 80);
  }
});
test('acoplar à mão também vale, e o piloto pode tomar os comandos', () => {
  const { flight, system } = near([0, 0, 0]), f = system.stationFrame(0);
  flight.orientation = quatLookAlong(scale(f.z, -1), f.y);
  flight.offset = UniversalPosition.fromMeters(add(f.offset, scale(f.z, STATION.port[2] + 11.6 + 6)));
  fly(flight, 0, 60, { ...NEUTRAL_INPUT, throttleSet: 0.02 }, () => flight.docked); assert.equal(flight.docked, 'iss');
  const b = near([0, 0, 500]).flight; b.dock(0); fly(b, 0, 2); assert.equal(b.docking, 'auto'); fly(b, 2, 0.1, { ...NEUTRAL_INPUT, yaw: 1 }); assert.equal(b.docking, null);
  assert.equal(near([0, 0, 9000]).flight.dock(0), 'longe');
});
test('quem voa de encontro à estação é segurado do lado de fora', () => {
  const { flight, system } = near([400, 0, 0]), f = system.stationFrame(0); flight.orientation = quatLookAlong(scale(f.x, -1), f.y);
  let min = Infinity; for (let t = 0; t < 90; t += 1 / 30) { flight.step(t, 1 / 30, { ...NEUTRAL_INPUT, throttleSet: 1 }); min = Math.min(min, length(flight.stationView(t + 1 / 30).at)); }
  assert.ok(min > STATION.keepOut - 1.5 && min < 90, String(min));
});
test('o rumo até o depósito contorna Marte quando ele está do outro lado, e chega', () => {
  const system = new CelestialSystem(EPOCH), bus = new EventBus(), flight = new FlightModel(system, bus), nav = new Navigation(system, bus), s = system.spot(DEPOT, 0);
  flight.landed = null; flight.frameId = 'mars'; flight.offset = UniversalPosition.fromMeters(scale(s.up, -3.9e6)); flight.velocity = [0, 0, 0]; flight.setRegime(2);
  nav.setTarget('deposito'); assert.ok(nav.solution(flight, 0).around);
  let t = 0, last; for (; t < 400; t += 1 / 20) {
    last = nav.solution(flight, t); if (last.surfaceDistance < 60) break;
    flight.alignDirection = last.direction; flight.step(t, 1 / 20, { ...NEUTRAL_INPUT, throttleSet: 1 });
  }
  assert.ok(last.surfaceDistance < 60, `${last.surfaceDistance} m depois de ${t} s`); assert.ok(flight.localSpeed(t) < 80, `chegou a ${flight.localSpeed(t)} m/s`);
});
test('missão: tubos, robô, entrega, e a gravação volta igual', () => {
  const saved = new Map(), store = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) }, m = new Mission(new EventBus(), store);
  m.update(0.1, { at: [2000, 50, 0], speed: 0 }); assert.equal(m.action(), null);
  m.update(0.1, { at: [20, 200, 0], speed: 0 }); assert.match(m.action().why, /130 m/);
  m.update(0.1, { at: [20, 50, 0], speed: 40 }); assert.match(m.action().why, /Pare/);
  const here = { at: [55, 45, 0], speed: 0 };
  for (let i = 0; i < DEPOT.tubes.length; i++) { m.update(0.1, here); m.action().run(); assert.equal(m.action(), null, 'um drone por vez'); for (let k = 0; k < 170; k++) m.update(0.1, here); assert.equal(m.tubes.size, i + 1); }
  assert.equal(m.stage, 'robo'); assert.equal(m.deliver(), false);
  m.update(0.1, { at: [0, 45, 0], speed: 0 }); m.action().run(); m.update(1, { at: [900, 45, 0], speed: 0 }); assert.equal(m.op, null, 'longe demais: o cabo recolhe'); assert.equal(m.rover, false);
  m.update(0.1, { at: [0, 45, 0], speed: 0 }); m.action().run(); for (let k = 0; k < 400; k++) m.update(0.1, { at: [0, 45, 0], speed: 0 });
  assert.equal(m.stage, 'entregar'); assert.equal(new Mission(null, store).stage, 'entregar'); assert.ok(m.deliver()); assert.equal(new Mission(null, store).stage, 'concluida');
  m.restart(); assert.equal(new Mission(null, store).tubes.size, 0);
});
