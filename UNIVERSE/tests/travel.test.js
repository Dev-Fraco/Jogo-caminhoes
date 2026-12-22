import test from 'node:test';
import assert from 'node:assert/strict';
import { C, DAY } from '../src/core/constants.js';
import { EventBus } from '../src/core/EventBus.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { FlightModel, NEUTRAL_INPUT } from '../src/travel/FlightModel.js';
import { Navigation } from '../src/travel/Navigation.js';
import { REGIMES } from '../src/travel/regimes.js';
import { circularSpeed, orbitFromState } from '../src/travel/orbits.js';
import { celerity, gammaOf, velocityFromCelerity, velocityInFrame } from '../src/travel/relativity.js';
import { DEFAULT_SITE } from '../src/data/launchSites.js';
import { add, distance, length, normalize, quatLookAlong, scale, sub } from '../src/core/vec3.js';

const EPOCH = Date.UTC(2026, 11, 22, 13);
const system = new CelestialSystem(EPOCH);
const make = () => { const bus = new EventBus(); const f = new FlightModel(system, bus); return { bus, f }; };
const input = (o) => ({ ...NEUTRAL_INPUT, ...o });

/** Coloca a nave em órbita circular equatorial, sem assistência. */
function orbiting(alt = 4e5, body = 'earth') {
  const { f, bus } = make();
  const b = system.body(body), r = b.radius + alt;
  f.frameId = body; f.offset = UniversalPosition.fromMeters([r, 0, 0]);
  f.velocity = [0, circularSpeed(b.gm, r), 0]; f.assist = false;
  return { f, bus, r, gm: b.gm };
}

test('relatividade: celeridade é inversível e |v| < c para qualquer empuxo', () => {
  const v = [0.6 * C, 0, 0];
  assert.ok(Math.abs(gammaOf(v) - 1.25) < 1e-12);
  assert.ok(distance(velocityFromCelerity(celerity(v)), v) < 1e-6);
  assert.ok(length(velocityFromCelerity([1000 * C, 0, 0])) < C);
});
test('relatividade: composição de Einstein', () => {
  // 0,5c visto de um referencial a −0,5c → 0,8c.
  assert.ok(Math.abs(velocityInFrame([0.5 * C, 0, 0], [-0.5 * C, 0, 0])[0] / C - 0.8) < 1e-12);
  // Um raio de luz mantém c, inclusive fora do eixo.
  assert.ok(Math.abs(length(velocityInFrame([0, C, 0], [0.3 * C, 0.1 * C, 0])) / C - 1) < 1e-12);
  // Limite galileano a baixas velocidades.
  assert.ok(distance(velocityInFrame([7000, 0, 0], [0, 30000, 0]), [7000, -30000, 0]) < 1e-3);
});

test('pousada: a nave acompanha a rotação da Terra e fica parada em relação ao solo', () => {
  const { f } = make();
  f.placeOnPad(DEFAULT_SITE, 3, 0);
  for (let i = 0; i < 600; i++) f.step(i / 60, 1 / 60);
  const { lat, lon } = system.latLon('earth', f.offset.toMeters(), 10);
  assert.ok(Math.abs(lat - DEFAULT_SITE.lat) < 1e-6 && Math.abs(lon - DEFAULT_SITE.lon) < 1e-6);
  assert.ok(Math.abs(f.altitude(10) - (DEFAULT_SITE.elevation ?? 0) - 3) < 1e-3);
  assert.ok(f.localSpeed(10) < 1e-6);
});

test('decolagem: sobe da plataforma, emite evento e respeita a altitude mínima depois', () => {
  const { f, bus } = make();
  let lifted = null; bus.on('flight:liftoff', (e) => (lifted = e.bodyId));
  f.placeOnPad(DEFAULT_SITE, 3, 0);
  let t = 0; const run = (s, i) => { for (let k = 0; k < s * 60; k++, t += 1 / 60) f.step(t, 1 / 60, input(i)); };
  run(12, { lift: 1 });
  assert.equal(lifted, 'earth');
  assert.ok(f.altitude(t) > 100, `altitude ${f.altitude(t)}`);
  run(120, { lift: -1 });
  assert.ok(Math.abs(f.altitude(t) - system.body('earth').floor) < 1, `piso ${f.altitude(t)}`);
});

