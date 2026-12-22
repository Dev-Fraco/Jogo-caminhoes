/**
 * Órbitas de luas e planetas anões: elipse em precessão com termos periódicos de longitude, ajustada aos
 * vetores da NASA/JPL Horizons de 2020 a 2045 (tools/fit-moons.py; o erro de cada uma está em orbits.json).
 */
import data from '../data/orbits.json' with { type: 'json' };
import { DAY, DEG } from '../core/constants.js';
import { cross, scale } from '../core/vec3.js';

export const ORBITS = data.bodies;

/** Base do plano de referência: x no nó sobre o equador ICRF, z no polo. */
const frames = Object.fromEntries(Object.entries(ORBITS).map(([id, o]) => {
  const a = o.ra * DEG, d = o.dec * DEG, pole = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  const x = [-Math.sin(a), Math.cos(a), 0];
  return [id, [x, cross(pole, x), pole]];
}));
const toICRF = (id, [x, y, z]) => { const [a, b, c] = frames[id]; return [0, 1, 2].map((i) => a[i] * x + b[i] * y + c[i] * z); };

function meanLongitude(o, t) {
  let L = o.L + ((o.n * t) % 360) + o.L2 * t * t + o.L3 * t * t * t;
  for (const [f, A, B] of o.terms) L += A * Math.sin(f * DEG * t) + B * Math.cos(f * DEG * t);
  return L * DEG;
}
/** Ponto na órbita (unidades de r) a uma longitude u contada do nó. */
function inPlane(o, t, u) {
  const O = (o.O + o.dO * t) * DEG, i = o.i * DEG;
  return [Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * Math.cos(i), Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * Math.cos(i), Math.sin(u) * Math.sin(i)];
}
function position(id, t) {
  const o = ORBITS[id], w = (o.w + o.dw * t) * DEG, M = meanLongitude(o, t) - w;
  let E = M + o.e * Math.sin(M);
  for (let k = 0; k < 8; k++) { const d = (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-13) break; }
  const nu = 2 * Math.atan2(Math.sqrt(1 + o.e) * Math.sin(E / 2), Math.sqrt(1 - o.e) * Math.cos(E / 2));
  return toICRF(id, scale(inPlane(o, t, nu + w - (o.O + o.dO * t) * DEG), o.a * 1e3 * (1 - o.e * Math.cos(E))));
}
/** Posição (m) e velocidade (m/s) em relação ao astro principal, ICRF; `days` = dias desde J2000. */
export function orbitState(id, days) {
  const t = days - data.epoch, h = 5;
  const p = position(id, t), a = position(id, t - h / DAY), b = position(id, t + h / DAY);
  return { p, v: b.map((x, i) => (x - a[i]) / (2 * h)) };
}
/** Rotação síncrona: polo na normal da órbita, longitude 0 voltada para o planeta (em média). */
export function orbitAxes(id, days) {
  const o = ORBITS[id], t = days - data.epoch, u = meanLongitude(o, t) - (o.O + o.dO * t) * DEG;
  const out = toICRF(id, inPlane(o, t, u)), ahead = toICRF(id, inPlane(o, t, u + Math.PI / 2));
  return { pole: cross(out, ahead), x: scale(out, -1) };
}
