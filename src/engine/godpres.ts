import { hashString, makeRng, type Rng } from './rng';
import type { GameState, GodLedgerKind, SeasonSummary } from './types';

/* =====================================================================
   Modo Deus — IA dos presidentes. Cada clube tem um presidente com personalidades combinadas (0–100), atributos de
   inteligência (0–100), objetivos, diretores por departamento, relação com o treinador, memória compacta, aprendizado,
   aprovação, eleições e sucessões. As decisões saem de pontuação ponderada + regras + risco + memória, e mexem nos
   sistemas reais do jogo (quanto o clube gasta no mercado, base, estádio, CT, patrocínio, dívida, treinador).
   Tudo local, sem internet. Uma passada por clube na virada de temporada (ciclo administrativo), nunca a cada partida.
   ===================================================================== */

export type TraitKey = 'amb' | 'eco' | 'form' | 'cons' | 'vis' | 'imp' | 'estr' | 'aut' | 'dem' | 'mod' | 'pop' | 'comp';
export const TRAITS: Record<TraitKey, [string, string]> = {
  amb: ['Ambicioso', 'prioriza títulos e grandes contratações'], eco: ['Economista', 'prioriza lucro, reservas e estabilidade'],
  form: ['Formador', 'investe na base e em jovens'], cons: ['Conservador', 'evita mudanças arriscadas'],
  vis: ['Visionário', 'investe em tecnologia, estrutura e expansão'], imp: ['Impulsivo', 'decide com emoção e assume riscos'],
  estr: ['Estrategista', 'planeja a longo prazo'], aut: ['Autoritário', 'centraliza as decisões'],
  dem: ['Democrático', 'consulta o conselho'], mod: ['Modernizador', 'atualiza a estrutura do clube'],
  pop: ['Popular', 'prioriza a torcida e a imagem'], comp: ['Competitivo', 'não aceita temporada ruim'],
};
export type AttrKey = 'fin' | 'esp' | 'plan' | 'neg' | 'hum' | 'merc' | 'cor' | 'adapt' | 'disc' | 'lid' | 'prob' | 'crise';
export const ATTRS: Record<AttrKey, string> = {
  fin: 'Inteligência financeira', esp: 'Visão esportiva', plan: 'Planejamento', neg: 'Negociação', hum: 'Gestão humana', merc: 'Conhecimento de mercado',
  cor: 'Coragem', adapt: 'Adaptabilidade', disc: 'Disciplina', lid: 'Liderança', prob: 'Identificar problemas', crise: 'Administrar crises',
};
export type Gov = 'associativo' | 'conselho' | 'saf' | 'proprietario';
export const GOVS: Record<Gov, string> = { associativo: 'Associação (eleição dos sócios, mandato de 3 anos)', conselho: 'Conselho deliberativo (eleição indireta, 4 anos)', saf: 'SAF (o acionista nomeia o presidente)', proprietario: 'Dono (o proprietário escolhe e demite)' };
export type Dept = 'financeiro' | 'esportivo' | 'base' | 'infra' | 'marketing' | 'juridico' | 'internacional';
export const DEPTS: Record<Dept, string> = { financeiro: 'Financeiro', esportivo: 'Esportivo', base: 'Base', infra: 'Infraestrutura', marketing: 'Marketing', juridico: 'Jurídico', internacional: 'Internacional' };
export interface Director { name: string; comp: number; since: number }
export type GoalArea = 'esportivo' | 'financeiro' | 'estrutural' | 'comercial';
export interface Goal { k: string; label: string; area: GoalArea; prio: number; until: number; diff: number; prog: number; state: 'ativo' | 'cumprido' | 'falhou' }
export interface Approval { torcida: number; conselho: number; saude: number; efic: number; promessas: number; estab: number; desemp: number }
/** Política que o presidente define a cada temporada (lida pelo mercado e pelos investimentos). */
export interface Policy { spend: number; youth: number; infra: number; debtPay: number; sell: number }
export interface PresMemory { goodBuys: number; badBuys: number; crises: number; titles: number; debtMade: number; coachFired: number; kept: number; broken: number; ev: [number, string][]; pending: [string, number, number][] }
export interface President {
  id: string; name: string; age: number; nat: string; since: number; origin: string;
  traits: Record<TraitKey, number>; attrs: Record<AttrKey, number>; learned: number;
  autonomy: number; policy: Policy; approval: Approval; goals: Goal[]; mem: PresMemory;
  rec: { titles: number; buys: number; sales: number; spent: number; invested: number; debt: number };
  depts: Record<Dept, Director>; coach: { name: string; conf: number; sat: number; since: number };
  promises: string[]; followed?: boolean;
}
export interface ClubGovernance { gov: Gov; nextElection: number; ct: number; past: [string, number, number, number, string][]; memory: { crises: number; badEras: number; titles: number } }
/** Decisão registrada: [temporada, clube, presidente, área, ação, motivo, situação anterior, consequência, resultado posterior]. */
export type Decision = [number, string, string, string, string, string, string, string, string];

