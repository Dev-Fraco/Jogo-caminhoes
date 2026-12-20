import { FIX_FAST } from './schedule';
import { CLUBS_DATA, type ClubData } from '../data/clubs';
import { COUNTRY_ORDER, WORLD_DATA } from '../data/world';
import { buildSeason, isSeasonOver, playNext, simulateToEnd } from './game';
import { loadSeasonPack } from '../premium/loader';
import { ensurePresidents, presidentsTick, presShare, presSignCap } from './godpres';
import { econTick, foreignRoom, godDealFee, investorTick, lifeTick, statsTick } from './godworld';
import { GOD_CFG, ctTick, revenueOf, tvMoney, recordsTick, startOf, effectiveFor, banTick, bestOfSeason, capOnArrival, crisisTick, economyTick, enforceStars, godPriceMult, histTick, initStars, isBanned, prizeTick, repCeiling, strengthMap } from './godecon';
import { withGroups } from './groups';
import { ensureAiState } from './aistate';
import { autoLineup, teamFromPlayers } from './squad';
import { MAX_ACADEMY_LEVEL } from './academy';
import { coachOf, hireBestCoach } from './aicoaches';
import { potentialOf } from './potential';
import { playerValue } from './transfers';
import { inflate } from './economy';
import { hashString, makeRng } from './rng';
import { adoptClub } from './estadual';
import { newObserverWorld } from './sim';
import { marketValue } from './aisales';
import { starAccepts } from './starpower';
import type { DivisionState, GameState, GodLedgerKind, Player, Position, SeasonSummary, Transfer } from './types';

/** Modo Deus: ninguém é o treinador. Dá dinheiro a clubes, troca clubes de divisão/país e simula décadas. Nunca contrata. */
export const MAX_YEARS_PER_BATCH = 100;
const MAX_MONEY = 1_000_000_000_000; // até R$ 1 trilhão por doação

export function newGodWorld(countryId: string, leagueId: string, seed?: number): GameState {
  return ensurePresidents(startOf(initStars({ ...newObserverWorld(countryId, leagueId, seed), ycomps: [], god: true, godCountry: countryId, godLeague: leagueId, saveName: `Modo Deus — ${WORLD_DATA[countryId].leagues.find((l) => l.id === leagueId)?.name ?? ''}` })));
}

/** Dá dinheiro ao clube (o dinheiro entra no caixa; a IA gasta como quiser). */
export function giveMoney(g: GameState, clubId: string, amount: number): GameState {
  if (!g.clubs[clubId] || !Number.isFinite(amount) || amount <= 0) return g;
  const add = Math.min(MAX_MONEY, Math.round(amount));
  return addLedger({ ...g, patron: { ...g.patron, [clubId]: (g.patron?.[clubId] ?? 0) + add }, budgets: { ...g.budgets, [clubId]: (g.budgets[clubId] ?? 0) + add }, news: [{ season: g.season, round: g.round, text: `💸 ${g.clubs[clubId].name} recebe um aporte misterioso de R$ ${(add / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi.`, tone: 'good' as const }, ...g.news].slice(0, 60) }, clubId, [{ k: 'doacao', v: add, t: 'Doação do Modo Deus' }]); // o clube não sai comprando na hora: investe nas janelas, ao longo das temporadas
}

/* ---------- Relatório de gastos de cada clube ---------- */
export type LedgerKind = GodLedgerKind;
export interface LedgerEntry { s: number; k: LedgerKind; v: number; t: string }
const LEDGER_MAX = 120;
export function addLedger(g: GameState, id: string, items: Omit<LedgerEntry, 's'>[], season = g.season): GameState {
  if (!items.length) return g;
  const prev = g.godLedger?.[id] ?? [];
  return { ...g, godLedger: { ...g.godLedger, [id]: [...prev, ...items.map((x) => ({ ...x, s: season, v: Math.round(x.v) }))].slice(-LEDGER_MAX) } };
}

/* ---------- Mercado do clube rico: contrata para subir o nível do elenco ---------- */
const XI: Record<Position, number> = { GK: 1, DEF: 4, MID: 4, ATT: 2 };
const MIN_KEEP: Record<Position, number> = { GK: 2, DEF: 5, MID: 5, ATT: 3 };
const MAX_SQUAD = 30;
/** A partir deste caixa o clube passa a agir como clube ambicioso: competir, reforçar, investir e aplicar o dinheiro. */
export const RICH_MIN = 20_000_000;

