import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORBITS, orbitAxes, orbitState } from '../src/celestial/moonOrbits.js';
import { BODIES, BODY_BY_ID } from '../src/data/bodies.js';
import { RINGS, ringProfile } from '../src/data/rings.js';
import MAPS from '../src/data/maps.json' with { type: 'json' };
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { distance, dot, length, normalize, scale } from '../src/core/vec3.js';

const ref = JSON.parse(readFileSync(new URL('./fixtures/moons.json', import.meta.url)));
test('luas e planetas anões: cada vetor da JPL Horizons dentro do erro declarado', () => {
  assert.ok(ref.rows.length >= 6 * Object.keys(ORBITS).length && Object.keys(ORBITS).length === 22);
  for (const r of ref.rows.filter((x) => x.id in ORBITS)) {
    const s = orbitState(r.id, r.d), o = ORBITS[r.id];
    assert.ok(distance(scale(s.p, 1e-3), r.p) <= o.max * 1.05 + 1, `${r.id} ${r.d}: ${distance(scale(s.p, 1e-3), r.p)} km`);
    assert.ok(distance(scale(s.v, 1e-3), r.v) < 0.012 * length(r.v) + 1e-4, `${r.id}: velocidade`);
    assert.ok(o.max < 0.006 * o.a, `${r.id}: erro relativo`);
  }
});
test('luas mostram sempre a mesma face ao planeta', () => {
  for (const id of ['io', 'titan', 'phobos', 'miranda', 'charon']) for (const d of [8000, 9777.3, 12000]) {
    const { pole, x } = orbitAxes(id, d);
    assert.ok(Math.abs(length(pole) - 1) < 1e-9 && Math.abs(dot(pole, x)) < 1e-9);
    assert.ok(dot(x, normalize(scale(orbitState(id, d).p, -1))) > Math.cos(0.09), id);
  }
});
test('catálogo: todo astro tem órbita, desenho e procedência', () => {
  for (const b of BODIES) {
    if (b.parent) assert.ok(BODY_BY_ID[b.parent], b.id);
    if (b.detail === 'esfera') assert.ok(MAPS[b.id]?.mean > 0 && b.surface, b.id);
    assert.ok(b.detail !== 'ponto', b.id);
  }
});
test('influência das luas: Titã e Ganimedes governam de perto; perto de Fobos a referência é Fobos', () => {
  const s = new CelestialSystem(Date.parse('2026-12-22T00:00:00Z'));
  for (const id of ['titan', 'ganymede', 'phobos', 'charon', 'triton']) {
    const b = BODY_BY_ID[id];
    assert.equal(s.dominantBody(s.state(id, 0).position.plus([b.radius * 1.5, 0, 0]), 0), id);
  }
  assert.equal(s.dominantBody(s.state('saturn', 0).position.plus([2e8, 0, 1e7]), 0), 'saturn');
});
test('anéis: o ε de Urano aparece, e o de Netuno fica quase transparente', () => {
  const alpha = (id, km) => { const r = RINGS[id], { data, width } = ringProfile(r); return data[Math.floor((km * 1e3 - r.inner) / (r.outer - r.inner) * width) * 4 + 3]; };
  assert.ok(alpha('uranus', 51_149) > 150 && alpha('uranus', 50_000) === 0 && alpha('neptune', 62_933) <= 3);
});
