import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { TerrainField } from '../src/celestial/terrain/TerrainField.js';
import { facePoint, toFace } from '../src/celestial/terrain/cube.js';
import { BORDER, INNER, TILE, buildReliefMap, decodeHeights } from '../src/celestial/terrain/tiles.js';
import { buildChunk } from '../src/celestial/PlanetQuadtree.js';
import { DEFAULT_SITE } from '../src/data/launchSites.js';
import { FlightModel, NEUTRAL_INPUT } from '../src/travel/FlightModel.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { length, normalize, quatLookAlong, scale } from '../src/core/vec3.js';

const dir = new URL('../public/terrain/', import.meta.url), index = JSON.parse(readFileSync(new URL('index.json', dir)));
const system = new CelestialSystem(Date.UTC(2026, 11, 22, 13));
function read(body, key) {
  const b = readFileSync(new URL(`${body}/h/${key}.bin`, dir));
  assert.equal(b.subarray(0, 4).toString('latin1'), 'UT1\0');
  const [level, face, x, y] = key.split('-').map(Number);
  return { level, face, x, y, q: b.readFloatLE(4), h: decodeHeights(inflateSync(b.subarray(8))) };
}
const field = (body) => new TerrainField(system.body(body), index[body]);
/** Carrega a pilha de blocos sobre o ponto e devolve a direção dele. */
function load(f, body, lat, lon) {
  const d = normalize(f.shape.surfaceVector(lat, lon, 0)), [face, u, v] = toFace(d);
  for (let max = 20; max >= 0;) { const t = f.find('h', face, u, v, max); if (!f.tiles.has(t.key)) f.addTile(t.key, read(body, t.key)); max = t.level - 1; }
  return d;
}

test('todo bloco do índice existe em disco, e a base global está completa', () => {
  for (const [body, kinds] of Object.entries(index)) for (const k of ['h', 'c']) {
    const have = new Set(kinds[k]);
    for (const key of have) { const p = new URL(`${body}/${k}/${key}.${k === 'h' ? 'bin' : 'webp'}`, dir); assert.ok(existsSync(p) && statSync(p).size > 60, `${body} ${k} ${key}`); }
    for (let f = 0; f < 6; f++) assert.ok(have.has(`0-${f}-0-0`), `${body} ${k} face ${f}`);
  }
});
test('relevo confere com altitudes publicadas', () => {
  // [lat, lon, altitude, tolerância]: picos perdem altura na resolução dos dados.
  const earth = [[27.9881, 86.925, 8849, 200], [-32.6532, -70.0109, 6961, 150], [45.8326, 6.8652, 4808, 150], [-16.5133, -68.1922, 4061, 60], [-15.79, -47.88, 1130, 60]];
  for (const [la, lo, h, tol] of earth) { const f = field('earth'), d = load(f, 'earth', la, lo), got = f.height(d); assert.ok(Math.abs(got - h) < tol, `${la},${lo}: ${got} ≠ ${h}`); }
  // Tycho (43,31° S 11,36° O, 85 km de diâmetro): ~4,7 km da borda ao fundo.
  const m = field('moon'), floor = m.height(load(m, 'moon', -43.31, -12.2)), rim = Math.max(...[-13, -13.15, -13.3, -13.45, -13.6].map((o) => m.height(load(m, 'moon', -43.31, o))));
  assert.ok(rim - floor > 3300 && rim - floor < 5200, `Tycho ${rim - floor} m`);
});
test('blocos vizinhos coincidem na borda', () => {
  const list = index.earth.h.filter((k) => k.startsWith('3-')), have = new Set(list); let n = 0;
  for (const k of list) {
    const [l, f, x, y] = k.split('-').map(Number), right = `${l}-${f}-${x + 1}-${y}`;
    if (!have.has(right) || n++ >= 6) continue;
    const a = read('earth', k), b = read('earth', right);
    for (let j = 0; j < TILE; j += 37) for (let i = 0; i < 2 * BORDER; i++) assert.ok(Math.abs(a.h[j * TILE + INNER + i] * a.q - b.h[j * TILE + i] * b.q) <= a.q + b.q + 1e-3);
  }
  assert.ok(n > 3);
});
test('plataforma: terreno plano na cota do local, natural mais longe', () => {
  const f = field('earth'), d = load(f, 'earth', DEFAULT_SITE.lat, DEFAULT_SITE.lon), natural = f.height(normalize(f.shape.surfaceVector(DEFAULT_SITE.lat + 0.05, DEFAULT_SITE.lon, 0)));
  f.setPad(d, DEFAULT_SITE.elevation);
  for (let k = 0; k < 24; k++) for (const r of [0, 150, 400]) {
    const a = (k / 24) * 2 * Math.PI, p = normalize(f.shape.surfaceVector(DEFAULT_SITE.lat + (r * Math.cos(a)) / 110574, DEFAULT_SITE.lon + (r * Math.sin(a)) / 111320, 0));
    assert.ok(Math.abs(f.height(p) - DEFAULT_SITE.elevation) < 0.01);
  }
  assert.equal(f.height(normalize(f.shape.surfaceVector(DEFAULT_SITE.lat + 0.05, DEFAULT_SITE.lon, 0))), natural);
});
test('malha: finita, relativa ao centro, e a borda coincide com a do bloco ao lado', () => {
  const f = field('earth'), d = load(f, 'earth', -32.65, -70.01), [face, u, v] = toFace(d), l = 11, n = 2 ** l, s = 2 / n, G = 32;
  const make = (ix, iy) => { const t = f.loaded(face, u, v), u0 = -1 + ix * s, v0 = -1 + iy * s, q = [u0 + s / 2, v0 + s / 2]; return buildChunk({ face, u0, v0, size: s, center: facePoint(face, ...q) }, f, t, G); };
  const ix = Math.floor((u + 1) / 2 * n), iy = Math.floor((v + 1) / 2 * n), a = make(ix, iy), b = make(ix + 1, iy);
  for (const arr of [a.position, a.gradient, a.detail]) assert.ok(arr.every(Number.isFinite));
  for (let j = 0; j <= G; j++) { const p = (c, k) => [0, 1, 2].map((i) => c.center[i] + c.position[k * 3 + i]); const A = p(a, j * (G + 1) + G), B = p(b, j * (G + 1)); assert.ok(Math.hypot(...A.map((x, i) => x - B[i])) < 0.01); }
  assert.ok(a.hi > 3000);
});