/** Titulares de cada posição (os melhores). */
const starters = (ps: Player[], pos: Position) => ps.filter((p) => p.pos === pos).sort((a, b) => b.strength - a.strength).slice(0, XI[pos]);

/**
 * Vai ao mercado e compra os melhores jogadores que aceitam o projeto, sempre na posição em que o titular é mais fraco (o nível do elenco só sobe).
 * Paga ágio para o vendedor liberar e manda o reserva mais fraco na troca quando o elenco enche. Mecenas (doação) ganha um empurrão extra:
 * salário alto e a promessa de crescer abrem portas, mas estrela no auge ainda olha o tamanho do clube.
 */
/** Mercado internacional: jogadores dos clubes dos outros países (as duas primeiras divisões de cada liga do jogo). */
type Intl = { p: Player; club: string; country: string };
let INTL: Intl[] | null = null;
function intlPool(): Intl[] {
  if (INTL) return INTL;
  const out: Intl[] = [];
  for (const cid of COUNTRY_ORDER) for (const l of WORLD_DATA[cid].leagues) for (const d of l.divisions.filter((x) => x.format !== 'estadual').slice(0, 2)) for (const c of CLUBS_DATA[d.id] ?? []) for (const p of c.squad) out.push({ p, club: c.name, country: cid });
  return (INTL = out.sort((a, b) => b.p.strength - a.p.strength));
}
const intlId = (p: Player) => `intl:${p.id}`;

/** Jogadores do mundo por posição, do melhor para o pior (montado uma vez por janela; quem é comprado sai da lista). */
type Market = Map<Position, { p: Player; sid: string }[]> & { taken: Set<string> };
function buildMarket(g: GameState): Market {
  const m = new Map<Position, { p: Player; sid: string }[]>() as Market;
  m.taken = new Set();
  for (const [sid, t] of Object.entries(g.teams)) for (const p of t.players) { const l = m.get(p.pos) ?? []; l.push({ p, sid }); m.set(p.pos, l); }
  for (const l of m.values()) l.sort((a, b) => b.p.strength - a.p.strength);
  return m;
}

