import { CAR } from '../config/car.js';

/** Desempenho usado para calcular a velocidade do piloto automático, com folga em relação ao limite do carro. */
export function pilotProfile(airDensity, { grip = 1.72, brakeGrip = 1.62 } = {}) {
  const q = airDensity / 2;
  return { grip, brakeGrip, downforce: q * 5.3, drag: q * 1.27, power: 560e3, mass: CAR.mass, top: 95 };
}