const FIRST = ['Roberto', 'Carlos', 'Marcos', 'Paulo', 'Sérgio', 'Antônio', 'Luiz', 'Fernando', 'Ricardo', 'Eduardo', 'Mário', 'Renato', 'Cláudio', 'Jorge', 'Alberto', 'Helena', 'Márcia', 'Beatriz', 'Patrícia', 'Sandra', 'Otávio', 'Leonardo', 'Rafael', 'Augusto', 'Vicente', 'Hugo', 'Simone', 'Débora', 'Lúcia', 'Gilberto'];
const LAST = ['Almeida', 'Bastos', 'Cunha', 'Duarte', 'Esteves', 'Farias', 'Guimarães', 'Henriques', 'Lacerda', 'Macedo', 'Nogueira', 'Pacheco', 'Queiroz', 'Rezende', 'Sampaio', 'Tavares', 'Valadares', 'Xavier', 'Bittencourt', 'Coutinho', 'Fontana', 'Medeiros', 'Peixoto', 'Siqueira', 'Toledo', 'Vasconcelos', 'Brandão', 'Monteiro', 'Prado', 'Rangel'];
const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, Math.round(v)));
const avg = (o: Record<string, number>) => { const v = Object.values(o); return v.reduce((a, b) => a + b, 0) / v.length; };
export const intelOf = (p: President) => Math.round(avg(p.attrs));
export const approvalOf = (a: Approval) => Math.round(a.torcida * 0.25 + a.conselho * 0.2 + a.saude * 0.15 + a.efic * 0.1 + a.promessas * 0.1 + a.estab * 0.05 + a.desemp * 0.15);
export const dominant = (p: President, n = 3) => (Object.entries(p.traits) as [TraitKey, number][]).sort((a, b) => b[1] - a[1]).slice(0, n);
const t01 = (v: number) => v / 100;

/* ---------------- geração (diversidade de perfis) ---------------- */
const ARCHETYPES: TraitKey[][] = [['amb', 'imp', 'comp'], ['eco', 'cons', 'estr'], ['form', 'estr', 'dem'], ['vis', 'mod', 'estr'], ['pop', 'imp', 'amb'], ['aut', 'comp', 'amb'], ['dem', 'cons', 'eco'], ['mod', 'vis', 'pop'], ['estr', 'eco', 'form'], ['imp', 'pop', 'comp']];
function director(rng: Rng, season: number, q: number): Director { return { name: `${FIRST[Math.floor(rng() * FIRST.length)]} ${LAST[Math.floor(rng() * LAST.length)]}`, comp: clamp(q + (rng() - 0.5) * 40, 15, 95), since: season }; }
export function newPresident(seed: string, season: number, nat: string, origin: string, bias?: Partial<Record<TraitKey, number>>, quality?: number): President {
  const rng = makeRng(hashString(seed));
  const arch = ARCHETYPES[Math.floor(rng() * ARCHETYPES.length)];
  const traits = {} as Record<TraitKey, number>;
  for (const k of Object.keys(TRAITS) as TraitKey[]) traits[k] = clamp(15 + rng() * 45);
  arch.forEach((k, i) => { traits[k] = clamp(65 + rng() * 30 - i * 6); });
  // opostos se puxam: muito impulsivo raramente é muito conservador; muito econômico raramente é muito ambicioso
  if (traits.imp > 60) traits.cons = clamp(traits.cons * 0.6); if (traits.cons > 60) traits.imp = clamp(traits.imp * 0.6);
  if (traits.eco > 70) traits.amb = clamp(traits.amb * 0.8); if (traits.aut > 65) traits.dem = clamp(traits.dem * 0.5); if (traits.dem > 65) traits.aut = clamp(traits.aut * 0.5);
  for (const [k, v] of Object.entries(bias ?? {}) as [TraitKey, number][]) traits[k] = clamp(v);
  const q = quality ?? 25 + rng() * 60; // capacidade administrativa geral (há presidentes fracos, medianos e brilhantes)
  const attrs = {} as Record<AttrKey, number>;
  for (const k of Object.keys(ATTRS) as AttrKey[]) attrs[k] = clamp(q + (rng() - 0.5) * 36, 5, 98);
  attrs.cor = clamp(attrs.cor * 0.5 + traits.imp * 0.3 + traits.amb * 0.2); attrs.disc = clamp(attrs.disc * 0.7 + traits.eco * 0.15 + traits.cons * 0.15 - traits.imp * 0.1);
  attrs.plan = clamp(attrs.plan * 0.75 + traits.estr * 0.25); attrs.hum = clamp(attrs.hum * 0.8 + traits.dem * 0.2);
  const depts = {} as Record<Dept, Director>;
  for (const d of Object.keys(DEPTS) as Dept[]) depts[d] = director(rng, season, q);
  return {
    id: `pres:${hashString(seed).toString(36)}`, name: `${FIRST[Math.floor(rng() * FIRST.length)]} ${LAST[Math.floor(rng() * LAST.length)]}`, age: 42 + Math.floor(rng() * 24), nat, since: season, origin,
    traits, attrs, learned: 0, autonomy: clamp(40 + traits.aut * 0.5 - traits.dem * 0.2), policy: { spend: 1, youth: 0, infra: 0, debtPay: 0.3, sell: 0 },
    approval: { torcida: 60, conselho: 60, saude: 60, efic: 60, promessas: 60, estab: 60, desemp: 60 }, goals: [],
    mem: { goodBuys: 0, badBuys: 0, crises: 0, titles: 0, debtMade: 0, coachFired: 0, kept: 0, broken: 0, ev: [], pending: [] },
    rec: { titles: 0, buys: 0, sales: 0, spent: 0, invested: 0, debt: 0 },
    depts, coach: { name: '', conf: 60, sat: 60, since: season }, promises: [],
  };
}
const govFor = (country: string, rep: number, h: number): Gov => {
  const sa = ['BR', 'AR', 'BO', 'CL', 'CO', 'EC', 'PY', 'PE', 'UY', 'VE'].includes(country);
  const r = (h % 100) / 100;
  if (sa) return r < 0.55 ? 'associativo' : r < 0.8 ? 'conselho' : 'saf';
  return r < 0.45 ? 'proprietario' : r < 0.75 ? 'saf' : rep >= 4 ? 'conselho' : 'associativo';
};
const TERM: Record<Gov, number> = { associativo: 3, conselho: 4, saf: 0, proprietario: 0 };

