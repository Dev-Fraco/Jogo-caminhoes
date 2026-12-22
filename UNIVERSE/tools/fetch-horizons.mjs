/**
 * Baixa vetores de referência da NASA JPL Horizons (baricêntricos, ICRF, geométricos, TDB)
 * para tests/fixtures/horizons.json. Uso: node --use-env-proxy tools/fetch-horizons.mjs
 */
import { writeFileSync } from 'node:fs';

const IDS = { sun: '10', mercury: '199', venus: '299', earth: '399', moon: '301', mars: '499', jupiter: '599', saturn: '699', uranus: '799', neptune: '899' };
const DATES = ['2026-12-22', '2027-03-15', '2028-07-01', '2030-01-10'];
const out = { source: 'NASA/JPL Horizons API', fetched: new Date().toISOString().slice(0, 10), frame: 'ICRF, centro 500@0, geometrico', units: 'km, km/s', timescale: 'TDB 00:00', rows: [] };
for (const [id, command] of Object.entries(IDS)) {
  for (const date of DATES) {
    const q = new URLSearchParams({ format: 'json', COMMAND: `'${command}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS', CENTER: "'500@0'",
      TLIST: `'${date}'`, REF_PLANE: 'FRAME', REF_SYSTEM: 'ICRF', VEC_TABLE: '2', OUT_UNITS: 'KM-S', CSV_FORMAT: 'YES', TIME_TYPE: 'TDB' });
    const r = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${q}`);
    const text = (await r.json()).result ?? '';
    const line = text.split('$$SOE')[1]?.split('$$EOE')[0].trim().split('\n')[0];
    if (!line) throw new Error(`${id} ${date}: ${text.slice(0, 400)}`);
    const f = line.split(',').map((x) => x.trim());
    out.rows.push({ id, date, p: f.slice(2, 5).map(Number), v: f.slice(5, 8).map(Number) });
  }
}
writeFileSync(new URL('../tests/fixtures/horizons.json', import.meta.url), `${JSON.stringify(out).replaceAll('{"id"', '\n{"id"')}\n`);
console.log(`${out.rows.length} vetores`);