test('sombra do relevo: Sol baixo escurece vales, Sol a pino não', () => {
  const f = field('earth'), d = load(f, 'earth', -32.65, -70.01), [face, u, v] = toFace(d), t = f.loaded(face, u, v);
  const lit = (sun) => { const o = buildReliefMap(t, f.shape.a, normalize(sun)); let s = 0; for (let p = 2; p < o.length; p += 4) s += o[p]; return s / (o.length / 4) / 255; };
  const { up, east } = system.localTriad('earth', system.fixedToInertial('earth', f.shape.surfaceVector(-32.65, -70.01, 0), 0), 0);
  const low = system.inertialToFixed ? system.inertialToFixed('earth', up.map((c, i) => c * 0.12 + east[i]), 0) : null;
  assert.ok(lit(d) > 0.99);
  if (low) assert.ok(lit(low) < 0.75, `${lit(low)}`);
});
test('voo contra a montanha: a proteção impede tocar o solo e não prende a nave', () => {
  const s = new CelestialSystem(Date.UTC(2026, 11, 22, 13)), f = field('earth');
  for (let lo = -72; lo <= -69; lo += 0.1) load(f, 'earth', -32.65, lo);
  s.setTerrain('earth', f);
  const m = new FlightModel(s); m.frameId = 'earth';
  m.offset = UniversalPosition.fromMeters(s.fixedToInertial('earth', f.shape.surfaceVector(-32.65, -71.3, 2500), 0)); m.landed = null;
  const { up, east } = s.localTriad('earth', m.offset.toMeters(), 0);
  m.orientation = quatLookAlong(east, up); m.velocity = m.referenceVelocity(0); m.setRegime(0); m.throttle = 1;
  let low = Infinity, t = 0;
  for (; t < 240; t += 1 / 30) { m.step(t, 1 / 30, NEUTRAL_INPUT); low = Math.min(low, m.groundAltitude(t)); }
  assert.ok(low > 5, `encostou: ${low} m`);
  assert.ok(length(scale(m.velocity, 1)) > 0 && s.latLon('earth', m.offset.toMeters(), t).lon > -71.2, 'avançou');
});
