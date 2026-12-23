/**
 * Parâmetros físicos do monoposto. Unidades SI. Origem e confiança de cada valor: docs/PARAMETROS.md
 *
 * Referencial do carro: +X esquerda, +Y cima, +Z frente. Origem no chão, embaixo do centro de gravidade, com o carro parado.
 * Ordem das rodas em todo vetor de 4 posições: dianteira esquerda, dianteira direita, traseira esquerda, traseira direita.
 */
const deg = Math.PI / 180;
const rpm = Math.PI / 30;

export const CAR = Object.freeze({
  /** Com piloto e 30 kg de combustível; o peso real acompanha o tanque (config/powertrain.js). */
  mass: 830,
  wheelbase: 3.4,
  /** Fração do peso no eixo dianteiro com o carro parado. */
  frontWeight: 0.455,
  cgHeight: 0.28,
  /** Momentos de inércia (kg·m²): arfagem (x), guinada (y), rolagem (z). */
  inertia: { x: 980, y: 1080, z: 140 },
  /** Altura do assoalho no referencial do carro; a altura real vem do setup. */
  floorY: 0.05,

  front: {
    track: 1.62, radius: 0.36, width: 0.305, unsprungMass: 21, wheelInertia: 1.25,
    tyre: {
      stiffness: 290e3, damping: 900,
      /** Atrito máximo com a carga de referência, e quanto cai por newton a mais (sensibilidade à carga). */
      grip: 1.98, load: 4000, loadSensitivity: 5.6e-5,
      /** Tangente do ângulo de deriva e escorregamento longitudinal em que a força é máxima. */
      peakAngle: 0.105, peakSlip: 0.1,
      /** Aderência acelerando e freando em relação à lateral. Calibrada por 0–100 km/h e distância de frenagem. */
      longitudinal: 0.95,
      /** 1 = o pneu perde toda a força quando desliza muito; 0 = nunca perde. */
      falloff: 0.22,
      relaxationLat: 0.32, relaxationLong: 0.2,
    },
  },
  rear: {
    track: 1.54, radius: 0.36, width: 0.405, unsprungMass: 24, wheelInertia: 1.55,
    tyre: {
      stiffness: 310e3, damping: 1000,
      grip: 1.96, load: 4000, loadSensitivity: 5.0e-5,
      peakAngle: 0.1, peakSlip: 0.105,
      longitudinal: 0.95,
      falloff: 0.2,
      relaxationLat: 0.34, relaxationLong: 0.22,
    },
  },

  suspension: {
    /** Curso a partir da posição parada até os batentes (m) e rigidez deles (N/m). */
    bump: 0.05, droop: 0.045, stopStiffness: 1.1e6,
  },

  /** Prancha sob o assoalho: raspa no chão quando o carro abaixa demais. `z` são os pontos de apoio. */
  plank: { stiffness: 1.6e6, damping: 14e3, friction: 0.22, halfWidth: 0.28, z: [1.35, -1.25] },

  steering: {
    /** Esterço máximo das rodas dianteiras e velocidade máxima da cremalheira. */
    maxAngle: 19 * deg, maxRate: 95 * deg,
    /** Giro do volante para o esterço máximo (usado no cockpit, Etapa 4). */
    wheelAngle: 170 * deg,
    /** 1 = geometria de Ackermann completa; 0 = rodas paralelas. */
    ackermann: 0.35,
  },

  brakes: {
    /** Torque somado das quatro rodas com o pedal no fundo (N·m). */
    maxTorque: 21500,
    /** Torque máximo que o controle de estabilidade põe na roda dianteira de fora (N·m). */
    stability: 3200,
  },

  aero: {
    /** Coeficiente × área (m²) de cada parte com o setup de referência; `z` é onde a força atua. */
    frontWing: { lift: 1.17, drag: 0.17, z: 2.55 },
    rearWing: { lift: 1.27, drag: 0.36, z: -2.15 },
    floor: { lift: 2.9, z: -0.2 },
    bodyDrag: 0.72,
    dragHeight: 0.38,
    sideArea: 1.5,
    /** Efeito solo: ganho por metro ao abaixar, em torno da altura de referência; abaixo de `stallHeight` o fluxo se perde. */
    groundEffect: { height: 0.045, gain: 7, max: 1.18, min: 0.45, stallHeight: 0.012 },
    /** Vácuo: quanto do arrasto e da sustentação some colado atrás de outro carro. A asa dianteira sofre mais que o resto. */
    wake: { drag: 0.32, front: 0.3, rest: 0.18 },
    /** Abertura dos radiadores (setup): arrasto a mais, totalmente abertos. */
    radiatorDrag: 0.07,
    /** Fração de sustentação e arrasto da asa traseira que some com o flap aberto, e tempo para abrir (s). */
    drs: { lift: 0.5, drag: 0.62, time: 0.18 },
  },

  engine: {
    /** Torque no virabrequim (N·m) por rotação, só do motor a combustão; o elétrico está em config/powertrain.js. */
    torque: [[0, 160], [3000, 270], [4500, 360], [6000, 440], [7500, 515], [9000, 560], [10500, 566], [11500, 530], [12200, 482], [12800, 420], [14000, 250]],
    idle: 4000 * rpm,
    limiter: 12500 * rpm,
    /** Folga para religar a injeção depois do corte. */
    limiterBand: 150 * rpm,
    inertia: 0.045,
    /** Torque de atrito e bombeamento com o pé fora: constante + proporcional à rotação. */
    brakeBase: 28, brakePerSpeed: 0.062,
    /** Tempo de resposta do torque ao pedal (s). */
    response: 0.035,
  },

  transmission: {
    efficiency: 0.95,
    clutchTorque: 980,
    /** A embreagem automática começa a acoplar aqui e termina de acoplar no segundo valor. */
    clutchBite: 4300 * rpm, clutchFull: 9500 * rpm,
    upshiftTime: 0.045, downshiftTime: 0.075,
    /** Reduções que passariam disto são recusadas. */
    overRev: 13000 * rpm,
    gearboxInertia: 0.012,
    reverseRatio: 13,
  },
});

