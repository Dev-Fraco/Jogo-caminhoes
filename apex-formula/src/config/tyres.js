/**
 * Compostos e comportamento térmico dos pneus. Temperaturas em °C, pressão em bar, água em mm de lâmina.
 * O médio seco e na temperatura certa é a referência (aderência 1). Origem de cada valor: docs/PARAMETROS.md
 *
 * window: faixa de temperatura sem perda; heat: quanto do atrito vira calor na borracha;
 * life: energia de atrito (MJ) que gasta o pneu inteiro; water: [lâmina, aderência] no asfalto; plane: velocidade (m/s) em que
 * o pneu começa a flutuar com 1 mm de água.
 */
export const COMPOUNDS = Object.freeze({
  soft: {
    label: 'Macio', short: 'S', color: 0xe23b32, grip: 1.018, window: [76, 112], heat: 1.08, life: 14,
    water: [[0, 1], [0.1, 0.84], [0.3, 0.68], [1, 0.52], [2.5, 0.4]], plane: 48,
  },
  medium: {
    label: 'Médio', short: 'M', color: 0xf2c230, grip: 1, window: [80, 118], heat: 1, life: 24,
    water: [[0, 1], [0.1, 0.83], [0.3, 0.67], [1, 0.51], [2.5, 0.39]], plane: 48,
  },
  hard: {
    label: 'Duro', short: 'H', color: 0xf0f0f0, grip: 0.982, window: [87, 126], heat: 0.93, life: 40,
    water: [[0, 1], [0.1, 0.82], [0.3, 0.65], [1, 0.5], [2.5, 0.38]], plane: 48,
  },
  intermediate: {
    label: 'Intermediário', short: 'I', color: 0x35b04a, grip: 1, window: [48, 88], heat: 1, life: 20,
    water: [[0, 0.93], [0.1, 0.92], [0.3, 0.88], [1, 0.8], [2.5, 0.62]], plane: 74,
  },
  wet: {
    label: 'Chuva', short: 'W', color: 0x2f7de0, grip: 1, window: [38, 76], heat: 1, life: 18,
    water: [[0, 0.87], [0.1, 0.87], [0.3, 0.86], [1, 0.82], [2.5, 0.74]], plane: 122,
  },
});

export const TYRE_MODEL = Object.freeze({
  /** Temperatura em que o pneu sai da manta. */
  blanket: { slick: 90, rain: 60 },
  /** Capacidade térmica (J/K) da banda de rodagem e da carcaça com o ar; condução entre elas (W/K). */
  tread: 5200, carcass: 15000, conduction: 260,
  /** Parte da potência do escorregamento que fica na borracha; o resto vai para o asfalto. */
  slipShare: 0.42,
  /** Calor da deformação ao rolar, em fração de carga × velocidade. */
  flex: 0.0066,
  /** Troca com o ar (W/K): parado e por m/s; com o asfalto por newton de carga; `rim`: carcaça e aro com o ar, por m/s; a água multiplica. */
  air: 9, airPerSpeed: 0.62, road: 0.0036, rim: 0.12, waterCooling: 1.6,
  /** Calor que o disco de freio passa para a roda (W/K). */
  brake: 0.55,
  /** Peso da banda e da carcaça na temperatura que decide a aderência. */
  surfaceWeight: 0.4,
  /** Perda de aderência fora da janela: (°C fora ÷ escala)². */
  coldScale: 105, hotScale: 88, minimum: 0.55,
  /** Pressão ideal com o pneu quente e quanto a aderência cai com o quadrado do erro relativo. */
  idealPressure: { front: 1.62, rear: 1.45 }, pressureLoss: 1.3,
  /** Queda gradual até a borda do penhasco e queda depois dele. */
  wearLoss: 0.05, cliff: 0.72, cliffLoss: 0.26,
  /** Superaquecido, gasta mais: fator por °C acima da janela. */
  hotWear: 0.035,
  /** Furado: o que sobra de aderência, o raio perdido (m) e a resistência ao rolar. */
  flat: { grip: 0.45, radius: 0.03, rolling: 0.07 },
});

/** Pedaços escorregadios quando molhados, além do asfalto. */
export const WET_SURFACE = Object.freeze({ kerb: 0.72, paintedRunoff: 0.82, grass: 0.7, concrete: 0.95, asphalt: 1 });
