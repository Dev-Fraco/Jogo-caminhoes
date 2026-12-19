import { DIVISION_INCOME, SEASON_INCOME_FACTOR, priceIndex } from './economy';
import { calOf } from './calendar';
import { hashString, makeRng, type Rng } from './rng';
import { divisionIndexOf } from './transfers';
import type { GameState } from './types';

/* =====================================================================
   Patrocínios como no futebol de verdade.
   Cada clube vende espaços na camisa e no uniforme: MASTER (peito), COSTAS (acima do número), MANGA, CALÇÃO e MEIÃO, mais o
   fornecedor de MATERIAL ESPORTIVO. Na vida real o contrato dura de 1 a 3 anos, o valor fixo é dividido em parcelas mensais,
   pode ter LUVAS (bônus na assinatura) e BÔNUS por desempenho (título e metas), e o patrocinador tem exclusividade no setor
   dele (dois bancos não patrocinam o mesmo clube). Romper antes do fim custa multa. Quanto maior o clube e a divisão, maiores e
   mais conhecidas as marcas. As empresas aqui são fictícias (paródias de marcas reais).
   ===================================================================== */

export type SponsorSlot = 'master' | 'costas' | 'manga' | 'calcao' | 'meiao' | 'material';
export const SLOTS: { id: SponsorSlot; label: string; icon: string; share: number; hint: string }[] = [
  { id: 'master', label: 'Master (peito)', icon: '👕', share: 0.09, hint: 'O maior contrato: o nome no peito da camisa.' },
  { id: 'material', label: 'Material esportivo', icon: '🧤', share: 0.04, hint: 'Quem fabrica e vende o uniforme.' },
  { id: 'costas', label: 'Costas (acima do número)', icon: '🔢', share: 0.025, hint: 'Patrocínio secundário nas costas da camisa.' },
  { id: 'manga', label: 'Manga', icon: '💪', share: 0.025, hint: 'Na manga da camisa.' },
  { id: 'calcao', label: 'Calção', icon: '🩳', share: 0.012, hint: 'No calção do uniforme.' },
  { id: 'meiao', label: 'Meião', icon: '🧦', share: 0.008, hint: 'Nos meiões.' },
];
export const slotOf = (id: SponsorSlot) => SLOTS.find((s) => s.id === id)!;