/** Ajustes do piloto. Todos entram na física. Nomes e explicações: config/setupGuide.js */
export const DEFAULT_SETUP = Object.freeze({
  frontWing: 25, rearWing: 25, // cliques, 0 a 50
  rideHeightFront: 0.052, rideHeightRear: 0.078, // m
  springFront: 300e3, springRear: 250e3, // N/m na roda
  antiRollFront: 70e3, antiRollRear: 60e3, // N/m de diferença entre as rodas do eixo
  bumpFront: 7500, bumpRear: 7000, reboundFront: 11000, reboundRear: 10500, // N·s/m na roda
  camberFront: -3 * deg, camberRear: -1.5 * deg,
  toeFront: -0.1 * deg, toeRear: 0.15 * deg, // positivo = convergente
  brakeBias: 0.565, brakePressure: 1,
  diffPreload: 80, diffPower: 0.32, diffCoast: 0.4, // N·m e fração do torque
  finalDrive: 1,
  pressureFL: 1.62, pressureFR: 1.62, pressureRL: 1.45, pressureRR: 1.45, // bar, com o pneu na temperatura da manta
  radiator: 0.4, // abertura, 0 a 1
  gears: Object.freeze([15.1, 11.75, 9.5, 7.95, 6.85, 6.0, 5.32, 4.76]), // rotação do motor / rotação da roda
});

/** Limites aceitos: fora deles o valor é trazido para a borda. */
export const SETUP_LIMITS = Object.freeze({
  frontWing: [0, 50], rearWing: [0, 50],
  rideHeightFront: [0.035, 0.07], rideHeightRear: [0.045, 0.1],
  springFront: [180e3, 420e3], springRear: [150e3, 380e3],
  antiRollFront: [0, 260e3], antiRollRear: [0, 200e3],
  bumpFront: [3000, 12000], bumpRear: [3000, 12000], reboundFront: [4000, 14000], reboundRear: [4000, 14000],
  camberFront: [-3.5 * deg, 0], camberRear: [-2.5 * deg, 0],
  toeFront: [-0.5 * deg, 0.5 * deg], toeRear: [-0.2 * deg, 0.6 * deg],
  brakeBias: [0.5, 0.7], brakePressure: [0.7, 1],
  diffPreload: [0, 300], diffPower: [0, 1], diffCoast: [0, 1],
  finalDrive: [0.88, 1.12],
  pressureFL: [1.3, 1.9], pressureFR: [1.3, 1.9], pressureRL: [1.15, 1.75], pressureRR: [1.15, 1.75],
  radiator: [0, 1],
});

/** Aderência e resistência ao rolamento dos pneus lisos secos em cada piso, relativas ao asfalto. */
export const TYRE_SURFACES = Object.freeze({
  asphalt: { grip: 1, rolling: 0.013 },
  paintedRunoff: { grip: 0.94, rolling: 0.014 },
  concrete: { grip: 0.9, rolling: 0.014 },
  kerb: { grip: 0.93, rolling: 0.016 },
  grass: { grip: 0.4, rolling: 0.07 },
});

export function sanitizeSetup(raw = {}) {
  const out = { ...DEFAULT_SETUP };
  for (const [key, [min, max]] of Object.entries(SETUP_LIMITS)) {
    if (Number.isFinite(raw[key])) out[key] = Math.min(max, Math.max(min, raw[key]));
  }
  if (Array.isArray(raw.gears) && raw.gears.length === 8 && raw.gears.every((r, i, a) => r >= 3.5 && r <= 18 && (i === 0 || r < a[i - 1]))) out.gears = [...raw.gears];
  return out;
}
