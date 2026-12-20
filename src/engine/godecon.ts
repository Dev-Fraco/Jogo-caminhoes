import { priceIndex } from './economy';
import { MATCH_RULES } from './match';
import { TABLE_RULES } from './table';
import { baseIncome } from './finance';
import { potentialOf } from './potential';
import { hashString, makeRng, type Rng } from './rng';
import { divisionIndexOf } from './transfers';
import { autoLineup } from './squad';
import { coachOf } from './aicoaches';
import { ctOf, presDebtPay } from './godpres';
import type { GameState, GodLedgerKind, Player, SeasonSummary } from './types';

/* =====================================================================
   Modo Deus — economia do mundo: torcida e tamanho da cidade, TV por reputação, premiações configuráveis,
   preço dos jogadores, overall com estrelas, transferban, crises financeiras e o histórico de cada clube.
   ===================================================================== */

type Item = { k: GodLedgerKind; v: number; t: string };
/** Lançamentos no relatório (cópia do addLedger do god.ts, sem import circular). */
function ledger(g: GameState, id: string, items: Item[], season = g.season): GameState {
  if (!items.length) return g;
  const prev = g.godLedger?.[id] ?? [];
  return { ...g, godLedger: { ...g.godLedger, [id]: [...prev, ...items.map((x) => ({ ...x, s: season, v: Math.round(x.v) }))].slice(-120) } };
}
const money = (v: number) => (v >= 1e9 ? `R$ ${(v / 1e9).toFixed(1).replace('.', ',')} bi` : `R$ ${Math.round(v / 1e6)} mi`);

/* ---------- Configuração do universo (premiações), enviada também aos workers ---------- */
/** Regras do Conselho Mundial do Futebol (valem para o universo inteiro do Modo Deus). */
export interface GodRules {
  minutes: number; subs: number; winPts: number; order: 'vitorias' | 'saldo';
  cwcEvery: number; cwcSize: number; midWindow: boolean;
  foreignMax: number; ffp: 'livre' | 'moderado' | 'rigido';
  minFee: number; maxFee: number; agentPct: number; auctions: boolean; clauses: boolean; inflation: number;
  bankrupt: boolean; mergers: boolean; bTeams: boolean;
  /** regras proibidas: emprestimos, investidores, multi, saf, dividas */
  banned: string[];
}
export const DEFAULT_RULES: GodRules = { minutes: 90, subs: 5, winPts: 3, order: 'vitorias', cwcEvery: 4, cwcSize: 48, midWindow: true, foreignMax: 0, ffp: 'moderado', minFee: 0, maxFee: 0, agentPct: 0, auctions: true, clauses: true, inflation: 1, bankrupt: true, mergers: true, bTeams: false, banned: [] };
/** Economia de um país (o que o jogador pode mudar no Modo Deus). */
export interface CountryEcon { gdp: number; infl: number; cur: string; fx: number; tax: number; power: number; tv: number; priv: number; ticket: number; infra: number; boom?: { rate: number; years: number; from: number } }
export interface GodConfig { prizes: Record<string, number>; rules: GodRules; econ: Record<string, Partial<CountryEcon>> }
export const GOD_CFG: GodConfig = { prizes: {}, rules: { ...DEFAULT_RULES }, econ: {} };
export const ruleBanned = (k: string) => GOD_CFG.rules.banned.includes(k);
export function setGodConfig(c?: { prizes?: Record<string, number>; rules?: Partial<GodRules>; econ?: Record<string, Partial<CountryEcon>> }) {
  GOD_CFG.prizes = { ...(c?.prizes ?? {}) };
  const r = (GOD_CFG.rules = { ...DEFAULT_RULES, ...(c?.rules ?? {}) });
  GOD_CFG.econ = { ...(c?.econ ?? {}) };
  // regras de partida e de classificação (o modo carreira nunca chama isto com regras: fica tudo no padrão)
  MATCH_RULES.minutes = Math.max(60, Math.min(120, Math.round(r.minutes)));
  MATCH_RULES.goalMul = r.subs <= 3 ? 1.06 : r.subs >= 7 ? 0.96 : r.subs === 6 ? 0.98 : r.subs === 4 ? 1.03 : 1; // menos substituições, mais cansaço e mais gols no fim
  TABLE_RULES.win = Math.max(2, Math.min(4, Math.round(r.winPts))); TABLE_RULES.order = r.order;
}
/** Chaves das premiações: liga e copa de cada mundo; continentais e Mundial valem para todos. */
export const prizeKey = { liga: (world: string) => `liga:${world}`, copa: (world: string) => `copa:${world}` };
export const GLOBAL_PRIZES: { key: string; label: string }[] = [
  { key: 'lib', label: 'Libertadores' }, { key: 'sula', label: 'Sul-Americana' }, { key: 'ucl', label: 'Champions' },
  { key: 'mundial', label: 'Mundial de Clubes (anual)' }, { key: 'cwc', label: 'Copa do Mundo de Clubes (48 clubes, a cada 4 anos)' },
];

