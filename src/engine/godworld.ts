import { addLedger, clubPower, swapDivision } from './god';
import { foundClub } from './godcreate';
import { GOD_CFG, revenueOf, ruleBanned, type CountryEcon } from './godecon';
export { godValueMult } from './godecon';
import { replacePresident, setPresident, type TraitKey } from './godpres';
import { hashString, makeRng, type Rng } from './rng';
import type { GameState, GodLedgerKind, Player } from './types';

/* =====================================================================
   Modo Deus — o mundo em volta dos clubes: economia de cada país, donos e investidores (com redes de clubes),
   regras de mercado do Conselho Mundial e a vida dos clubes (falência, fusão, fundação, time B, mudança de
   cidade e de nome, refundação). Tudo roda uma vez por temporada e mexe em dinheiro, elenco e divisões de verdade.
   ===================================================================== */

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const money = (v: number) => (Math.abs(v) >= 1e9 ? `R$ ${(v / 1e9).toFixed(1).replace('.', ',')} bi` : `R$ ${Math.round(v / 1e6)} mi`);
const pyramidIds = (g: GameState) => g.divisions.filter((d) => d.format !== 'outside').map((d) => d.clubIds);
const divOf = (g: GameState, id: string) => pyramidIds(g).findIndex((ids) => ids.includes(id));
const news = (g: GameState, text: string, tone: 'good' | 'bad' | 'info' = 'info'): GameState => ({ ...g, news: [{ season: g.season, round: 1, text, tone }, ...g.news].slice(0, 60) });
const life = (g: GameState, kind: string, text: string): GameState => ({ ...g, godLife: [...(g.godLife ?? []), [g.season - 1, kind, text] as [number, string, string]].slice(-200) });

/* ---------------- Economia mundial ---------------- */
/** Economia padrão de cada país (moeda, câmbio em R$, crescimento e inflação em % ao ano, impostos em %, índices 0–250). */
export const ECON_DEFAULT: Record<string, CountryEcon> = {
  BR: { gdp: 2, infl: 4.5, cur: 'Real', fx: 1, tax: 6, power: 70, tv: 100, priv: 60, ticket: 60, infra: 60 },
  AR: { gdp: 1, infl: 40, cur: 'Peso argentino', fx: 0.006, tax: 8, power: 50, tv: 60, priv: 40, ticket: 45, infra: 50 },
  EN: { gdp: 1.5, infl: 2.5, cur: 'Libra', fx: 7, tax: 8, power: 130, tv: 220, priv: 140, ticket: 150, infra: 140 },
  ES: { gdp: 1.8, infl: 2.5, cur: 'Euro', fx: 6, tax: 7, power: 110, tv: 150, priv: 110, ticket: 110, infra: 120 },
  IT: { gdp: 0.8, infl: 2.2, cur: 'Euro', fx: 6, tax: 8, power: 105, tv: 130, priv: 90, ticket: 100, infra: 100 },
  DE: { gdp: 1, infl: 2.3, cur: 'Euro', fx: 6, tax: 7, power: 125, tv: 140, priv: 110, ticket: 90, infra: 140 },
  FR: { gdp: 1.1, infl: 2.2, cur: 'Euro', fx: 6, tax: 8, power: 115, tv: 120, priv: 120, ticket: 100, infra: 120 },
  PT: { gdp: 1.8, infl: 2.3, cur: 'Euro', fx: 6, tax: 7, power: 85, tv: 80, priv: 70, ticket: 70, infra: 90 },
  BO: { gdp: 2.5, infl: 4, cur: 'Boliviano', fx: 0.8, tax: 6, power: 40, tv: 40, priv: 30, ticket: 35, infra: 35 },
  CL: { gdp: 2.2, infl: 4, cur: 'Peso chileno', fx: 0.006, tax: 7, power: 75, tv: 60, priv: 50, ticket: 55, infra: 65 },
  CO: { gdp: 2.5, infl: 6, cur: 'Peso colombiano', fx: 0.0013, tax: 7, power: 55, tv: 55, priv: 45, ticket: 45, infra: 55 },
  EC: { gdp: 2, infl: 3, cur: 'Dólar', fx: 5.5, tax: 6, power: 50, tv: 45, priv: 40, ticket: 40, infra: 45 },
  PY: { gdp: 3, infl: 4, cur: 'Guarani', fx: 0.0007, tax: 6, power: 45, tv: 40, priv: 35, ticket: 35, infra: 40 },
  PE: { gdp: 2.5, infl: 3.5, cur: 'Sol', fx: 1.5, tax: 6, power: 50, tv: 45, priv: 40, ticket: 40, infra: 45 },
  UY: { gdp: 1.8, infl: 6, cur: 'Peso uruguaio', fx: 0.14, tax: 7, power: 70, tv: 50, priv: 45, ticket: 50, infra: 55 },
  VE: { gdp: -1, infl: 150, cur: 'Bolívar', fx: 0.15, tax: 8, power: 25, tv: 30, priv: 15, ticket: 25, infra: 25 },
};
export const econOf = (country: string): CountryEcon => ({ ...(ECON_DEFAULT[country] ?? ECON_DEFAULT.BR), ...(GOD_CFG.econ[country] ?? {}) });
export interface EconState { gdp: number; price: number; fx: number; tvMul: number; fanMul: number; infraMul: number; tax: number; priv: number; growth: number; hist: [number, number, number, number, number][] }
/** Ciclo econômico do país: PIB, inflação, câmbio; vira multiplicadores reais de TV, torcida (poder de compra e ingressos), obras e impostos. */
export function econTick(g: GameState): GameState {
  const country = g.godCountry ?? 'BR';
  const c = econOf(country);
  const prev = g.godEcon;
  const rng = makeRng(hashString(`${g.seed}:econ:${country}:${g.season}`));
  const boom = c.boom && g.season - 1 >= c.boom.from && g.season - 1 < c.boom.from + c.boom.years ? c.boom.rate : 0;
  const growth = Math.round((c.gdp + boom + (rng() - 0.5) * 3) * 10) / 10; // ciclos: anos bons e ruins
  const gdp = clamp((prev?.gdp ?? 1) * (1 + growth / 100), 0.3, 6);
  const price = (prev?.price ?? 1) * (1 + c.infl / 100);
  const fx = Math.max(1e-6, (prev?.fx ?? c.fx) * (1.045 / (1 + c.infl / 100))); // inflação acima da brasileira desvaloriza a moeda
  const erosion = 1 - clamp((c.infl - 8) / 100, 0, 0.5); // inflação alta corrói a renda real do torcedor e dos contratos
  const tvMul = Math.round((c.tv / 100) * gdp * erosion * 1000) / 1000;
  const fanMul = Math.round((Math.sqrt(c.power * c.ticket) / Math.sqrt(70 * 60)) * gdp * erosion * 1000) / 1000;
  const e: EconState = { gdp: Math.round(gdp * 1000) / 1000, price, fx, tvMul, fanMul, infraMul: clamp(60 / Math.max(10, c.infra), 0.4, 3), tax: clamp(c.tax, 0, 60) / 100, priv: c.priv, growth, hist: [...(prev?.hist ?? []), [g.season - 1, Math.round(gdp * 100), growth, c.infl, Math.round(fx * 10000) / 10000] as [number, number, number, number, number]].slice(-200) };
  return { ...g, godEcon: e };
}

