/**
 * Parâmetros físicos de atmosfera. Terra: Hillaire 2020 (EGSR), a partir de Bruneton & Neyret 2008.
 * Coeficientes por km ao nível do mar, para (680, 550, 440) nm. Alturas em km.
 */
export const ATMOSPHERES = Object.freeze({
  earth: Object.freeze({
    height: 100,
    rayleigh: [5.802e-3, 13.558e-3, 33.1e-3], rayleighH: 8,
    mieScattering: 3.996e-3, mieExtinction: 4.44e-3, mieH: 1.2, mieG: 0.8,
    ozone: [0.650e-3, 1.881e-3, 0.085e-3], ozoneCenter: 25, ozoneWidth: 15,
  }),
});
