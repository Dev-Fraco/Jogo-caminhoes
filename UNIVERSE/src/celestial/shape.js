/** Forma do astro: elipsoide de revolução. Lógica pura; eixos fixos ao corpo (Z = polo). */
import { DEG } from '../core/constants.js';

export function makeShape(body) {
  const f = body.flattening ?? 0, a = body.equatorialRadius ?? body.radius, b = a * (1 - f);
  return {
    a, b, f, stretch: a / b,
    /** Raio do elipsoide na direção unitária geocêntrica d (só d[2] importa). */
    radiusAt: (dz) => (f === 0 ? a : (a * b) / Math.sqrt(b * b * (1 - dz * dz) + a * a * dz * dz)),
    /** Vertical geodésica (normal do elipsoide) na direção geocêntrica d. */
    normal(d) {
      if (f === 0) return d;
      const z = d[2] / (1 - f) ** 2, l = Math.hypot(d[0], d[1], z);
      return [d[0] / l, d[1] / l, z / l];
    },
    /** Latitude geodésica (a dos mapas e do GPS), longitude e altura → vetor fixo ao corpo (m). */
    surfaceVector(lat, lon, h = 0) {
      const s = Math.sin(lat * DEG), c = Math.cos(lat * DEG), e2 = f * (2 - f), n = a / Math.sqrt(1 - e2 * s * s);
      return [(n + h) * c * Math.cos(lon * DEG), (n + h) * c * Math.sin(lon * DEG), (n * (1 - e2) + h) * s];
    },
  };
}
