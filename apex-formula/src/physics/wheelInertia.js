/**
 * Massa e momentos de inércia de uma roda com o eixo de giro em +Y local.
 * `axleFactor` é k em I = k·m·r²: 0,5 seria um disco maciço e 1,0 um aro fino. Roda com pneu fica no meio.
 */
export function wheelMassProperties({ mass, radius, width, axleFactor }) {
  const axle = axleFactor * mass * radius * radius;
  // Teorema dos eixos perpendiculares para a parte plana + termo da largura.
  const transverse = axle / 2 + (mass * width * width) / 12;
  return { mass, inertia: { x: transverse, y: axle, z: transverse } };
}

/** Aceleração teórica (m/s²) de uma roda rolando sem escorregar numa rampa de `angle` radianos. */
export function rollingAcceleration(gravity, angle, axleFactor) {
  return (gravity * Math.sin(angle)) / (1 + axleFactor);
}
