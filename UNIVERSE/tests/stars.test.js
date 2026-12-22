import test from 'node:test';
import assert from 'node:assert/strict';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { EventBus } from '../src/core/EventBus.js';
import { AU, DAY, LY, MPC } from '../src/core/constants.js';
import { addScaled, dot, length, normalize, quatLookAlong, scale, sub } from '../src/core/vec3.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { STAR_BODIES, STAR_SYSTEMS } from '../src/data/starSystems.js';
import { DEFAULT_SITE } from '../src/data/launchSites.js';
import { FlightModel } from '../src/travel/FlightModel.js';
import { Navigation } from '../src/travel/Navigation.js';
import { crossingSeconds } from '../src/travel/crossing.js';

const EPOCH = Date.UTC(2026, 11, 22, 13);

test('travessia: 15 s no mínimo, 60 s para fora da galáxia, sempre crescente com a distância', () => {
  assert.equal(crossingSeconds(0), 15); assert.ok(crossingSeconds(30 * AU) < 15.01);
  assert.equal(crossingSeconds(0.77 * MPC), 60); assert.equal(crossingSeconds(163_000 * LY), 60);      // Andrômeda e Grande Nuvem de Magalhães
  let last = 0; for (let d = LY; d < 1e6 * LY; d *= 1.3) { const s = crossingSeconds(d); assert.ok(s >= last && s >= 15 && s <= 60); last = s; }
  const s = new CelestialSystem(EPOCH), order = [...STAR_SYSTEMS].sort((a, b) => a.distance - b.distance).map((x) => { s.setDestination(x.id); return s.crossingTime(s.gates.sol); });
  assert.deepEqual(order, [...order].sort((a, b) => a - b)); assert.ok(order[0] > 17 && order.at(-1) === 60);
  for (const x of STAR_SYSTEMS) if (x.outside) { s.setDestination(x.id); assert.equal(s.crossingTime(s.gates.sol), 60, x.id); }
});
test('sistemas: ids únicos, distâncias e categorias declaradas', () => {
  const s = new CelestialSystem(EPOCH); s.enter('sol');
  assert.equal(new Set([...s.bodies, ...STAR_BODIES].map((b) => b.id)).size, s.bodies.length + STAR_BODIES.length);
  for (const b of STAR_BODIES) {
    assert.ok(b.gm > 0 && b.radius > 0 && b.floor > 0 && b.category && b.surface, b.id);
    if (b.kind === 'exoplaneta') { assert.equal(b.category, 'real-incompleto'); assert.match(b.surface, /inventada/); }
  }
  const ly = (id) => s.systemDistance('sol', id) / LY;
  assert.ok(Math.abs(ly('proxima') - 4.244) < 0.01); assert.ok(Math.abs(ly('alfacen') - 4.344) < 0.01); assert.ok(Math.abs(ly('trappist1') - 40.54) < 0.1);
  assert.ok(Math.abs(s.systemDistance('proxima', 'alfacen') / AU - 13_000) < 2500, 'Proxima fica a uns 13 mil UA de Alfa Centauri');
});
test('Alfa Centauri: separação A–B no céu confere com a efeméride da órbita publicada', () => {
  // Periastro em 1955,56 e 2035,3; menor separação aparente deste século, 4,0″, no começo de 2016 (Kervella et al. 2016).
  const s = new CelestialSystem(Date.UTC(2016, 0, 15)), sys = STAR_SYSTEMS.find((x) => x.id === 'alfacen'), rel = s.state('alfacen-b', 0).position.minus(s.state('alfacen-a', 0).position);
  const across = length(sub(rel, scale(sys.direction, dot(rel, sys.direction)))), arcsec = across / sys.distance * 206264.8;
  assert.ok(Math.abs(arcsec - 4.0) < 0.3, `${arcsec}″`);
  assert.ok(length(rel) > 11 * AU && length(rel) < 36 * AU);
});
test('exoplanetas: período de Kepler coerente com a massa da estrela, velocidade coerente com a posição', () => {
  const s = new CelestialSystem(EPOCH);
  for (const b of STAR_BODIES.filter((x) => x.orbit)) {
    const gm = b.orbit.barycentric ? STAR_BODIES.filter((x) => x.system === b.system && x.kind === 'estrela').reduce((m, x) => m + x.gm, 0) : s.body(b.parent).gm, T = 2 * Math.PI * Math.sqrt(b.orbit.a ** 3 / gm) / DAY;
    assert.ok(Math.abs(T / b.orbit.period - 1) < 2e-3, `${b.id}: ${T} × ${b.orbit.period}`);
    const h = 5, a = s.state(b.id, 1000), z = s.state(b.id, 1000 + h), v = scale(z.position.minus(a.position), 1 / h);
    assert.ok(length(sub(v, a.velocity)) < 2e-3 * length(a.velocity) + 0.5, `${b.id}: ${length(sub(v, a.velocity))}`);
  }
});
test('ida a Alfa Centauri e volta: pela boca estelar, no tempo da regra, e continua voando lá', () => {
  const system = new CelestialSystem(EPOCH), bus = new EventBus(), f = new FlightModel(system, bus), nav = new Navigation(system, bus), log = [];
  bus.on('flight:wormhole', (e) => log.push(e)); bus.on('flight:wormhole-exit', () => log.push('fora'));
  const cross = (t) => {
    const g = system.gates[system.active], dir = normalize([0.2, 0.9, 0.3]);
    f.frameId = g.anchor; f.offset = UniversalPosition.fromMeters(addScaled(g.offset, dir, -10 * g.radius)); f.velocity = [0, 0, 0]; f.orientation = quatLookAlong(dir, [0, 0, 1]); f.alignDirection = null; f.setRegime(2); f.throttle = 1;
    for (const end = t + 90; t < end && !f.transit; t += 1 / 30) f.step(t, 1 / 30);
    const start = t; for (; f.transit; t += 1 / 30) f.step(t, 1 / 30);
    return { t, seconds: t - start };
  };
  let { t, seconds } = cross(0);
  assert.equal(system.active, 'alfacen'); assert.ok(Math.abs(seconds - 18.2) < 0.2, `${seconds}`); assert.deepEqual([log[0].system, log[1]], ['alfacen', 'fora']);
  // Chega olhando para a estrela, em repouso controlado, e voa até ela sem atravessar.
  const s = system.star, to = system.state(s.id, t).position.minus(f.universal(t)); assert.ok(dot(normalize(to), f.forward()) > 0.999); assert.ok(length(to) > AU && length(to) < 1.4 * AU);
  assert.ok(Math.abs(f.universal(t).distanceTo(system.origins.sol) / LY - 4.34) < 0.01);
  nav.setTarget('alfacen-b'); f.alignDirection = nav.solution(f, t).direction;
  for (let i = 0; i < 300; i++, t += 1 / 30) f.step(t, 1 / 30);
  assert.equal(f.setWarp(true, t), null);
  for (let i = 0; i < 30 * 60 * 80 && f.warp; i++, t += 1 / 30) { f.alignDirection = nav.solution(f, t).direction; f.step(t, 1 / 30); }
  assert.equal(f.frameId, 'alfacen-b'); assert.ok(length(f.offset.toMeters()) < 3 * system.body('alfacen-b').radius);
  ({ t } = cross(t)); assert.equal(system.active, 'sol'); assert.equal(f.frameId, 'earth');
  // De qualquer lugar, voltar à plataforma também volta ao Sistema Solar.
  system.enter('sirius'); f.placeOnPad(DEFAULT_SITE, 4, t); assert.equal(system.active, 'sol'); assert.equal(f.transit, null);
});
test('bocas estelares: longe de tudo, com destino e nome que mudam juntos', () => {
  const s = new CelestialSystem(EPOCH);
  s.setDestination('trappist1'); assert.equal(s.gates.sol.name, 'Boca estelar para TRAPPIST-1'); assert.equal(s.place(s.gates.sol.twin).anchor, 'trappist1-a');
  assert.equal(s.setDestination('sol'), false); assert.throws(() => s.setDestination('nada'));
  for (const id of ['sol', ...STAR_SYSTEMS.map((x) => x.id)]) {
    s.enter(id); const g = s.gates[id];
    for (let t = 0; t < 40 * DAY; t += 2.3 * DAY) { const p = s.wormholePosition(g.id, t); for (const b of s.bodies) assert.ok(p.distanceTo(s.state(b.id, t).position) > 3 * b.radius + 10 * g.radius, `${g.id} × ${b.id}`); }
  }
});
test('gravidade e magnitudes em outro sistema usam a estrela de lá', () => {
  const s = new CelestialSystem(EPOCH); s.enter('proxima');
  const eye = s.state('proxima-pb', 0).position.plus([5e7, 0, 0]);
  assert.equal(s.dominantBody(s.state('proxima-pb', 0).position.plus([1.5e7, 0, 0]), 0), 'proxima-pb'); assert.equal(s.dominantBody(eye.plus([1e10, 0, 0]), 0), 'proxima-a');
  // Proxima b recebe ~0,65 da luz que a Terra recebe; no visível a anã vermelha é bem mais fraca que o Sol visto daqui.
  const m = s.apparentMagnitude('proxima-a', eye, 0); assert.ok(m > -24 && m < -22, `${m}`);
  assert.ok(Math.abs(s.sunMagnitude(s.origins.proxima.distanceTo(s.origins.sol)) - 0.4) < 0.1, 'o Sol visto de Proxima: magnitude 0,4, em Cassiopeia');
});
