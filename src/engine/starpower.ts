import type { GameState, Player } from './types';

/* =====================================================================
   Prestígio: jogador estrela na melhor fase da carreira só aceita clube à altura.
   "Estrela" = overall alto (80+); "fase boa" = 23 a 32 anos. Quanto maior o overall, maior a reputação mínima do clube que ele
   aceita. Competir na Série A e em torneios continentais ajuda o clube a convencer; salário muito acima do que ele ganha também
   ajuda, mas só até certo ponto: dinheiro não compra craque para clube sem projeto.
   ===================================================================== */

export const STAR_OVERALL = 80;
export const isStarInPrime = (p: Pick<Player, 'strength' | 'age'>): boolean => p.strength >= STAR_OVERALL && p.age >= 23 && p.age <= 32;

/** Reputação mínima (1 a 5) do clube que a estrela aceita. */
export const minClubReputation = (p: Pick<Player, 'strength' | 'age'>): number => {
  if (!isStarInPrime(p)) return 0;
  return p.strength >= 90 ? 4.5 : p.strength >= 86 ? 4 : p.strength >= 83 ? 3.5 : 3;
};

export interface StarVerdict { ok: boolean; need: number; have: number; why?: string }
/** O jogador topa jogar neste clube? `wageRatio` = salário oferecido / salário atual (dinheiro alto abre uma exceção pequena). */
export function starAccepts(g: Pick<GameState, 'clubs' | 'divisions'>, p: Pick<Player, 'strength' | 'age'>, buyerId: string, wageRatio = 1): StarVerdict {
  const need = minClubReputation(p);
  if (need === 0) return { ok: true, need, have: 0 };
  const rep = g.clubs[buyerId]?.reputation ?? 1;
  const top = g.divisions[0]?.clubIds.includes(buyerId) ?? false;
  const have = rep + (top ? 0.3 : -0.4) + Math.min(0.5, Math.max(0, wageRatio - 1.6) * 0.5);
  return have >= need ? { ok: true, need, have } : { ok: false, need, have, why: 'não aceita um clube sem o nível dele: quer disputar títulos e competições grandes' };
}
