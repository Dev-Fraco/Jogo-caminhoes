/** Regras e formatos de corrida. */
export const RACE = Object.freeze({
  /** Pontos dos dez primeiros. */
  points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
  /** Quantos passam de cada parte da classificação, com 22 carros. */
  cut: [16, 10],
  /** Segundos somados por queimar a largada. */
  jumpStart: 5,
  /** Espera no grid antes da primeira luz e intervalo entre luzes (s). */
  gridWait: 2.5, lightEvery: 1,
  /** As luzes apagam depois de um tempo sorteado nesta faixa (s). */
  hold: [0.4, 2.6],
  /** Depois do primeiro colocado, tempo máximo para os outros receberem a bandeirada (s). */
  finishWindow: 110,
});
export const LAP_OPTIONS = Object.freeze([1, 3, 5, 10, 20, 71]);
export const OPPONENT_OPTIONS = Object.freeze([21, 15, 9, 5]);
/** Ritmo dos adversários: fração da aderência que eles se permitem usar. Eles têm o mesmo carro em todos os níveis. */
export const DIFFICULTY = Object.freeze({
  beginner: { label: 'Iniciante', grip: 0.7, lapses: 1.6 },
  amateur: { label: 'Amador', grip: 0.8, lapses: 1.2 },
  professional: { label: 'Profissional', grip: 0.9, lapses: 1 },
  elite: { label: 'Elite', grip: 1, lapses: 0.6 },
});
/** Classificação: minutos de Q1, Q2 e Q3. Volta aberta antes do zero pode ser completada. */
export const QUALIFYING = Object.freeze({
  short: { label: 'Curta: 6, 5 e 4 minutos', minutes: [6, 5, 4] },
  full: { label: 'Completa: 18, 15 e 12 minutos', minutes: [18, 15, 12] },
  none: { label: 'Sem classificação', minutes: null },
});
/** Boxes: limite de 80 km/h entre as linhas (m/s), e curva e freada dos carros na faixa (m/s²). */
export const PIT = Object.freeze({ speed: 80 / 3.6, cornering: 13, braking: 11 });
