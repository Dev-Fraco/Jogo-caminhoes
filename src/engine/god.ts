import { CLUBS_DATA, type ClubData } from '../data/clubs';
import { COUNTRY_ORDER, WORLD_DATA } from '../data/world';
import { buildSeason } from './game';
import { withGroups } from './groups';
import { ensureAiState } from './aistate';
import { teamFromPlayers } from './squad';
import { newObserverWorld, simulateOneYear } from './sim';
import type { DivisionState, GameState, SeasonSummary } from './types';

/** Modo Deus: ninguém é o treinador. Dá dinheiro a clubes, troca clubes de divisão/país e simula décadas. Nunca contrata. */
export const MAX_YEARS_PER_BATCH = 100;
const MAX_MONEY = 5_000_000_000;

export function newGodWorld(countryId: string, leagueId: string, seed?: number): GameState {
  return { ...newObserverWorld(countryId, leagueId, seed), god: true, saveName: `Modo Deus — ${WORLD_DATA[countryId].leagues.find((l) => l.id === leagueId)?.name ?? ''}` };
}

/** Dá dinheiro ao clube (o dinheiro entra no caixa; a IA gasta como quiser). Valor limitado a R$ 5 bi por vez. */
export function giveMoney(g: GameState, clubId: string, amount: number): GameState {
  if (!g.clubs[clubId] || !Number.isFinite(amount) || amount <= 0) return g;
  const add = Math.min(MAX_MONEY, Math.round(amount));
  return { ...g, budgets: { ...g.budgets, [clubId]: (g.budgets[clubId] ?? 0) + add }, news: [{ season: g.season, round: g.round, text: `💸 ${g.clubs[clubId].name} recebe um aporte misterioso de R$ ${(add / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi.`, tone: 'good' as const }, ...g.news].slice(0, 60) };
}

export interface ForeignClub { club: ClubData; countryId: string; countryName: string; flag: string; leagueName: string; divisionName: string }

/** Todos os clubes do mundo que ainda não estão neste jogo (candidatos a vir para cá). */
export function foreignClubs(g: GameState): ForeignClub[] {
  const out: ForeignClub[] = [];
  for (const cid of COUNTRY_ORDER) {
    const c = WORLD_DATA[cid];
    for (const l of c.leagues) for (const d of l.divisions) {
      if (d.format === 'estadual') continue;
      for (const club of CLUBS_DATA[d.id] ?? []) if (!g.clubs[club.id] && !out.some((o) => o.club.id === club.id)) out.push({ club, countryId: cid, countryName: c.name, flag: c.flag, leagueName: l.name, divisionName: d.alias ?? d.name });
    }
  }
  return out;
}

const isPyramid = (d: DivisionState) => d.format !== 'outside';

/** Recria a temporada (jogos e grupos) depois de mexer nas divisões. Só vale no início da temporada. */
function rebuild(g: GameState, divisions: DivisionState[]): GameState {
  const ds = divisions.map((d, i) => (d.format === 'outside' ? d : withGroups(d, g.teams, g.seed * 13 + g.season * 7 + i)));
  const { fixtures, totalRounds } = buildSeason(ds);
  return { ...g, divisions: ds, fixtures, totalRounds, round: 1, results: [] };
}

/** Só dá para mexer nos clubes antes da primeira rodada (a simulação em lotes sempre para aí). */
export const canEditWorld = (g: GameState) => g.round <= 1 && g.results.length === 0;

/** Traz um clube de qualquer país e o coloca no lugar de `slotId`: ele joga a divisão, o estadual e as copas daquele lugar. O clube substituído sai do jogo. */
export function bringClub(g: GameState, foreignId: string, slotId: string): GameState {
  if (!canEditWorld(g) || g.clubs[foreignId] || !g.clubs[slotId]) return g;
  const src = foreignClubs(g).find((f) => f.club.id === foreignId)?.club;
  if (!src) return g;
  const squad = src.squad.map((p) => ({ ...p, id: `${slotId}:${p.id}` }));
  const gone = new Set((g.teams[slotId]?.players ?? []).map((p) => p.id));
  const prev = g.clubs[slotId];
  const next: GameState = {
    ...g,
    clubs: { ...g.clubs, [slotId]: { ...g.clubs[slotId], name: src.name, shortName: src.shortName, badge: src.badge, primaryColor: src.primaryColor, secondaryColor: src.secondaryColor, stadium: src.stadium, city: src.city, reputation: src.reputation, boardExpectation: src.boardExpectation } },
    teams: { ...g.teams, [slotId]: teamFromPlayers(slotId, squad) },
    budgets: { ...g.budgets, [slotId]: src.budget },
    transferList: g.transferList.filter((t) => !gone.has((t as { playerId?: string }).playerId ?? '')),
    news: [{ season: g.season, round: g.round, text: `🌍 ${src.name} chega vindo de fora e assume a vaga do ${prev.name}.`, tone: 'good' as const }, ...g.news].slice(0, 60),
  };
  return ensureAiState(next);
}