/* ---------- Preço dos jogadores: bons custam caro, estrelas custam uma fortuna ---------- */
export function godPriceMult(p: Pick<Player, 'strength' | 'star'>): number {
  const s = p.strength;
  const m = s <= 65 ? 1 : s <= 80 ? 1 + (s - 65) * 0.2 : 4 * 1.15 ** (s - 80);
  return p.star ? m * 1.25 : m;
}

/** Valor de mercado no Modo Deus: desempenho na temporada, demanda (clube grande), finanças do vendedor e inflação do mercado. */
export function godValueMult(g: GameState, clubId: string, p: Player): number {
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)); void clamp;
  const goals = g.scorers?.[p.id]?.[3] ?? 0;
  const perf = 1 + Math.min(0.4, goals * 0.02);
  const debt = g.godDebt?.[clubId] ?? 0, cash = g.budgets[clubId] ?? 0;
  const fin = cash < 0 || debt > 50_000_000 ? 0.85 : cash > 500_000_000 ? 1.1 : 1; // clube quebrado vende barato; rico só vende caro
  const rep = 1 + ((g.clubs[clubId]?.reputation ?? 2) - 3) * 0.04;
  return perf * fin * rep * GOD_CFG.rules.inflation;
}
/* ---------- Overall: até 80 para os bons; estrelas até 100 (no máximo 2 por clube e poucas na liga) ---------- */
export const NON_STAR_MAX = 80;
export const STAR_MAX = 100;
export const STARS_PER_CLUB = 2;
export const leagueStarLimit = (g: GameState) => Math.max(4, Math.round((g.divisions[0]?.clubIds.length ?? 16) * 0.5));
const starsIn = (ps: Player[]) => ps.reduce((a, p) => a + (p.star ? 1 : 0), 0);
const STAR_COUNT = new WeakMap<object, number>();
export function countStars(g: GameState): number {
  const hit = STAR_COUNT.get(g.teams); if (hit !== undefined) return hit;
  let n = 0; for (const t of Object.values(g.teams)) n += starsIn(t.players);
  STAR_COUNT.set(g.teams, n); return n;
}

/** O jogador pode virar estrela neste clube agora? */
export function canBeStar(g: GameState, clubId: string, total = countStars(g)) {
  return starsIn(g.teams[clubId]?.players ?? []) < STARS_PER_CLUB && total < leagueStarLimit(g);
}
/** Como o jogador chega ao clube: estrela se houver vaga (e ele for craque de verdade), senão no máximo 80. */
export function capOnArrival(g: GameState, clubId: string, p: Player): Player {
  if (p.star) return starsIn(g.teams[clubId]?.players ?? []) < STARS_PER_CLUB || (g.teams[clubId]?.players ?? []).some((x) => x.id === p.id) ? p : { ...p, star: false, strength: Math.min(NON_STAR_MAX, p.strength) }; // a estrela muda de clube sem mudar o total da liga
  if (p.strength <= NON_STAR_MAX) return p;
  return p.strength >= 83 && canBeStar(g, clubId) ? { ...p, star: true } : { ...p, strength: NON_STAR_MAX };
}

/** Overall com que o jogador jogaria neste clube (acima de 80 só se for, ou puder virar, estrela). */
export const effectiveFor = (g: GameState, clubId: string, p: Player) => capOnArrival(g, clubId, p).strength;

/**
 * Aplica as regras de overall em todo o mundo. Com `prev` (overall do ano anterior), a evolução vale a metade (fica mais difícil subir).
 * Na primeira vez (`init`), os melhores acima de 80 viram estrelas, até 2 por clube e o limite da liga; os demais ficam em 80.
 */
