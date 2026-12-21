/** Medidas da cidade (em metros). 1 unidade do Three.js = 1 metro. */
export const CITY = {
  /** Quarteirões por lado (a cidade é uma grade N x N). */
  BLOCKS: 12,
  /** Largura da rua (2 faixas em cada sentido de 3,5 m). */
  ROAD: 14,
  /** Lado do quarteirão, incluindo a calçada. */
  BLOCK: 64,
  /** Largura da calçada em volta do quarteirão. */
  SIDEWALK: 4,
  /** Altura do meio-fio. */
  CURB: 0.15,
  /** Terrenos por quarteirão em cada direção (2 = 4 terrenos por quarteirão). */
  LOTS_PER_SIDE: 2,
  /** Folga entre terrenos vizinhos (vira a "divisa" visível). */
  LOT_GAP: 0.6,
  /** Quarteirões (i, j) fundidos no Lote Central gigante (as ruas entre eles somem). */
  MEGA: { from: 5, to: 6 },
  /** Distância do centro do cruzamento até a faixa de pedestres e a linha de retenção. */
  CROSSWALK_FROM: 7.6,
  CROSSWALK_TO: 11,
  STOP_LINE: 11.6,
  /** Deslocamento das faixas de rolamento a partir do eixo da rua. */
  LANES: [1.75, 5.25],
} as const;

export const PITCH = CITY.BLOCK + CITY.ROAD;
/** Metade da distância entre as ruas da borda (eixo a eixo). */
export const HALF = (CITY.BLOCKS / 2) * PITCH;

/** Preços em reais. */
export const PRICES = {
  LOT_MIN: 2_500,
  LOT_MAX: 45_000,
  MEGA: 2_000_000,
};

/** Semáforo: duração das fases em segundos. */
export const SIGNAL = { GREEN: 14, YELLOW: 3, ALL_RED: 1.5 };
