/**
 * Astros do Sistema Solar conhecidos pela fundação. Posição NÃO está aqui: vem de Ephemeris.
 *
 * gm (m³/s²): JPL DE440 (Park et al. 2021); sistemas planetários com luas, exceto Terra e Lua.
 * radius (m): raio médio volumétrico, IAU WGCCRE / NASA NSSDC Planetary Fact Sheets.
 * albedo: albedo geométrico visual, NASA NSSDC.
 *
 * detail: 'superficie' = tem representação próxima; 'ponto' = só ponto de luz com posição e
 * brilho calculados (a superfície entra na etapa própria do plano). A interface informa isso.
 * equatorialRadius, flattening: WGS 84. maxHeight: ponto mais alto (Everest; borda de Engel'gardt, LRO).
 * floor: altitude mínima de voo sobre o solo (m). Regra de jogo: não há pouso fora da plataforma inicial.
 */
import { Category } from './categories.js';

const km = 1e3, km3 = 1e9;
const B = (o) => Object.freeze({ category: Category.CONFIRMED, detail: 'ponto', floor: 100 * km, ...o });

export const BODIES = Object.freeze([
  B({ id: 'sun', name: 'Sol', kind: 'estrela', parent: null, gm: 132712440041.279419 * km3, radius: 695_700 * km,
    albedo: 0, detail: 'superficie', floor: 350_000 * km, temperature: 5772 }),
  B({ id: 'mercury', name: 'Mercúrio', kind: 'planeta', parent: 'sun', gm: 22031.868551 * km3, radius: 2439.7 * km, albedo: 0.142 }),
  B({ id: 'venus', name: 'Vênus', kind: 'planeta', parent: 'sun', gm: 324858.592 * km3, radius: 6051.8 * km, albedo: 0.689 }),
  B({ id: 'earth', name: 'Terra', kind: 'planeta', parent: 'sun', gm: 398600.435507 * km3, radius: 6371.0 * km, albedo: 0.434,
    equatorialRadius: 6378.137 * km, flattening: 1 / 298.257223563, maxHeight: 8849,
    detail: 'superficie', floor: 25, atmosphere: 'earth' }),
  B({ id: 'moon', name: 'Lua', kind: 'satélite natural', parent: 'earth', gm: 4902.800118 * km3, radius: 1737.4 * km, albedo: 0.12,
    detail: 'superficie', floor: 40, maxHeight: 10_800 }),
  B({ id: 'mars', name: 'Marte', kind: 'planeta', parent: 'sun', gm: 42828.375816 * km3, radius: 3389.5 * km, albedo: 0.17 }),
  B({ id: 'jupiter', name: 'Júpiter', kind: 'planeta', parent: 'sun', gm: 126712764.1 * km3, radius: 69_911 * km, albedo: 0.538 }),
  B({ id: 'saturn', name: 'Saturno', kind: 'planeta', parent: 'sun', gm: 37940584.8418 * km3, radius: 58_232 * km, albedo: 0.499 }),
  B({ id: 'uranus', name: 'Urano', kind: 'planeta', parent: 'sun', gm: 5794556.4 * km3, radius: 25_362 * km, albedo: 0.488 }),
  B({ id: 'neptune', name: 'Netuno', kind: 'planeta', parent: 'sun', gm: 6836527.10058 * km3, radius: 24_622 * km, albedo: 0.442 }),
]);
export const BODY_BY_ID = Object.freeze(Object.fromEntries(BODIES.map((b) => [b.id, b])));
