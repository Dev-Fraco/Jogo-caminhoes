import { newPresident } from './godpres';
import { addLedger, canEditWorld } from './god';
import { ensureAiState } from './aistate';
import { generateSquad, teamFromPlayers } from './squad';
import { NON_STAR_MAX, STARS_PER_CLUB, STAR_MAX } from './godecon';
import type { GameState, Player, Position, Spot } from './types';

/* =====================================================================
   Modo Deus — criar jogador e criar clube.
   ===================================================================== */

export interface NewPlayer { name: string; age: number; height: number; pos: Position; spot?: Spot; foot: 'D' | 'E' | 'A'; strength: number; potential?: number }
const SPOT_DEFAULT: Record<Position, Spot> = { GK: 'GK', DEF: 'ZAG', MID: 'MC', ATT: 'CA' };

/** Cria um jogador e o coloca no clube escolhido. Acima de 80 ele vira estrela (se o clube tiver menos de 2); senão fica em 80. */
export function createPlayer(g: GameState, clubId: string, np: NewPlayer): { g: GameState; player?: Player; note: string } {
  const team = g.teams[clubId];
  if (!team || !g.clubs[clubId]) return { g, note: 'Clube não encontrado.' };
  const name = np.name.trim().slice(0, 40);
  if (!name) return { g, note: 'Dê um nome ao jogador.' };
  const age = Math.round(Math.min(40, Math.max(15, np.age)));
  const height = Math.round(Math.min(215, Math.max(150, np.height)));
  const stars = team.players.filter((p) => p.star).length;
  let strength = Math.round(Math.min(STAR_MAX, Math.max(30, np.strength)));
  let star = false;
  let note = '';
  if (strength > NON_STAR_MAX) {
    if (stars < STARS_PER_CLUB) { star = true; note = ' É uma estrela do clube.'; }
    else { strength = NON_STAR_MAX; note = ' O clube já tem 2 estrelas: o overall ficou em 80.'; }
  }
  const pot = Math.max(strength, Math.min(star ? STAR_MAX : NON_STAR_MAX, Math.round(np.potential ?? strength)));
  const player: Player = { id: `${clubId}:deus:${g.season}:${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, name, pos: np.pos, spot: np.spot ?? SPOT_DEFAULT[np.pos], age, strength, pot, height, foot: np.foot, star, created: true, formedAt: clubId, formedSeason: g.season, nat: g.godCountry };
  let players = [...team.players, player];
  if (players.length > 30) { // elenco cheio: sai o mais fraco da posição
    const out = players.filter((p) => p.pos === np.pos && p.id !== player.id).sort((a, b) => a.strength - b.strength)[0] ?? players.filter((p) => p.id !== player.id).sort((a, b) => a.strength - b.strength)[0];
    players = players.filter((p) => p.id !== out.id);
    note += ` ${out.name} foi dispensado para abrir vaga.`;
  }
  const next = ensureAiState({ ...g, teams: { ...g.teams, [clubId]: teamFromPlayers(clubId, players, team.formation) }, news: [{ season: g.season, round: g.round, text: `✨ ${name} (${age} anos, ${height} cm, ${np.pos}, overall ${strength}) surge no ${g.clubs[clubId].name}.`, tone: 'good' as const }, ...g.news].slice(0, 60) });
  return { g: next, player, note: `${name} entrou no elenco do ${g.clubs[clubId].name}.${note}` };
}

export interface NewClub { name: string; stadium: string; strength: number; cash: number; primaryColor?: string; secondaryColor?: string; city?: string }
const repOfStrength = (s: number) => (s >= 78 ? 5 : s >= 71 ? 4 : s >= 64 ? 3 : s >= 56 ? 2 : 1);

/**
 * Cria um clube novo no lugar de `slotId` (ele assume a vaga na divisão, no estadual e nas copas). O clube substituído sai do jogo.
 * Força (40 a 85) define o elenco gerado e a reputação; o saldo inicial vai para o caixa (sem contar como doação).
 */
export function createClub(g: GameState, slotId: string, nc: NewClub): { g: GameState; note: string } {
  if (!canEditWorld(g)) return { g, note: 'Só dá para criar clubes no começo da temporada.' };
  return foundClub(g, slotId, nc);
}
/** Funda um clube numa vaga (usado pelo jogador e pela vida dos clubes: falência, fusão, time B, refundação). */
export function foundClub(g: GameState, slotId: string, nc: NewClub, newsText?: string): { g: GameState; note: string } {
  if (!g.clubs[slotId]) return { g, note: 'Escolha a vaga do clube.' };
  const name = nc.name.trim().slice(0, 40);
  if (!name) return { g, note: 'Dê um nome ao clube.' };
  const strength = Math.round(Math.min(85, Math.max(40, nc.strength)));
  const cash = Math.round(Math.min(1e12, Math.max(0, nc.cash)));
  const words = name.split(/\s+/).filter((w) => w.length > 2);
  const shortName = (words.length > 1 ? words.map((w) => w[0]).join('') : name.slice(0, 3)).toUpperCase().slice(0, 4);
  const prev = g.clubs[slotId];
  const rep = repOfStrength(strength);
  const players = generateSquad({ id: `${slotId}-n${g.season}`, name, short: shortName, color: nc.primaryColor ?? '#1e66f5', strength: Math.min(NON_STAR_MAX, strength) }, g.seed + g.season).map((p, i) => ({ ...p, id: `${slotId}:novo${g.season}:${i}`, strength: Math.min(NON_STAR_MAX, p.strength) }));
  const { [slotId]: _f, ...fans } = g.godFans ?? {};
  const { [slotId]: _d, ...debt } = g.godDebt ?? {};
  const { [slotId]: _b, ...bans } = g.godBans ?? {};
  const { [slotId]: _p, ...patron } = g.patron ?? {};
  let next: GameState = {
    ...g,
    clubs: { ...g.clubs, [slotId]: { ...prev, name, shortName, badge: '', primaryColor: nc.primaryColor ?? '#1e66f5', secondaryColor: nc.secondaryColor ?? '#ffffff', stadium: nc.stadium.trim().slice(0, 40) || `Estádio ${name}`, city: nc.city?.trim() || prev.city, reputation: rep as typeof prev.reputation, boardExpectation: rep >= 4 ? 'title' : rep === 3 ? 'top4' : rep === 2 ? 'mid' : 'survive' } },
    teams: { ...g.teams, [slotId]: teamFromPlayers(slotId, players) },
    budgets: { ...g.budgets, [slotId]: cash },
    godFans: fans, godDebt: debt, godBans: bans, patron,
    godStart: { ...g.godStart, [slotId]: [Math.min(NON_STAR_MAX, strength), rep, name] },
    godLedger: { ...g.godLedger, [slotId]: [] },
    news: [{ season: g.season, round: g.round, text: newsText ?? `🆕 Fundado o ${name} (estádio ${nc.stadium || `Estádio ${name}`}), que assume a vaga do ${prev.name}.`, tone: 'good' as const }, ...g.news].slice(0, 60),
  };
  next = addLedger(next, slotId, [{ k: 'operacao', v: cash, t: 'Saldo inicial do clube criado' }]);
  if (next.godPres?.[slotId]) { // nova diretoria: o clube novo não herda o presidente do antigo
    const { [slotId]: _o, ...owners } = next.godOwners ?? {};
    next = { ...next, godOwners: owners, godPres: { ...next.godPres, [slotId]: newPresident(`${g.seed}:${slotId}:${g.season}:fundador:${name}`, g.season, g.godCountry ?? 'BR', 'fundador do clube') }, godGov: { ...next.godGov, [slotId]: { ...next.godGov![slotId], past: [], memory: { crises: 0, badEras: 0, titles: 0 }, ct: 1 } } };
  }
  return { g: ensureAiState(next), note: `${name} criado no lugar do ${prev.name}.` };
}
