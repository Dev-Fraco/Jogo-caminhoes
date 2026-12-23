import { FUEL } from '../config/powertrain.js';

/** Desgaste por volta (%) em ritmo forte e desgaste real, medido em Interlagos. */
const PER_LAP = { soft: 4.4, medium: 2.6, hard: 1.6 };

/** Pneu para largar. Sem parada (Etapa 7), precisa aguentar a prova; entre os que aguentam, o piloto arrisca mais ou menos. */
export function chooseCompound({ laps, wear, weather, random = Math.random, session = 'race' }) {
  if (weather.wet) return weather.line > 0.9 || weather.rain > 8 ? 'wet' : 'intermediate';
  if (session === 'qualifying') return 'soft';
  const lasts = (id) => laps * PER_LAP[id] * wear < 62;
  if (lasts('soft')) return random() < 0.7 ? 'soft' : 'medium';
  if (lasts('medium')) return random() < 0.75 ? 'medium' : 'hard';
  return 'hard';
}

/** Combustível (kg) para a distância, com folga de menos de uma volta. */
export function fuelFor(laps) {
  return Math.min(FUEL.capacity, Math.max(4, (laps + 0.6) * FUEL.perLap * 1.03));
}

/** Voltas que o combustível no tanque ainda dá. */
export const lapsLeft = (fuel) => fuel / FUEL.perLap;
