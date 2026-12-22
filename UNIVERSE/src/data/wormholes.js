/**
 * Buracos de minhoca. FICÇÃO: nenhum foi observado até hoje; a relatividade geral apenas os admite em teoria.
 * Cada boca acompanha um astro, a uma distância fixa. Entrar por uma boca é sair pela gêmea.
 */
import { Category } from './categories.js';
import { normalize, scale } from '../core/vec3.js';

const km = 1e3;
const W = (id, name, anchor, twin, distance, direction) => Object.freeze({
  id, name, anchor, twin, kind: 'buraco de minhoca', category: Category.FICTIONAL, radius: 400 * km,
  offset: Object.freeze(scale(normalize(direction), distance)),      // ICRF, a partir do centro do astro
});
export const WORMHOLES = Object.freeze([
  W('wh-terra', 'Buraco de minhoca para Saturno', 'earth', 'wh-saturno', 620_000 * km, [0.35, -0.55, 0.76]),
  W('wh-saturno', 'Buraco de minhoca para a Terra', 'saturn', 'wh-terra', 6_000_000 * km, [-0.4, 0.5, 0.77]),
  W('wh-marte', 'Buraco de minhoca para Netuno', 'mars', 'wh-netuno', 400_000 * km, [0.6, 0.2, 0.77]),
  W('wh-netuno', 'Buraco de minhoca para Marte', 'neptune', 'wh-marte', 5_000_000 * km, [-0.5, -0.3, 0.81]),
]);
/**
 * Bocas estelares: o único caminho até outra estrela. O jogador escolhe para onde elas levam (CelestialSystem.setDestination);
 * nome e gêmea dependem da escolha.
 */
const gate = (id, anchor, distance, direction) => Object.freeze({ id, anchor, gate: true, kind: 'buraco de minhoca', category: Category.FICTIONAL, radius: 600 * km,
  offset: Object.freeze(scale(normalize(direction), distance)) });
export const SOLAR_GATE = gate('wh-estelar', 'earth', 520_000 * km, [-0.62, 0.3, 0.72]);
export const starGate = (s) => gate(`wh-${s.id}`, s.gate.anchor, s.gate.distance,
  // Onde há uma foto no céu, a boca fica do lado de cá: quem chega vê o astro com a nebulosa ou a galáxia atrás dele.
  s.photo || s.wide ? s.face.map((c, i) => -c + [0.22, -0.14, 0.17][i] * (s.outside ? 0.6 : 1)) : [0.55 * Math.cos(s.distance), 0.55 * Math.sin(s.distance), 0.6]);
