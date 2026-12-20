import { CLUBS_DATA, type ClubData } from '../data/clubs';
import { COUNTRY_ORDER, WORLD_DATA } from '../data/world';
import { buildSeason } from './game';
import { withGroups } from './groups';
import { ensureAiState } from './aistate';
import { teamFromPlayers } from './squad';
import { newObserverWorld, simulateOneYear } from './sim';
import { marketValue } from './aisales';
import { starAccepts } from './starpower';
import type { DivisionState, GameState, Player, Position, SeasonSummary, Transfer } from './types';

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
  return patronSpend({ ...g, patron: { ...g.patron, [clubId]: (g.patron?.[clubId] ?? 0) + add }, budgets: { ...g.budgets, [clubId]: (g.budgets[clubId] ?? 0) + add }, news: [{ season: g.season, round: g.round, text: `💸 ${g.clubs[clubId].name} recebe um aporte misterioso de R$ ${(add / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi.`, tone: 'good' as const }, ...g.news].slice(0, 60) }, clubId);
}

/* ---------- Mecenas: clube rico contrata e investe ---------- */
const XI: Record<Position, number> = { GK: 1, DEF: 4, MID: 4, ATT: 2 };
const MIN_KEEP: Record<Position, number> = { GK: 2, DEF: 5, MID: 5, ATT: 3 };
const MAX_SQUAD = 30;
const RICH = 30_000_000; // abaixo disso o clube volta a se comportar como qualquer outro

/** Titulares de cada posição (os melhores). */
const starters = (ps: Player[], pos: Position) => ps.filter((p) => p.pos === pos).sort((a, b) => b.strength - a.strength).slice(0, XI[pos]);

/**
 * Clube com dinheiro de mecenas vai ao mercado: compra os melhores jogadores que aceitam o projeto (paga ágio para o vendedor liberar),
 * manda os reservas mais fracos na troca e sobe de patamar (reputação) enquanto o dinheiro durar. Estrelas no auge ainda exigem clube grande,
 * mas o salário alto ajuda e, conforme o clube cresce, elas passam a aceitar.
 */
export function patronSpend(g: GameState, clubId: string, maxBuys = 8): GameState {
  if (!g.patron?.[clubId] || !g.teams[clubId]) return g;
  let s = g;
  let cash = s.budgets[clubId] ?? 0;
  if (cash < RICH) return s;
  let spend = cash * 0.45; // nunca gasta tudo de uma vez
  const log: Transfer[] = [];
  const names: string[] = [];
  for (let k = 0; k < maxBuys; k++) {
    const mine = s.teams[clubId].players;
    // a posição em que o reforço rende mais: o titular mais fraco
    const weak = (Object.keys(XI) as Position[]).map((pos) => ({ pos, p: starters(mine, pos).slice(-1)[0] })).sort((a, b) => (a.p?.strength ?? 0) - (b.p?.strength ?? 0))[0];
    const floor = weak.p?.strength ?? 0;
    let best: { p: Player; seller: string; fee: number } | undefined;
    for (const [sid, t] of Object.entries(s.teams)) {
      if (sid === clubId || !s.clubs[sid]) continue;
      if (t.players.filter((x) => x.pos === weak.pos).length <= MIN_KEEP[weak.pos]) continue;
      for (const p of t.players) {
        if (p.pos !== weak.pos || p.strength <= floor + 2 || p.age > 33) continue;
        if (best && p.strength <= best.p.strength) continue;
        const fee = Math.max(100_000, Math.round(marketValue(s, sid, p) * 1.5 / 10_000) * 10_000);
        if (fee > spend) continue;
        // projeto milionário: salário 3x e a promessa de crescer abrem portas (estrela no auge ainda olha o tamanho do clube)
        const v = starAccepts(s, p, clubId, 3);
        if (!v.ok && v.have + 1.5 < v.need) continue;
        best = { p, seller: sid, fee };
      }
    }
    if (!best) break;
    const { p, seller, fee } = best;
    // o vendedor recebe o dinheiro e, se precisar, o reserva mais fraco da posição
    const outgoing = mine.filter((x) => x.pos === p.pos).sort((a, b) => a.strength - b.strength)[0];
    const sendBack = mine.length + 1 > MAX_SQUAD && outgoing && outgoing.id !== p.id;
    const buyerPlayers = [...mine.filter((x) => !(sendBack && x.id === outgoing.id)), { ...p, contract: undefined }];
    const sellerPlayers = [...s.teams[seller].players.filter((x) => x.id !== p.id), ...(sendBack ? [outgoing] : [])];
    s = {
      ...s,
      teams: { ...s.teams, [clubId]: { ...s.teams[clubId], players: buyerPlayers }, [seller]: { ...s.teams[seller], players: sellerPlayers } },
      budgets: { ...s.budgets, [clubId]: (s.budgets[clubId] ?? 0) - fee, [seller]: (s.budgets[seller] ?? 0) + fee },
    };
    spend -= fee; cash -= fee;
    log.push({ kind: 'buy', season: s.season, round: s.round, playerId: p.id, playerName: p.name, pos: p.pos, strength: p.strength, fromClubId: seller, toClubId: clubId, fee });
    names.push(`${p.name} (${p.strength})`);
  }
  // o dinheiro também vira estrutura e nome: o clube sobe de patamar (até 4; o 5 vem com títulos na 1ª divisão)
  const info = s.clubs[clubId];
  const champ = s.history[s.history.length - 1]?.divisions[0]?.championId === clubId;
  const rep = Math.min(champ ? 5 : 4, info.reputation + (cash > 200_000_000 ? 1 : 0)) as ClubRep;
  if (rep > info.reputation) s = { ...s, clubs: { ...s.clubs, [clubId]: { ...info, reputation: rep } } };
  if (!log.length) return s;
  s = { ...s, transfers: [...s.transfers, ...log].slice(-400), news: [{ season: s.season, round: s.round, text: `💰 ${info.name} abre os cofres e contrata ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` e mais ${names.length - 5}` : ''}.`, tone: 'good' as const }, ...s.news].slice(0, 60) };
  return ensureAiState(s);
}
type ClubRep = GameState['clubs'][string]['reputation'];

/** Todos os clubes com mecenas investem na janela. */
export function patronsTick(g: GameState): GameState {
  let s = g;
  for (const id of Object.keys(g.patron ?? {})) s = patronSpend(s, id);
  return s;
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

/** Mantém o save leve em simulações longas: guarda todas as classificações, campeões e artilheiros de cada ano; descarta só o que não aparece no histórico. */
function slim(g: GameState): GameState {
  return { ...g, news: g.news.slice(0, 40), history: g.history.map((h) => (h.promotion ? { ...h, promotion: undefined } : h)) };
}

export interface SimProgress { done: number; total: number }
/** Simula `years` temporadas (1 a 100 por vez), devolvendo o controle ao navegador entre elas para mostrar progresso e permitir cancelar. */
export async function godSimulate(g: GameState, years: number, onProgress?: (p: SimProgress) => void, cancelled?: () => boolean): Promise<GameState> {
  const total = Math.max(1, Math.min(MAX_YEARS_PER_BATCH, Math.floor(years)));
  let s = g;
  for (let i = 0; i < total; i++) {
    if (cancelled?.()) break;
    s = slim(patronsTick(await simulateOneYear(s)));
    onProgress?.({ done: i + 1, total });
    await new Promise((r) => setTimeout(r, 0));
  }
  return s;
}