/** Garante presidente e governança em todos os clubes da pirâmide (e nos que receberam doação). */
export function ensurePresidents(g: GameState): GameState {
  const ids = [...new Set([...g.divisions.filter((d) => d.format !== 'outside').flatMap((d) => d.clubIds), ...Object.keys(g.patron ?? {})])].filter((id) => g.clubs[id] && g.teams[id]);
  if (ids.every((id) => g.godPres?.[id])) return g;
  const pres = { ...(g.godPres ?? {}) }, gov = { ...(g.godGov ?? {}) };
  for (const id of ids) {
    if (!pres[id]) pres[id] = newPresident(`${g.seed}:${id}:${g.season}:inicial`, g.season, g.godCountry ?? 'BR', 'presidente inicial');
    if (!gov[id]) { const gv = govFor(g.godCountry ?? 'BR', g.clubs[id].reputation, hashString(id)); gov[id] = { gov: gv, nextElection: TERM[gv] ? g.season + 1 + (hashString(id) % TERM[gv]) : 0, ct: Math.max(1, g.clubs[id].reputation), past: [], memory: { crises: 0, badEras: 0, titles: 0 } }; }
  }
  return { ...g, godPres: pres, godGov: gov };
}

/* ---------------- ganchos lidos pelo resto do jogo (consequências reais) ---------------- */
/** Multiplicadores do perfil de mercado da IA (aiprofile): quanto gasta, quanto aposta em jovens, quanto vende. */
export function presTweaks(g: GameState, id: string): { spendMul: number; youthAdd: number; sellAdd: number } | null {
  const p = g.godPres?.[id];
  if (!g.god || !p) return null;
  const o = g.godOwners?.[id]?.type; // o dono também pesa: esportivo e bilionário soltam mais, conservador segura
  const om = o === 'esportivo' ? 1.3 : o === 'bilionario' ? 1.2 : o === 'conservador' ? 0.75 : o === 'empresario' || o === 'fundo' ? 0.9 : 1;
  return { spendMul: p.policy.spend * om, youthAdd: p.policy.youth * 0.3, sellAdd: p.policy.sell * 0.3 };
}
/** Paciência com o treinador: >1 demite menos (pressão precisa ser maior), <1 demite mais rápido. */
export function presFireMul(g: GameState, id: string): number {
  const p = g.godPres?.[id];
  if (!g.god || !p) return 1;
  const impatience = t01(p.traits.imp) * 0.35 + t01(p.traits.comp) * 0.25 - t01(p.traits.estr) * 0.2 - t01(p.attrs.hum) * 0.15 - (p.coach.conf - 50) / 250;
  return Math.max(0.65, Math.min(1.5, 1.1 - impatience));
}
/** Fatia do caixa que o presidente libera para reforços numa janela (clubes com caixa no Modo Deus). */
export const presShare = (g: GameState, id: string, base: number) => { const p = g.godPres?.[id]; return p ? Math.min(0.6, base * p.policy.spend) : base; };
/** Maior fatia do caixa que o presidente aceita pagar por UM jogador (inteligência financeira alta raramente arrisca o clube). */
export const presSignCap = (g: GameState, id: string) => { const p = g.godPres?.[id]; return p ? Math.max(0.12, Math.min(0.6, 0.42 - t01(p.attrs.fin) * 0.28 + t01(p.traits.imp) * 0.15 + t01(p.traits.amb) * 0.08)) : 0.4; };
/** Quanto da dívida pagar por ano. */
export const presDebtPay = (g: GameState, id: string) => g.godPres?.[id]?.policy.debtPay ?? 0.3;
/** Nível do centro de treinamento (acelera a evolução dos jovens). */
export const ctOf = (g: GameState, id: string) => g.godGov?.[id]?.ct ?? 1;

/* ---------------- ciclo administrativo (uma vez por temporada) ---------------- */
type Ctx = { revenue: (id: string) => number; tv: (id: string) => number; stadium: (id: string) => number; power: (id: string) => number; coachName: (id: string) => string; ledger: (g: GameState, id: string, items: { k: GodLedgerKind; v: number; t: string }[]) => GameState };

