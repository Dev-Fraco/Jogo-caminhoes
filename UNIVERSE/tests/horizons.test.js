import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as Astronomy from 'astronomy-engine';
import { Ephemeris } from '../src/celestial/Ephemeris.js';
import { distance, scale } from '../src/core/vec3.js';

const ref = JSON.parse(readFileSync(new URL('./fixtures/horizons.json', import.meta.url)));
const at = (id, date) => ref.rows.find((r) => r.id === id && r.date === date);
function game(id, date) {
  const ms = Date.parse(`${date}T00:00:00Z`), time = Astronomy.MakeTime(new Date(ms));
  const s = new Ephemeris(ms - (time.tt - time.ut) * 86400e3).sample(id, 0);     // TDB ≈ TT → UT
  return { p: scale(s.p, 1e-3), v: scale(s.v, 1e-3) };
}

test('posições a menos de 20″ da NASA JPL Horizons, vistas do Sol, em 4 datas', () => {
  assert.equal(ref.rows.length, 40);
  for (const r of ref.rows) {
    const g = game(r.id, r.date), err = distance(g.p, r.p);
    if (r.id === 'sun') { assert.ok(err < 2000, `Sol ${err} km`); continue; }
    const arcsec = (err / distance(r.p, at('sun', r.date).p)) * 206265;
    assert.ok(arcsec < 20, `${r.id} ${r.date}: ${arcsec}″`);
    assert.ok(distance(g.v, r.v) < 0.01, `${r.id} ${r.date}: velocidade`);
  }
});
test('Lua em relação à Terra a menos de 50 km da Horizons', () => {
  for (const { date } of ref.rows.filter((r) => r.id === 'moon')) {
    const rel = (m, e) => m.map((x, i) => x - e[i]);
    const err = distance(rel(game('moon', date).p, game('earth', date).p), rel(at('moon', date).p, at('earth', date).p));
    assert.ok(err < 50, `${date}: ${err} km`);
  }
});
