/** Combustível, energia elétrica e temperaturas do conjunto mecânico. Origem de cada valor: docs/PARAMETROS.md */
export const FUEL = Object.freeze({
  /** kg incluídos na massa de referência do carro (config/car.js). */
  reference: 30, capacity: 110,
  /** Energia por kg e parte dela que chega ao virabrequim. */
  energy: 43.5e6, efficiency: 0.5,
  /** Gasto médio de uma volta de corrida em Interlagos (kg), medido na simulação; usado para abastecer e prever autonomia. */
  perLap: 1.62,
});

export const ENERGY = Object.freeze({
  capacity: 4e6, // J
  /** Potência do motor elétrico entregando e recuperando (W) e torque máximo no virabrequim (N·m). */
  deploy: 120e3, harvest: 120e3, torque: 200,
  /** Recuperação pelo escape com o acelerador cheio (W). */
  exhaust: 34e3,
  charging: 0.92,
  /** Abaixo desta velocidade (m/s) não entrega; entre as duas de cima, no modo equilibrado, vai cortando. */
  from: 22, taper: [72, 84],
});
export const ENERGY_MODES = Object.freeze([
  { id: 'recharge', label: 'Recarregar', short: 'REC' },
  { id: 'balanced', label: 'Equilibrado', short: 'EQU' },
  { id: 'attack', label: 'Ataque', short: 'ATQ' },
]);

/**
 * Cada componente é uma massa que esquenta e esfria com o ar. `heat`: fração da potência que vira calor nele; `capacity` J/K;
 * `air` e `perSpeed`: troca com o ar (W/K e por m/s); `limit`: acima disto perde rendimento; `span`: °C até a perda máxima.
 */
export const COOLING = Object.freeze({
  engine: { label: 'Motor', start: 96, capacity: 62e3, heat: 0.36, air: 250, perSpeed: 40, limit: 122, span: 26, loss: 0.35 },
  gearbox: { label: 'Câmbio', start: 98, capacity: 26e3, heat: 0.035, air: 25, perSpeed: 3.3, limit: 138, span: 30, loss: 0.08 },
  battery: { label: 'Bateria', start: 38, capacity: 24e3, heat: 0.09, air: 30, perSpeed: 3.6, limit: 62, span: 12, loss: 0.8 },
});

export const BRAKES = Object.freeze({
  start: 420, capacity: 2100, air: 14, perSpeed: 1.05,
  /** Atrito do disco de carbono pela temperatura. */
  friction: [[0, 0.7], [120, 0.88], [250, 0.98], [400, 1], [950, 1], [1150, 0.84], [1400, 0.62]],
  /** Energia (MJ) que gasta uma pastilha inteira e perda de atrito com ela no fim. */
  life: 420, wearLoss: 0.22,
  hot: 1000,
});
