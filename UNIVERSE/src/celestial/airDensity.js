/**
 * Atmosfera-padrão dos EUA de 1976: densidade (kg/m³) e velocidade do som (m/s) por altitude (m).
 * Tabela publicada (NASA-TM-X-74335), interpolada em log. Acima de 1.000 km: vácuo.
 */
const H = [0, 5, 10, 11, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 300, 500, 700, 1000];
const RHO = [1.225, 0.73643, 0.41351, 0.36480, 0.19476, 0.088910, 0.040084, 0.018410, 3.9957e-3, 1.0269e-3, 3.0968e-4, 8.2829e-5, 1.8458e-5,
  3.416e-6, 5.604e-7, 2.222e-8, 2.076e-9, 2.541e-10, 1.916e-11, 5.215e-13, 3.070e-14, 3.561e-15];
const T = [[0, 288.15], [11, 216.65], [20, 216.65], [32, 228.65], [47, 270.65], [51, 270.65], [71, 214.65], [86, 186.87]];

export function airDensity(altitude) {
  const h = Math.max(0, altitude / 1e3);
  if (h >= 1000) return 0;
  let i = 0; while (h > H[i + 1]) i++;
  const k = (h - H[i]) / (H[i + 1] - H[i]);
  return Math.exp(Math.log(RHO[i]) * (1 - k) + Math.log(RHO[i + 1]) * k);
}
/** NaN acima de 86 km, onde "Mach" deixa de ter sentido prático. */
export function soundSpeed(altitude) {
  const h = Math.max(0, altitude / 1e3);
  if (h > 86) return NaN;
  let i = 0; while (h > T[i + 1][0]) i++;
  const k = (h - T[i][0]) / (T[i + 1][0] - T[i][0]);
  return Math.sqrt(1.4 * 287.053 * (T[i][1] * (1 - k) + T[i + 1][1] * k));
}