function buyUpgrades(g: GameState, clubId: string, share: number, maxBuys: number, pull: number, abroad = false, market?: Market): GameState {
  if (!g.teams[clubId] || isBanned(g, clubId)) return g; // transferban: não registra reforços
  let s = g;
  let spend = (s.budgets[clubId] ?? 0) * share;
  const cap = (s.budgets[clubId] ?? 0) * presSignCap(s, clubId);
  const skip = new Set<string>(), dealRng = makeRng(hashString(`${s.seed}:deal:${clubId}:${s.season}:${s.round}`)); // presidente com cabeça financeira não põe o clube em risco numa contratação só
  const log: Transfer[] = [];
  const names: string[] = [];
  for (let k = 0; k < maxBuys; k++) {
    const mine = s.teams[clubId].players;
    const lines = (Object.keys(XI) as Position[]).map((pos) => ({ pos, p: starters(mine, pos).slice(-1)[0], n: mine.filter((x) => x.pos === pos).length }));
    // elenco curto: completa a posição com menos gente; senão, reforça o titular mais fraco (o nível do elenco só sobe)
    const thin = mine.length < 24 ? lines.filter((x) => x.n < MIN_KEEP[x.pos] + 1).sort((a, b) => a.n - b.n)[0] : undefined;
    const weak = thin ?? lines.sort((a, b) => (a.p?.strength ?? 0) - (b.p?.strength ?? 0))[0];
    const floor = thin ? Math.max(0, (starters(mine, weak.pos).slice(-1)[0]?.strength ?? 0) - 12) : weak.p && weak.n >= XI[weak.pos] ? weak.p.strength : 0;
    let best: { p: Player; seller: string; fee: number; intl?: Intl } | undefined;
    if (abroad) {
      const taken = new Set(s.intlTaken ?? []);
      for (const x of foreignRoom(s, clubId) > 0 ? intlPool() : []) { // limite de estrangeiros do Conselho
        if (x.country === s.godCountry || x.p.pos !== weak.pos || x.p.strength <= floor + 2 || x.p.age > 33 || taken.has(x.p.id) || skip.has(x.p.id)) continue;
        if (effectiveFor(s, clubId, x.p) <= floor + 2 || effectiveFor(s, clubId, x.p) < x.p.strength) continue; // chegaria limitado a 80: não paga preço de craque
        if (best && x.p.strength <= best.p.strength) break; // a lista está do melhor para o pior
        const fee = Math.max(100_000, Math.round(inflate(s, playerValue(x.p, 0)) * godPriceMult(x.p) * 1.3 / 10_000) * 10_000);
        if (fee > spend || fee > cap) continue;
        const v = starAccepts(s, x.p, clubId, 3);
        if (!v.ok && v.have + pull < v.need) continue;
        best = { p: { ...x.p, id: `${clubId}:${intlId(x.p)}` }, seller: '', fee, intl: x };
        break;
      }
    }
    const mk = market ?? (market = buildMarket(s));
    for (const c of mk.get(weak.pos) ?? []) {
      if (c.p.strength <= floor + 2 || (best && c.p.strength <= best.p.strength)) break; // lista do melhor para o pior: o primeiro que serve é o melhor
      if (c.sid === clubId || mk.taken.has(c.p.id) || skip.has(c.p.id) || c.p.age > 33 || !s.clubs[c.sid] || s.patron?.[c.sid]) continue; // clube com mecenas não vende seus jogadores
      if (effectiveFor(s, clubId, c.p) <= floor + 2 || effectiveFor(s, clubId, c.p) < c.p.strength) continue; // chegaria limitado a 80
      const t = s.teams[c.sid];
      if (!t || t.players.filter((x) => x.pos === weak.pos).length <= MIN_KEEP[weak.pos] || !t.players.some((x) => x.id === c.p.id)) continue;
      const fee = Math.max(100_000, Math.round(marketValue(s, c.sid, c.p) * 1.5 / 10_000) * 10_000);
      if (fee > spend || fee > cap) continue;
      const v = starAccepts(s, c.p, clubId, 3);
      if (!v.ok && v.have + pull < v.need) continue;
      best = { p: c.p, seller: c.sid, fee };
      break;
    }
    if (!best) break;
    const deal = godDealFee(s, clubId, best.p, best.fee, dealRng); // cláusula, leilão, mínimo/máximo do Conselho e comissão do empresário
    if (deal.fee + deal.agent > spend || deal.fee + deal.agent > cap) { skip.add(best.intl ? best.intl.p.id : best.p.id); continue; } // não cabe no orçamento depois do leilão: tenta outro
    const { p, seller, intl } = best, fee = deal.fee;
    if (deal.agent > 0) { s = addLedger({ ...s, budgets: { ...s.budgets, [clubId]: (s.budgets[clubId] ?? 0) - deal.agent } }, clubId, [{ k: 'agente', v: -deal.agent, t: `Comissão do empresário de ${p.name}` }]); spend -= deal.agent; }
    if (deal.note) s = { ...s, news: [{ season: s.season, round: s.round, text: `🔨 ${s.clubs[clubId]?.name}: ${p.name} — ${deal.note}.`, tone: 'info' as const }, ...s.news].slice(0, 60) };
    if (intl) {
      // vem de fora: o clube estrangeiro recebe o dinheiro (sai do jogo) e o reserva mais fraco da posição é dispensado se o elenco encher
      const out = mine.length + 1 > MAX_SQUAD ? mine.filter((x) => x.pos === p.pos).sort((a, b) => a.strength - b.strength)[0] : undefined;
      s = { ...s, intlTaken: [...(s.intlTaken ?? []), intl.p.id].slice(-4000), teams: { ...s.teams, [clubId]: { ...s.teams[clubId], players: [...mine.filter((x) => x.id !== out?.id), capOnArrival(s, clubId, { ...p, contract: undefined, nat: intl.country })] } }, budgets: { ...s.budgets, [clubId]: (s.budgets[clubId] ?? 0) - fee } };
      spend -= fee;
      log.push({ kind: 'buy', season: s.season, round: s.round, playerId: p.id, playerName: p.name, pos: p.pos, strength: p.strength, fromClubId: '', toClubId: clubId, fee });
      names.push(`${p.name} (${p.strength})`);
      s = addLedger(s, clubId, [{ k: 'compra', v: -fee, t: `Contratou ${p.name} (${p.pos}, ${p.strength}) do ${intl.club} (${WORLD_DATA[intl.country]?.flag ?? ''} ${WORLD_DATA[intl.country]?.name ?? intl.country})` }]);
      continue;
    }
    const outgoing = mine.filter((x) => x.pos === p.pos).sort((a, b) => a.strength - b.strength)[0];
    const sendBack = mine.length + 1 > MAX_SQUAD && outgoing && outgoing.id !== p.id;
    const buyerPlayers = [...mine.filter((x) => !(sendBack && x.id === outgoing.id)), capOnArrival(s, clubId, { ...p, contract: undefined })];
    const sellerPlayers = [...s.teams[seller].players.filter((x) => x.id !== p.id), ...(sendBack ? [outgoing] : [])];
    s = {
      ...s,
      teams: { ...s.teams, [clubId]: { ...s.teams[clubId], players: buyerPlayers }, [seller]: { ...s.teams[seller], players: sellerPlayers } },
      budgets: { ...s.budgets, [clubId]: (s.budgets[clubId] ?? 0) - fee, [seller]: (s.budgets[seller] ?? 0) + fee },
    };
    spend -= fee;
    market?.taken.add(p.id);
    log.push({ kind: 'buy', season: s.season, round: s.round, playerId: p.id, playerName: p.name, pos: p.pos, strength: p.strength, fromClubId: seller, toClubId: clubId, fee });
    names.push(`${p.name} (${p.strength})`);
    s = addLedger(s, clubId, [{ k: 'compra', v: -fee, t: `Contratou ${p.name} (${p.pos}, ${p.strength}) do ${s.clubs[seller]?.name ?? seller}` }]);
    s = addLedger(s, seller, [{ k: 'venda', v: fee, t: `Vendeu ${p.name} ao ${s.clubs[clubId]?.name ?? clubId}` }]);
  }
  if (!log.length) return s;
  const info = s.clubs[clubId];
  s = { ...s, transfers: [...s.transfers, ...log].slice(-400), news: [{ season: s.season, round: s.round, text: `💰 ${info.name} abre os cofres e contrata ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` e mais ${names.length - 5}` : ''}.`, tone: 'good' as const }, ...s.news].slice(0, 60) };
  return market ? s : ensureAiState(s); // na janela inteira (richTick) a ficha dos jogadores é completada uma vez só, no fim
}