/* ---------------- Donos e investidores ---------------- */
export type OwnerType = 'bilionario' | 'empresario' | 'consorcio' | 'fundo' | 'esportivo' | 'conservador';
export const OWNER_TYPES: Record<OwnerType, [string, string]> = {
  bilionario: ['Bilionário', 'injeta grandes quantias todo ano'], empresario: ['Empresário', 'busca retorno: investe e tira dividendos'],
  consorcio: ['Consórcio', 'investe em vários clubes (rede)'], fundo: ['Fundo internacional', 'compra participação e vende com lucro anos depois'],
  esportivo: ['Investidor esportivo', 'põe dinheiro para ganhar títulos'], conservador: ['Investidor conservador', 'paga as dívidas e não deixa o clube se endividar'],
};
export interface Owner { name: string; type: OwnerType; stake: number; since: number; fortune: number; injected: number; taken: number; net: string; bad: number }
const OWNER_FIRST = ['Victor', 'Augusto', 'Leopold', 'Hassan', 'Dmitri', 'Chen', 'Rafael', 'Gustavo', 'Henrik', 'Salim', 'Marco', 'Otto', 'Elias', 'Nikolai', 'Teodoro'];
const OWNER_LAST = ['Vanderberg', 'Castellani', 'Al-Rashid', 'Okafor', 'Lindqvist', 'Moreau', 'Tavares', 'Kowalski', 'Haddad', 'Sorensen', 'Montalbán', 'Brandt', 'Yamada', 'Ferraz', 'Arkwright'];
const GROUP = ['Capital', 'Holdings', 'Partners', 'Sports Group', 'Investimentos', 'Global Fund'];
function ownerName(rng: Rng, type: OwnerType) {
  const p = `${OWNER_FIRST[Math.floor(rng() * OWNER_FIRST.length)]} ${OWNER_LAST[Math.floor(rng() * OWNER_LAST.length)]}`;
  return type === 'consorcio' || type === 'fundo' ? `${OWNER_LAST[Math.floor(rng() * OWNER_LAST.length)]} ${GROUP[Math.floor(rng() * GROUP.length)]}` : p;
}
const FORTUNE: Record<OwnerType, [number, number]> = { bilionario: [3e9, 40e9], empresario: [3e8, 3e9], consorcio: [1e9, 8e9], fundo: [2e9, 15e9], esportivo: [5e8, 6e9], conservador: [3e8, 2e9] };
/** Viés de personalidade do presidente que o dono nomeia. */
const OWNER_BIAS: Record<OwnerType, Partial<Record<TraitKey, number>>> = { bilionario: { amb: 85, imp: 60 }, empresario: { eco: 75, estr: 70 }, consorcio: { estr: 75, eco: 65 }, fundo: { eco: 80, mod: 70 }, esportivo: { amb: 90, comp: 85 }, conservador: { cons: 85, eco: 80, imp: 15 } };
/** O dono influencia quanto o clube gasta no mercado (lido pela IA de mercado). */
export const ownerSpendMul = (g: GameState, id: string) => { const o = g.godOwners?.[id]; return !o ? 1 : o.type === 'esportivo' ? 1.3 : o.type === 'bilionario' ? 1.2 : o.type === 'conservador' ? 0.75 : o.type === 'empresario' || o.type === 'fundo' ? 0.9 : 1; };