export function presidentsTick(before: GameState, after: GameState, h: SeasonSummary | undefined, ctx: Ctx): GameState {
  let s = ensurePresidents(after);
  const pres = { ...s.godPres! }, gov = { ...s.godGov! };
  const decisions: Decision[] = [];
  const season = before.season;
  const posOf = new Map<string, [number, number, number]>(); // posição, tamanho, divisão
  (h?.tables ?? []).forEach((t) => { const di = before.divisions.findIndex((d) => d.id === t.id); t.rows.forEach((r, i) => posOf.set(r[0], [i + 1, t.rows.length, di])); });
  const champs = new Set([h?.divisions[0]?.championId, h?.cupChampionId, h?.libChampionId, h?.sulaChampionId, h?.uclChampionId, h?.mundialChampionId].filter(Boolean) as string[]);
  const promoted = new Set(h?.divisions.flatMap((d) => d.promoted) ?? []), relegated = new Set(h?.divisions.flatMap((d) => d.relegated) ?? []);
  const log = (id: string, p: President, area: string, action: string, why: string, beforeTxt: string, cons: string) => decisions.push([season, id, p.name, area, action, why, beforeTxt, cons, '']);
  const mem = (p: President, text: string) => { p.mem.ev = [...p.mem.ev, [season, text] as [number, string]].slice(-14); };

  for (const id of Object.keys(pres)) {
    if (!s.clubs[id] || !s.teams[id]) continue;
    const p: President = { ...pres[id], traits: { ...pres[id].traits }, attrs: { ...pres[id].attrs }, mem: { ...pres[id].mem }, rec: { ...pres[id].rec }, approval: { ...pres[id].approval }, policy: { ...pres[id].policy }, depts: { ...pres[id].depts }, coach: { ...pres[id].coach } };
    const gv = { ...gov[id], memory: { ...gov[id].memory } };
    const rng = makeRng(hashString(`${s.seed}:pres:${id}:${season}`));
    const err = () => (rng() - 0.5) * (1 - t01(p.attrs.prob) * 0.7); // presidente bom erra menos (mas erra)
    const cash = s.budgets[id] ?? 0, rev = Math.max(1, ctx.revenue(id)), debt = s.godDebt?.[id] ?? 0;
    const [pos, size, div] = posOf.get(id) ?? [0, 0, before.divisions.findIndex((d) => d.clubIds.includes(id))];
    const frac = size ? (pos - 1) / Math.max(1, size - 1) : 0.5;
    const won = champs.has(id), up = promoted.has(id), down = relegated.has(id);
    const led = (s.godLedger?.[id] ?? []).filter((e) => e.s === season);
    const spent = -led.filter((e) => e.k === 'compra').reduce((a, e) => a + e.v, 0), sold = led.filter((e) => e.k === 'venda').reduce((a, e) => a + e.v, 0);
    p.rec.spent += spent; p.rec.sales += sold; p.rec.buys += led.filter((e) => e.k === 'compra').length;
    if (won) { p.rec.titles++; p.mem.titles++; gv.memory.titles++; mem(p, 'Título conquistado'); }

    // 1) avaliação dos objetivos da temporada (promessas cumpridas ou não)
    for (const goal of p.goals) {
      if (goal.state !== 'ativo') continue;
      const ok = goal.k === 'titulo' ? won : goal.k === 'acesso' ? up || div === 0 : goal.k === 'permanecer' ? !down : goal.k === 'vaga' ? div === 0 && frac <= 0.3 : goal.k === 'divida' ? debt < (goal.prog || Infinity) : goal.k === 'reservas' ? cash >= rev * 0.5 : goal.k === 'estadio' ? ctx.stadium(id) > goal.prog : goal.k === 'base' ? true : goal.k === 'torcida' ? (s.godFans?.[id]?.fans ?? 0) > goal.prog : goal.k === 'elenco' ? ctx.power(id) > goal.prog : false;
      if (ok) { goal.state = 'cumprido'; p.mem.kept++; } else if (season >= goal.until) { goal.state = 'falhou'; p.mem.broken++; }
    }
    // 2) memória das contratações: as do ano passado deram certo? (jogador valorizou/virou titular = acerto; caro e não rendeu = erro)
    const team = s.teams[id];
    const nowStr = new Map(team.players.map((x) => [x.id, x.strength]));
    const xi = new Set([...team.players].sort((a, b) => b.strength - a.strength).slice(0, 13).map((x) => x.id));
    for (const [pid, fee, str0] of p.mem.pending) {
      const n = nowStr.get(pid);
      const good = n !== undefined && xi.has(pid) && n >= str0 - 1;
      if (good) p.mem.goodBuys++; else if (fee > rev * 0.15) { p.mem.badBuys++; mem(p, `Contratação cara que não rendeu (${Math.round(fee / 1e6)} mi)`); }
    }
    const newBuys = (s.transfers ?? []).filter((t) => t.season === season && t.toClubId === id && t.fee > 0);
    p.mem.pending = newBuys.slice(-6).map((t) => [t.playerId, t.fee, t.strength] as [string, number, number]);
    // 3) aprendizado (devagar, com teto; presidente ruim não vira gênio)
    const learn = (k: AttrKey, d: number) => { if (p.learned >= 12 && d > 0) return; p.attrs[k] = clamp(p.attrs[k] + d, 5, 95); if (d > 0) p.learned++; };
    if (p.mem.badBuys >= 2 && rng() < 0.5) { learn('merc', 1); learn('neg', 1); p.traits.imp = clamp(p.traits.imp - 3); p.traits.cons = clamp(p.traits.cons + 2); }
    if (won) { p.traits.amb = clamp(p.traits.amb + 2); if (rng() < 0.4) learn('esp', 1); }
    if (debt > rev * 2 && rng() < 0.4) { learn('fin', 1); p.traits.eco = clamp(p.traits.eco + 3); p.traits.amb = clamp(p.traits.amb - 2); }
    const crisisNow = (s.godCrisis?.[id] ?? []).some((c) => c.season === season);
    if (crisisNow) { p.mem.crises++; gv.memory.crises++; learn('crise', 2); p.traits.cons = clamp(p.traits.cons + 5); p.traits.imp = clamp(p.traits.imp - 3); mem(p, 'Crise financeira'); }

    // 4) relação com o treinador
    const coachNow = ctx.coachName(id);
    if (coachNow && coachNow !== p.coach.name) {
      if (p.coach.name) { const fired = (before.clubCoach?.[id] ?? '') !== (s.clubCoach?.[id] ?? ''); if (fired) { p.mem.coachFired++; log(id, p, 'Treinador', `Trocou o treinador: sai ${p.coach.name}, entra ${coachNow}`, p.coach.conf < 40 ? 'confiança baixa depois de resultados abaixo da meta' : 'fim do ciclo do treinador', `confiança ${p.coach.conf}`, 'novo trabalho começa do zero'); } }
      p.coach = { name: coachNow, conf: 55, sat: 60, since: season };
    } else if (coachNow) {
      const target = p.goals.find((x) => x.area === 'esportivo');
      const hit = target ? target.state === 'cumprido' : frac <= 0.5;
      const dConf = (won ? 20 : hit ? 8 : down ? -25 : frac > 0.7 ? -12 : -3) + (p.traits.comp > 70 && !hit ? -6 : 0) + (p.traits.estr > 70 ? 3 : 0);
      p.coach.conf = clamp(p.coach.conf + dConf); p.coach.sat = clamp(p.coach.sat + dConf * 0.6 + (p.autonomy < 40 ? -3 : 2));
      if (p.coach.conf >= 50 && !hit && (frac > 0.6 || down) && rng() < 0.5) log(id, p, 'Treinador', `Manteve ${coachNow} apesar da temporada abaixo`, 'acredita no projeto e evita demitir por poucos resultados', `confiança ${p.coach.conf}`, 'continuidade do trabalho');
    }

    // 5) política da temporada (personalidade + atributos + situação + memória), com erro de julgamento
    const debtRatio = debt / rev, cashRatio = cash / rev;
    let spend = 1 + (t01(p.traits.amb) - 0.5) * 0.9 + (t01(p.traits.imp) - 0.5) * 0.5 + (t01(p.traits.comp) - 0.5) * 0.3 - (t01(p.traits.eco) - 0.5) * 0.7 - (t01(p.traits.cons) - 0.5) * 0.3;
    if (debtRatio > 1) spend -= 0.25 * t01(p.attrs.fin) + 0.15; // quem entende de finanças freia com dívida alta
    if (cashRatio > 3) spend += 0.15 * t01(p.attrs.cor);
    if (p.mem.badBuys > p.mem.goodBuys + 1) spend -= 0.15; // lembra das contratações caras que deram errado
    if (frac > 0.75 && p.traits.imp > 60) spend += 0.25; // decisão emocional depois de uma temporada ruim
    spend = Math.max(0.35, Math.min(1.9, spend + err() * 0.3));
    // governança: em clube associativo, presidente com pouca autonomia precisa do conselho para decisões grandes
    const veto = () => TERM[gv.gov] > 0 && rng() < Math.max(0, (60 - p.autonomy) / 100) * (1.2 - t01(p.approval.conselho));
    if (spend > 1.3 && veto()) { log(id, p, 'Conselho', `O conselho vetou o aumento da verba de contratações (pedido x${spend.toFixed(2)}, aprovado x1.30)`, 'presidente com pouca autonomia num clube associativo', `autonomia ${p.autonomy} · conselho ${p.approval.conselho}`, 'gasto limitado'); spend = 1.3; }
    const youth = Math.max(-0.5, Math.min(1, (t01(p.traits.form) - 0.4) * 1.5 + (gv.memory.crises > 1 ? 0.1 : 0)));
    const infra = Math.max(0, Math.min(1, t01(p.traits.vis) * 0.6 + t01(p.traits.mod) * 0.4 + err() * 0.2));
    const debtPay = Math.max(0.1, Math.min(0.6, 0.2 + t01(p.traits.eco) * 0.25 + t01(p.attrs.disc) * 0.15));
    const sell = Math.max(-0.5, Math.min(1, (t01(p.traits.eco) - 0.5) + (debtRatio > 1 ? 0.4 : 0) - (t01(p.traits.amb) - 0.5) * 0.6));
    const prevSpend = p.policy.spend;
    p.policy = { spend: Math.round(spend * 100) / 100, youth: Math.round(youth * 100) / 100, infra: Math.round(infra * 100) / 100, debtPay: Math.round(debtPay * 100) / 100, sell: Math.round(sell * 100) / 100 };
    if (Math.abs(spend - prevSpend) >= 0.2) log(id, p, 'Orçamento', spend > prevSpend ? `Aumentou a verba de contratações (x${spend.toFixed(2)})` : `Cortou a verba de contratações (x${spend.toFixed(2)})`,
      spend > prevSpend ? (frac > 0.75 ? 'reação a uma temporada ruim' : p.traits.amb > 65 ? 'quer brigar por títulos' : 'caixa permite') : (debtRatio > 1 ? 'dívida alta' : p.mem.badBuys > p.mem.goodBuys ? 'contratações caras que não deram certo' : 'controle de gastos'),
      `caixa ${Math.round(cash / 1e6)} mi · dívida ${Math.round(debt / 1e6)} mi`, 'o mercado do clube segue esse orçamento');

    // 6) investimentos com dinheiro de verdade (respeitando disciplina e caixa)
    let cashNow = cash;
    const can = (cost: number, share: number) => cost > 0 && cost <= cashNow * share && cashNow - cost > rev * (0.15 + t01(p.attrs.fin) * 0.25);
    const ledgerItems: { k: GodLedgerKind; v: number; t: string }[] = [];
    // centro de treinamento (visionário/modernizador/formador)
    const ctCost = 3_000_000 * (gv.ct + 1) * (1.2 - t01(p.depts.infra.comp) * 0.4) * (s.godEcon?.infraMul ?? 1); // infraestrutura do país barateia ou encarece a obra
    const ctWanted = gv.ct < 10 && (infra > 0.55 || youth > 0.4) && can(ctCost, 0.12) && rng() < 0.5 + infra * 0.4;
    if (ctWanted && veto()) log(id, p, 'Conselho', 'O conselho vetou a obra do centro de treinamento', 'falta de autonomia e de apoio no conselho', `autonomia ${p.autonomy}`, 'obra adiada');
    else if (ctWanted) {
      cashNow -= ctCost; gv.ct++; p.rec.invested += ctCost; ledgerItems.push({ k: 'estadio', v: -ctCost, t: `Centro de treinamento: nível ${gv.ct}` });
      log(id, p, 'Infraestrutura', `Aprovou a modernização do CT (nível ${gv.ct})`, infra > 0.55 ? 'perfil visionário/modernizador' : 'aposta na formação', `CT nível ${gv.ct - 1}`, 'jovens evoluem mais rápido');
    }
    // base (formador) — a academia já existe no jogo (aiAcademy)
    const ac = s.aiAcademy?.[id] ?? [0, 1, 1, 1, 1, 1, 0]; // clube sem academia registrada começa do nível 0 (mesmo padrão do richTick)
    if (ac[0] < 20 && youth > 0.2) {
      const cost = 1_000_000 * (ac[0] + 1);
      if (can(cost, 0.1)) { cashNow -= cost; p.rec.invested += cost; s = { ...s, aiAcademy: { ...s.aiAcademy, [id]: [ac[0] + 1, ...ac.slice(1)] } }; ledgerItems.push({ k: 'base', v: -cost, t: `Presidente investe na base: nível ${ac[0] + 1}` }); log(id, p, 'Base', `Investiu ${Math.round(cost / 1e6)} mi nas categorias de base`, 'prioridade do presidente (perfil formador)', `base nível ${ac[0]}`, 'mais e melhores garotos subindo'); }
    }
    // patrocínio (marketing): receita real, proporcional à competência do diretor e à torcida
    const sponsor = Math.round(rev * (0.02 + t01(p.depts.marketing.comp) * 0.06 + t01(p.traits.pop) * 0.03) * (crisisNow ? 0.4 : 1));
    if (sponsor > 0) { cashNow += sponsor; ledgerItems.push({ k: 'torcida', v: sponsor, t: `Patrocínios fechados pelo marketing (diretor ${p.depts.marketing.name})` }); }
    // renegociação de dívida (só com credores e quem sabe negociar; não cria dinheiro, reduz a dívida)
    if (debt > rev * 1.5 && rng() < t01(p.attrs.neg) * 0.6 + t01(p.attrs.crise) * 0.3) {
      const cut = Math.round(debt * (0.08 + t01(p.attrs.neg) * 0.12));
      s = { ...s, godDebt: { ...s.godDebt, [id]: debt - cut } };
      log(id, p, 'Finanças', `Renegociou a dívida: desconto de ${Math.round(cut / 1e6)} mi`, 'dívida acima de 1,5x a receita', `dívida ${Math.round(debt / 1e6)} mi`, `dívida ${Math.round((debt - cut) / 1e6)} mi`);
    }
    if (ledgerItems.length) s = ctx.ledger({ ...s, budgets: { ...s.budgets, [id]: cashNow } }, id, ledgerItems);

    // 7) diretores: avalia os departamentos; troca quem vai mal (presidente autoritário troca mais)
    for (const d of Object.keys(p.depts) as Dept[]) {
      const dir = p.depts[d];
      const bad = dir.comp < 35 + t01(p.traits.aut) * 15 && season - dir.since >= 2;
      if (bad && rng() < 0.35 + t01(p.traits.aut) * 0.3) {
        const nd = director(rng, season, 30 + t01(p.attrs.merc) * 40 + t01(p.attrs.hum) * 20);
        log(id, p, 'Diretoria', `Demitiu o diretor ${DEPTS[d].toLowerCase()} ${dir.name} e contratou ${nd.name}`, `desempenho fraco do departamento (competência ${dir.comp})`, `competência ${dir.comp}`, `competência ${nd.comp}`);
        p.depts = { ...p.depts, [d]: nd };
      } else p.depts = { ...p.depts, [d]: { ...dir, comp: clamp(dir.comp + (rng() < 0.3 ? 1 : 0), 5, 95) } };
    }

    // 8) aprovação (calculada pelos acontecimentos reais)
    const a = p.approval;
    const goalsT = p.goals.filter((x) => x.state !== 'ativo'), okN = goalsT.filter((x) => x.state === 'cumprido').length;
    a.desemp = clamp(a.desemp * 0.4 + (won ? 95 : up ? 85 : down ? 15 : 100 - frac * 70) * 0.6);
    a.torcida = clamp(a.torcida * 0.5 + (a.desemp * 0.7 + (p.traits.pop > 60 ? 15 : 5) + (spend > 1.2 ? 10 : 0)) * 0.5);
    a.saude = clamp(70 - debtRatio * 25 + Math.min(25, cashRatio * 8));
    a.efic = clamp(goalsT.length ? (okN / goalsT.length) * 100 : a.efic);
    a.promessas = clamp(50 + (p.mem.kept - p.mem.broken) * 5);
    a.conselho = clamp(a.conselho * 0.5 + (a.saude * 0.5 + a.efic * 0.3 + (p.traits.dem > 60 ? 15 : 0) - (p.traits.aut > 70 ? 10 : 0) + 10) * 0.5);
    a.estab = clamp(a.estab * 0.6 + (100 - p.mem.coachFired * 8 - (crisisNow ? 25 : 0)) * 0.4);
    const ap = approvalOf(a);

    // 9) novos objetivos para a próxima temporada (mudam com a realidade do clube)
    const goals: Goal[] = [];
    const sp = ctx.power(id);
    if (div === 0) goals.push(sp >= 76 || p.traits.amb > 70 ? { k: 'titulo', label: 'Conquistar o campeonato nacional', area: 'esportivo', prio: 90, until: season + 1, diff: 80, prog: 0, state: 'ativo' } : frac > 0.6 ? { k: 'permanecer', label: 'Evitar o rebaixamento', area: 'esportivo', prio: 95, until: season + 1, diff: 50, prog: 0, state: 'ativo' } : { k: 'vaga', label: 'Classificar para o continental', area: 'esportivo', prio: 80, until: season + 1, diff: 65, prog: 0, state: 'ativo' });
    else goals.push(frac < 0.4 || p.traits.amb > 60 ? { k: 'acesso', label: 'Conquistar o acesso', area: 'esportivo', prio: 90, until: season + 1, diff: 60, prog: 0, state: 'ativo' } : { k: 'permanecer', label: 'Não cair de divisão', area: 'esportivo', prio: 85, until: season + 1, diff: 45, prog: 0, state: 'ativo' });
    goals.push({ k: 'elenco', label: 'Melhorar o nível do elenco', area: 'esportivo', prio: 60, until: season + 2, diff: 50, prog: sp, state: 'ativo' });
    if (debt > rev * 0.5) goals.push({ k: 'divida', label: 'Reduzir a dívida', area: 'financeiro', prio: 70 + t01(p.traits.eco) * 25, until: season + 2, diff: 60, prog: debt, state: 'ativo' });
    else if (cash < rev * 0.5 || p.traits.eco > 60) goals.push({ k: 'reservas', label: 'Aumentar as reservas financeiras', area: 'financeiro', prio: 60 + t01(p.traits.eco) * 30, until: season + 2, diff: 50, prog: 0, state: 'ativo' });
    if (infra > 0.5) goals.push({ k: 'estadio', label: 'Ampliar o estádio', area: 'estrutural', prio: 55 + infra * 30, until: season + 3, diff: 60, prog: ctx.stadium(id), state: 'ativo' });
    if (youth > 0.3) goals.push({ k: 'base', label: 'Expandir as categorias de base', area: 'estrutural', prio: 60 + youth * 30, until: season + 2, diff: 40, prog: 0, state: 'ativo' });
    if (p.traits.pop > 55) goals.push({ k: 'torcida', label: 'Aumentar a torcida', area: 'comercial', prio: 50 + t01(p.traits.pop) * 30, until: season + 3, diff: 55, prog: s.godFans?.[id]?.fans ?? 0, state: 'ativo' });
    p.goals = [...p.goals.filter((x) => x.state === 'ativo' && x.until > season), ...goals.filter((x) => !p.goals.some((y) => y.k === x.k && y.state === 'ativo' && y.until > season))].slice(0, 6);
    p.age += 1;

    // 10) sucessão: eleição, renúncia, afastamento, dono/acionista troca
    let out = ''; let why = '';
    if (TERM[gv.gov] && season + 1 >= gv.nextElection) {
      // eleição: a aprovação puxa votos; candidatos têm propostas e reputação
      const cands = [0, 1].map((k) => newPresident(`${s.seed}:${id}:${season}:cand${k}`, season + 1, s.godCountry ?? 'BR', 'eleito'));
      const appeal = cands.map((c) => 35 + intelOf(c) * 0.3 + rng() * 25);
      const inc = ap + (p.traits.pop > 60 ? 5 : 0) + rng() * 15 - (p.age > 72 ? 15 : 0);
      const best = appeal[0] >= appeal[1] ? 0 : 1;
      gv.nextElection = season + 1 + TERM[gv.gov];
      if (appeal[best] > inc) { out = cands[best].name; why = `perdeu a eleição (${Math.round(inc)} × ${Math.round(appeal[best])})`; const np = cands[best]; np.promises = [np.traits.amb > 60 ? 'Montar um time para ser campeão' : np.traits.eco > 60 ? 'Sanear as finanças' : np.traits.form > 60 ? 'Revelar talentos da base' : 'Modernizar o clube']; pres[id] = inheritMemory(np, gv); }
      else { mem(p, `Reeleito (${Math.round(inc)} × ${Math.round(appeal[best])})`); if (s.clubs[id].reputation >= 3 || appeal[best] > inc - 10) log(id, p, 'Eleição', 'Reeleito presidente', `aprovação ${ap}`, '', `novo mandato até ${gv.nextElection}`); }
    } else if (ap < 18 && rng() < 0.55) {
      const np = newPresident(`${s.seed}:${id}:${season}:extra`, season + 1, s.godCountry ?? 'BR', TERM[gv.gov] ? 'eleição extraordinária' : 'nomeado pelo dono');
      out = np.name; why = TERM[gv.gov] ? `afastado: eleição extraordinária (aprovação ${ap})` : `demitido pelo ${gv.gov === 'saf' ? 'acionista' : 'dono'} (aprovação ${ap})`; pres[id] = inheritMemory(np, gv);
      if (TERM[gv.gov]) gv.nextElection = season + 1 + TERM[gv.gov];
    } else if (p.age >= 76 || (ap < 30 && p.attrs.hum > 60 && rng() < 0.2)) {
      const np = newPresident(`${s.seed}:${id}:${season}:suc`, season + 1, s.godCountry ?? 'BR', 'sucessão');
      out = np.name; why = p.age >= 76 ? 'aposentou-se' : 'renunciou'; pres[id] = inheritMemory(np, gv);
    }
    if (out) {
      gv.past = [...gv.past, [p.name, p.since, season, p.rec.titles, why] as [string, number, number, number, string]].slice(-15);
      if (ap < 30) gv.memory.badEras++;
      decisions.push([season, id, p.name, 'Sucessão', `Deixa a presidência: ${why}. Assume ${out}`, why, `aprovação ${ap}`, `novo presidente: ${out}`, '']);
    } else pres[id] = p;
    gov[id] = gv;
  }
  // resultado posterior das decisões do ano anterior (o que aconteceu depois)
  const prevDec = (s.godDecisions ?? []).map((d) => {
    if (d[8] || d[0] !== season - 1) return d;
    const id = d[1], [pos, size] = posOf.get(id) ?? [0, 0];
    return [...d.slice(0, 8), `${size ? `${pos}º de ${size}` : 'sem tabela'} · caixa ${Math.round((s.budgets[id] ?? 0) / 1e6)} mi`] as Decision;
  });
  return { ...s, godPres: pres, godGov: gov, godDecisions: [...prevDec, ...decisions].slice(-900) };
}
/** O novo presidente herda a memória do clube (não começa do zero): clube que viveu crises escolhe gente mais cautelosa. */
function inheritMemory(p: President, gv: ClubGovernance): President {
  const traits = { ...p.traits };
  if (gv.memory.crises >= 2) { traits.cons = clamp(traits.cons + 10); traits.eco = clamp(traits.eco + 10); traits.imp = clamp(traits.imp - 10); }
  if (gv.memory.titles >= 3) traits.amb = clamp(traits.amb + 8);
  return { ...p, traits, mem: { ...p.mem, ev: [[p.since, `Assume a presidência (${p.origin}). Herda um clube com ${gv.memory.titles} títulos recentes e ${gv.memory.crises} crises na história.`]] } };
}

