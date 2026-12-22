/**
 * Astros do Sistema Solar conhecidos pela fundação. Posição NÃO está aqui: vem de Ephemeris.
 *
 * gm (m³/s²): JPL DE440 (Park et al. 2021); sistemas planetários com luas, exceto Terra e Lua.
 * radius (m): raio médio volumétrico, IAU WGCCRE / NASA NSSDC Planetary Fact Sheets.
 * albedo: albedo geométrico visual, NASA NSSDC.
 *
 * detail: 'superficie' = relevo e cor em blocos (PlanetView); 'esfera' = mapa global sobre a forma real (BallView).
 * Luas: raios e gm de JPL Planetary Satellite Physical Parameters; planetas anões: JPL SBDB, Dawn e New Horizons.
 * surface: o que a interface informa sobre a origem da imagem. air: atmosfera sentida pela nave (ver CelestialSystem.air).
 * tone: fator que leva a média do mapa de cor ao albedo medido. haze: névoa no limbo (escala em raios; ilustrativa).
 * equatorialRadius, flattening: WGS 84. maxHeight: ponto mais alto (Everest; borda de Engel'gardt, LRO).
 * floor: altitude mínima de voo sobre o solo (m). Regra de jogo: não há pouso fora da plataforma inicial.
 */
import { Category } from './categories.js';

const km = 1e3, km3 = 1e9;
const B = (o) => Object.freeze({ category: Category.CONFIRMED, detail: 'ponto', floor: 100 * km, ...o });

/** Luas desenhadas como esfera e gigantes gasosos. */
const M = (o) => B({ kind: 'satélite natural', detail: 'esfera', floor: Math.max(3 * km, 0.012 * o.radius), ...o });
const G = (o) => B({ kind: 'planeta', parent: 'sun', detail: 'esfera', look: 'gas', floor: 600 * km, surface: 'Topo das nuvens; mapa ilustrativo baseado em imagens reais', ...o });
const VOYAGER = 'Voyager 2 viu só o hemisfério sul; o norte é reconstrução ilustrativa';