function money2(g: GameState, id: string, v: number, k: GodLedgerKind, t: string): GameState {
  return addLedger({ ...g, budgets: { ...g.budgets, [id]: (g.budgets[id] ?? 0) + v } }, id, [{ k, v, t }], g.season - 1);
}
/** Um investidor compra o clube (ou parte dele). O dinheiro entra no caixa e, se for o dono, ele nomeia o presidente. */
export function acquireClub(g: GameState, id: string, type: OwnerType, opts: { name?: string; fortune?: number; stake?: number; net?: string; by?: string } = {}): GameState {
  if (!g.clubs[id] || !g.teams[id]) return g;
  const rng = makeRng(hashString(`${g.seed}:dono:${id}:${g.season}:${type}:${opts.name ?? ''}`));
  const [lo, hi] = FORTUNE[type];
  const fortune = Math.round(opts.fortune ?? lo + rng() * (hi - lo));
  const stake = Math.round(opts.stake ?? (type === 'consorcio' || type === 'fundo' ? 30 + rng() * 40 : ruleBanned('saf') ? 49 : 51 + rng() * 49));
  const name = opts.name?.trim().slice(0, 40) || ownerName(rng, type);
  const value = Math.max(5_000_000, revenueOf(g, id) * 2.5);
  const pay = Math.round(Math.min(fortune * 0.3, value * stake / 100));
  const o: Owner = { name, type, stake, since: g.season, fortune: fortune - pay, injected: pay, taken: 0, net: opts.net ?? `${name}`, bad: 0 };
  let s: GameState = { ...g, godOwners: { ...g.godOwners, [id]: o } };
  s = money2(s, id, pay, 'investidor', `${name} (${OWNER_TYPES[type][0].toLowerCase()}) compra ${stake}% do clube`);
  const gv = s.godGov?.[id];
  if (stake > 50 && gv && !ruleBanned('saf')) {
    s = { ...s, godGov: { ...s.godGov, [id]: { ...gv, gov: gv.gov === 'proprietario' ? 'proprietario' : 'saf', nextElection: 0 } } };
    s = replacePresident(s, id, `nomeado pelo novo dono (${name})`, OWNER_BIAS[type]);
  }
  s = news(s, `🤵 ${name} (${OWNER_TYPES[type][0]}) compra ${stake}% do ${g.clubs[id].name} por ${money(pay)}.`, 'good');
  return life(s, 'Compra', `${name} (${OWNER_TYPES[type][0]}) comprou ${stake}% do ${g.clubs[id].name}${opts.by ? ` — ${opts.by}` : ''}`);
}
/** O dono sai: vende a participação (ao clube ou a um novo investidor) ou simplesmente abandona. */
export function ownerExit(g: GameState, id: string, why: string): GameState {
  const o = g.godOwners?.[id];
  if (!o) return g;
  const { [id]: _x, ...rest } = g.godOwners ?? {};
  let s: GameState = { ...g, godOwners: rest };
  s = life(s, 'Saída', `${o.name} deixa o ${g.clubs[id]?.name ?? id}: ${why}`);
  return news(s, `🚪 ${o.name} deixa o ${g.clubs[id]?.name ?? id}: ${why}.`, 'info');
}
/** Vende parte da participação: o dono recebe (sai do caixa do clube só o que for dividendo) e a fatia diminui. */
export function sellStake(g: GameState, id: string, pct: number): GameState {
  const o = g.godOwners?.[id];
  if (!o) return g;
  const left = Math.max(0, o.stake - Math.round(pct));
  if (left <= 0) return ownerExit(g, id, 'vendeu toda a participação');
  return life({ ...g, godOwners: { ...g.godOwners, [id]: { ...o, stake: left } } }, 'Participação', `${o.name} vende ${Math.round(pct)}% do ${g.clubs[id]?.name}; fica com ${left}%`);
}