/** Quanto mais dinheiro, maior o clube: reputação alvo pelo caixa. */
export const repForCash = (cash: number) => (cash >= 2_000_000_000 ? 5 : cash >= 500_000_000 ? 4 : cash >= 100_000_000 ? 3 : cash >= RICH_MIN ? 2 : 1);

/**
 * Clube com mecenas (doação): vira gigante. Sobe de patamar pelo tamanho do caixa, contrata o melhor treinador que existir,
 * compra os melhores jogadores do país e de fora (até 45% do caixa por janela; com bilhões, até 14 reforços) e segura o elenco.
 */
export function patronSpend(g: GameState, clubId: string, maxBuys?: number, market?: Market, phase: Phase = 'virada'): GameState {
  if (!g.patron?.[clubId] || !g.teams[clubId] || (g.budgets[clubId] ?? 0) < RICH_MIN) return g;
  let s = g;
  const cash = s.budgets[clubId] ?? 0;
  if (phase === 'meio') return buyUpgrades(s, clubId, 0.25, maxBuys ?? (cash >= 200_000_000 ? 3 : 2), 1.5, true, market); // janela do meio do ano: poucos reforços
  const info = s.clubs[clubId];
  const rep = Math.min(Math.max(info.reputation, Math.min(repForCash(cash), repCeiling(s, clubId))), info.reputation + 1) as ClubRep; // cresce um patamar por temporada, até onde a torcida sustenta
  if (rep > info.reputation) s = { ...s, clubs: { ...s.clubs, [clubId]: { ...info, reputation: rep, boardExpectation: rep >= 4 ? 'title' : info.boardExpectation } } };
  if (cash >= 50_000_000) {
    const h = hireBestCoach(s, clubId, makeRng(s.seed * 131 + s.season * 7 + clubId.length));
    if (h.hired) { const fee = Math.round(Math.min(cash * 0.01, inflate(s, 2_000_000) * h.hired.rep)); s = addLedger({ ...h.g, budgets: { ...h.g.budgets, [clubId]: (h.g.budgets[clubId] ?? 0) - fee } }, clubId, [{ k: 'compra', v: -fee, t: `Contratou o treinador ${h.hired.name} (${'★'.repeat(Math.round(h.hired.rep))})${h.from ? ` do ${s.clubs[h.from]?.name ?? h.from}` : ''}` }]); }
  }
  const buys = maxBuys ?? (cash >= 1_000_000_000 ? 6 : cash >= 200_000_000 ? 5 : 4);
  return buyUpgrades(s, clubId, presShare(s, clubId, 0.35), buys, 1.5, true, market);
}
type ClubRep = GameState['clubs'][string]['reputation'];
/** Janelas de transferência: a da virada (grande) e a do meio do ano (pequena). */
export type Phase = 'virada' | 'meio';

