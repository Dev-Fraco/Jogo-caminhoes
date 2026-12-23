/** Medidas do campo de provas, em metros. Fonte única para a física e para o desenho. */
const deg = (d) => (d * Math.PI) / 180;

export const LAYOUT = Object.freeze({
  asphalt: { width: 40, length: 160, centerZ: -20, thickness: 1 },
  grass: { size: 900, drop: 0.03 },
  ramp: { x: -12.3, width: 7.4, length: 24, bottomZ: -10, angle: deg(8) },
  kerb: { x: -15.4, z: -31, width: 1.4, length: 18, height: 0.05, ridge: 0.15, ridgeDepth: 0.015, stripe: 1.5 },
  wall: { z: -40, blocks: 9, blockLength: 4, height: 1.1, baseThickness: 0.6, topThickness: 0.25 },
  /** Barreira de pneus de rua empilhados. */
  tyreWall: { z: -38.6, columns: 10, rows: 2, layers: 5, radius: 0.31, width: 0.2, mass: 8.5 },
  sled: { startZ: 55, size: [1.7, 0.5, 3.4], mass: 800, thrust: 60000, throttleGain: 30, cutoffDistance: 3, dragArea: 1.1 },
});

/**
 * Rodas de ensaio com medidas de monoposto moderno (aro 18"). Massa e `axleFactor` são estimativas; ver docs/PARAMETROS.md.
 */
export const WHEELS = Object.freeze({
  front: { radius: 0.36, width: 0.305, mass: 20, axleFactor: 0.7 },
  rear: { radius: 0.36, width: 0.405, mass: 23, axleFactor: 0.7 },
});

export const RAMP_WHEELS = Object.freeze([
  { kind: 'front', x: -14.7 },
  { kind: 'front', x: -13.1 },
  { kind: 'rear', x: -11.5 },
  { kind: 'rear', x: -9.9 },
]);