export function enforceStars(g: GameState, prev?: Map<string, number>): GameState {
  const limit = leagueStarLimit(g);
  const teams: GameState['teams'] = {};
  let total = 0;
  // 1) metade da evolução e tetos
  for (const [id, t] of Object.entries(g.teams)) {
    let changed = false;
    const ps = t.players.map((p) => {
      let s = p.strength;
      const before = prev?.get(p.id);
      if (before !== undefined && s > before) s = before + Math.floor((s - before + (hashString(`${p.id}:${g.season}`) % 2)) / 2);
      s = Math.min(p.star ? STAR_MAX : NON_STAR_MAX, s);
      if (s === p.strength) return p;
      changed = true;
      return { ...p, strength: s, ...(p.strength > NON_STAR_MAX && !p.star && !p.pot ? { pot: Math.max(s, potentialOf(p)) } : {}) };
    });
    // mais de 2 estrelas (chegou alguém): ficam as 2 melhores
    let list = changed ? ps : t.players;
    if (starsIn(list) > STARS_PER_CLUB) {
      const keep = new Set(list.filter((p) => p.star).sort((a, b) => b.strength - a.strength).slice(0, STARS_PER_CLUB).map((p) => p.id));
      list = list.map((p) => (p.star && !keep.has(p.id) ? { ...p, star: false, strength: Math.min(NON_STAR_MAX, p.strength) } : p));
      changed = true;
    }
    total += starsIn(list);
    teams[id] = changed ? { ...t, players: list, lineup: autoLineup(list, t.formation) } : t;
  }
  // 2) novas estrelas: jovens no teto (80) com potencial de craque; poucas por ano e só onde há vaga
  const rng = makeRng(hashString(`${g.seed}:estrelas:${g.season}`));
  const cands: { id: string; p: Player }[] = [];
  for (const [id, t] of Object.entries(teams)) for (const p of t.players) if (!p.star && p.strength >= NON_STAR_MAX - 1 && p.age <= 27 && potentialOf(p) >= 85) cands.push({ id, p });
  cands.sort((a, b) => potentialOf(b.p) - potentialOf(a.p));
  let made = 0;
  for (const c of cands) {
    if (total >= limit || made >= 2) break;
    if (starsIn(teams[c.id].players) >= STARS_PER_CLUB || rng() > 0.25) continue;
    teams[c.id] = { ...teams[c.id], players: teams[c.id].players.map((p) => (p.id === c.p.id ? { ...p, star: true } : p)) };
    total++; made++;
  }
  return { ...g, teams };
}

/** Primeira vez no Modo Deus: separa as estrelas (até 2 por clube, poucas na liga) e põe os outros no teto de 80. */
export function initStars(g: GameState): GameState {
  const limit = leagueStarLimit(g);
  const all: { id: string; p: Player }[] = [];
  for (const [id, t] of Object.entries(g.teams)) for (const p of t.players) if (p.strength >= 83) all.push({ id, p });
  all.sort((a, b) => b.p.strength - a.p.strength);
  const per = new Map<string, number>(), chosen = new Set<string>();
  for (const x of all) { if (chosen.size >= limit) break; const n = per.get(x.id) ?? 0; if (n >= STARS_PER_CLUB) continue; per.set(x.id, n + 1); chosen.add(x.p.id); }
  const teams: GameState['teams'] = {};
  for (const [id, t] of Object.entries(g.teams)) {
    if (!t.players.some((p) => p.strength > NON_STAR_MAX || chosen.has(p.id))) { teams[id] = t; continue; }
    const ps = t.players.map((p) => (chosen.has(p.id) ? { ...p, star: true } : p.strength > NON_STAR_MAX ? { ...p, strength: NON_STAR_MAX } : p));
    teams[id] = { ...t, players: ps, lineup: autoLineup(ps, t.formation) };
  }
  return { ...g, teams };
}
export const strengthMap = (g: GameState) => { const m = new Map<string, number>(); for (const t of Object.values(g.teams)) for (const p of t.players) m.set(p.id, p.strength); return m; };

/* ---------- Torcida: o tamanho da cidade e da história limita receita e reputação ---------- */
const FAN_CAP_BY_REP = [0, 5, 12, 28, 55, 100];
export function fansOf(g: GameState, id: string): { fans: number; cap: number } {
  const f = g.godFans?.[id];
  if (f) return f;
  const rep = Math.min(5, Math.max(1, g.clubs[id]?.reputation ?? 1));
  const cap = Math.round(FAN_CAP_BY_REP[rep] * (0.7 + (hashString(id) % 61) / 100) * 10) / 10;
  return { fans: Math.round(cap * 0.75 * 10) / 10, cap };
}
/** Reputação que a torcida sustenta. */
export const repOfFans = (fans: number) => (fans >= 70 ? 5 : fans >= 38 ? 4 : fans >= 18 ? 3 : fans >= 7 ? 2 : 1);
/** Até onde a reputação pode ir: a torcida sustenta um patamar; dinheiro grande dá no máximo +1 (com mecenas de bilhões, +2). */
export function repCeiling(g: GameState, id: string): number {
  const base = repOfFans(fansOf(g, id).fans);
  const cash = g.budgets[id] ?? 0;
  return Math.min(5, base + (g.patron?.[id] && cash >= 1_000_000_000 ? 2 : cash >= 200_000_000 ? 1 : 0));
}
const TV_DIV = [30_000_000, 8_000_000, 2_000_000, 600_000, 100_000];
const TV_REP = [0, 0.5, 0.8, 1.2, 2, 3.5];
const FAN_DIV = [1, 0.7, 0.5, 0.35, 0.2];
/** Cota de TV: quem tem mais reputação e joga mais alto recebe muito mais. */
export const tvMoney = (g: GameState, id: string, div = divisionIndexOf(g, id)) => Math.round(TV_DIV[Math.min(div, 4)] * TV_REP[Math.min(5, Math.max(1, g.clubs[id]?.reputation ?? 1))] * priceIndex(g) * (g.godEcon?.tvMul ?? 1));
/** Bilheteria, sócios e camisas: proporcional à torcida (cidade pequena lucra pouco). */
export const fanMoney = (g: GameState, id: string, div = divisionIndexOf(g, id)) => Math.round(fansOf(g, id).fans * 600_000 * FAN_DIV[Math.min(div, 4)] * priceIndex(g) * (g.godEcon?.fanMul ?? 1));
/** Receita anual estimada (base da liga + TV + torcida): referência para dívida, fair play e crises. */
export const revenueOf = (g: GameState, id: string) => { const d = divisionIndexOf(g, id); return baseIncome(d, g.clubs[id]?.reputation ?? 1, priceIndex(g)) + tvMoney(g, id, d) + fanMoney(g, id, d); };

