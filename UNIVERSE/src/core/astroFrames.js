/**
 * Orientação dos sistemas astronômicos padrão em relação ao ICRF.
 * Cada matriz leva um vetor ICRF para os eixos do sistema.
 */
import { DEG, OBLIQUITY_J2000, PC, KPC } from './constants.js';
import { cross, mulMtV, mulMV } from './vec3.js';

export const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** Eclíptica média de J2000. */
export const ICRF_TO_ECLIPTIC = [
  [1, 0, 0],
  [0, Math.cos(OBLIQUITY_J2000), Math.sin(OBLIQUITY_J2000)],
  [0, -Math.sin(OBLIQUITY_J2000), Math.cos(OBLIQUITY_J2000)]];

const dir = (lonDeg, latDeg) => [
  Math.cos(latDeg * DEG) * Math.cos(lonDeg * DEG),
  Math.cos(latDeg * DEG) * Math.sin(lonDeg * DEG),
  Math.sin(latDeg * DEG)];

/**
 * Galáctico (IAU 1958, valores em ICRS publicados pela ESA no catálogo Hipparcos/Gaia):
 * polo norte α=192,85948°, δ=27,12825°; longitude do nó ascendente l_Ω=32,93192°.
 */
export const ICRF_TO_GALACTIC = (() => {
  const ra = 192.85948 * DEG, om = 32.93192 * DEG;
  const pole = dir(192.85948, 27.12825);
  // Base do plano galáctico: nó ascendente n (α = α_G + 90°) e m = polo × n.
  const n = [-Math.sin(ra), Math.cos(ra), 0];
  const m = cross(pole, n);
  const x = n.map((c, i) => c * Math.cos(om) - m[i] * Math.sin(om));
  const y = n.map((c, i) => c * Math.sin(om) + m[i] * Math.cos(om));
  return [x, y, pole];
})();

/** Supergaláctico (de Vaucouleurs; Lahav et al. 2000): polo l=47,37° b=+6,32°; SGL=0 em l=137,37° b=0°. */
export const ICRF_TO_SUPERGALACTIC = (() => {
  const zG = dir(47.37, 6.32), xG = dir(137.37, 0);
  const yG = cross(zG, xG);
  return [xG, yG, zG].map((axis) => mulMtV(ICRF_TO_GALACTIC, axis));
})();

/** Distância Sol–centro galáctico: 8178 pc (GRAVITY Collaboration 2019, ±13 est. ±22 sist.). */
export const SUN_GALACTIC_CENTER_DISTANCE = 8.178 * KPC;
/** Altura do Sol sobre o plano galáctico: 20,8 pc (Bennett & Bovy 2019, ±0,3 pc). */
export const SUN_HEIGHT_ABOVE_PLANE = 20.8 * PC;

/** Vetor Sol → centro galáctico no ICRF (m). Direção: Sgr A* (Reid & Brunthaler 2004, J2000). */
export const SGR_A_DIRECTION = dir(266.4168371, -29.0078105);
export const GALACTIC_CENTER_FROM_SUN = SGR_A_DIRECTION.map((c) => c * SUN_GALACTIC_CENTER_DISTANCE);

/** (longitude, latitude) em graus e raio, de um vetor nos eixos dados. */
export function toSpherical(v, axes = IDENTITY) {
  const [x, y, z] = mulMV(axes, v);
  const r = Math.hypot(x, y, z);
  let lon = Math.atan2(y, x) / DEG;
  if (lon < 0) lon += 360;
  return { lon, lat: r > 0 ? Math.asin(Math.max(-1, Math.min(1, z / r))) / DEG : 0, r };
}
