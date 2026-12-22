/**
 * Regras do som, em lógica pura: o que se ouve em cada situação.
 *  - Fora da nave o som precisa de ar: cai com a densidade e some no vácuo.
 *  - Dentro, os motores chegam pela estrutura, abafados, com ou sem ar lá fora.
 */
import { clamp } from '../core/vec3.js';

/**
 * @param {{interior:boolean, power:number, lift:number, density:number, pressure:number, airSpeed:number, distance:number}} s
 *   power/lift 0–1; density kg/m³; pressure Pa; distance câmera–nave (m)
 */
export function mixFor({ interior, power, lift, density, pressure, airSpeed, distance, crossing = false }) {
  const air = Math.sqrt(clamp(density / 1.225, 0, 1)), thrust = clamp(Math.max(power, lift * 0.9), 0, 1);
  const outside = air / (1 + Math.max(0, distance - 15) / 60);
  const wind = clamp(Math.sqrt(pressure / 30_000), 0, 1);
  return {
    rumble: thrust ** 0.7 * (interior ? 0.55 : 1.0 * outside),
    rumbleCutoff: interior ? 90 + 130 * thrust : 160 + 900 * thrust,
    roar: thrust ** 1.2 * (interior ? 0.07 * air : 0.55 * outside),
    tone: (crossing ? 0.9 : thrust) * (interior ? 0.16 : 0.05 * outside),
    tonePitch: crossing ? 74 : 34 + 26 * thrust,
    wind: wind * (interior ? 0.42 : 0.5 * outside),
    windPitch: 180 + 1100 * clamp(airSpeed / 900, 0, 1),
    cabin: interior ? 0.11 : 0,
  };
}
