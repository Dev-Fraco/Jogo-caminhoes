const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Valor de um eixo (-1 a 1) depois de zona morta e curva. A saída começa em zero logo após a zona morta, sem salto.
 * @param {number} response expoente: 1 proporcional, acima de 1 suave no centro
 */
export function shapeAxis(value, deadzone = 0, response = 1) {
  const size = Math.abs(clamp(value, -1, 1));
  if (size <= deadzone) return 0;
  return Math.sign(value) * ((size - deadzone) / (1 - deadzone)) ** response;
}

/** Curva de pedal: extremos fixos, meio do curso mais ou menos sensível. */
export const shapePedal = (value, sensitivity) => clamp(value, 0, 1) ** (1 / sensitivity);

/**
 * Parte do esterço máximo disponível para comando analógico de curso curto (celular inclinado, alavanca de controle).
 * Em alta, poucos graus de roda já levam o pneu ao limite; sem isto, um milímetro de dedo jogaria o carro para fora.
 * O volante USB tem curso de verdade e não passa por aqui.
 */
export function steeringRange(speed) {
  const t = clamp((speed - 12) / 58, 0, 1);
  return 1 - 0.62 * t * (2 - t);
}