export type Sector = 'varejo' | 'banco' | 'bebida' | 'telecom' | 'aereo' | 'auto' | 'energia' | 'alimento' | 'saude' | 'educacao' | 'local' | 'esporte';
export interface Brand { name: string; sector: Sector; tier: 1 | 2 | 3 | 4 | 5 }
const B = (name: string, sector: Sector, tier: Brand['tier']): Brand => ({ name, sector, tier });
/** Marcas fictícias, paródias de empresas conhecidas. tier 5 = gigante nacional; 1 = comércio local. */
export const BRANDS: Brand[] = [
  B('Casas Jair', 'varejo', 5), B('Magazine Luzia', 'varejo', 5), B('Ponto Quente', 'varejo', 4), B('Americanos', 'varejo', 4), B('Carrefor', 'varejo', 4), B('Atacadão do Povo', 'varejo', 3), B('Extrema', 'varejo', 3),
  B('Banco do Brasão', 'banco', 5), B('Bradesque', 'banco', 5), B('Itaí', 'banco', 5), B('Santandes', 'banco', 4), B('Nubanco', 'banco', 4), B('Banco Intra', 'banco', 3), B('Caixa Forte', 'banco', 5), B('Cooperativa Sicrédito', 'banco', 2),
  B('Bramma', 'bebida', 5), B('Skoll', 'bebida', 4), B('Cola-Cola', 'bebida', 5), B('Guaraná Ártico', 'bebida', 4), B('Gatorada', 'bebida', 3), B('Red Bool', 'bebida', 4), B('Refrigerantes Tubaína', 'bebida', 2),
  B('Vivu', 'telecom', 5), B('Claror', 'telecom', 4), B('TIN', 'telecom', 4), B('Ói', 'telecom', 3), B('Net Vizinho', 'telecom', 2),
  B('LATAN Airlines', 'aereo', 5), B('Gool Linhas Aéreas', 'aereo', 4), B('Azulão', 'aereo', 4),
  B('Fiato', 'auto', 5), B('Chevrolé', 'auto', 5), B('Volksvagem', 'auto', 5), B('Toyoto', 'auto', 4), B('Hiunday', 'auto', 4), B('BYT Motors', 'auto', 4), B('Motos Handa', 'auto', 3), B('Auto Peças do Zé', 'auto', 1),
  B('Petrobrasil', 'energia', 5), B('Shelf', 'energia', 4), B('Ipirenga', 'energia', 3), B('Eletrobrasa', 'energia', 4), B('Posto Rota 60', 'energia', 1),
  B('Sadía', 'alimento', 5), B('Searo', 'alimento', 4), B('Nestlê Alimentos', 'alimento', 4), B('Marfrígo', 'alimento', 3), B('JBZ', 'alimento', 5), B('Itambem', 'alimento', 3), B('Padaria Pão Quente', 'alimento', 1), B('Frigorífico Boi Gordo', 'alimento', 2),
  B('Unimede', 'saude', 5), B('Amel Saúde', 'saude', 4), B('Hapvidá', 'saude', 4), B('Porto Certo Seguros', 'saude', 4), B('Clínica Sorriso', 'saude', 1), B('Farmácia Saúde Já', 'saude', 2),
  B('Estáxio', 'educacao', 4), B('Krotão Educação', 'educacao', 4), B('Colégio Aprovar', 'educacao', 2), B('Autoescola Direção', 'educacao', 1),
  B('Construtora Alicerce', 'local', 3), B('Supermercados Bom Preço', 'local', 3), B('Madeireira Três Irmãos', 'local', 1), B('Cerâmica Forte', 'local', 2), B('Materiais Santa Rita', 'local', 1), B('Distribuidora Gelo Fino', 'local', 1), B('Móveis Lar Doce Lar', 'local', 2), B('Tintas Arco-Íris', 'local', 2),
  B('Nikke', 'esporte', 5), B('Adidos', 'esporte', 5), B('Pumba', 'esporte', 5), B('Umbra', 'esporte', 4), B('Kapa', 'esporte', 4), B('Toper', 'esporte', 3), B('Penalti', 'esporte', 3), B('Under Armar', 'esporte', 4), B('Mizuna', 'esporte', 3), B('Super Bola', 'esporte', 2), B('Kankha', 'esporte', 2), B('Volta Sport', 'esporte', 1), B('Dryland', 'esporte', 1), B('Confecções Dois Irmãos', 'esporte', 1),
];

export interface SponsorOffer { id: string; slot: SponsorSlot; brand: string; sector: Sector; /** valor fixo por temporada (R$) */ annual: number; years: number; /** pago uma vez, na assinatura */ luvas: number; /** pago se o clube for campeão da divisão */ bonusTitle: number; /** pago se terminar entre os 1/3 melhores */ bonusMeta: number }
export interface SponsorContract extends Omit<SponsorOffer, 'id'> { id: string; fromSeason: number; untilSeason: number }
export interface SponsorState { clubId: string; contracts: SponsorContract[]; offers: SponsorOffer[]; offersSeason: number; seq: number; paidDay?: number; earned: number }

export const sponsorsOf = (g: GameState): SponsorState => g.sponsors && g.sponsors.clubId === g.userClubId ? g.sponsors : { clubId: g.userClubId, contracts: [], offers: [], offersSeason: -1, seq: 1, earned: 0 };
export const contractOf = (g: GameState, slot: SponsorSlot) => sponsorsOf(g).contracts.find((c) => c.slot === slot);
export const annualTotal = (g: GameState) => sponsorsOf(g).contracts.reduce((s, c) => s + c.annual, 0);

