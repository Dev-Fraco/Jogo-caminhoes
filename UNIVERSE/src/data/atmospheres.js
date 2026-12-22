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
  // Marte: poeira em suspensão (profundidade óptica ~0,5) domina sobre o CO₂. Valores ajustados ao aspecto das
  // fotos dos jipes da NASA: céu caramelo e pôr do sol azulado. Aproximação declarada, não medida.
  mars: Object.freeze({
    height: 90,
    rayleigh: [9.0e-3, 6.1e-3, 3.2e-3], rayleighH: 11.1,
    mieScattering: 3.2e-3, mieExtinction: 3.9e-3, mieH: 11.1, mieG: 0.72,
    ozone: [0, 0, 0], ozoneCenter: 25, ozoneWidth: 15,
    skyTint: [0.066, 0.044, 0.026],
  }),
});