/** Títulos da temporada que acabou (para a torcida e o The Best). */
export function titlesOf(h: SeasonSummary | undefined) {
  const national = new Set<string>(h?.divisions[0]?.championId ? [h.divisions[0].championId] : []);
  const cup = new Set<string>(h?.cupChampionId ? [h.cupChampionId] : []);
  const intl = new Set<string>([h?.libChampionId, h?.sulaChampionId, h?.uclChampionId, h?.mundialChampionId].filter((x): x is string => !!x));
  return { national, cup, intl };
}

/**
 * Virada no Modo Deus: a torcida cresce ou encolhe (divisão e títulos), a reputação respeita o que a torcida sustenta,
 * entram TV e torcida no caixa e a dívida é amortizada.
 */
export function economyTick(g: GameState, h: SeasonSummary | undefined): GameState {
  let s = g;
  const fans = { ...(s.godFans ?? {}) };
  const clubs = { ...s.clubs };
  const budgets = { ...s.budgets };
  const debt = { ...(s.godDebt ?? {}) };
  const t = titlesOf(h);
  const items = new Map<string, Item[]>();
  for (const id of Object.keys(s.teams)) {
    if (!s.clubs[id]) continue;
    const div = divisionIndexOf(s, id);
    const f = { ...fansOf(s, id) };
    if (t.national.has(id)) { f.cap *= 1.03; f.fans *= 1.04; }
    if (t.cup.has(id)) { f.cap *= 1.01; f.fans *= 1.015; }
    if (t.intl.has(id)) { f.cap *= 1.04; f.fans *= 1.04; }
    const target = f.cap * [1, 0.8, 0.6, 0.45, 0.35][Math.min(div, 4)];
    f.fans += (target - f.fans) * 0.25;
    f.fans = Math.round(Math.min(150, Math.max(1, f.fans)) * 10) / 10; f.cap = Math.round(Math.min(150, f.cap) * 10) / 10;
    fans[id] = f;
    const tv = tvMoney(s, id, div), fm = fanMoney({ ...s, godFans: fans }, id, div);
    budgets[id] = (budgets[id] ?? 0) + tv + fm;
    const tax = Math.round((tv + fm) * (s.godEcon?.tax ?? 0));
    if (tax > 0) budgets[id] -= tax;
    const list: Item[] = [...(tax > 0 ? [{ k: 'imposto' as const, v: -tax, t: `Impostos do país (${Math.round((s.godEcon?.tax ?? 0) * 100)}% sobre TV e torcida)` }] : []), { k: 'tv', v: tv, t: `Cota de TV (reputação ${s.clubs[id].reputation}★, ${div >= 4 ? 'estadual' : `${div + 1}ª divisão`})` }, { k: 'torcida', v: fm, t: `Torcida: bilheteria, sócios e camisas (torcida ${f.fans.toFixed(0)}/${f.cap.toFixed(0)})` }];
    // reputação acima do que a torcida sustenta vai caindo
    const ceil = repCeiling({ ...s, godFans: fans, budgets }, id);
    if (clubs[id].reputation > ceil) clubs[id] = { ...clubs[id], reputation: (clubs[id].reputation - 1) as typeof clubs[string]['reputation'] };
    // dívida: amortiza até 30% do caixa por ano
    const d = debt[id] ?? 0;
    if (d > 0 && budgets[id] > 0) { const pay = Math.min(d, Math.round(budgets[id] * presDebtPay(s, id))); /* o presidente decide quanto pagar por ano */ if (pay > 0) { budgets[id] -= pay; debt[id] = d - pay; list.push({ k: 'emprestimo', v: -pay, t: `Pagamento de dívida (resta ${money(d - pay)})` }); } }
    if (debt[id] === 0) delete debt[id];
    items.set(id, list);
  }
  s = { ...s, godFans: fans, clubs, budgets, godDebt: debt };
  for (const [id, list] of items) s = ledger(s, id, list, s.season - 1);
  return s;
}

