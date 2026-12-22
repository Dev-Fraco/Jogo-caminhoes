/** Constantes físicas e astronômicas (SI). Fontes em docs/DADOS.md. */
export const C = 299_792_458;                       // m/s — exata (SI)
export const AU = 149_597_870_700;                  // m — exata (IAU 2012 B2)
export const LY = 9_460_730_472_580_800;            // m — ano juliano × c, exata
export const PC = 30_856_775_814_913_673;           // m — 648000/π UA (arredondado ao double)
export const KPC = PC * 1e3;
export const MPC = PC * 1e6;
export const G0 = 9.80665;                          // m/s² — gravidade padrão
export const DAY = 86_400;                          // s
export const DEG = Math.PI / 180;
/** Obliquidade da eclíptica J2000 (IAU 1976: 84381,448″). */
export const OBLIQUITY_J2000 = (84381.448 / 3600) * DEG;
/** Milissegundos Unix em J2000 (2000-01-01 12:00). */
export const J2000_UNIX_MS = 946_728_000_000;