export const BODIES = Object.freeze([
  B({ id: 'sun', name: 'Sol', kind: 'estrela', shines: true, parent: null, gm: 132712440041.279419 * km3, radius: 695_700 * km,
    albedo: 0, detail: 'superficie', floor: 350_000 * km, temperature: 5772 }),
  B({ id: 'mercury', name: 'Mercúrio', kind: 'planeta', parent: 'sun', gm: 22031.868551 * km3, radius: 2439.7 * km, albedo: 0.142,
    detail: 'superficie', floor: 60, maxHeight: 4600, minHeight: -5700, tone: 0.5, surface: 'Relevo e cor medidos pela MESSENGER' }),
  B({ id: 'venus', name: 'Vênus', kind: 'planeta', parent: 'sun', gm: 324858.592 * km3, radius: 6051.8 * km, albedo: 0.689,
    detail: 'esfera', look: 'nuvens', haze: { color: [1, 0.93, 0.74], scale: 0.0012 }, surface: 'Topo das nuvens; o padrão é procedural' }),
  B({ id: 'earth', name: 'Terra', kind: 'planeta', parent: 'sun', gm: 398600.435507 * km3, radius: 6371.0 * km, albedo: 0.434,
    equatorialRadius: 6378.137 * km, flattening: 1 / 298.257223563, maxHeight: 8849,
    detail: 'superficie', floor: 25, atmosphere: 'earth', ocean: true, clouds: true, air: { density: 1.225, scale: 7600 } }),
  B({ id: 'moon', name: 'Lua', kind: 'satélite natural', parent: 'earth', gm: 4902.800118 * km3, radius: 1737.4 * km, albedo: 0.12,
    detail: 'superficie', floor: 40, maxHeight: 10_800, minHeight: -9300, tone: 0.40 }),
  B({ id: 'mars', name: 'Marte', kind: 'planeta', parent: 'sun', gm: 42828.375816 * km3, radius: 3389.5 * km, albedo: 0.17,
    equatorialRadius: 3396.19 * km, flattening: 1 / 169.894, maxHeight: 21_300, minHeight: -8300, tone: 1.35, detail: 'superficie', extraLevels: 1, soil: true, floor: 40, atmosphere: 'mars',
    air: { density: 0.020, scale: 11_100, sound: 240 }, surface: 'Relevo medido pela Mars Global Surveyor, cor pelas Viking' }),
  M({ id: 'phobos', name: 'Fobos', parent: 'mars', gm: 7.087e-4 * km3, radius: 11.08 * km, albedo: 0.071, floor: 1.5 * km, surface: 'Forma real irregular aproximada por esfera; mosaico Mars Express' }),
  M({ id: 'deimos', name: 'Deimos', parent: 'mars', gm: 9.62e-5 * km3, radius: 6.2 * km, albedo: 0.068, floor: 1 * km, surface: 'Forma real irregular aproximada por esfera; mapa Viking' }),
  B({ id: 'ceres', name: 'Ceres', kind: 'planeta anão', parent: 'sun', gm: 62.6289 * km3, radius: 469.7 * km, albedo: 0.09, detail: 'esfera', floor: 8 * km, surface: 'Mosaico da sonda Dawn' }),
  B({ id: 'vesta', name: 'Vesta', kind: 'asteroide', parent: 'sun', gm: 17.288 * km3, radius: 261.4 * km, albedo: 0.42, detail: 'esfera', floor: 25 * km, surface: 'Forma real achatada aproximada por esfera; mosaico da Dawn' }),
  G({ id: 'jupiter', name: 'Júpiter', gm: 126712764.1 * km3, radius: 69_911 * km, albedo: 0.538, equatorialRadius: 71_492 * km, flattening: 0.06487, haze: { color: [0.75, 0.72, 0.68], scale: 0.0010 } }),
  M({ id: 'io', name: 'Io', parent: 'jupiter', gm: 5959.9155 * km3, radius: 1821.49 * km, albedo: 0.63, look: 'liso', surface: 'Mosaico Galileo e Voyager' }),
  M({ id: 'europa', name: 'Europa', parent: 'jupiter', gm: 3202.7121 * km3, radius: 1560.8 * km, albedo: 0.67, look: 'liso', surface: 'Mosaico Galileo e Voyager' }),
  M({ id: 'ganymede', name: 'Ganimedes', parent: 'jupiter', gm: 9887.8328 * km3, radius: 2631.2 * km, albedo: 0.43, surface: 'Mosaico Galileo e Voyager' }),
  M({ id: 'callisto', name: 'Calisto', parent: 'jupiter', gm: 7179.2834 * km3, radius: 2410.3 * km, albedo: 0.17, surface: 'Mosaico Galileo e Voyager' }),
  G({ id: 'saturn', name: 'Saturno', gm: 37940584.8418 * km3, radius: 58_232 * km, albedo: 0.499, equatorialRadius: 60_268 * km, flattening: 0.09796, rings: 'saturn', haze: { color: [0.95, 0.84, 0.6], scale: 0.0016 } }),
  M({ id: 'mimas', name: 'Mimas', parent: 'saturn', gm: 2.5035 * km3, radius: 198.2 * km, albedo: 0.962, surface: 'Mosaico Cassini' }),
  M({ id: 'enceladus', name: 'Encélado', parent: 'saturn', gm: 7.2104 * km3, radius: 252.1 * km, albedo: 1.375, look: 'liso', surface: 'Mosaico Cassini, cores atenuadas' }),
  M({ id: 'tethys', name: 'Tétis', parent: 'saturn', gm: 41.2135 * km3, radius: 531.1 * km, albedo: 1.229, surface: 'Mosaico Cassini, cores atenuadas' }),
  M({ id: 'dione', name: 'Dione', parent: 'saturn', gm: 73.1165 * km3, radius: 561.4 * km, albedo: 0.998, surface: 'Mosaico Cassini, cores atenuadas' }),
  M({ id: 'rhea', name: 'Reia', parent: 'saturn', gm: 153.9415 * km3, radius: 763.5 * km, albedo: 0.949, surface: 'Mosaico Cassini, cores atenuadas' }),
  M({ id: 'titan', name: 'Titã', parent: 'saturn', gm: 8978.1371 * km3, radius: 2574.76 * km, albedo: 0.22, look: 'nuvens', haze: { color: [0.55, 0.42, 0.62], scale: 0.016 }, floor: 320 * km, surface: 'Névoa laranja que esconde o solo; padrão procedural' }),
  M({ id: 'iapetus', name: 'Jápeto', parent: 'saturn', gm: 120.5151 * km3, radius: 734.3 * km, albedo: 0.28, surface: 'Mosaico Cassini' }),
  G({ id: 'uranus', name: 'Urano', gm: 5794556.4 * km3, radius: 25_362 * km, albedo: 0.488, equatorialRadius: 25_559 * km, flattening: 0.02293, rings: 'uranus', haze: { color: [0.6, 0.85, 0.95], scale: 0.0016 }, surface: 'Topo das nuvens; cor média real, padrão procedural' }),
  M({ id: 'miranda', name: 'Miranda', parent: 'uranus', gm: 4.3 * km3, radius: 235.8 * km, albedo: 0.32, surface: VOYAGER }),
  M({ id: 'ariel', name: 'Ariel', parent: 'uranus', gm: 83.5 * km3, radius: 578.9 * km, albedo: 0.53, surface: VOYAGER }),
  M({ id: 'umbriel', name: 'Umbriel', parent: 'uranus', gm: 85.1 * km3, radius: 584.7 * km, albedo: 0.26, surface: VOYAGER }),
  M({ id: 'titania', name: 'Titânia', parent: 'uranus', gm: 226.9 * km3, radius: 788.9 * km, albedo: 0.35, surface: VOYAGER }),
  M({ id: 'oberon', name: 'Oberon', parent: 'uranus', gm: 205.3 * km3, radius: 761.4 * km, albedo: 0.31, surface: VOYAGER }),
  G({ id: 'neptune', name: 'Netuno', gm: 6836527.10058 * km3, radius: 24_622 * km, albedo: 0.442, equatorialRadius: 24_764 * km, flattening: 0.01708, rings: 'neptune', haze: { color: [0.35, 0.58, 1], scale: 0.0014 }, surface: 'Topo das nuvens; cor média real, padrão procedural' }),
  M({ id: 'triton', name: 'Tritão', parent: 'neptune', gm: 1428.495 * km3, radius: 1353.4 * km, albedo: 0.719, look: 'liso', surface: 'Voyager 2; o norte nunca foi fotografado e aparece sem detalhe' }),
  B({ id: 'pluto', name: 'Plutão', kind: 'planeta anão', parent: 'sun', gm: 869.3 * km3, radius: 1188.3 * km, albedo: 0.52, detail: 'esfera', floor: 20 * km, surface: 'New Horizons; o extremo sul nunca foi fotografado e aparece sem detalhe' }),
  M({ id: 'charon', name: 'Caronte', parent: 'pluto', gm: 106.1 * km3, radius: 606 * km, albedo: 0.37, surface: 'New Horizons; o extremo sul nunca foi fotografado e aparece sem detalhe' }),
]);
export const BODY_BY_ID = Object.freeze(Object.fromEntries(BODIES.map((b) => [b.id, b])));