/** Troca de divisão: `clubId` vai para a divisão `divIndex` e o clube `swapId` dela desce/sobe para o lugar dele. */
export function swapDivision(g: GameState, clubId: string, swapId: string): GameState {
  if (!canEditWorld(g) || clubId === swapId) return g;
  const a = g.divisions.findIndex((d) => isPyramid(d) && d.clubIds.includes(clubId));
  const b = g.divisions.findIndex((d) => isPyramid(d) && d.clubIds.includes(swapId));
  if (a < 0 || b < 0 || a === b) return g;
  const ds = g.divisions.map((d, i) => (i === a ? { ...d, clubIds: d.clubIds.map((x) => (x === clubId ? swapId : x)) } : i === b ? { ...d, clubIds: d.clubIds.map((x) => (x === swapId ? clubId : x)) } : d));
  return rebuild(g, ds);
}

/** Campeões de todas as temporadas já jogadas (do mais recente ao mais antigo). */
export function championsByYear(g: GameState): { season: number; rows: { label: string; clubId: string }[] }[] {
  return [...g.history].reverse().map((h: SeasonSummary) => ({
    season: h.season,
    rows: [
      ...h.divisions.map((d, i) => ({ label: g.divisions[i]?.name ?? d.id, clubId: d.championId })),
      ...(h.cupChampionId ? [{ label: 'Copa', clubId: h.cupChampionId }] : []),
      ...(h.libChampionId ? [{ label: 'Libertadores', clubId: h.libChampionId }] : []),
      ...(h.sulaChampionId ? [{ label: 'Sul-Americana', clubId: h.sulaChampionId }] : []),
      ...(h.uclChampionId ? [{ label: 'Champions', clubId: h.uclChampionId }] : []),
      ...(h.mundialChampionId ? [{ label: 'Mundial', clubId: h.mundialChampionId }] : []),
    ],
  }));
}

/** Quantos títulos de liga cada clube tem no histórico (ranking dos maiores campeões). */
export function titleRanking(g: GameState): { clubId: string; titles: number }[] {
  const n: Record<string, number> = {};
  for (const h of g.history) for (const d of h.divisions.slice(0, 1)) n[d.championId] = (n[d.championId] ?? 0) + 1;
  return Object.entries(n).map(([clubId, titles]) => ({ clubId, titles })).sort((x, y) => y.titles - x.titles).slice(0, 10);
}

/** Mantém o save leve em simulações longas: tabelas e artilheiros só das últimas temporadas. */
function slim(g: GameState): GameState {
  const keep = g.season - 3;
  return { ...g, news: g.news.slice(0, 40), history: g.history.map((h) => (h.season >= keep ? h : { ...h, tables: undefined, topScorers: undefined, promotion: undefined, estadualChampions: h.estadualChampions?.slice(0, 0) })) };
}

export interface SimProgress { done: number; total: number }
/** Simula `years` temporadas (1 a 100 por vez), devolvendo o controle ao navegador entre elas para mostrar progresso e permitir cancelar. */
export async function godSimulate(g: GameState, years: number, onProgress?: (p: SimProgress) => void, cancelled?: () => boolean): Promise<GameState> {
  const total = Math.max(1, Math.min(MAX_YEARS_PER_BATCH, Math.floor(years)));
  let s = g;
  for (let i = 0; i < total; i++) {
    if (cancelled?.()) break;
    s = slim(await simulateOneYear(s));
    onProgress?.({ done: i + 1, total });
    await new Promise((r) => setTimeout(r, 0));
  }
  return s;
}