test('assistido: sem comando, a nave paira em relação ao solo', () => {
  const { f } = make();
  f.placeOnPad(DEFAULT_SITE, 3, 0);
  let t = 0;
  for (; t < 10; t += 1 / 60) f.step(t, 1 / 60, input({ lift: 1 }));
  for (; t < 25; t += 1 / 60) f.step(t, 1 / 60);
  const h = f.altitude(t);
  for (; t < 85; t += 1 / 60) f.step(t, 1 / 60);
  assert.ok(Math.abs(f.altitude(t) - h) < 0.5);
  assert.ok(f.localSpeed(t) < 0.01);
});

test('inercial: órbita circular lunar (sem ar) conserva energia e fecha no período previsto', () => {
  const { f, r, gm } = orbiting(1e5, 'moon');
  const e0 = orbitFromState(f.offset.toMeters(), f.velocity, gm);
  assert.ok(Math.abs(e0.period - 7067) < 15, `período ${e0.period}`);
  const start = f.offset.toMeters(), dt = 1 / 30;
  const n = Math.round(e0.period / dt);
  for (let i = 0; i < n; i++) f.step(i * dt, dt);
  const e1 = orbitFromState(f.offset.toMeters(), f.velocity, gm);
  assert.ok(Math.abs(e1.a / e0.a - 1) < 1e-9, `Δa/a ${e1.a / e0.a - 1}`);
  assert.ok(e1.e < 1e-6);
  assert.ok(distance(f.offset.toMeters(), start) < 200, `fechou a ${distance(f.offset.toMeters(), start)} m de ${r}`);
});

test('arrasto: órbita baixa decai devagar; queda na atmosfera freia como previsto', () => {
  const { f, gm } = orbiting(2e5);
  const a0 = orbitFromState(f.offset.toMeters(), f.velocity, gm).a;
  for (let i = 0; i < 60 * 600; i++) f.step(i / 60, 1 / 60);
  const lost = a0 - orbitFromState(f.offset.toMeters(), f.velocity, gm).a;
  assert.ok(lost > 1 && lost < 1000, `perdeu ${lost} m em 10 min`);
  const g = make().f; g.assist = false; g.offset = UniversalPosition.fromMeters([6.378137e6 + 3e4, 0, 0]);
  g.velocity = system.surfaceVelocity('earth', g.offset.toMeters(), 0);
  let t = 0; while (g.altitude(t) > 2000 && t < 300) { g.step(t, 1 / 60); t += 1 / 60; }
  // Integração independente em altura: d(v²)/dz = 2g − ρv²/β.
  let v2 = 0; for (let z = 3e4; z > 2000; z--) v2 += 2 * 9.75 - (system.air('earth', z).density * v2) / 6000;
  assert.ok(Math.abs(g.airSpeed / Math.sqrt(v2) - 1) < 0.01, `${g.airSpeed} × ${Math.sqrt(v2)} m/s`);
});
test('ar-padrão de 1976: valores publicados', () => {
  assert.ok(Math.abs(system.air('earth', 0).density - 1.225) < 1e-6 && Math.abs(system.air('earth', 0).sound - 340.29) < 0.1);
  assert.ok(Math.abs(system.air('earth', 11_000).density / 0.36480 - 1) < 0.02);
  assert.ok(Math.abs(system.air('earth', 11_000).sound - 295.07) < 0.2);
  assert.equal(system.air('moon', 0).density, 0);
});

test('elementos orbitais: elipse conhecida', () => {
  const gm = system.body('earth').gm, rp = 7e6, ra = 4.2e7, a = (rp + ra) / 2;
  const o = orbitFromState([rp, 0, 0], [0, Math.sqrt(gm * (2 / rp - 1 / a)), 0], gm);
  assert.ok(Math.abs(o.periapsis / rp - 1) < 1e-9 && Math.abs(o.apoapsis / ra - 1) < 1e-9);
  assert.ok(!orbitFromState([rp, 0, 0], [0, 12000, 0], gm).bound);
});

