import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { BODIES } from '../src/data/bodies.js';
import { Category, isReal } from '../src/data/categories.js';
import { Ephemeris } from '../src/celestial/Ephemeris.js';

test('todo astro declara categoria, dados físicos e fonte de posição', () => {
  assert.equal(BODIES.filter((b) => b.kind === 'planeta').length, 8);
  for (const b of BODIES) {
    assert.ok(Object.values(Category).includes(b.category));
    assert.ok(b.gm > 0 && b.radius > 0 && b.floor > 0);
    assert.ok(!isReal(b.category) || Ephemeris.supports(b.id), `${b.id} real sem efeméride`);
  }
});
test('gravidade na superfície confere com a tabela da NASA (GM/R²)', () => {
  const g = { mercury: 3.70, venus: 8.87, earth: 9.82, moon: 1.62, mars: 3.73, jupiter: 25.92, saturn: 11.19, uranus: 9.01, neptune: 11.27 };
  for (const b of BODIES) if (g[b.id]) assert.ok(Math.abs(b.gm / b.radius ** 2 / g[b.id] - 1) < 0.01, b.id);
});
test('catálogo de estrelas: íntegro, com marcadores conhecidos no lugar certo', () => {
  const stars = JSON.parse(readFileSync(new URL('../assets/stars/bsc5.json', import.meta.url)));
  assert.equal(stars.length, 5080);
  for (const [, ra, dec, v, , plx] of stars) assert.ok(ra >= 0 && ra < 360 && Math.abs(dec) <= 90 && v <= 6.01 && (plx === null || plx > 0));
  const by = (n) => stars.find((s) => s[8] === n);
  const sirius = by('Sirius'), vega = by('Vega'), polaris = by('Polaris');
  assert.ok(Math.abs(sirius[1] - 101.287) < 0.01 && Math.abs(sirius[2] + 16.716) < 0.01);
  assert.ok(Math.abs(3261.56 / vega[5] - 25) < 1);
  assert.ok(polaris[2] > 89);
});
test('camadas lógicas não importam Three.js nem o DOM', () => {
  for (const dir of ['core', 'travel', 'data', 'celestial', 'orion']) {
    const root = new URL(`../src/${dir}/`, import.meta.url);
    for (const f of readdirSync(root).filter((x) => x.endsWith('.js'))) {
      const src = readFileSync(new URL(f, root), 'utf8');
      assert.ok(!/from 'three/.test(src), `${dir}/${f} importa three`);
      assert.ok(!/\bdocument\.|\bwindow\./.test(src), `${dir}/${f} usa o DOM`);
    }
  }
  assert.ok(existsSync(new URL('../assets/planets/earth-night-4096.webp', import.meta.url)));
});