/* ---------- Premiações configuráveis ---------- */
const power = (g: GameState, id: string) => { const s = (g.teams[id]?.players ?? []).map((p) => p.strength).sort((a, b) => b - a).slice(0, 14); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0; };
/** O campeão leva o prêmio; para a próxima temporada, os candidatos de cada competição premiada pegam empréstimo para reforçar o elenco. */
export function prizeTick(g: GameState, h: SeasonSummary | undefined, world: string): GameState {
  const P = GOD_CFG.prizes;
  if (!Object.values(P).some((v) => v > 0)) return g;
  let s = g;
  const won: [string | undefined, string, string][] = [
    [h?.divisions[0]?.championId, prizeKey.liga(world), g.divisions[0]?.name ?? 'Liga'], [h?.cupChampionId, prizeKey.copa(world), g.cup?.name ?? 'Copa'],
    [h?.libChampionId, 'lib', 'Libertadores'], [h?.sulaChampionId, 'sula', 'Sul-Americana'], [h?.uclChampionId, 'ucl', 'Champions'], [h?.mundialChampionId, 'mundial', 'Mundial'],
  ];
  for (const [id, key, name] of won) {
    const v = P[key] ?? 0;
    if (!id || v <= 0 || !s.teams[id] || !s.clubs[id]) continue;
    s = ledger({ ...s, budgets: { ...s.budgets, [id]: (s.budgets[id] ?? 0) + v }, news: [{ season: s.season, round: 1, text: `🏆💰 ${s.clubs[id].name} leva o prêmio de ${money(v)} pelo título da ${name}.`, tone: 'good' as const }, ...s.news].slice(0, 60) }, id, [{ k: 'premio', v, t: `Prêmio pelo título: ${name}` }], s.season - 1);
  }
  // quem briga por prêmio grande investe (empréstimo de 5% do prêmio)
  const top = (ids: string[], n: number) => [...ids].filter((id) => s.teams[id]).sort((a, b) => power(s, b) - power(s, a)).slice(0, n);
  const d0 = s.divisions[0]?.clubIds ?? [];
  const pyramid = s.divisions.filter((d) => d.format !== 'outside').flatMap((d) => d.clubIds);
  const races: [string, string, string[]][] = [[prizeKey.liga(world), s.divisions[0]?.name ?? 'Liga', top(d0, 5)], [prizeKey.copa(world), s.cup?.name ?? 'Copa', top(pyramid, 5)]];
  for (const k of ['lib', 'sula', 'ucl', 'mundial', 'cwc']) races.push([k, GLOBAL_PRIZES.find((x) => x.key === k)!.label, top(d0, 4)]);
  for (const [key, name, ids] of races) {
    const v = P[key] ?? 0;
    if (v < 20_000_000 || ruleBanned('emprestimos')) continue; // o Conselho pode proibir empréstimos
    for (const id of ids) {
      if (isBanned(s, id) || s.godOwners?.[id]?.type === 'conservador') continue; // dono conservador não deixa o clube se endividar
      const loan = Math.round(v * 0.05);
      s = ledger({ ...s, budgets: { ...s.budgets, [id]: (s.budgets[id] ?? 0) + loan }, godDebt: { ...s.godDebt, [id]: (s.godDebt?.[id] ?? 0) + loan } }, id, [{ k: 'emprestimo', v: loan, t: `Empréstimo para brigar pelo prêmio de ${money(v)} (${name})` }]);
    }
  }
  return s;
}

/* ---------- Transferban ---------- */
export const isBanned = (g: GameState, id: string) => (g.godBans?.[id]?.until ?? -1) >= g.season;
/** Na virada: quem se endividou demais, ficou com caixa negativo ou gastou muito acima do que pode leva transferban. */
export function banTick(g: GameState): GameState {
  const bans = { ...(g.godBans ?? {}) };
  const news: GameState['news'] = [];
  const last = g.season - 1;
  for (const id of Object.keys(g.teams)) {
    if (!g.clubs[id]) continue;
    if (bans[id] && bans[id].until < g.season) delete bans[id];
    if (bans[id]) continue;
    const rev = revenueOf(g, id), cash = g.budgets[id] ?? 0, debt = g.godDebt?.[id] ?? 0;
    const spent = -(g.godLedger?.[id] ?? []).filter((e) => e.s === last && e.k === 'compra').reduce((a, e) => a + e.v, 0);
    let reason = '', years = 1;
    const ffp = GOD_CFG.rules.ffp, fk = ffp === 'rigido' ? 0.5 : ffp === 'livre' ? 3 : 1; // fair play financeiro do Conselho
    if (ffp !== 'livre' && debt > rev * 3 * fk && debt > 30_000_000) { reason = `Dívida de ${money(debt)}, mais de ${3 * fk} vezes a receita anual (${money(rev)})`; years = 2; }
    else if (cash < -5_000_000) reason = `Caixa negativo (${money(cash)}): salários e parcelas atrasados`;
    else if (ffp !== 'livre' && spent > Math.max(rev * 4 * fk, (cash + spent) * (ffp === 'rigido' ? 0.5 : 0.8)) && spent > 50_000_000) reason = `Gastou ${money(spent)} em contratações na temporada, muito acima da receita (${money(rev)}): fair play financeiro`;
    if (!reason) continue;
    bans[id] = { until: g.season + years - 1, reason, since: g.season };
    news.push({ season: g.season, round: 1, text: `⛔ Transferban: ${g.clubs[id].name} não pode registrar reforços ${years > 1 ? `por ${years} temporadas` : 'nesta temporada'}. ${reason}.`, tone: 'bad' as const });
  }
  return { ...g, godBans: bans, news: [...news.slice(0, 6), ...g.news].slice(0, 60) };
}