/* ---------- Clube com caixa: competir, base, estádio e dinheiro rendendo ---------- */
const YIELD = 0.06; // aplicações financeiras: 6% ao ano sobre o caixa
const SEAT_INCOME = 400; // receita extra por ano de cada lugar novo no estádio (19 jogos em casa)
export const stadiumStart = (g: GameState, id: string) => 8_000 + (g.clubs[id]?.reputation ?? 1) * 9_000;
export const stadiumOfClub = (g: GameState, id: string) => g.godStadium?.[id] ?? stadiumStart(g, id);
export const academyOfClub = (g: GameState, id: string) => g.aiAcademy?.[id]?.[0] ?? 0;
const pyramidIds = (g: GameState) => g.divisions.filter((d) => d.format !== 'outside').flatMap((d) => d.clubIds);

/**
 * Na virada da temporada, todo clube com caixa de R$ 20 mi ou mais age como clube ambicioso:
 * aplica o dinheiro (rende 6% ao ano), recebe a bilheteria dos lugares novos, investe na base e no estádio e reforça o time.
 * Tudo fica no relatório de gastos do clube.
 */
export function richTick(g: GameState, phase: Phase = 'virada'): GameState {
  if (phase === 'meio') return midWindow(g);
  let s = g;
  const ids = new Set([...pyramidIds(s), ...Object.keys(s.patron ?? {})]);
  const market = buildMarket(s); // uma lista do mercado para a janela inteira
  for (const id of ids) {
    if (!s.teams[id] || !s.clubs[id]) continue;
    const cash0 = s.budgets[id] ?? 0;
    if (cash0 < RICH_MIN && !s.patron?.[id]) continue;
    const items: Omit<LedgerEntry, 's'>[] = [];
    let cash = cash0;
    // dinheiro rendendo
    const yld = Math.round(cash * YIELD);
    if (yld > 0) { cash += yld; items.push({ k: 'rendimento', v: yld, t: 'Aplicações financeiras (6% ao ano)' }); }
    // bilheteria dos lugares novos
    const seats = stadiumOfClub(s, id), extra = seats - stadiumStart(s, id);
    if (extra > 0) { const v = extra * SEAT_INCOME; cash += v; items.push({ k: 'bilheteria', v, t: `Bilheteria extra (${extra.toLocaleString('pt-BR')} lugares novos)` }); }
    // base: um nível a mais por ano
    const ac = s.aiAcademy?.[id] ?? [0, 1, 1, 1, 1, 1, 0];
    let academy = s.aiAcademy;
    if (ac && ac[0] < MAX_ACADEMY_LEVEL) {
      const cost = 1_500_000 * (ac[0] + 1);
      if (cost <= cash * 0.08) { cash -= cost; academy = { ...academy, [id]: [ac[0] + 1, ...ac.slice(1, 6).map((v) => Math.min(16, v + 1)), ...ac.slice(6)] }; items.push({ k: 'base', v: -cost, t: `Categoria de base: nível ${ac[0]} → ${ac[0] + 1}` }); }
    }
    // estádio: +10% de lugares
    let stadium = s.godStadium;
    if (seats < 80_000) {
      const add = Math.max(1_000, Math.round(seats * 0.1 / 500) * 500), cost = add * 1_500;
      if (cost <= cash * 0.1) { cash -= cost; stadium = { ...stadium, [id]: Math.min(80_000, seats + add) }; items.push({ k: 'estadio', v: -cost, t: `Estádio: +${add.toLocaleString('pt-BR')} lugares (${Math.min(80_000, seats + add).toLocaleString('pt-BR')})` }); }
    }
    s = addLedger({ ...s, budgets: { ...s.budgets, [id]: cash }, aiAcademy: academy, godStadium: stadium }, id, items);
    // treinador bom faz o elenco render: jovens abaixo do potencial evoluem mais (+1 com treinador 4★, +2 com 5★)
    const coach = coachOf(s, id);
    if (coach && coach.rep >= 4 && s.teams[id]) {
      const up = coach.rep >= 5 ? 2 : 1;
      s = { ...s, teams: { ...s.teams, [id]: { ...s.teams[id], players: s.teams[id].players.map((p) => (p.age <= 28 && p.strength < potentialOf(p) ? { ...p, strength: Math.min(potentialOf(p), p.strength + up) } : p)) } } };
    }
    // reforços: o mecenas vira gigante; os outros clubes com caixa reforçam com mais cautela (com R$ 200 mi ou mais, também buscam fora)
    const c1 = s.budgets[id] ?? 0;
    s = s.patron?.[id] ? patronSpend(s, id, undefined, market) : buyUpgrades(s, id, presShare(s, id, 0.2), c1 >= 200_000_000 ? 3 : 2, 0, c1 >= 200_000_000, market); // o presidente define a verba
  }
  return ensureAiState(s);
}