/** Comportamento anual de cada dono + novos investidores aparecendo (economia do país puxa). */
export function investorTick(g: GameState): GameState {
  let s = g;
  const rng = makeRng(hashString(`${g.seed}:inv:${g.godCountry}:${g.season}`));
  const gdpUp = (g.godEcon?.growth ?? 2) > 0;
  for (const [id, o0] of Object.entries(g.godOwners ?? {})) {
    if (!s.clubs[id] || !s.teams[id]) { const { [id]: _x, ...rest } = s.godOwners ?? {}; s = { ...s, godOwners: rest }; continue; }
    const o = { ...o0 };
    o.fortune = Math.round(o.fortune * (gdpUp ? 1.04 : 0.99));
    const cash = s.budgets[id] ?? 0, rev = Math.max(1, revenueOf(s, id)), debt = s.godDebt?.[id] ?? 0;
    const lastSeason = (s.history[s.history.length - 1]);
    const won = !!lastSeason && [lastSeason.divisions[0]?.championId, lastSeason.cupChampionId, lastSeason.libChampionId, lastSeason.uclChampionId].includes(id);
    let inject = 0, take = 0;
    switch (o.type) {
      case 'bilionario': inject = o.fortune * (0.04 + rng() * 0.06); break;
      case 'esportivo': inject = o.fortune * (divOf(s, id) === 0 ? 0.08 : 0.05) * (won ? 0.6 : 1); break;
      case 'empresario': inject = divOf(s, id) <= 1 ? o.fortune * 0.02 : 0; if (cash > rev * 2) take = cash * 0.06; break;
      case 'consorcio': inject = o.fortune * 0.02; if (cash > rev * 3) take = cash * 0.04; break;
      case 'fundo': if (cash > rev * 2.5) take = cash * 0.05; break;
      case 'conservador': inject = Math.min(o.fortune * 0.03, debt > 0 ? debt : rev * 0.2); break;
    }
    inject = Math.round(Math.min(inject, o.fortune)); take = Math.round(take);
    if (inject > 100_000) { o.fortune -= inject; o.injected += inject; s = money2(s, id, inject, 'investidor', `Aporte do dono ${o.name}`); }
    if (take > 100_000) { o.taken += take; o.fortune += take; s = money2(s, id, -take, 'investidor', `Dividendos retirados por ${o.name}`); }
    if (o.type === 'conservador' && debt > 0 && (s.budgets[id] ?? 0) > 0) { const pay = Math.min(debt, Math.round((s.budgets[id] ?? 0) * 0.5)); s = addLedger({ ...s, budgets: { ...s.budgets, [id]: (s.budgets[id] ?? 0) - pay }, godDebt: { ...s.godDebt, [id]: debt - pay } }, id, [{ k: 'emprestimo', v: -pay, t: `${o.name} manda quitar dívidas` }], s.season - 1); }
    o.bad = (s.budgets[id] ?? 0) < cash * 0.7 && !won ? o.bad + 1 : Math.max(0, o.bad - 1);
    let gone = '';
    if (o.type === 'fundo' && s.season - o.since >= 6 && rng() < 0.35) gone = 'o fundo vendeu a participação com lucro';
    else if (o.type === 'empresario' && o.bad >= 3) gone = 'prejuízo seguido, o empresário desistiu';
    else if (o.fortune < 50_000_000 && o.type !== 'fundo') gone = 'a fortuna acabou';
    else if (rng() < 0.015) gone = 'decidiu sair do futebol';
    s = gone ? ownerExit({ ...s, godOwners: { ...s.godOwners, [id]: o } }, id, gone) : { ...s, godOwners: { ...s.godOwners, [id]: o } };
    // rede de clubes: consórcio e bilionário compram outro clube no país (se o Conselho permitir)
    if (!gone && (o.type === 'consorcio' || (o.type === 'bilionario' && o.fortune > 10e9)) && !ruleBanned('multi') && !ruleBanned('investidores') && rng() < 0.12) {
      const netSize = Object.values(s.godOwners ?? {}).filter((x) => x.net === o.net).length;
      const target = netSize < 4 ? pyramidIds(s).flat().filter((x) => x !== id && !s.godOwners?.[x] && s.teams[x] && divOf(s, x) > 0).sort(() => rng() - 0.5)[0] : undefined;
      if (target) s = acquireClub(s, target, o.type, { name: o.name, fortune: o.fortune * 0.3, stake: o.type === 'consorcio' ? 40 : 80, net: o.net, by: `rede de clubes de ${o.name}` });
    }
  }
  // novos investidores: país com investimento privado alto e economia crescendo atrai mais compradores
  if (!ruleBanned('investidores')) {
    const chance = 0.2 * (g.godEcon?.priv ?? 60) / 60 * (gdpUp ? 1.2 : 0.6);
    if (rng() < chance) {
      const free = pyramidIds(s).flat().filter((x) => s.teams[x] && !s.godOwners?.[x] && s.godGov?.[x]?.gov !== 'associativo' || (s.godGov?.[x]?.gov === 'associativo' && (s.godDebt?.[x] ?? 0) > revenueOf(s, x) * 2));
      const pick = free.filter((x) => s.teams[x] && !s.godOwners?.[x]).sort((a, b) => (s.clubs[b].reputation - s.clubs[a].reputation) + (rng() - 0.5) * 4)[0];
      const types: OwnerType[] = ['bilionario', 'empresario', 'consorcio', 'fundo', 'esportivo', 'conservador'];
      if (pick) s = acquireClub(s, pick, types[Math.floor(rng() * types.length)], { by: (s.godDebt?.[pick] ?? 0) > 0 ? 'clube endividado vira empresa' : 'investimento privado' });
    }
  }
  return s;
}