/* ---------------- ações do Modo Deus ---------------- */
export function setPresident(g: GameState, id: string, f: (p: President) => President): GameState {
  const s = ensurePresidents(g); const p = s.godPres?.[id];
  return p ? { ...s, godPres: { ...s.godPres, [id]: f(p) } } : s;
}
export function replacePresident(g: GameState, id: string, why: string, bias?: Partial<Record<TraitKey, number>>, quality?: number, name?: string): GameState {
  const s = ensurePresidents(g); const old = s.godPres?.[id]; const gv = s.godGov?.[id];
  if (!old || !gv) return s;
  const np = inheritMemory(newPresident(`${s.seed}:${id}:${s.season}:deus:${Date.now()}`, s.season, s.godCountry ?? 'BR', why, bias, quality), gv);
  if (name?.trim()) np.name = name.trim().slice(0, 40);
  const past = [...gv.past, [old.name, old.since, s.season, old.rec.titles, why] as [string, number, number, number, string]].slice(-15);
  const dec: Decision = [s.season, id, old.name, 'Sucessão', `Deixa a presidência: ${why}. Assume ${np.name}`, why, '', `novo presidente: ${np.name}`, ''];
  return { ...s, godPres: { ...s.godPres, [id]: np }, godGov: { ...s.godGov, [id]: { ...gv, past } }, godDecisions: [...(s.godDecisions ?? []), dec].slice(-500) };
}
export function forceElection(g: GameState, id: string): GameState {
  const s = ensurePresidents(g); const gv = s.godGov?.[id];
  return gv ? { ...s, godGov: { ...s.godGov, [id]: { ...gv, nextElection: s.season } } } : s;
}
export function setGovernance(g: GameState, id: string, gov: Gov): GameState {
  const s = ensurePresidents(g); const gv = s.godGov?.[id];
  return gv ? { ...s, godGov: { ...s.godGov, [id]: { ...gv, gov, nextElection: TERM[gov] ? s.season + TERM[gov] : 0 } } } : s;
}