test('troca de referencial não move a nave no universo', () => {
  const { f, bus } = make();
  const changes = []; bus.on('flight:frame-changed', (e) => changes.push(`${e.from}>${e.to}`));
  const toMoon = normalize(system.state('moon', 0).position.minus(system.state('earth', 0).position));
  f.offset = UniversalPosition.fromMeters(scale(toMoon, 3.0e8));
  f.velocity = scale(toMoon, 2e6); f.assist = false;
  let prev = f.universal(0), prevV = f.velocityRelativeTo('sun', 0);
  for (let i = 0; i < 60 * 25 && f.frameId === 'earth'; i++) {
    const t = i / 60; f.step(t, 1 / 60);
    const now = f.universal(t + 1 / 60), v = f.velocityRelativeTo('sun', t + 1 / 60);
    // Deslocamento do quadro = v·dt, também no quadro da troca (tolerância: composição de Einstein).
    assert.ok(length(sub(now.minus(prev), scale(add(prevV, v), 1 / 120))) < 5, `salto no quadro ${i}`);
    assert.ok(distance(v, prevV) < 5);
    prev = now; prevV = v;
  }
  assert.deepEqual(changes, ['earth>moon']);
});

test('varredura: a 0,9999c a nave não atravessa a Terra', () => {
  const { f, bus } = make();
  let hit = null; bus.on('flight:floor-contact', (e) => (hit = e));
  f.assist = false; f.offset = UniversalPosition.fromMeters([1e8, 1e6, 0]); f.velocity = [-0.9999 * C, 0, 0];
  for (let i = 0; i < 60; i++) f.step(i / 60, 1 / 60);
  assert.equal(hit?.bodyId, 'earth');
  assert.ok(f.altitude(1) >= system.body('earth').floor - 1e-3);
});

test('viagem Terra→Lua assistida: contínua, sempre < c, chega sem colidir', () => {
  const { f, bus } = make(); const nav = new Navigation(system, bus);
  let contact = 0; bus.on('flight:floor-contact', () => contact++);
  const dir = normalize(system.state('moon', 0).position.minus(system.state('earth', 0).position));
  f.offset = UniversalPosition.fromMeters(scale(dir, 6.371e6 + 5e5));
  f.orientation = quatLookAlong(dir, [0, 0, 1]);
  nav.setTarget('moon'); f.setRegime(3); f.throttle = 1;
  let t = 0, last = Infinity, vmax = 0;
  for (; t < 600; t += 1 / 60) {
    const s = nav.solution(f, t);
    f.alignDirection = s.direction;
    f.step(t, 1 / 60);
    vmax = Math.max(vmax, length(f.velocity));
    last = nav.solution(f, t + 1 / 60).surfaceDistance;
    if (last < 5e4) break;
  }
  assert.ok(last < 5e4, `parou a ${last} m após ${t} s`);
  assert.equal(f.frameId, 'moon'); assert.equal(contact, 0);
  assert.ok(vmax < C && vmax > 1e6);
  assert.ok(t > 384_000_000 / C, 'mais rápido que a luz!');
});

test('regime relativístico: nunca alcança c e a dilatação aparece', () => {
  const { f } = make();
  f.frameId = 'sun'; f.offset = UniversalPosition.fromMeters([0, 0, 3e13]);
  f.velocity = [0, 0, 0]; f.orientation = quatLookAlong([0, 0, 1], [0, 1, 0]);
  f.setRegime(3); f.throttle = 1;
  let v = 0;
  for (let t = 0; t < 1500; t += 1 / 30) { f.step(t, 1 / 30); assert.ok(length(f.velocity) < C); v = length(f.velocity); }
  assert.ok(v > 0.999 * C, `${v / C} c`); assert.ok(f.gamma() > 20);
  // Volta a parar em relação ao Sol.
  for (let t = 1500; t < 4000; t += 1 / 30) f.step(t, 1 / 30, input({ brake: true }));
  assert.ok(f.localSpeed(4000) < 1, `${f.localSpeed(4000)}`);
});

test('tempo mínimo até Proxima respeita a distância real', () => {
  const years = 4.2465 * 9.4607e15 / (REGIMES.at(-1).vmax * DAY * 365.25);
  assert.ok(years > 4.24);
});

test('barramento recusa evento fora do contrato', () => {
  assert.throws(() => new EventBus().emit('flight:liftof'), /contrato/);
});
test('modo inercial: alavanca desligada ao soltar a assistência; retomada sem tranco', () => {
  const { f } = make();
  f.offset = UniversalPosition.fromMeters([2e7, 0, 0]); f.orientation = quatLookAlong([0, 1, 0], [1, 0, 0]);
  f.setRegime(1); f.velocity = [0, 9000, 0];
  f.setAssist(false, 0); assert.equal(f.throttle, 0);
  f.setAssist(true, 0); assert.ok(Math.abs(f.throttle * 30000 - 9000) < 1);
});
