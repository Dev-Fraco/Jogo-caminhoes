import { DAMAGE_LEVELS } from '../config/damage.js';

/** Quebras de motor dos adversários: chance por corrida cresce com a distância (cerca de 3% por carro em 71 voltas). */
export function planFailures(entrants, { laps, damage, random = Math.random }) {
  for (const e of entrants) {
    const chance = !e.player && DAMAGE_LEVELS[damage].mechanical ? 0.004 * Math.sqrt(laps) : 0;
    e.breaksAt = random() < chance ? 0.15 + random() * 0.8 : null; // fração da prova
  }
}

/** Confere quem quebrou ou se destruiu. @returns {object[]} carros que precisam abandonar agora, com `reason` */
export function checkFailures(dt, entrants, distance) {
  const lost = [];
  for (const e of entrants) {
    if (e.out || e.finished) continue;
    const { damage } = e.vehicle;
    if (e.breaksAt !== null && e.breaksAt !== undefined && e.progress > e.breaksAt * distance) damage.failed = true;
    if (!damage.wrecked && !(e.vehicle.fuel <= 0)) {
      e.broken = 0;
      continue;
    }
    e.broken = (e.broken ?? 0) + dt;
    // Deixa o carro ir parando antes de retirá-lo.
    if (e.broken < 4 && e.speed > 12) continue;
    if (e.player && e.speed > 3) continue;
    e.reason = damage.failed ? 'motor quebrado' : damage.wrecked ? 'carro danificado demais' : 'sem combustível';
    lost.push(e);
  }
  return lost;
}