/** Mecenas e clubes com caixa investem na janela. */
export function patronsTick(g: GameState): GameState {
  return richTick(g);
}

/** Resumo financeiro de cada clube com caixa ao fim da temporada: compras e vendas do mercado da IA e o saldo do dia a dia (receitas menos salários e despesas). */
function seasonLedger(before: GameState, after: GameState): GameState {
  const known = new Set((before.dealLog ?? []).map((d) => d.id));
  const deals = (after.dealLog ?? []).filter((d) => !known.has(d.id) && d.state === 'concluida');
  let s = after;
  for (const id of Object.keys(before.budgets)) {
    const b0 = before.budgets[id] ?? 0;
    if (b0 < RICH_MIN && !before.patron?.[id] && !before.godLedger?.[id]) continue;
    const buys = deals.filter((d) => d.buyerId === id), sales = deals.filter((d) => d.sellerId === id);
    const bv = buys.reduce((a, d) => a + d.fee, 0), sv = sales.reduce((a, d) => a + d.fee, 0);
    const items: Omit<LedgerEntry, 's'>[] = [];
    if (buys.length) items.push({ k: 'compra', v: -bv, t: `Mercado da temporada: ${buys.length} contratação(ões) — ${buys.slice(0, 3).map((d) => d.playerName).join(', ')}${buys.length > 3 ? '…' : ''}` });
    if (sales.length) items.push({ k: 'venda', v: sv, t: `Mercado da temporada: ${sales.length} venda(s) — ${sales.slice(0, 3).map((d) => d.playerName).join(', ')}${sales.length > 3 ? '…' : ''}` });
    const note = after.godNotes?.[id];
    if (note?.income) items.push({ k: 'operacao', v: note.income, t: 'Premiação, TV e receitas da temporada' });
    if (note?.burn) items.push({ k: 'estadio', v: -note.burn, t: 'Obras e estrutura (o excesso de caixa vira infraestrutura)' });
    const op = (s.budgets[id] ?? 0) - b0 + bv - sv - (note?.income ?? 0) + (note?.burn ?? 0) - (after.godMid?.[id] ?? 0);
    items.push({ k: 'operacao', v: op, t: op >= 0 ? 'Bilheteria e patrocínios menos salários e despesas' : 'Salários e despesas do dia a dia (acima da bilheteria e patrocínios)' });
    s = addLedger(s, id, items, before.season);
  }
  return { ...s, godNotes: undefined, godMid: undefined };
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
  // relatório detalhado: só as últimas temporadas (o resumo de cada ano fica no histórico do clube, godHist)
  const led: NonNullable<GameState['godLedger']> = {};
  for (const [id, l] of Object.entries(g.godLedger ?? {})) { const keep = l.filter((e) => e.s >= g.season - LEDGER_SEASONS); if (keep.length) led[id] = keep; }
  const chase: NonNullable<GameState['chase']> = {};
  for (const [id, c] of Object.entries(g.chase ?? {})) if (c.season >= g.season) chase[id] = c;
  return { ...g, godLedger: led, chase, transfers: g.transfers.slice(-150), news: g.news.slice(0, 40), history: g.history.map((h) => (h.promotion ? { ...h, promotion: undefined } : h)) };
}
const LEDGER_SEASONS = 6;