/* ---------- Crises financeiras ---------- */
const CRISIS_REASONS = [
  'Gestão temerária: a diretoria gastou acima da receita por anos',
  'Escândalo de corrupção na diretoria: patrocinadores fogem',
  'O patrocinador master rompeu o contrato',
  'A obra do estádio estourou o orçamento',
  'Dívidas trabalhistas e bloqueio de contas na Justiça',
  'Queda forte de bilheteria e sócios',
  'Contratos de TV renegociados para baixo',
  'Investidor deixou o clube e cobrou o que emprestou',
];
/** Clubes grandes também quebram: chance maior quando estão endividados, gastaram demais ou têm transferban. */
export function crisisTick(g: GameState, sellTo: (g: GameState, from: string, p: Player) => GameState): GameState {
  let s = g;
  const rng = makeRng(hashString(`${g.seed}:crise:${g.season}`));
  for (const id of Object.keys(s.teams)) {
    const c = s.clubs[id];
    if (!c) continue;
    const cash = s.budgets[id] ?? 0, rev = revenueOf(s, id), debt = s.godDebt?.[id] ?? 0;
    if (c.reputation < 4 && cash < 300_000_000) continue;
    const p = 0.035 + (c.reputation >= 5 ? 0.02 : 0) + (debt > rev ? 0.06 : 0) + (isBanned(s, id) ? 0.03 : 0) + (cash < rev * 0.3 ? 0.03 : 0) - (s.patron?.[id] ? 0.02 : 0);
    if (rng() >= p) continue;
    let reason = CRISIS_REASONS[Math.floor(rng() * CRISIS_REASONS.length)];
    if (debt > rev) reason = 'Dívidas acumuladas: os credores cobram tudo de uma vez';
    const loss = cash > rev ? Math.round(cash * (0.3 + rng() * 0.3)) : 0;
    const newDebt = cash > rev ? 0 : Math.round(rev * (0.5 + rng()));
    s = { ...s, budgets: { ...s.budgets, [id]: cash - loss }, godDebt: newDebt ? { ...s.godDebt, [id]: debt + newDebt } : s.godDebt };
    // vende os 2 melhores para fazer caixa
    const sold: string[] = [];
    for (const pl of [...s.teams[id].players].sort((a, b) => b.strength - a.strength).slice(0, 2)) { const n = sellTo(s, id, pl); if (n !== s) { s = n; sold.push(pl.name); } }
    if (c.reputation > 2 && rng() < 0.4) s = { ...s, clubs: { ...s.clubs, [id]: { ...s.clubs[id], reputation: (c.reputation - 1) as typeof c.reputation } } };
    const rec = { season: s.season - 1, reason, loss: loss + newDebt, sold };
    s = { ...s, godCrisis: { ...s.godCrisis, [id]: [...(s.godCrisis?.[id] ?? []), rec].slice(-20) } };
    s = ledger(s, id, [{ k: 'crise', v: -loss, t: `Crise financeira: ${reason}${newDebt ? ` (dívida nova de ${money(newDebt)})` : ''}` }], s.season - 1);
    s = { ...s, news: [{ season: s.season, round: 1, text: `📉 Crise no ${c.name}: ${reason}.${sold.length ? ` Vendeu ${sold.join(' e ')}.` : ''}`, tone: 'bad' as const }, ...s.news].slice(0, 60) };
  }
  return s;
}