/** Porte comercial do clube (1 a 5): reputação ajustada pela divisão; quem joga só o estadual fica no degrau mais baixo. */
export function commercialTier(g: GameState, clubId = g.userClubId): 1 | 2 | 3 | 4 | 5 {
  const di = divisionIndexOf(g, clubId);
  const rep = g.clubs[clubId]?.reputation ?? 1;
  const adj = di === 0 ? 0.4 : di === 1 ? -0.2 : di === 2 ? -0.7 : di === 3 ? -1.2 : -2;
  return Math.max(1, Math.min(5, Math.round(rep + adj))) as 1 | 2 | 3 | 4 | 5;
}
/** Base anual do clube para calcular patrocínios (a mesma da receita de temporada). */
export const sponsorBase = (g: GameState, clubId = g.userClubId): number => {
  const di = divisionIndexOf(g, clubId);
  const rep = g.clubs[clubId]?.reputation ?? 1;
  return DIVISION_INCOME[Math.min(di, DIVISION_INCOME.length - 1)] * (0.6 + 0.2 * rep) * SEASON_INCOME_FACTOR * priceIndex(g);
};
const round1k = (v: number) => Math.max(1_000, Math.round(v / 1_000) * 1_000);

const TERMS = [
  { years: 1, fix: 1.0, luvas: 0, title: 0.0, meta: 0.0, tag: 'fixo' },
  { years: 2, fix: 0.88, luvas: 0.08, title: 0.35, meta: 0.1, tag: 'bônus' },
  { years: 3, fix: 0.95, luvas: 0.15, title: 0.15, meta: 0.05, tag: 'longo' },
] as const;

/** Gera as propostas da temporada para os espaços livres (3 por espaço, marcas diferentes e de setores que ainda não patrocinam o clube). */
export function makeOffers(g: GameState, st: SponsorState, rng: Rng): SponsorOffer[] {
  const tier = commercialTier(g);
  const usedSectors = new Set(st.contracts.map((c) => c.sector));
  const usedBrands = new Set(st.contracts.map((c) => c.brand));
  const base = sponsorBase(g);
  const out: SponsorOffer[] = [];
  let seq = st.seq;
  for (const slot of SLOTS) {
    if (st.contracts.some((c) => c.slot === slot.id)) continue;
    const maxTier = slot.id === 'calcao' || slot.id === 'meiao' ? Math.max(1, tier - 1) : tier;
    const pool = BRANDS.filter((b) => (slot.id === 'material' ? b.sector === 'esporte' : b.sector !== 'esporte') && b.tier <= maxTier && b.tier >= Math.max(1, maxTier - 2) && !usedBrands.has(b.name) && (slot.id === 'material' || !usedSectors.has(b.sector)));
    const picks = [...pool].sort(() => rng() - 0.5).slice(0, 3);
    picks.forEach((b, i) => {
      const t = TERMS[i % TERMS.length];
      const brandMul = 0.8 + 0.07 * b.tier + 0.25 * rng();
      const annual = round1k(base * slot.share * brandMul * t.fix);
      out.push({ id: `S${seq++}`, slot: slot.id, brand: b.name, sector: b.sector, annual, years: t.years, luvas: round1k(annual * t.luvas), bonusTitle: round1k(annual * t.title), bonusMeta: round1k(annual * t.meta) });
    });
  }
  return out;
}

/** Garante que o clube tem propostas da temporada e tira contratos vencidos. Chamado todo dia (só age quando algo mudou). */
export function ensureSponsors(g: GameState): GameState {
  if (g.unemployed || g.observer) return g;
  let st = sponsorsOf(g);
  const expired = st.contracts.filter((c) => c.untilSeason < g.season);
  if (st.offersSeason === g.season && !expired.length && g.sponsors === st) return g;
  if (expired.length) st = { ...st, contracts: st.contracts.filter((c) => c.untilSeason >= g.season) };
  if (st.offersSeason !== g.season) {
    const rng = makeRng(hashString(`${g.seed}:${g.season}:${g.userClubId}:spons`));
    const offers = makeOffers(g, { ...st, offers: [] }, rng);
    st = { ...st, offers, offersSeason: g.season, seq: st.seq + offers.length + 1 };
  }
  return { ...g, sponsors: st };
}

