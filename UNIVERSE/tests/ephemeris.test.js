import test from 'node:test';
import assert from 'node:assert/strict';
import * as Astronomy from 'astronomy-engine';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { DAY, DEG } from '../src/core/constants.js';
import { BODIES } from '../src/data/bodies.js';
import { distance, length, sub } from '../src/core/vec3.js';

const EPOCH = Date.UTC(2026, 11, 22, 13);
const system = new CelestialSystem(EPOCH);

test('interpolação difere das séries por < 25 cm (posição) e < 5 mm/s (velocidade)', () => {
  for (const b of BODIES) for (const t of [1, 150, 299.5, 599, 4321]) {
    // Plutão: a série de astronomy-engine tem degraus de até centenas de metros (1e-10 da distância) (integração numérica); aqui ela é suavizada.
    const s = system.ephemeris.state(b.id, t), e = system.ephemeris.sample(b.id, t);
    assert.ok(distance(s.position, e.p) < (b.id === 'pluto' ? 2000 : 0.25), `${b.id}@${t}: ${distance(s.position, e.p)} m`);
    assert.ok(distance(s.velocity, e.v) < (b.id === 'pluto' ? 0.3 : 5e-3), `${b.id}@${t}: ${distance(s.velocity, e.v)} m/s`);
  }
});

test('posição é contínua na emenda dos segmentos', () => {
  const s = new CelestialSystem(EPOCH).ephemeris;
  for (const b of BODIES) {
    const a = s.state(b.id, 600 - 1e-3), c = s.state(b.id, 600 + 1e-3);
    const moved = distance(a.position, c.position), expected = length(a.velocity) * 2e-3;
    assert.ok(Math.abs(moved - expected) < 0.01, `${b.id}: salto ${moved - expected}`);
  }
});

test('distâncias Terra–Sol e Terra–Lua ficam nas faixas físicas ao longo de um ano', () => {
  for (let d = 0; d < 365; d += 5) {
    const t = d * DAY, e = system.ephemeris.sample('earth', t).p;
    const sun = distance(e, system.ephemeris.sample('sun', t).p), moon = distance(e, system.ephemeris.sample('moon', t).p);
    assert.ok(sun > 1.470e11 && sun < 1.522e11);
    assert.ok(moon > 3.563e8 && moon < 4.068e8);
  }
});

test('rotação da Terra: ponto subsolar bate com ascensão reta/declinação e tempo sideral', () => {
  for (const t of [0, 6 * 3600, 100 * DAY]) {
    const sun = sub(system.state('sun', t).position.toMeters(), system.state('earth', t).position.toMeters());
    const { lat, lon } = system.latLon('earth', sun, t);
    const time = Astronomy.MakeTime(new Date(EPOCH + t * 1000));
    const eqd = Astronomy.RotateVector(Astronomy.Rotation_EQJ_EQD(time), new Astronomy.Vector(...sun, time));
    const ra = Math.atan2(eqd.y, eqd.x) / DEG, dec = Math.asin(eqd.z / length(sun)) / DEG;
    let want = ra - Astronomy.SiderealTime(time) * 15;
    want = ((want + 540) % 360 + 360) % 360 - 180;
    assert.ok(Math.abs(lon - want) < 0.01, `lon ${lon} × ${want}`);
    // A direção do Sol é geocêntrica; latLon devolve latitude geodésica.
    const geodetic = Math.atan(Math.tan(dec * DEG) / (1 - 1 / 298.257223563) ** 2) / DEG;
    assert.ok(Math.abs(lat - geodetic) < 0.01, `lat ${lat} × ${geodetic}`);
  }
});

test('Terra completa uma volta por dia sideral; Lua mostra sempre a mesma face', () => {
  assert.ok(Math.abs(2 * Math.PI / system.ephemeris.rotation('earth', 0).rate - 86164.09) < 0.1);
  for (let d = 0; d < 28; d += 4) {
    const t = d * DAY;
    const toEarth = sub(system.state('earth', t).position.toMeters(), system.state('moon', t).position.toMeters());
    const { lat, lon } = system.latLon('moon', toEarth, t);
    assert.ok(Math.abs(lon) < 9 && Math.abs(lat) < 8, `libração fora da faixa: ${lon}, ${lat}`);
  }
});

test('esferas de influência batem com valores de referência', () => {
  const near = (id, km, tol) => assert.ok(Math.abs(system.soi[id] / 1e3 / km - 1) < tol, `${id} ${system.soi[id] / 1e3}`);
  near('earth', 924_000, 0.03); near('moon', 66_100, 0.08); near('jupiter', 48.2e6, 0.08);
});

test('magnitude aparente concorda com astronomy-engine', () => {
  const t = 0, earth = system.state('earth', t).position;
  // Lambert é aproximação: 0,7 mag basta para planetas; Saturno fica fora por causa dos anéis.
  for (const [id, tol] of [['venus', 0.7], ['mars', 0.7], ['jupiter', 0.4], ['uranus', 0.4], ['neptune', 0.4]]) {
    const want = Astronomy.Illumination(id[0].toUpperCase() + id.slice(1), new Date(EPOCH)).mag;
    const got = system.apparentMagnitude(id, earth, t);
    assert.ok(Math.abs(got - want) < tol, `${id}: ${got} × ${want}`);
  }
  assert.ok(Math.abs(system.apparentMagnitude('sun', earth, t) + 26.7) < 0.1);
});

test('ponto da superfície ↔ latitude/longitude', () => {
  const off = system.fixedToInertial('earth', system.shapes.earth.surfaceVector(-2.373, -44.396), 500);
  const { lat, lon } = system.latLon('earth', off, 500);
  assert.ok(Math.abs(lat + 2.373) < 1e-9 && Math.abs(lon + 44.396) < 1e-9);
  // Velocidade de rotação no equador ≈ 465 m/s.
  assert.ok(Math.abs(length(system.surfaceVelocity('earth', off, 500)) - 464.2) < 1);
});