/* ---------------- Mercado mundial (regras do Conselho) ---------------- */
/** Preço final de uma contratação no Modo Deus: mínimo/máximo do Conselho, cláusula de rescisão, leilão entre clubes ricos e comissão do empresário. */
export function godDealFee(g: GameState, buyer: string, p: Player, fee0: number, rng: () => number): { fee: number; agent: number; note: string } {
  const r = GOD_CFG.rules;
  let fee = fee0, note = '';
  if (r.clauses && p.star) { const clause = Math.round(fee0 * 1.35); note = `cláusula de rescisão paga (${money(clause)})`; fee = clause; }
  else if (r.auctions && p.strength >= 78) {
    const rivals = Object.keys(g.budgets).filter((id) => id !== buyer && (g.budgets[id] ?? 0) > fee * 4 && g.teams[id]).length;
    if (rivals > 0 && rng() < 0.5) { const bump = 1 + Math.min(0.6, 0.1 * Math.min(rivals, 5) + rng() * 0.15); fee = Math.round(fee * bump); note = `leilão contra ${Math.min(rivals, 5)} clube(s) (+${Math.round((bump - 1) * 100)}%)`; }
  }
  if (r.minFee > 0) fee = Math.max(fee, r.minFee);
  if (r.maxFee > 0) fee = Math.min(fee, r.maxFee);
  return { fee: Math.round(fee / 10_000) * 10_000, agent: Math.round(fee * clamp(r.agentPct, 0, 30) / 100), note };
}
/** Limite de estrangeiros: quantos o clube ainda pode registrar. */
export const foreignRoom = (g: GameState, id: string) => { const max = GOD_CFG.rules.foreignMax; if (!max) return 99; const n = (g.teams[id]?.players ?? []).filter((p) => p.nat && p.nat !== (g.godCountry ?? 'BR')).length; return max - n; };

/* ---------------- Vida dos clubes ---------------- */
// padrões de nome fictícios (evitam coincidir com clubes reais, ex.: nada de "Real <cidade>" ou "<cidade> FC")
const NEW_NAMES = ['Unidos de', 'Estrela de', 'Nova Era', 'Fênix de', 'Aurora', 'Associação Nova', 'Clube Horizonte', 'Atlas de'];
const BRAND = ['Fênix', 'Atlas', 'Titãs', 'Aurora', 'Vanguarda', 'Meridiano'];
const COLORS = ['#c0392b', '#1e66f5', '#16a34a', '#111827', '#f59e0b', '#7c3aed', '#0ea5e9', '#be185d'];
function newClubIn(g: GameState, slot: string, name: string, strength: number, city: string, text: string): GameState {
  const h = hashString(`${name}:${g.season}`);
  return foundClub(g, slot, { name, stadium: `Estádio ${city}`, strength: Math.round(clamp(strength, 40, 80)), cash: 2_000_000 + (h % 5) * 1_000_000, primaryColor: COLORS[h % COLORS.length], secondaryColor: '#ffffff', city }, text).g;
}
const weakestOfLast = (g: GameState) => { const p = pyramidIds(g); const last = p[p.length - 1] ?? []; return [...last].filter((x) => g.teams[x] && !g.godOwners?.[x] && !g.godBTeam?.[x]).sort((a, b) => clubPower(g, a) - clubPower(g, b))[0]; };
const divPower = (g: GameState, d: number) => { const ids = pyramidIds(g)[d] ?? []; return ids.length ? ids.reduce((a, x) => a + clubPower(g, x), 0) / ids.length : 60; };