export type SignResult = { ok: true; state: GameState } | { ok: false; error: string };
/** Assina uma proposta: o espaço fica ocupado, as luvas entram no caixa e as parcelas caem todo mês. */
export function signSponsor(g: GameState, offerId: string): SignResult {
  const st = sponsorsOf(g);
  const o = st.offers.find((x) => x.id === offerId);
  if (!o) return { ok: false, error: 'Proposta indisponível.' };
  if (st.contracts.some((c) => c.slot === o.slot)) return { ok: false, error: 'Esse espaço já tem patrocinador.' };
  if (st.contracts.some((c) => c.sector === o.sector && o.slot !== 'material')) return { ok: false, error: 'Já existe um patrocinador desse setor (exclusividade).' };
  const c: SponsorContract = { ...o, fromSeason: g.season, untilSeason: g.season + o.years - 1 };
  const next: SponsorState = { ...st, contracts: [...st.contracts, c], offers: st.offers.filter((x) => x.slot !== o.slot), earned: st.earned + o.luvas };
  return { ok: true, state: { ...g, sponsors: next, budgets: { ...g.budgets, [g.userClubId]: g.budgets[g.userClubId] + o.luvas } } };
}

/** Multa para romper antes do fim: 40% do que ainda falta pagar. */
export const breakFee = (g: GameState, c: SponsorContract): number => round1k(0.4 * c.annual * Math.max(0.5, c.untilSeason - g.season + 1));
export function breakSponsor(g: GameState, contractId: string): SignResult {
  const st = sponsorsOf(g);
  const c = st.contracts.find((x) => x.id === contractId);
  if (!c) return { ok: false, error: 'Contrato não encontrado.' };
  const fee = breakFee(g, c);
  if ((g.budgets[g.userClubId] ?? 0) < fee) return { ok: false, error: 'O clube não tem caixa para pagar a multa de rescisão.' };
  return { ok: true, state: { ...g, sponsors: { ...st, contracts: st.contracts.filter((x) => x.id !== contractId) }, budgets: { ...g.budgets, [g.userClubId]: g.budgets[g.userClubId] - fee } } };
}

/** Todo dia de pagamento: 1/12 do valor fixo de cada contrato cai no caixa do clube. */
export function sponsorPay(g: GameState): GameState {
  if (g.unemployed) return g;
  const st = sponsorsOf(g);
  const day = calOf(g).day;
  if (!st.contracts.length || st.paidDay === day) return g;
  const sum = st.contracts.filter((c) => c.untilSeason >= g.season && c.fromSeason <= g.season).reduce((s, c) => s + c.annual / 12, 0);
  return { ...g, sponsors: { ...st, paidDay: day, earned: st.earned + sum }, budgets: { ...g.budgets, [g.userClubId]: Math.round(g.budgets[g.userClubId] + sum) } };
}

/** Fim da temporada: paga os bônus (título e meta) olhando a classificação final da sua divisão. */
export function sponsorSeasonEnd(g: GameState): GameState {
  if (g.unemployed) return g;
  const st = sponsorsOf(g);
  if (!st.contracts.length) return g;
  const last = g.history[g.history.length - 1];
  const rows = last?.tables?.find((t) => t.rows.some((r) => r[0] === g.userClubId))?.rows;
  if (!rows) return g;
  const pos = rows.findIndex((r) => r[0] === g.userClubId) + 1;
  if (pos <= 0) return g;
  let bonus = 0;
  for (const c of st.contracts) {
    if (pos === 1) bonus += c.bonusTitle;
    if (pos <= Math.ceil(rows.length / 3)) bonus += c.bonusMeta;
  }
  if (bonus <= 0) return g;
  return { ...g, sponsors: { ...st, earned: st.earned + bonus }, budgets: { ...g.budgets, [g.userClubId]: g.budgets[g.userClubId] + bonus }, news: [{ season: g.season, round: g.round, text: `💼 Os patrocinadores pagaram R$ ${Math.round(bonus / 1000).toLocaleString('pt-BR')} mil em bônus pelo desempenho na temporada.`, tone: 'good' as const }, ...g.news].slice(0, 80) };
}