/** Um ano do Modo Deus: temporada inteira, virada, investimento dos mecenas; sem competições de base (deixa tudo bem mais rápido). */
export async function godYear(g: GameState): Promise<GameState> {
  FIX_FAST.on = true;
  try { return await godYearRaw(g); } finally { FIX_FAST.on = false; }
}
async function godYearRaw(g: GameState): Promise<GameState> {
  if (!g.godStart) g = startOf(initStars(g)); // mundo criado antes das regras de estrelas e do histórico
  if (!g.godPres) g = ensurePresidents(g);
  // primeiro turno, janela do meio do ano, segundo turno e a virada (com a janela grande)
  let s = g;
  const half = Math.floor(s.totalRounds / 2);
  for (let i = 0; i < 400 && !isSeasonOver(s) && s.round <= half; i++) s = playNext(s).state;
  if (!isSeasonOver(s) && GOD_CFG.rules.midWindow) { // o Conselho pode acabar com a janela do meio do ano
    const b0 = s.budgets, w = midWindow(s);
    const mid: Record<string, number> = {}; // o que a janela do meio já lançou no relatório (para não contar de novo no fim da temporada)
    for (const id of Object.keys(w.budgets)) { const d = (w.budgets[id] ?? 0) - (b0[id] ?? 0); if (d) mid[id] = d; }
    s = { ...w, godMid: mid };
  }
  const prev = strengthMap(g);
  const done = isSeasonOver(s) ? s : simulateToEnd(s);
  let after = seasonLedger(g, (await loadSeasonPack()).startNextSeason(done));
  const h = after.history[after.history.length - 1];
  const world = `${after.godCountry ?? ''}:${after.godLeague ?? ''}`;
  after = econTick(after);                // economia do país: PIB, inflação, câmbio, impostos
  after = economyTick(after, h);          // torcida, TV e dívidas
  after = statsTick(done, after);         // gols, equilíbrio e o efeito das regras do Conselho na popularidade
  after = prizeTick(after, h, world);     // premiações configuradas e investimento de quem briga por elas
  after = banTick(after);                 // transferban
  after = crisisTick(after, forceSale);   // crises financeiras
  after = investorTick(after);            // donos e investidores: aportes, dividendos, saídas, redes de clubes
  after = presidentsTick(g, after, h, { revenue: (id) => revenueOf(after, id), tv: (id) => tvMoney(after, id), stadium: (id) => stadiumOfClub(after, id), power: (id) => clubPower(after, id), coachName: (id) => coachOf(after, id)?.name ?? '', ledger: (x, id, items) => addLedger(x, id, items, x.season - 1) }); // presidentes: avaliação, política, investimentos, diretoria, sucessão
  after = lifeTick(after);                // falências, fusões, fundações, times B, mudanças de cidade e de nome
  after = ctTick(after);                  // centro de treinamento
  after = richTick(after);                // investimentos e reforços
  after = enforceStars(after, prev);      // overall: metade da evolução, teto 80 e estrelas
  after = histTick(g, after, h);          // histórico do clube
  const best = bestOfSeason(done, h);
  after = { ...after, godBest: [...(after.godBest ?? []), { season: g.season, rows: best }].slice(-120) };
  after = recordsTick(g, after, h, best);  // transferências, treinadores, lendas, vagas da Copa do Mundo de Clubes
  return slim({ ...after, ycomps: [] });
}

/** Venda forçada (crise): o clube com mais caixa (sem transferban) leva o jogador por 70% do valor. */
function forceSale(g: GameState, from: string, p: Player): GameState {
  const fee = Math.max(100_000, Math.round(marketValue(g, from, p) * 0.7 / 10_000) * 10_000);
  const buyer = Object.keys(g.teams).filter((id) => id !== from && g.clubs[id] && !isBanned(g, id) && (g.budgets[id] ?? 0) >= fee * 2 && g.teams[id].players.length < MAX_SQUAD).sort((a, b) => (g.budgets[b] ?? 0) - (g.budgets[a] ?? 0))[0];
  if (!buyer || g.teams[from].players.length <= 18) return g;
  const left = g.teams[from].players.filter((x) => x.id !== p.id);
  const got = [...g.teams[buyer].players, capOnArrival(g, buyer, { ...p, contract: undefined })];
  let s: GameState = { ...g, teams: { ...g.teams, [from]: { ...g.teams[from], players: left, lineup: autoLineup(left, g.teams[from].formation) }, [buyer]: { ...g.teams[buyer], players: got, lineup: autoLineup(got, g.teams[buyer].formation) } }, budgets: { ...g.budgets, [from]: (g.budgets[from] ?? 0) + fee, [buyer]: (g.budgets[buyer] ?? 0) - fee } };
  s = addLedger(s, from, [{ k: 'venda', v: fee, t: `Venda forçada na crise: ${p.name} ao ${g.clubs[buyer].name}` }], g.season - 1);
  s = addLedger(s, buyer, [{ k: 'compra', v: -fee, t: `Contratou ${p.name} (${p.pos}, ${p.strength}) do ${g.clubs[from].name}, em crise` }], g.season - 1);
  return s;
}