/** Falências, fechamentos, refundações, fusões, mudanças de cidade/nome e times B (conforme as regras do Conselho). */
export function lifeTick(g: GameState): GameState {
  const r = GOD_CFG.rules;
  let s = g;
  const rng = makeRng(hashString(`${g.seed}:vida:${g.godCountry}:${g.season}`));
  const broke = { ...(s.godBroke ?? {}) };
  const ids = pyramidIds(s).flat().filter((id) => s.teams[id] && s.clubs[id]);
  for (const id of ids) {
    const rev = Math.max(1, revenueOf(s, id)), debt = s.godDebt?.[id] ?? 0, cash = s.budgets[id] ?? 0;
    broke[id] = cash < 0 || debt > rev * 4 ? (broke[id] ?? 0) + 1 : 0;
    if (!broke[id]) delete broke[id];
  }
  s = { ...s, godBroke: broke };
  // rebaixamento administrativo (regra "dividas" proibida): dívida acima de 3x a receita
  if (ruleBanned('dividas')) {
    const p = pyramidIds(s);
    for (let d = 0; d < p.length - 1; d++) for (const id of p[d]) {
      if ((s.godDebt?.[id] ?? 0) <= revenueOf(s, id) * 3 || (s.godDebt?.[id] ?? 0) < 20_000_000) continue;
      const down = pyramidIds(s)[d + 1]?.filter((x) => s.teams[x]).sort((a, b) => clubPower(s, b) - clubPower(s, a))[0];
      if (!down) continue;
      const t = swapDivision(s, id, down);
      if (t !== s) { s = news(life(t, 'Punição', `${s.clubs[id].name} rebaixado administrativamente por dívida acima do permitido`), `⚖️ ${s.clubs[id].name} é rebaixado administrativamente: dívida acima de 3 vezes a receita.`, 'bad'); }
    }
  }
  for (const [id, years] of Object.entries(broke)) {
    if (years < 2 || !s.clubs[id]) continue;
    const c = s.clubs[id], d = divOf(s, id), last = pyramidIds(s).length - 1;
    if (r.bankrupt && c.reputation <= 2 && d >= Math.max(1, last - 1) && rng() < 0.5) {
      // falência e fechamento: uma nova agremiação da cidade ocupa a vaga
      const city = c.city || 'Cidade';
      const nn = `${NEW_NAMES[Math.floor(rng() * NEW_NAMES.length)]} ${city}`.slice(0, 40);
      s = { ...s, godDead: [...(s.godDead ?? []), [c.name, s.season - 1, 'falência'] as [string, number, string]].slice(-200) };
      s = newClubIn(s, id, nn === c.name ? `Novo ${nn}`.slice(0, 40) : nn, divPower(s, d) - 3, city, `⚰️ O ${c.name} fecha as portas depois da falência. Nasce o ${nn}, que herda a vaga.`);
      s = life(life(s, 'Falência', `${c.name} faliu e fechou as portas`), 'Fundação', `${nn} fundado em ${city}`);
      const { [id]: _b, ...rest } = s.godBroke ?? {}; s = { ...s, godBroke: rest };
    } else {
      // recuperação judicial: credores aceitam desconto, o clube perde reputação e recomeça
      const cut = Math.round(debt(s, id) * 0.7);
      s = { ...s, godDebt: { ...s.godDebt, [id]: debt(s, id) - cut }, budgets: { ...s.budgets, [id]: Math.max(0, s.budgets[id] ?? 0) }, clubs: { ...s.clubs, [id]: { ...c, reputation: Math.max(1, c.reputation - 1) as typeof c.reputation } } };
      s = news(life(s, 'Recuperação judicial', `${c.name} entra em recuperação judicial (desconto de ${money(cut)} na dívida, perde reputação)`), `🏛️ ${c.name} entra em recuperação judicial e recomeça com reputação menor.`, 'bad');
      const { [id]: _b, ...rest } = s.godBroke ?? {}; s = { ...s, godBroke: rest };
    }
  }
  // fusão: dois clubes pequenos da mesma cidade em dificuldade se unem
  if (r.mergers && rng() < 0.25) {
    const weak = ids.filter((id) => s.clubs[id] && s.clubs[id].reputation <= 3 && ((s.godBroke?.[id] ?? 0) >= 1 || (s.budgets[id] ?? 0) < 1_000_000));
    for (const a of weak) {
      const b = weak.find((x) => x !== a && s.clubs[x]?.city && s.clubs[x].city === s.clubs[a]?.city);
      if (!b) continue;
      const [big, small] = clubPower(s, a) >= clubPower(s, b) ? [a, b] : [b, a];
      const best = [...s.teams[small].players].sort((x, y) => y.strength - x.strength).slice(0, 4);
      const got = [...s.teams[big].players, ...best].slice(0, 32);
      const nn = `${s.clubs[big].city} Unidos`.slice(0, 40);
      const bigName = s.clubs[big].name, smallName = s.clubs[small].name;
      s = { ...s, teams: { ...s.teams, [big]: { ...s.teams[big], players: got }, [small]: { ...s.teams[small], players: s.teams[small].players.filter((x) => !best.some((y) => y.id === x.id)) } }, clubs: { ...s.clubs, [big]: { ...s.clubs[big], name: nn } }, budgets: { ...s.budgets, [big]: (s.budgets[big] ?? 0) + Math.max(0, s.budgets[small] ?? 0) }, godDebt: { ...s.godDebt, [big]: (s.godDebt?.[big] ?? 0) + (s.godDebt?.[small] ?? 0), [small]: 0 } };
      s = { ...s, godDead: [...(s.godDead ?? []), [smallName, s.season - 1, `fusão com o ${bigName}`] as [string, number, string]].slice(-200) };
      s = newClubIn(s, small, `${NEW_NAMES[Math.floor(rng() * NEW_NAMES.length)]} ${s.clubs[small].city || 'Cidade'}`.slice(0, 40), divPower(s, divOf(s, small)) - 4, s.clubs[small].city || 'Cidade', `🤝 ${bigName} e ${smallName} se fundem e viram o ${nn}. Um clube novo ocupa a vaga que sobrou.`);
      s = life(s, 'Fusão', `${bigName} + ${smallName} = ${nn}`);
      break; // no máximo uma fusão por ano
    }
  }
  // mudança de cidade: clube com dono e pouca torcida vai para uma praça maior
  for (const [id, o] of Object.entries(s.godOwners ?? {})) {
    const c = s.clubs[id];
    if (!c || (o.type !== 'bilionario' && o.type !== 'empresario') || (s.godFans?.[id]?.fans ?? 10) > 12 || rng() > 0.04) continue;
    const big = pyramidIds(s)[0]?.map((x) => s.clubs[x]?.city).filter((x): x is string => !!x && x !== c.city) ?? [];
    const city = big[Math.floor(rng() * big.length)];
    if (!city) continue;
    const f = s.godFans?.[id];
    s = { ...s, clubs: { ...s.clubs, [id]: { ...c, city } }, godFans: f ? { ...s.godFans, [id]: { ...f, cap: Math.min(150, f.cap * 1.4) } } : s.godFans };
    s = news(life(s, 'Mudança de cidade', `${c.name} muda de ${c.city} para ${city} (decisão de ${o.name})`), `🚚 ${c.name} se muda para ${city}.`);
  }
  // mudança de nome: dono novo moderniza a marca
  for (const [id, o] of Object.entries(s.godOwners ?? {})) {
    const c = s.clubs[id];
    if (!c || o.since !== s.season - 1 || (o.type !== 'bilionario' && o.type !== 'fundo') || rng() > 0.2 || BRAND.some((x) => c.name.endsWith(x))) continue;
    const nn = `${c.city || c.name} ${BRAND[Math.floor(rng() * BRAND.length)]}`.slice(0, 40);
    s = { ...s, clubs: { ...s.clubs, [id]: { ...c, name: nn } } };
    s = news(life(s, 'Novo nome', `${c.name} passa a se chamar ${nn}`), `🔤 ${c.name} muda de nome: agora é ${nn}.`);
  }
  // times B: clube grande compra a vaga de um pequeno na última divisão
  if (r.bTeams && rng() < 0.1) {
    const parent = (pyramidIds(s)[0] ?? []).filter((x) => s.clubs[x]?.reputation >= 4 && (s.budgets[x] ?? 0) > 100_000_000 && !Object.values(s.godBTeam ?? {}).includes(x))[0];
    const slot = weakestOfLast(s);
    if (parent && slot && pyramidIds(s).length > 1) {
      const pc = s.clubs[parent], gone = s.clubs[slot].name, cost = 15_000_000;
      s = { ...s, godDead: [...(s.godDead ?? []), [gone, s.season - 1, `vaga comprada para o ${pc.name} B`] as [string, number, string]].slice(-200) };
      s = newClubIn(s, slot, `${pc.name} B`.slice(0, 40), divPower(s, pyramidIds(s).length - 1) + 2, pc.city, `🅱️ O ${pc.name} compra a vaga do ${gone} e cria o seu time B.`);
      s = { ...s, godBTeam: { ...s.godBTeam, [slot]: parent }, clubs: { ...s.clubs, [slot]: { ...s.clubs[slot], primaryColor: pc.primaryColor, secondaryColor: pc.secondaryColor } } };
      s = money2(s, parent, -cost, 'estadio', `Compra da vaga para o time B (${gone})`);
      s = life(s, 'Time B', `${pc.name} cria o ${pc.name} B no lugar do ${gone}`);
    }
  }
  // refundação: um clube extinto há pelo menos 5 anos renasce na última divisão
  const dead = (s.godDead ?? []).filter((d) => s.season - 1 - d[1] >= 5 && d[2] === 'falência' && !Object.values(s.clubs).some((c) => c.name === d[0]));
  if (dead.length && rng() < 0.15) {
    const d = dead[Math.floor(rng() * dead.length)], slot = weakestOfLast(s);
    if (slot) { const gone = s.clubs[slot].name; s = { ...s, godDead: [...(s.godDead ?? []), [gone, s.season - 1, `vaga cedida à refundação do ${d[0]}`] as [string, number, string]].slice(-200) }; s = newClubIn(s, slot, d[0], divPower(s, pyramidIds(s).length - 1), s.clubs[slot].city, `🔁 O ${d[0]} volta a existir, refundado pelos torcedores ${s.season - 1 - d[1]} anos depois da falência.`); s = life(s, 'Refundação', `${d[0]} refundado no lugar do ${gone}`); }
  }
  return s;
}
const debt = (g: GameState, id: string) => g.godDebt?.[id] ?? 0;

