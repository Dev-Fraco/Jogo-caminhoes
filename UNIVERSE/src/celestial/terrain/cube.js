/** Projeção cubo-esfera compartilhada por malha, blocos de dados e shader. */
import { normalize } from '../../core/vec3.js';

/** normal, u, v por face, com u × v = normal (triângulos voltados para fora). */
export const FACES = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]],
  [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];
export const facePoint = (face, u, v) => {
  const [n, a, b] = FACES[face];
  return normalize([n[0] + a[0] * u + b[0] * v, n[1] + a[1] * u + b[1] * v, n[2] + a[2] * u + b[2] * v]);
};
/** Direção → [face, u, v]. */
export function toFace(d) {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]);
  const face = x >= y && x >= z ? (d[0] > 0 ? 0 : 1) : y >= z ? (d[1] > 0 ? 2 : 3) : (d[2] > 0 ? 4 : 5);
  const [n, a, b] = FACES[face], q = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
  return [face, (d[0] * a[0] + d[1] * a[1] + d[2] * a[2]) / q, (d[0] * b[0] + d[1] * b[1] + d[2] * b[2]) / q];
}
