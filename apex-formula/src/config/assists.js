/** Anti-giro (auxílio de jogo). Ângulos em radianos. */
export const ANTI_SPIN = Object.freeze({
  /** Deriva livre: até aqui o carro se comporta sozinho (5°). */
  free: 0.087,
  /** Quanto antecipa a deriva (s). */
  preview: 0.16,
  /** Aceleração de giro por radiano além do limite (1/s²). */
  gain: 70,
  /** Aceleração de giro máxima (rad/s²). */
  max: 24,
  /** Velocidade mínima (m/s). */
  from: 4,
  /** Deriva a partir da qual desiste: o carro já está de costas (rad). */
  lost: 2.3,
});
