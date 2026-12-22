/**
 * Movimento dentro dos outros sistemas estelares: elipses de Kepler a partir dos elementos medidos.
 * Posições locais: metros no ICRF a partir do baricentro do sistema. A distância até o Sol entra em CelestialSystem, em ponto fixo.
 */
import { DAY } from '../core/constants.js';
import { add, addScaled, cross, normalize, scale } from '../core/vec3.js';
import { STAR_BODY_BY_ID, SYSTEM_BY_ID, seeded } from '../data/starSystems.js';

/** Norte, leste e linha de visada (para longe do Sol) na direção do sistema: é neles que os elementos são publicados. */
const triads = new Map();
function triad(system) {
  let t = triads.get(system.id);
  if (!t) { const away = system.direction, east = normalize(cross([0, 0, 1], away)); triads.set(system.id, t = { north: cross(away, east), east, away }); }
  return t;
}
export function eccentricAnomaly(M, e) {
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 12; i++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-14) break; }
  return E;
}
/** Vetor relativo e velocidade de uma órbita {a, e, i, node, peri, period (d), epoch (d J2000 do periastro)}. */
export function keplerState(o, days, { north, east, away }) {
  const n = (2 * Math.PI) / (o.period * DAY), turns = (days - o.epoch) / o.period, E = eccentricAnomaly((turns - Math.floor(turns)) * 2 * Math.PI, o.e);
  const c = Math.cos(E), s = Math.sin(E), b = Math.sqrt(1 - o.e * o.e), rate = n / (1 - o.e * c);
  const cw = Math.cos(o.peri), sw = Math.sin(o.peri), cn = Math.cos(o.node), sn = Math.sin(o.node), ci = Math.cos(o.i), si = Math.sin(o.i);
  const axis = (x, y) => addScaled(addScaled(scale(north, x * cn - y * sn * ci), east, x * sn + y * cn * ci), away, y * si);
  const P = axis(cw, sw), Q = axis(-sw, cw);          // para o periastro e 90° adiante
  return { p: add(scale(P, o.a * (c - o.e)), scale(Q, o.a * b * s)), v: add(scale(P, -o.a * s * rate), scale(Q, o.a * b * c * rate)) };
}
/** {p, v} local do astro no dia `days` (J2000). */
export function starBodyState(id, days) {
  const b = STAR_BODY_BY_ID[id], system = SYSTEM_BY_ID[b.system], axes = triad(system);
  if (b.kind === 'estrela') {
    if (!system.pair) return { p: [0, 0, 0], v: [0, 0, 0] };
    const r = keplerState(system.pair, days, axes), k = b.parent ? 1 - system.pair.share : -system.pair.share;
    return { p: scale(r.p, k), v: scale(r.v, k) };
  }
  const r = keplerState(b.orbit, days, axes);
  if (b.orbit.barycentric) return r;
  const host = starBodyState(b.parent, days);
  return { p: add(host.p, r.p), v: add(host.v, r.v) };
}
/**
 * Rotação suposta (não há medida): planetas a menos de 0,25 UA mostram sempre a mesma face à estrela; os outros giram em 10 a 40 h.
 * Polo perpendicular à órbita.
 */
export function starBodySpin(id, days) {
  const b = STAR_BODY_BY_ID[id];
  if (b.kind === 'estrela') return { pole: [0, 0, 1], x: [1, 0, 0] };
  const s = keplerState(b.orbit, days, triad(SYSTEM_BY_ID[b.system])), pole = normalize(cross(s.p, s.v)), toStar = normalize(scale(s.p, -1));
  if (b.measured.a < 0.25) return { pole, x: toStar };
  const start = normalize(cross(pole, [0.31, 0.52, 0.79])), W = 2 * Math.PI * (((days * 24) / (10 + 30 * seeded(id))) % 1);
  return { pole, x: addScaled(scale(start, Math.cos(W)), cross(pole, start), Math.sin(W)) };
}
