/**
 * Como a energia de uma batida vira dano em cada peça. Severidade é a variação de velocidade (m/s) absorvida pelo carro.
 * `most`: dano máximo de cada peça no nível escolhido.
 */
export const DAMAGE_LEVELS = Object.freeze({
  off: { label: 'Desligados', scale: 0, most: 0, mechanical: false },
  light: { label: 'Leves', scale: 0.45, most: 0.5, mechanical: false },
  full: { label: 'Completos', scale: 1, most: 1, mechanical: true },
});
/** from: abaixo disto a peça aguenta; to: destrói. */
export const PARTS = Object.freeze({
  frontWing: { label: 'Asa dianteira', from: 0.8, to: 6 },
  rearWing: { label: 'Asa traseira', from: 1.6, to: 9 },
  floor: { label: 'Assoalho', from: 2, to: 16 },
  suspension: { label: 'Suspensão', from: 2.4, to: 13 },
  engine: { label: 'Motor', from: 8, to: 30 },
});
/** O que cada peça destruída tira do carro. */
export const DAMAGE_EFFECT = Object.freeze({
  frontWing: { lift: 0.85, drag: 0.35 }, rearWing: { lift: 0.8, drag: 0.4 }, floor: 0.4,
  toe: 0.045, suspensionGrip: 0.22, enginePower: 0.6,
  /** Severidade que fura o pneu da roda atingida (chance cresce entre os dois valores). */
  puncture: [5, 14],
});
