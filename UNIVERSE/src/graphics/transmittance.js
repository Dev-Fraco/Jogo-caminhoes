/**
 * Transmitância do Sol através da atmosfera, pré-calculada em (altitude, cosseno do ângulo zenital).
 * Integração numérica dos coeficientes físicos; a mesma tabela serve à GPU e à luz da cabine.
 */
const W = 128, H = 32, STEPS = 40;
export const MU_MIN = -0.25;

export function buildTransmittance(atm, radiusKm) {
  const top = radiusKm + atm.height, data = new Float32Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    const h = atm.height * (j / (H - 1)) ** 2, r = radiusKm + h;
    for (let i = 0; i < W; i++) {
      const mu = MU_MIN + (1 - MU_MIN) * (i / (W - 1)), k = (j * W + i) * 4;
      const hits = mu < 0 && r * r * (1 - mu * mu) < radiusKm * radiusKm - 1e-6;
      data[k + 3] = 1;
      if (hits) continue;
      const len = -r * mu + Math.sqrt(Math.max(0, top * top - r * r * (1 - mu * mu)));
      let dr = 0, dm = 0, dz = 0;
      for (let s = 0; s < STEPS; s++) {
        const x0 = (s / STEPS) ** 2, x1 = ((s + 1) / STEPS) ** 2, t = (x0 + x1) / 2 * len, ds = (x1 - x0) * len;
        const a = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * mu) - radiusKm);
        dr += Math.exp(-a / atm.rayleighH) * ds;
        dm += Math.exp(-a / atm.mieH) * ds;
        dz += Math.max(0, 1 - Math.abs(a - atm.ozoneCenter) / atm.ozoneWidth) * ds;
      }
      for (let c = 0; c < 3; c++) data[k + c] = Math.exp(-(atm.rayleigh[c] * dr + atm.mieExtinction * dm + atm.ozone[c] * dz));
    }
  }
  return {
    width: W, height: H, data,
    /** Amostra bilinear na CPU: [r,g,b]. */
    sample(hKm, mu) {
      if (hKm >= atm.height) return r2(hKm, mu) ? [0, 0, 0] : [1, 1, 1];
      const x = Math.min(1, Math.max(0, (mu - MU_MIN) / (1 - MU_MIN))) * (W - 1), y = Math.sqrt(Math.max(0, hKm) / atm.height) * (H - 1);
      const i = Math.min(W - 2, Math.floor(x)), j = Math.min(H - 2, Math.floor(y)), fx = x - i, fy = y - j;
      return [0, 1, 2].map((c) => {
        const g = (a, b) => data[(b * W + a) * 4 + c];
        return (g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy;
      });
    },
  };
  function r2(hKm, mu) { const r = radiusKm + hKm; return mu < 0 && r * r * (1 - mu * mu) < radiusKm * radiusKm; }
}