/* ---------- Histórico de cada clube (fica salvo para sempre) ---------- */
/** Registra a temporada que acabou: divisão, posição, receitas, vendas, compras e caixa; soma a participação em cada divisão. */
export function histTick(before: GameState, after: GameState, h: SeasonSummary | undefined): GameState {
  const hist = { ...(after.godHist ?? {}) };
  const divs = { ...(after.godDivs ?? {}) };
  const season = before.season;
  const posOf = new Map<string, number>();
  for (const t of h?.tables ?? []) t.rows.forEach((r, i) => posOf.set(r[0], i + 1));
  const pyramid = before.divisions.filter((d) => d.format !== 'outside');
  const ids = new Set([...pyramid.flatMap((d) => d.clubIds), ...Object.keys(after.patron ?? {})]);
  for (const id of ids) {
    if (!after.clubs[id]) continue;
    const di = pyramid.findIndex((d) => d.clubIds.includes(id));
    const name = di >= 0 ? pyramid[di].name : 'Estadual';
    const led = (after.godLedger?.[id] ?? []).filter((e) => e.s === season);
    const sum = (f: (k: GodLedgerKind) => boolean) => led.filter((e) => f(e.k)).reduce((a, e) => a + e.v, 0);
    const income = sum((k) => ['operacao', 'tv', 'torcida', 'premio', 'rendimento', 'bilheteria'].includes(k));
    const sales = sum((k) => k === 'venda'), buys = -sum((k) => k === 'compra');
    hist[id] = [...(hist[id] ?? []), [season, di >= 0 ? di : 9, posOf.get(id) ?? 0, Math.round(income), Math.round(sales), Math.round(buys), Math.round(after.budgets[id] ?? 0)] as [number, number, number, number, number, number, number]];
    divs[id] = { ...(divs[id] ?? {}), [name]: (divs[id]?.[name] ?? 0) + 1 };
  }
  return { ...after, godHist: hist, godDivs: divs };
}

/* ---------- The Best (por mundo e temporada) ---------- */
/**
 * Pontos: gol 3, assistência 1, amarelo −1, vermelho −3, título nacional 5, estadual 0, copa 3, título internacional 10,
 * melhor jogador da liga 10, melhor jogador internacional 20. As partidas rápidas não guardam assistências e cartões:
 * eles são estimados pelos gols do time e pela posição do jogador (sempre os mesmos para o mesmo mundo).
 */
export function bestOfSeason(done: GameState, h: SeasonSummary | undefined): [string, string, number, string][] {
  const goals = new Map<string, { name: string; club: string; n: number; intl: number }>();
  for (const [, v] of Object.entries(done.scorers ?? {})) {
    const [name, club, comp, n] = v;
    if (comp.startsWith('est:')) continue;
    const k = `${club}|${name}`;
    const cur = goals.get(k) ?? { name, club, n: 0, intl: 0 };
    cur.n += n; if (['lib', 'sula', 'ucl', 'mundial'].includes(comp)) cur.intl += n;
    goals.set(k, cur);
  }
  const t = titlesOf(h);
  const teamGoals = new Map<string, number>();
  for (const r of done.results) { teamGoals.set(r.homeId, (teamGoals.get(r.homeId) ?? 0) + r.homeGoals); teamGoals.set(r.awayId, (teamGoals.get(r.awayId) ?? 0) + r.awayGoals); }
  const rows: { name: string; club: string; pts: number; note: string[]; intlG: number; g: number }[] = [];
  const clubs = new Set([...(done.divisions[0]?.clubIds ?? []), ...t.national, ...t.cup, ...t.intl]);
  for (const id of clubs) {
    const team = done.teams[id];
    if (!team) continue;
    const rng = makeRng(hashString(`${done.seed}:best:${done.season}:${id}`));
    const xi = [...team.players].sort((a, b) => b.strength - a.strength).slice(0, 14);
    const tg = teamGoals.get(id) ?? 0;
    for (const p of xi) {
      const gl = goals.get(`${id}|${p.name}`);
      const g = gl?.n ?? 0;
      const share = p.pos === 'MID' ? 0.09 : p.pos === 'ATT' ? 0.07 : p.pos === 'DEF' ? 0.03 : 0.003;
      const ast = Math.round(tg * share * (0.6 + rng() * 0.8) * (p.strength / 75));
      const yel = Math.round((p.pos === 'DEF' ? 6 : p.pos === 'MID' ? 5 : p.pos === 'ATT' ? 3 : 1) * (0.5 + rng()));
      const red = rng() < (p.pos === 'DEF' ? 0.25 : 0.12) ? 1 : 0;
      let pts = g * 3 + ast - yel - red * 3;
      const note: string[] = [];
      if (t.national.has(id)) { pts += 5; note.push('campeão nacional'); }
      if (t.cup.has(id)) { pts += 3; note.push('copa'); }
      if (t.intl.has(id)) { pts += 10; note.push('título internacional'); }
      rows.push({ name: p.name, club: id, pts, note, intlG: gl?.intl ?? 0, g });
    }
  }
  // melhor jogador da liga (mais pontos entre os da 1ª divisão) e o melhor internacional (mais gols nas copas continentais)
  const d0 = new Set(done.divisions[0]?.clubIds ?? []);
  const bestNat = rows.filter((r) => d0.has(r.club)).sort((a, b) => b.pts - a.pts)[0];
  if (bestNat) { bestNat.pts += 10; bestNat.note.push('melhor da liga'); }
  const bestIntl = rows.filter((r) => r.intlG > 0).sort((a, b) => b.intlG - a.intlG)[0];
  if (bestIntl) { bestIntl.pts += 20; bestIntl.note.push('melhor internacional'); }
  return rows.sort((a, b) => b.pts - a.pts).slice(0, 15).map((r) => [r.name, r.club, r.pts, `${r.g} gols${r.note.length ? ` · ${r.note.join(', ')}` : ''}`]);
}

