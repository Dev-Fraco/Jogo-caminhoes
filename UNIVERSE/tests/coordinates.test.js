import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTOR_SIZE, UniversalPosition } from '../src/core/UniversalPosition.js';
import { AU, KPC, LY, MPC } from '../src/core/constants.js';
import {
  GALACTIC_CENTER_FROM_SUN, ICRF_TO_ECLIPTIC, ICRF_TO_GALACTIC, ICRF_TO_SUPERGALACTIC, toSpherical,
} from '../src/core/astroFrames.js';
import { scaleLevelFor, ScaleLevel } from '../src/core/ReferenceFrames.js';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { dot, length, sub } from '../src/core/vec3.js';

const RES = 2 ** -14; // resolução prometida: 0,061 mm
const SCALES = { 'órbita baixa': 6.8e6, UA: AU, 'Alfa Centauri': 4.37 * LY, 'centro galáctico': 8.178 * KPC,
  Andrômeda: 0.77 * MPC, 'horizonte observável': 14_000 * MPC };

for (const [name, d] of Object.entries(SCALES)) {
  test(`passo de 1 m é exato a distância "${name}"`, () => {
    const a = UniversalPosition.fromMeters([d, -d, d * 0.3]);
    const b = a.plus([1, 0, -1]);
    const diff = b.minus(a);
    assert.ok(length(sub(diff, [1, 0, -1])) <= 2 * RES, `erro ${diff}`);
  });
  test(`100.000 passos de 1,25 m somam sem deriva a distância "${name}"`, () => {
    const a = UniversalPosition.fromMeters([d, d, -d]);
    let p = a;
    for (let i = 0; i < 100_000; i++) p = p.plus([1.25, -1.25, 0]);
    assert.deepEqual(p.minus(a), [125_000, -125_000, 0]);   // 1,25 é representável: exato
  });
}

test('um double comum falha onde UniversalPosition funciona (justifica o sistema)', () => {
  const d = 0.77 * MPC;
  assert.equal((d + 1) - d, 0);
  assert.equal(UniversalPosition.fromMeters([d, 0, 0]).plus([1, 0, 0]).minus(UniversalPosition.fromMeters([d, 0, 0]))[0], 1);
});

test('normalização conserva o valor exato (conferida com BigInt)', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) {
    const x = Math.round((rnd() - 0.5) * 2 ** (20 + Math.floor(rnd() * 70)));
    const p = UniversalPosition.fromMeters([x, 0, 0]);
    assert.ok(Math.abs(p.x) <= SECTOR_SIZE / 2);
    assert.equal(BigInt(p.sx) * BigInt(SECTOR_SIZE) + BigInt(p.x), BigInt(x));
  }
});

test('alcance: setores continuam inteiros exatos além do universo observável', () => {
  const p = UniversalPosition.fromMeters([4.4e26 * 10, 0, 0]);
  assert.ok(Number.isSafeInteger(p.sx));
});

test('coordenada não finita é recusada', () => {
  assert.throws(() => UniversalPosition.fromMeters([NaN, 0, 0]), RangeError);
});

const system = new CelestialSystem(Date.UTC(2026, 11, 22, 13));

test('ida e volta entre todos os pares de referenciais mantém erro relativo ≤ 1e-14', () => {
  const ids = system.frames.ids();
  const start = [1234.5, -6789.25, 4321.125];
  for (const a of ids) for (const b of ids) {
    const there = system.frames.convertPoint(start, a, b, 1000);
    const back = system.frames.convertPoint(there, b, a, 1000);
    const tolerance = 1e-14 * length(there) + 1e-3;
    assert.ok(length(sub(back, start)) <= tolerance, `${a}→${b}: erro ${length(sub(back, start))} m, distância ${length(there)} m`);
  }
});

test('matrizes astronômicas são rotações próprias', () => {
  for (const M of [ICRF_TO_ECLIPTIC, ICRF_TO_GALACTIC, ICRF_TO_SUPERGALACTIC]) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(dot(M[i], M[j]) - (i === j ? 1 : 0)) < 1e-12);
    const [a, b, c] = M;
    const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    assert.ok(Math.abs(det - 1) < 1e-12);
  }
});

test('Sgr A* cai em l≈359,944°, b≈−0,046° (valor publicado)', () => {
  const { lon, lat } = toSpherical(GALACTIC_CENTER_FROM_SUN, ICRF_TO_GALACTIC);
  assert.ok(Math.abs(lon - 359.944) < 0.002, `l=${lon}`);
  assert.ok(Math.abs(lat + 0.046) < 0.002, `b=${lat}`);
});

test('Aglomerado de Virgem (M87) cai em SGL≈102,9°, SGB≈−2,3°', () => {
  const ra = 187.70593 * Math.PI / 180, dec = 12.39112 * Math.PI / 180;
  const v = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  const { lon, lat } = toSpherical(v, ICRF_TO_SUPERGALACTIC);
  assert.ok(Math.abs(lon - 102.88) < 0.05 && Math.abs(lat + 2.35) < 0.05, `${lon} ${lat}`);
});

test('cadeia de referenciais liga a superfície da Lua aos cinco níveis', () => {
  const chain = system.frames.chain('moon-fixed');
  assert.deepEqual(chain, ['moon-fixed', 'moon', 'earth', 'sun', 'ssb', 'interstellar', 'galactic', 'supergalactic']);
  assert.deepEqual([...new Set(chain.map((id) => system.frames.get(id).level))], [1, 2, 3, 4, 5]);
});

test('nível de escala muda com a distância', () => {
  const f = (s, g, i = false) => scaleLevelFor({ insidePlanetaryInfluence: i, distanceToSun: s, distanceToGalacticCenter: g });
  assert.equal(f(AU, 8 * KPC, true), ScaleLevel.PLANETARY);
  assert.equal(f(40 * AU, 8 * KPC), ScaleLevel.STELLAR_SYSTEM);
  assert.equal(f(4 * LY, 8 * KPC), ScaleLevel.INTERSTELLAR);
  assert.equal(f(20 * KPC, 25 * KPC), ScaleLevel.GALACTIC);
  assert.equal(f(770 * KPC, 770 * KPC), ScaleLevel.INTERGALACTIC);
});