/* ---------------- Consequências das regras ---------------- */
/** Mede a liga na temporada (gols, empates, equilíbrio) e aplica o efeito das regras na popularidade (torcida → TV e bilheteria). */
export function statsTick(before: GameState, after: GameState): GameState {
  const res = before.results.filter((x) => before.divisions[0]?.clubIds.includes(x.homeId));
  const games = res.length || 1;
  const gpg = res.reduce((a, x) => a + x.homeGoals + x.awayGoals, 0) / games;
  const draws = res.filter((x) => x.homeGoals === x.awayGoals).length / games;
  const h = after.history[after.history.length - 1];
  const rows = h?.tables?.find((t) => t.id === before.divisions[0]?.id)?.rows ?? [];
  const gap = rows.length > 1 ? (rows[0][1] ?? 0) - (rows[1][1] ?? 0) : 0;
  const r = GOD_CFG.rules;
  // mais gols e mais disputa atraem público; jogo truncado, liga sem graça e regras duras afastam
  const pop = clamp((gpg - 2.5) * 0.03 + (gap <= 3 ? 0.004 : gap > 12 ? -0.006 : 0) + (r.ffp === 'rigido' ? -0.005 : 0) + (r.foreignMax > 0 && r.foreignMax <= 3 ? -0.005 : 0) + (r.minutes > 90 ? 0.005 : r.minutes < 90 ? -0.01 : 0), -0.04, 0.04);
  const fans = { ...(after.godFans ?? {}) };
  for (const id of Object.keys(fans)) fans[id] = { ...fans[id], fans: Math.round(Math.min(150, Math.max(1, fans[id].fans * (1 + pop))) * 10) / 10 };
  const vals = Object.values(fans);
  const avgFans = vals.length ? vals.reduce((a, f) => a + f.fans, 0) / vals.length : 0;
  const row: [number, number, number, number, number, number] = [before.season, Math.round(gpg * 100) / 100, Math.round(draws * 1000) / 10, gap, Math.round(avgFans * 10) / 10, Math.round(pop * 1000) / 10];
  return { ...after, godFans: fans, godStats: [...(after.godStats ?? []), row].slice(-200) };
}