export const rngFor = (g: GameState, tag: string): Rng => makeRng(hashString(`${g.seed}:${tag}:${g.season}`));

/* ---------- Registros para relatórios e rankings (pequenos e com limite) ---------- */
/** Ano em que a Copa do Mundo de Clubes acontece (a cada 4 anos, a partir da 1ª temporada completa). */
export const isCwcYear = (season: number) => { const e = GOD_CFG.rules.cwcEvery; return e > 0 && season % e === 1 % e; };
export function startOf(g: GameState): GameState {
  if (g.godStart) return g;
  const st: NonNullable<GameState['godStart']> = {};
  for (const id of g.divisions.filter((d) => d.format !== 'outside').flatMap((d) => d.clubIds)) if (g.clubs[id]) st[id] = [Math.round(power(g, id)), g.clubs[id].reputation, g.clubs[id].name];
  return { ...g, godStart: st };
}
export function recordsTick(before: GameState, after: GameState, h: SeasonSummary | undefined, best: [string, string, number, string][]): GameState {
  let s = startOf(after);
  const season = before.season;
  const name = (id: string | null | undefined) => (id ? s.clubs[id]?.name ?? id : 'exterior');
  // maiores transferências: negócios da IA da temporada + compras dos clubes ricos
  const known = new Set((before.dealLog ?? []).map((d) => d.id));
  const deals: [number, string, string, string, number][] = (s.dealLog ?? []).filter((d) => !known.has(d.id) && d.state === 'concluida' && d.fee > 0).map((d) => [season, d.playerName, name(d.sellerId), name(d.buyerId), d.fee]);
  for (const t of s.transfers) if (t.season === season && t.kind === 'buy' && t.fee > 0) deals.push([season, t.playerName, name(t.fromClubId), name(t.toClubId), t.fee]);
  const top = [...(s.godTop ?? []), ...deals].sort((a, b) => b[4] - a[4]);
  const seen = new Set<string>();
  s = { ...s, godTop: top.filter((x) => { const k = `${x[0]}|${x[1]}|${x[3]}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 40) };
  // treinador campeão
  const champ = h?.divisions[0]?.championId;
  const coach = champ ? coachOf(before, champ) ?? coachOf(s, champ) : undefined;
  if (champ && coach) { const cur = s.godCoachT?.[coach.name]; s = { ...s, godCoachT: { ...s.godCoachT, [coach.name]: [(cur?.[0] ?? 0) + 1, name(champ)] } }; }
  // lendas: soma dos pontos do The Best
  const leg = { ...(s.godLegends ?? {}) };
  best.forEach((r, i) => { const k = `${r[0]}|${r[1]}`; const cur = leg[k]; leg[k] = [r[0], name(r[1]), (cur?.[2] ?? 0) + Math.max(0, r[2]), (cur?.[3] ?? 0) + (i < 3 ? 1 : 0)]; });
  const legKeys = Object.keys(leg);
  if (legKeys.length > 400) { const keep = new Set(legKeys.sort((a, b) => leg[b][2] - leg[a][2]).slice(0, 300)); for (const k of legKeys) if (!keep.has(k)) delete leg[k]; }
  s = { ...s, godLegends: leg };
  // Copa do Mundo de Clubes: os 3 primeiros da liga no ano da Copa
  { // todo ano (a Copa do Mundo e as competições criadas pelo Conselho usam a classificação daquele ano)
    const rows = h?.tables?.find((t) => t.id === before.divisions[0]?.id)?.rows ?? [];
    const ids = (rows.length ? rows.map((r) => r[0]) : before.divisions[0]?.clubIds ?? []).slice(0, 4).filter((id) => s.clubs[id]);
    s = { ...s, godSlots: [...(s.godSlots ?? []), { season, ids: ids.map((id) => [id, name(id), Math.round(power(s, id))] as [string, string, number]) }].slice(-110) };
  }
  return s;
}

/** Centro de treinamento (nível 1–10): jovens abaixo do potencial ganham +1 com chance de 6% por nível. */
export function ctTick(g: GameState): GameState {
  if (!g.godGov) return g;
  const teams = { ...g.teams };
  for (const [id, gv] of Object.entries(g.godGov)) {
    const t = teams[id];
    if (!t || gv.ct <= 1) continue;
    const rng = makeRng(hashString(`${g.seed}:ct:${id}:${g.season}`));
    let ch = false;
    const ps = t.players.map((p) => { if (p.age <= 23 && p.strength < potentialOf(p) && rng() < ctOf(g, id) * 0.06) { ch = true; return { ...p, strength: p.strength + 1 }; } return p; });
    if (ch) teams[id] = { ...t, players: ps };
  }
  return { ...g, teams };
}
