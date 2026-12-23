/**
 * Parâmetros físicos globais. Unidades SI: metro, quilograma, segundo, newton, radiano.
 * 1 unidade do mundo = 1 metro. Eixos: +X leste, +Y cima, +Z sul (portanto -Z é norte).
 * Origem e grau de confiança de cada valor: docs/PARAMETROS.md
 */
export const PHYSICS = Object.freeze({
  /** Passo fixo da simulação (s). 120 Hz: a 330 km/h um carro anda 0,76 m por passo. */
  step: 1 / 120,
  /** Máximo de passos por quadro. 8 passos = o jogo segue em tempo real até 15 FPS. */
  maxStepsPerFrame: 8,
  gravity: 9.81,
  /** Massa específica do ar (kg/m³) ao nível do mar, 15 °C. Cada circuito poderá informar a sua. */
  airDensity: 1.225,
  solverIterations: 6,
});

/** Massa específica do ar (kg/m³) pela altitude (m) e temperatura (°C), atmosfera padrão. */
export function airDensityAt(altitude, celsius) {
  const pressure = 101325 * (1 - 2.25577e-5 * altitude) ** 5.25588;
  return pressure / (287.05 * (celsius + 273.15));
}

/**
 * Superfícies. `friction` é o coeficiente de atrito de Coulomb usado entre corpos rígidos
 * (objetos soltos, carenagem raspando no chão). NÃO é a aderência dos pneus dos carros, que está em `TYRE_SURFACES` (config/car.js).
 */
export const SURFACES = Object.freeze({
  asphalt: { label: 'Asfalto', friction: 0.8, restitution: 0.1 },
  concrete: { label: 'Concreto', friction: 0.7, restitution: 0.1 },
  kerb: { label: 'Zebra', friction: 0.7, restitution: 0.1 },
  grass: { label: 'Grama', friction: 0.45, restitution: 0.05 },
  rubber: { label: 'Borracha', friction: 0.9, restitution: 0.3 },
  steel: { label: 'Aço', friction: 0.35, restitution: 0.1 },
});

/** Camadas de colisão. Cada bit é um grupo; ver `collisionGroups()`. */
export const LAYER = Object.freeze({
  TRACK: 1 << 0,
  BARRIER: 1 << 1,
  CAR: 1 << 2,
  PROP: 1 << 3,
});

/** Monta a máscara do Rapier: 16 bits de participação + 16 bits de filtro. */
export function collisionGroups(memberOf, collidesWith) {
  return ((memberOf & 0xffff) << 16) | (collidesWith & 0xffff);
}
