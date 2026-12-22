/** Mecânica orbital de dois corpos. */
import { addScaled, cross, dot, length, scale } from '../core/vec3.js';

export const circularSpeed = (gm, r) => Math.sqrt(gm / r);
export const escapeSpeed = (gm, r) => Math.sqrt((2 * gm) / r);

/**
 * Elementos a partir do estado (r, v) relativo ao astro.
 * @returns {{a:number,e:number,periapsis:number,apoapsis:number,period:number,bound:boolean}}
 */
export function orbitFromState(r, v, gm) {
  const R = length(r), energy = dot(v, v) / 2 - gm / R;
  const h = cross(r, v);
  const eVec = addScaled(scale(cross(v, h), 1 / gm), r, -1 / R);
  const e = length(eVec);
  const bound = energy < 0;
  const periapsis = dot(h, h) / gm / (1 + e);
  const a = -gm / (2 * energy);
  return { a, e, periapsis, bound, apoapsis: bound ? a * (1 + e) : Infinity,
    period: bound ? 2 * Math.PI * Math.sqrt(a ** 3 / gm) : Infinity };
}
