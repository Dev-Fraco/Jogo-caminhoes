/**
 * Gera assets/stars/bsc5.json a partir do Yale Bright Star Catalogue (V/50, 5ª ed. revisada).
 * Linha: [HR, RA°, Dec°, V, B−V, paralaxe mas | null, erro mas | null, categoria 0/1, nome, distância pc]
 * categoria 0 = real confirmado (paralaxe com erro ≤ 20%); 1 = real com distância incompleta.
 * A distância é 1/paralaxe na categoria 0. Na 1, é ESTIMADA pelo tipo espectral (paralaxe espectroscópica, em spectral.mjs).
 * Uso: node tools/build-stars.mjs
 */
import { writeFileSync } from 'node:fs';
import { STAR_ROWS } from '../node_modules/@johnmorrisdotca/hoshi-stars/dist/data/stars.js';
import { STAR_DISTANCE_NOTES } from '../node_modules/@johnmorrisdotca/hoshi-stars/dist/data/star-distances.js';
import { spectralDistance } from './spectral.mjs';
import { NAMED_STAR_ROWS } from '../node_modules/@johnmorrisdotca/hoshi-stars/dist/data/names-named.js';

const names = new Map(NAMED_STAR_ROWS.split('\n').map((l) => l.split('|')).map((f) => [f[1], f[2]]));
const rows = STAR_ROWS.split('\n').map((line) => {
  const [hr, bayer, flam, con, ra, dec, , , v, bv, type, plx, err] = line.split('|');
  const note = STAR_DISTANCE_NOTES[hr];
  const p = note?.parallaxMas ?? (Number(plx) > 0 ? Number(plx) / 10 : null);
  const e = note?.parallaxErrorMas ?? (err === '' ? null : Number(err) / 10);
  const good = p !== null && e !== null && e / p <= 0.2;
  const name = names.get(hr) ?? (bayer ? `${bayer} ${con}` : flam ? `${flam} ${con}` : `HR ${hr}`);
  return [Number(hr), +((Number(ra) / 10 / 3600) * 15).toFixed(6), +(Number(dec) / 3600).toFixed(6), Number(v) / 100,
    bv === '' ? null : Number(bv) / 100, p, e, good ? 0 : 1, name,
    +(good ? 1000 / p : spectralDistance(type, Number(v) / 100, bv === '' ? null : Number(bv) / 100)).toPrecision(4)];
});
writeFileSync(new URL('../assets/stars/bsc5.json', import.meta.url), `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
console.log(`${rows.length} estrelas; ${rows.filter((r) => r[7] === 0).length} com distância confiável`);