/* ---------------- Punições do Conselho ---------------- */
export function punishClub(g: GameState, id: string, kind: 'multa' | 'ban' | 'rebaixa', value: number, why: string): { g: GameState; note: string } {
  const c = g.clubs[id];
  if (!c) return { g, note: 'Clube não encontrado.' };
  let s = g;
  if (kind === 'multa') {
    const v = Math.max(0, Math.round(value));
    s = addLedger({ ...s, budgets: { ...s.budgets, [id]: (s.budgets[id] ?? 0) - v } }, id, [{ k: 'multa', v: -v, t: `Multa do Conselho Mundial: ${why}` }]);
  } else if (kind === 'ban') {
    const years = Math.max(1, Math.min(5, Math.round(value)));
    s = { ...s, godBans: { ...s.godBans, [id]: { until: s.season + years - 1, reason: `Punição do Conselho Mundial: ${why}`, since: s.season } } };
  } else {
    const d = divOf(s, id);
    const down = pyramidIds(s)[d + 1]?.filter((x) => s.teams[x]).sort((a, b) => clubPower(s, b) - clubPower(s, a))[0];
    if (!down) return { g, note: 'O clube já está na última divisão.' };
    const t = swapDivision(s, id, down);
    if (t === s) return { g, note: 'Só dá para rebaixar no começo da temporada.' };
    s = t;
  }
  const label = kind === 'multa' ? `multa de ${money(value)}` : kind === 'ban' ? `transferban de ${Math.round(value)} temporada(s)` : 'rebaixamento administrativo';
  s = news({ ...s, godLife: [...(s.godLife ?? []), [s.season, 'Punição', `${c.name}: ${label} (${why})`] as [number, string, string]].slice(-200) }, `⚖️ Conselho Mundial pune o ${c.name}: ${label}. Motivo: ${why}.`, 'bad');
  return { g: s, note: `${c.name}: ${label}.` };
}
/** Multa a federação inteira: cada clube da pirâmide paga uma parte do caixa. */
export function fineFederation(g: GameState, pct: number, why: string): GameState {
  let s = g;
  for (const id of pyramidIds(g).flat()) {
    const cash = s.budgets[id] ?? 0;
    if (cash <= 0) continue;
    const v = Math.round(cash * clamp(pct, 0, 50) / 100);
    s = addLedger({ ...s, budgets: { ...s.budgets, [id]: cash - v } }, id, [{ k: 'multa', v: -v, t: `Multa à federação (${why})` }]);
  }
  return news(s, `⚖️ O Conselho Mundial multa a federação: cada clube paga ${pct}% do caixa. Motivo: ${why}.`, 'bad');
}
/** Ações do Modo Deus sobre o dono. */
export const setOwner = (g: GameState, id: string, f: (o: Owner) => Owner): GameState => { const o = g.godOwners?.[id]; return o ? { ...g, godOwners: { ...g.godOwners, [id]: f(o) } } : g; };
export { setPresident };