/** Janela do meio do ano: mecenas e clubes com caixa fazem poucas contratações (o grosso fica para a virada). */
function midWindow(g: GameState): GameState {
  let s = g;
  const market = buildMarket(s);
  for (const id of new Set([...pyramidIds(s), ...Object.keys(s.patron ?? {})])) {
    if (!s.teams[id] || !s.clubs[id]) continue;
    const cash = s.budgets[id] ?? 0;
    if (s.patron?.[id]) s = patronSpend(s, id, undefined, market, 'meio');
    else if (cash >= RICH_MIN * 5) s = buyUpgrades(s, id, 0.1, 1, 0, cash >= 200_000_000, market);
  }
  return ensureAiState(s);
}

export interface SimProgress { done: number; total: number }
/** Simula `years` temporadas (1 a 100 por vez), devolvendo o controle ao navegador entre elas para mostrar progresso e permitir cancelar. */
export async function godSimulate(g: GameState, years: number, onProgress?: (p: SimProgress) => void, cancelled?: () => boolean): Promise<GameState> {
  const total = Math.max(1, Math.min(MAX_YEARS_PER_BATCH, Math.floor(years)));
  let s = g;
  for (let i = 0; i < total; i++) {
    if (cancelled?.()) break;
    s = await godYear(s);
    onProgress?.({ done: i + 1, total });
    await new Promise((r) => setTimeout(r, 0));
  }
  return s;
}

/** Força do clube: média dos 14 melhores. */
export const clubPower = (g: GameState, id: string) => { const s = (g.teams[id]?.players ?? []).map((p) => p.strength).sort((a, b) => b - a).slice(0, 14); return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : 0; };

/**
 * Troca dois clubes de mundos (países) diferentes: cada um assume a vaga do outro com nome, cores, elenco, caixa e mecenas.
 * Ex.: um gigante europeu vem jogar o Brasileirão e o estadual, e o clube brasileiro vai para a liga europeia no lugar dele.
 */
export function swapAcross(a: GameState, slotA: string, b: GameState, slotB: string): [GameState, GameState] {
  if (!canEditWorld(a) || !canEditWorld(b) || !a.clubs[slotA] || !b.clubs[slotB]) return [a, b];
  const pack = (g: GameState, id: string) => ({ info: g.clubs[id], players: g.teams[id]?.players ?? [], budget: g.budgets[id] ?? 0, patron: g.patron?.[id] });
  const put = (g: GameState, id: string, x: ReturnType<typeof pack>, fromName: string): GameState => {
    const patron = { ...(g.patron ?? {}) };
    if (x.patron) patron[id] = x.patron; else delete patron[id];
    const players = x.players.map((p) => ({ ...p, id: p.id.startsWith(`${id}:`) ? p.id : `${id}:${p.id}` }));
    return ensureAiState({
      ...g,
      clubs: { ...g.clubs, [id]: { ...x.info, id } },
      teams: { ...g.teams, [id]: teamFromPlayers(id, players) },
      budgets: { ...g.budgets, [id]: x.budget },
      patron,
      transferList: g.transferList.filter((pid) => !(g.teams[id]?.players ?? []).some((p) => p.id === pid)),
      news: [{ season: g.season, round: g.round, text: `🌍 ${x.info.name} chega de outro país e assume a vaga do ${fromName}.`, tone: 'good' as const }, ...g.news].slice(0, 60),
    });
  };
  const pa = pack(a, slotA), pb = pack(b, slotB);
  return [put(a, slotA, pb, pa.info.name), put(b, slotB, pa, pb.info.name)];
}

/** Clubes que jogam só o estadual (fora da pirâmide nacional), por estado. */
export function estadualOnlyClubs(g: GameState): { uf: string; comp: string; div: string; ids: string[] }[] {
  const pyramid = new Set(g.divisions.filter((d) => d.format !== 'outside').flatMap((d) => d.clubIds));
  return (g.estadual?.comps ?? []).flatMap((c) => c.divisions.map((d) => ({ uf: c.uf, comp: c.name, div: d.name, ids: d.clubIds.filter((id) => !pyramid.has(id)) }))).filter((x) => x.ids.length > 0);
}

/** Dá dinheiro a qualquer clube, inclusive os que só jogam estadual (eles ganham elenco próprio e passam a investir). */
export function fundClub(g: GameState, clubId: string, amount: number): GameState {
  const s = g.teams[clubId] ? g : adoptClub(g, clubId);
  return giveMoney(s, clubId, amount);
}
