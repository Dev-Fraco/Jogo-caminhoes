/**
 * Pneu com escorregamento combinado.
 *
 * As duas direções são normalizadas pelo ponto de força máxima; o tamanho do vetor resultante (`use`) diz quanto da
 * aderência está em uso: 1 = pico, acima de 1 = deslizando. A força segue a direção do escorregamento, então frear e
 * virar disputam a mesma aderência. A curva é a "fórmula mágica" de Pacejka reduzida aos termos C (forma) e B (rigidez).
 */
export function tyreCurve(use, falloff) {
  // C escolhido para que a força, com deslizamento infinito, valha (1 - falloff) do pico; B põe o pico em use = 1.
  const c = 2 - (2 / Math.PI) * Math.asin(1 - falloff);
  const b = Math.tan(Math.PI / (2 * c));
  return Math.sin(c * Math.atan(b * use));
}

/** Pré-calcula C e B, que não mudam durante a simulação. */
export function prepareTyre(spec) {
  const c = 2 - (2 / Math.PI) * Math.asin(1 - spec.falloff);
  return { ...spec, c, b: Math.tan(Math.PI / (2 * c)) };
}

/** Atrito máximo com a carga dada. Cai com a carga: por isso transferir peso custa aderência ao eixo. */
export function tyreGrip(tyre, load) {
  return tyre.grip * Math.max(0.55, 1 - tyre.loadSensitivity * (load - tyre.load));
}

/**
 * @param {{ fx: number, fy: number, use: number }} out
 * @param {number} slip escorregamento longitudinal (positivo acelerando)
 * @param {number} angle tangente do ângulo de deriva (positivo empurra para a esquerda)
 * @param {number} load carga vertical (N)
 * @param {number} camber inclinação (rad), positiva quando inclina a roda para a esquerda
 * @param {number} surface multiplicador do piso e das condições do pneu
 */
export function tyreForce(out, tyre, slip, angle, load, camber, surface) {
  if (load <= 0) {
    out.fx = out.fy = out.use = 0;
    return out;
  }
  // A cambagem desloca o ponto neutro da deriva e, longe do ideal, reduz a área de contato.
  const sx = slip / tyre.peakSlip;
  const sy = (angle + camber * 0.12) / tyre.peakAngle;
  const use = Math.hypot(sx, sy);
  out.use = use;
  const contact = 1 - 3 * (Math.abs(camber) - 0.045) ** 2;
  const force = tyreGrip(tyre, load) * surface * contact * load * Math.sin(tyre.c * Math.atan(tyre.b * use));
  const inv = use > 1e-6 ? force / use : 0;
  out.fx = sx * inv * tyre.longitudinal;
  out.fy = sy * inv;
  return out;
}
