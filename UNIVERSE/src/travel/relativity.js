/** Cinemática da relatividade especial. Tudo em m/s. */
import { C } from '../core/constants.js';
import { addScaled, dot, length, scale } from '../core/vec3.js';

/** γ a partir da velocidade. */
export function gammaOf(v) {
  const b2 = (length(v) / C) ** 2;
  return 1 / Math.sqrt(1 - b2);
}
/**
 * Celeridade (velocidade própria) u = γv. É a variável integrada: cresce sem limite sob empuxo,
 * e a velocidade recuperada v = u/√(1+u²/c²) é sempre < c, por construção.
 */
export const celerity = (v) => scale(v, gammaOf(v));
export function velocityFromCelerity(u) {
  const w = length(u) / C;
  return scale(u, 1 / Math.sqrt(1 + w * w));
}
export const gammaFromCelerity = (u) => Math.hypot(1, length(u) / C);

/**
 * Composição de velocidades de Einstein: velocidade de um objeto no referencial B, dada a sua
 * velocidade `v` em A e a velocidade `w` de B em relação a A.
 */
export function velocityInFrame(v, w) {
  const w2 = dot(w, w);
  if (w2 === 0) return [...v];
  const g = 1 / Math.sqrt(1 - w2 / (C * C));
  const vw = dot(v, w);
  const k = 1 / (1 - vw / (C * C));
  const along = (g / (g + 1)) * (vw / (C * C)) - 1;
  return scale(addScaled(scale(v, 1 / g), w, along), k);
}
