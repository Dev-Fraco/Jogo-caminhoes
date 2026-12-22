import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { AU, C, LY } from '../src/core/constants.js';
import { DEG } from '../src/core/constants.js';
import { dot, length, normalize, scale } from '../src/core/vec3.js';
import { DEEP_BY_KEY, DEEP_SKY, magnification } from '../src/data/deepsky.js';
import { STAR_SYSTEMS, SYSTEM_BY_ID } from '../src/data/starSystems.js';
import { FlightModel } from '../src/travel/FlightModel.js';
import { EventBus } from '../src/core/EventBus.js';

const file = (p) => new URL(`../public/sky/${p}`, import.meta.url), angle = (a, b) => Math.acos(Math.min(1, dot(a, b))) / DEG;
const at = (ra, dec) => [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];

test('fotos do céu: no lugar certo, com crédito e arquivo', () => {
  assert.ok(DEEP_SKY.length >= 30);
  for (const d of DEEP_SKY) {
    assert.ok(existsSync(file(`${d.key}.jpg`)), d.key); assert.match(d.credit, /ESA|NASA|STScI|CSA/, d.key); assert.ok(d.text.length > 30 && d.distance > 100 && magnification(d) >= 1, d.key);
    if (d.system) assert.ok(angle(d.direction, SYSTEM_BY_ID[d.system].direction) < 1.6, `${d.key} longe de ${d.system}`);
  }
  // Posições publicadas, independentes dos arquivos: M42, M31, M1, M104 e o Rodamoinho.
  for (const [k, ra, dec, tol] of [['orion', 83.82, -5.39, 0.3], ['andromeda', 10.68, 41.27, 0.8], ['caranguejo', 83.63, 22.01, 0.05], ['sombrero', 190.0, -11.62, 0.05], ['rodamoinho', 202.47, 47.2, 0.1]]) assert.ok(angle(DEEP_BY_KEY[k].direction, at(ra, dec)) < tol, k);
});
test('estrelas fracas: 78 mil, espalhadas e mais densas na Via Láctea', () => {
  const b = readFileSync(file('stars.bin')), n = b.length / 8; assert.ok(n > 75_000 && n < 90_000);
  let north = 0, faint = 0; for (let i = 0; i < n; i++) { north += b.readInt16LE(i * 8 + 2) > 0; faint += b.readUInt8(i * 8 + 4) / 25 > 6.5; }
  assert.ok(Math.abs(north / n - 0.5) < 0.06); assert.ok(faint / n > 0.85); assert.ok(statSync(file('milkyway.jpg')).size < 4e6);
});
test('buracos negros: raio de Schwarzschild, órbitas medidas e piso fora do horizonte', () => {
  const sys = new CelestialSystem(Date.UTC(2026, 11, 22)), holes = STAR_SYSTEMS.flatMap((s) => s.bodies).filter((b) => b.hole); assert.equal(holes.length, 4);
  for (const b of holes) { assert.ok(Math.abs(b.radius - (2 * b.gm) / C ** 2) / b.radius < 1e-9); assert.ok(b.floor > 5 * b.radius); }
  assert.ok(Math.abs(holes.find((b) => b.id === 'sgra-a').radius / AU - 0.085) < 0.001);
  // S2: periastro em 2018,379 a ~120 UA e 16 anos de volta.
  sys.enter('sgra'); const J2000 = Date.UTC(2000, 0, 1, 12), t = (2018.379 - 2000) * 365.25 * 86400 - (Date.UTC(2026, 11, 22) - J2000) / 1000;
  const d = (x) => length(sys.state('sgra-b', x).position.minus(sys.state('sgra-a', x).position)) / AU, min = Math.min(...[-3, -1, 0, 1, 3].map((k) => d(t + k * 86400)));
  assert.ok(Math.abs(min - 118) < 5, `periastro ${min}`); assert.ok(d(t + 8 * 365.25 * 86400) > 1800);
});
test('chegada: quem sai da boca vê a foto atrás do astro', () => {
  const sys = new CelestialSystem(0);
  for (const s of STAR_SYSTEMS.filter((x) => x.photo)) { sys.enter(s.id); const to = sys.state(s.bodies[0].id, 0).position.minus(sys.wormholePosition(`wh-${s.id}`, 0)); assert.ok(angle(normalize(to), s.direction) < 25, s.id); }
});
test('dobra a 5, 50 e 500 vezes a luz: acelera até o limite e freia antes do astro', () => {
  for (const [level, factor] of [[0, 5], [1, 50], [2, 500]]) {
    const sys = new CelestialSystem(Date.UTC(2026, 11, 22)), f = new FlightModel(sys, new EventBus()), sun = sys.state('sun', 0).position, far = normalize([0.3, 0.2, 1]);
    f.landed = null; f.frameId = 'sun'; f.offset = new f.offset.constructor(0, 0, 0, ...scale(far, 60 * AU)); f.velocity = [0, 0, 0];
    const back = scale(far, -1); f.alignDirection = back; let t = 0; for (; t < 20; t += 1 / 30) { f.alignDirection = back; f.step(t, 1 / 30); }
    f.setWarpLevel(level); assert.equal(f.setWarp(true, t), null); let peak = 0;
    for (let i = 0; i < 30 * 60 * 120 && f.warp; i++, t += 1 / 30) { peak = Math.max(peak, f.warp.speed / C); f.step(t, 1 / 30); }
    assert.ok(peak > 0.98 * factor && peak <= factor * 1.0001, `pico ${peak} para ${factor}`);
    const d = f.universal(t).distanceTo(sun); assert.ok(d > sys.body('sun').radius * 1.5 && d < 3 * AU, `parou a ${d / AU} UA`);
  }
});
