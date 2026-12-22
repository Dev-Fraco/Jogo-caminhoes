import test from 'node:test';
import assert from 'node:assert/strict';
import { AU, C, KPC, LY, MPC } from '../src/core/constants.js';
import { formatDistance, formatDuration, formatSpeed } from '../src/ui/format.js';
import { DynamicResolution, pickProfile } from '../src/graphics/quality.js';
import { buildTransmittance } from '../src/graphics/transmittance.js';
import { ATMOSPHERES } from '../src/data/atmospheres.js';
import { makeShape } from '../src/celestial/shape.js';
import { buildChunk, chunkIndices, selectChunks } from '../src/celestial/PlanetQuadtree.js';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { WorldStreamer } from '../src/celestial/WorldStreamer.js';
import { FlightModel } from '../src/travel/FlightModel.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { add, cross, dot, length, normalize, scale, sub } from '../src/core/vec3.js';

test('unidades mudam com a escala e a velocidade nunca aparece como 1 c', () => {
  assert.equal(formatDistance(384_400e3), '384.400 km');
  assert.equal(formatDistance(5.2 * AU), '5,200 UA');
  assert.equal(formatDistance(4.2465 * LY), '4,25 al');
  assert.equal(formatDistance(8.178 * KPC), '8,18 kpc');
  assert.equal(formatDistance(0.77 * MPC), '770 kpc');
  assert.equal(formatSpeed(7670), '7,67 km/s');
  for (const b of [0.99, 0.9999, 0.999999]) assert.ok(!formatSpeed(b * C).startsWith('1'), formatSpeed(b * C));
  assert.equal(formatDuration(3725), '1 h 02 min');
});
test('resolução dinâmica: reduz sob carga, recupera devagar, ignora pausas', () => {
  const d = new DynamicResolution({ min: 0.6 });
  for (let i = 0; i < 400; i++) d.sample(40);
  assert.equal(d.scale, 0.6);
  assert.equal(d.sample(5000), false); assert.equal(d.scale, 0.6);
  for (let i = 0; i < 6000; i++) d.sample(16.7);
  assert.equal(d.scale, 1);
});
test('perfil automático: conservador no celular', () => {
  assert.equal(pickProfile({ mobile: true, maxTextureSize: 4096, cores: 4, memoryGB: 3 }), 'economico');
  assert.equal(pickProfile({ mobile: false, maxTextureSize: 16384 }), 'alto');
});
test('transmitância: Sol a pino quase branco, no horizonte vermelho, noite escura', () => {
  const t = buildTransmittance(ATMOSPHERES.earth, 6371);
  const noon = t.sample(0, 1), low = t.sample(0, 0.02);
  assert.ok(noon[0] > 0.9 && noon[2] > 0.7 && noon[2] < noon[0]);
  assert.ok(low[0] > 5 * low[2]);
  assert.deepEqual(t.sample(0, -0.2), [0, 0, 0]);
  assert.deepEqual(t.sample(400, 0.5), [1, 1, 1]);
  assert.deepEqual(t.sample(400, -0.9), [0, 0, 0]);
});

const R = 6.371e6;
/** Campo sem relevo: isola a geometria da malha. */
const flat = { field: { shape: makeShape({ radius: R }), heightFrom: () => 0, base: () => 0 }, tile: {} };
/** Carrega o que for pedido até estabilizar; confere a cada passo que não há buraco. */
function settle(camera, o = {}) {
  const ready = new Set(['0', '1', '2', '3', '4', '5'].map((f) => `${f}/0/0/0`));
  let r;
  for (let i = 0; i < 40; i++) {
    r = selectChunks({ camera, radius: R, detail: 1.3, maxLevel: 13, isReady: (id) => ready.has(id), ...o });
    assert.ok(covers(r.draw, camera), `buraco na superfície, passo ${i}`);
    const missing = r.want.filter((w) => !ready.has(w.node.id));
    if (!missing.length) return r;
    for (const w of missing.slice(0, 15)) ready.add(w.node.id);
  }
  return r;
}
function covers(draw, camera) {
  // O ponto abaixo da câmera e pontos em volta, dentro do horizonte, pertencem a exatamente um bloco.
  const up = normalize(camera), e = normalize(cross([0, 0, 1], up)), n = cross(up, e);
  for (const [a, b] of [[0, 0], [3e-4, 1e-4], [-2e-4, 3e-4]]) {
    const p = normalize(add(up, add(scale(e, a), scale(n, b))));
    const hits = draw.filter((c) => {
      const abs = p.map(Math.abs), k = abs.indexOf(Math.max(...abs));
      const face = k * 2 + (p[k] < 0 ? 1 : 0);
      if (face !== c.face) return false;
      const F = [[[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1]], [[0, 1, 0], [-1, 0, 0]], [[0, 1, 0], [1, 0, 0]]][face];
      const u = dot(p, F[0]) / abs[k], v = dot(p, F[1]) / abs[k];
      return u >= c.u0 && u < c.u0 + c.size && v >= c.v0 && v < c.v0 + c.size;
    });
    if (hits.length !== 1) return false;
  }
  return true;
}
test('quadtree: nunca abre buraco durante o carregamento e refina ao aproximar', () => {
  const dir = normalize([0.7, -0.69, -0.04]);
  const near = settle(scale(dir, R + 50)), far = settle(scale(dir, R * 5));
  assert.equal(Math.max(...near.draw.map((n) => n.level)), 13);
  assert.ok(Math.max(...far.draw.map((n) => n.level)) <= 2);
  assert.ok(near.draw.length < 320, `${near.draw.length} blocos`);
});
test('bloco: vértices relativos ao centro com erro < 1 mm e faces voltadas para fora', () => {
  const { draw } = settle(scale(normalize([0.7, -0.69, -0.04]), R + 50));
  const n = draw.find((d) => d.level === 13), c = buildChunk(n, flat.field, flat.tile, 16), idx = chunkIndices(16);
  for (let i = 0; i < 17 * 17; i++) {
    const p = [0, 1, 2].map((k) => c.center[k] + c.position[i * 3 + k]);
    assert.ok(Math.abs(length(p) - R) < 1e-3);
  }
  const at = (i) => [0, 1, 2].map((k) => c.position[i * 3 + k]);
  for (let i = 0; i < 16 * 16 * 6; i += 3) {
    const [a, b, d] = [at(idx[i]), at(idx[i + 1]), at(idx[i + 2])];
    assert.ok(dot(cross(sub(b, a), sub(d, a)), n.center) > 0);
  }
});
test('streaming de mundo: pede a Lua antes de a nave chegar', () => {
  const system = new CelestialSystem(Date.UTC(2026, 11, 22, 13)), f = new FlightModel(system, null);
  const toMoon = normalize(system.state('moon', 0).position.minus(system.state('earth', 0).position));
  f.offset = UniversalPosition.fromMeters(scale(toMoon, 1.5e8));
  const tier = (v) => { f.velocity = scale(toMoon, v); return new WorldStreamer(system).update(f, 0, 600).find((x) => x.id === 'moon').tier; };
  assert.equal(tier(0), 1);
  assert.equal(tier(6e7), 2);
});
