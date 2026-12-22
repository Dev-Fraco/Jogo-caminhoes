/** Ficha de um astro de outro sistema a partir dos números do catálogo, dizendo o que é medida e o que é estimativa. */
import { formatDistance, formatNumber } from '../ui/format.js';

const mass = (m) => (m >= 100 ? `${formatNumber(m / 317.83, 1)} ${m / 317.83 >= 1.95 ? 'vezes a de Júpiter' : 'vez a de Júpiter'}` : `${formatNumber(m, m < 10 ? 2 : 0)} da Terra`);
/** @returns {string[]} */
export function describe(b) {
  if (b.hole) return [`Massa de ${b.mass >= 1e6 ? `${formatNumber(b.mass / 1e6, b.mass < 1e8 ? 1 : 0)} milhões` : formatNumber(b.mass, 1)} de sóis`, `Horizonte de ${formatDistance(2 * b.radius)} de largura: dali nem a luz sai`, ...(b.fact ? [b.fact] : [])];
  if (b.shines) return [`Superfície a ${formatNumber(b.temperature, 0)} K, ${formatNumber(b.luminosity, b.luminosity < 0.01 ? 5 : b.luminosity < 10 ? 2 : 0)} da luz do Sol`, `Raio de ${formatNumber(b.radius / 695_700e3, b.radius < 7e7 ? 4 : b.radius < 7e9 ? 2 : 0)} do solar`, ...(b.fact ? [b.fact] : [])];
  const m = b.measured, days = b.orbit.period;
  return [
    `Massa ${['', 'de no mínimo ', 'estimada em '][m.massKind]}${mass(m.mass)}; raio de ${formatNumber(m.radius, 2)} da Terra${m.radiusGuess ? ', estimado pela massa' : ''}`,
    `O ano dura ${days < 2 ? `${formatNumber(days * 24, 1)} horas` : days < 1000 ? `${formatNumber(days, 1)} dias` : `${formatNumber(days / 365.25, days > 36525 ? 0 : 1)} anos`}`,
    ...(m.temp ? [`Temperatura de equilíbrio de ${formatNumber(m.temp - 273.15, 0)} °C, sem contar o efeito de uma atmosfera`] : []),
    `Descoberto em ${m.year} por ${m.method}`,
  ];
}
