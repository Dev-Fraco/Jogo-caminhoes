/**
 * Tempo e pista. rain em mm/h; cloud de 0 (céu limpo) a 1 (fechado); air em °C.
 * Os tempos de molhar e secar são cerca de cinco vezes mais curtos que os reais, para a mudança caber numa corrida de poucas voltas.
 */
export const SKIES = Object.freeze({
  sun: { label: 'Sol', cloud: 0.1, rain: 0, air: 26 },
  cloudy: { label: 'Nublado', cloud: 0.75, rain: 0, air: 21 },
  light: { label: 'Chuva fraca', cloud: 0.9, rain: 3, air: 19 },
  heavy: { label: 'Chuva forte', cloud: 1, rain: 16, air: 17 },
});
/** O que se escolhe antes de sair. `variable` sorteia uma sequência de céus. */
export const WEATHER_OPTIONS = Object.freeze({ sun: 'Sol', cloudy: 'Nublado', light: 'Chuva fraca', heavy: 'Chuva forte', variable: 'Variável' });

export const WATER = Object.freeze({
  /** Lâmina de equilíbrio (mm) por mm/h de chuva e tempo (s) para chegar a ela. */
  perRain: 0.14, fill: 75,
  /** Secagem: tempo (s) com sol e com céu fechado. */
  drySun: 110, dryCloud: 220,
  /** No trilho, os pneus expulsam a água: fração que sobra com chuva e quanto mais rápido seca. */
  lineShare: 0.8, lineDry: 2.2,
  maximum: 2.6,
  /** Quanto as poças engrossam a lâmina nos pontos baixos do mapa de irregularidades. */
  puddle: 1.5,
  /** Lâmina (mm) a partir da qual a pista é declarada molhada: DRS proibido. */
  declared: 0.12,
});

export const ROAD_HEAT = Object.freeze({ sun: 19, rain: -2, time: 150 });
/** Duração (s) de cada fase do tempo variável. */
export const VARIABLE_PHASE = Object.freeze([70, 170]);
