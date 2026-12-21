import { SIGNAL } from '../config';
import type { Axis } from './layout';

export type Light = 'green' | 'yellow' | 'red';
export const CYCLE = 2 * (SIGNAL.GREEN + SIGNAL.YELLOW + SIGNAL.ALL_RED);

/** Defasagem de cada cruzamento para formar "ondas verdes" e não abrir tudo ao mesmo tempo. */
export const signalOffset = (k: number, l: number) => ((k * 3 + l * 5) * 2.3) % CYCLE;

/** Estado do semáforo para quem anda no eixo `axis` no cruzamento (k, l) no instante t (segundos). */
export function lightFor(axis: Axis, k: number, l: number, t: number): Light {
  const phase = (((t + signalOffset(k, l)) % CYCLE) + CYCLE) % CYCLE;
  const leg = SIGNAL.GREEN + SIGNAL.YELLOW + SIGNAL.ALL_RED;
  // Primeira metade do ciclo é do eixo norte-sul; a segunda, do leste-oeste.
  const mine = axis === 'ns' ? phase : (phase + leg) % CYCLE;
  if (mine < SIGNAL.GREEN) return 'green';
  if (mine < SIGNAL.GREEN + SIGNAL.YELLOW) return 'yellow';
  return 'red';
}
