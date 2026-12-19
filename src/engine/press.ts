import { divisionTable, userDivision } from './game';
import { makeRng, type Rng } from './rng';
import type { GameState, MatchResult, NewsItem, Player } from './types';

/* =====================================================================
   Imprensa: depois de cada rodada, jornais e rádios fictícios publicam matérias do que realmente aconteceu na sua divisão:
   goleadas, zebras, sequências, quem lidera, zona de rebaixamento, técnicos pressionados e boatos de mercado ligados a jogadores
   e clubes de verdade do jogo. Tudo sai do estado do jogo (nada é inventado fora dele) e é determinístico pela semente.
   ===================================================================== */

export type NewsCat = 'rodada' | 'tabela' | 'mercado' | 'pressao' | 'bastidores';
export const OUTLETS = ['O Jornal da Bola', 'Portal Gol Total', 'Rádio Bola Viva', 'Canal Esporte Já', 'Folha da Torcida'];
export const CAT_LABEL: Record<NewsCat, string> = { rodada: 'RODADA', tabela: 'CLASSIFICAÇÃO', mercado: 'MERCADO', pressao: 'PRESSÃO', bastidores: 'BASTIDORES' };

const MAX_PER_TICK = 4;
const nm = (g: GameState, id: string) => g.clubs[id]?.name ?? id;
const pick = <T,>(a: T[], rng: Rng): T => a[Math.floor(rng() * a.length)];
const mk = (g: GameState, cat: NewsCat, tone: NewsItem['tone'], text: string, rng: Rng): NewsItem => ({ season: g.season, round: g.round, text, tone, cat, src: pick(OUTLETS, rng) });

/** Sequência atual de resultados de um clube na divisão (positivo = vitórias seguidas, negativo = derrotas seguidas). */
function streakOf(results: MatchResult[], clubId: string): number {
  const mine = results.filter((r) => r.homeId === clubId || r.awayId === clubId).sort((a, b) => b.round - a.round);
  let s = 0, dir = 0;
  for (const r of mine) {
    const gf = r.homeId === clubId ? r.homeGoals : r.awayGoals, ga = r.homeId === clubId ? r.awayGoals : r.homeGoals;
    const d = gf > ga ? 1 : gf < ga ? -1 : 0;
    if (d === 0) break;
    if (dir === 0) dir = d;
    if (d !== dir) break;
    s += d;
  }
  return s;
}

/** Matérias da última rodada da sua divisão. */
export function roundStories(g: GameState, rng: Rng): NewsItem[] {
  const div = userDivision(g);
  const res = g.results.filter((r) => r.divisionId === div.id);
  if (!res.length) return [];
  const last = Math.max(...res.map((r) => r.round));
  const games = res.filter((r) => r.round === last);
  const table = divisionTable(g, div.id);
  const out: NewsItem[] = [];
  const rep = (id: string) => g.clubs[id]?.reputation ?? 2;
  // goleada
  const big = [...games].sort((a, b) => Math.abs(b.homeGoals - b.awayGoals) - Math.abs(a.homeGoals - a.awayGoals))[0];
  if (big && Math.abs(big.homeGoals - big.awayGoals) >= 4) {
    const w = big.homeGoals > big.awayGoals ? big.homeId : big.awayId, l = w === big.homeId ? big.awayId : big.homeId;
    out.push(mk(g, 'rodada', 'info', pick([`Goleada! ${nm(g, w)} atropela o ${nm(g, l)} por ${Math.max(big.homeGoals, big.awayGoals)} a ${Math.min(big.homeGoals, big.awayGoals)} e manda recado aos rivais.`, `${nm(g, l)} passa vergonha: ${nm(g, w)} vence por ${Math.max(big.homeGoals, big.awayGoals)} a ${Math.min(big.homeGoals, big.awayGoals)} e a torcida pede mudanças.`], rng), rng));
  }
  // zebra: clube bem menor vence o maior
  const zebra = games.find((r) => { const w = r.homeGoals > r.awayGoals ? r.homeId : r.awayGoals > r.homeGoals ? r.awayId : ''; const l = w === r.homeId ? r.awayId : r.homeId; return w && rep(l) - rep(w) >= 2; });
  if (zebra) {
    const w = zebra.homeGoals > zebra.awayGoals ? zebra.homeId : zebra.awayId, l = w === zebra.homeId ? zebra.awayId : zebra.homeId;
    out.push(mk(g, 'rodada', 'info', `Zebra na rodada: ${nm(g, w)} surpreende o favorito ${nm(g, l)} por ${zebra.homeGoals}×${zebra.awayGoals}.`, rng));
  }
  // sequências e técnicos pressionados
  const ids = table.map((r) => r.clubId);
  for (const id of ids) {
    if (id === g.userClubId) continue;
    const s = streakOf(res, id);
    if (s <= -4) { out.push(mk(g, 'pressao', 'bad', pick([`${nm(g, id)} perde pela ${-s}ª vez seguida e o técnico vive a pior semana no cargo; a diretoria já avalia a troca.`, `Crise no ${nm(g, id)}: ${-s} derrotas seguidas, protesto da torcida e treinador por um fio.`], rng), rng)); break; }
    if (s >= 5) { out.push(mk(g, 'rodada', 'good', `Embalado! ${nm(g, id)} chega à ${s}ª vitória seguida e sonha alto na temporada.`, rng)); break; }
  }
  // tabela: líder e zona de rebaixamento (a cada 3 rodadas, para não repetir)
  if (table.length >= 6 && last % 3 === 0 && last >= 3) {
    const lead = table[0], second = table[1];
    out.push(mk(g, 'tabela', 'info', `${nm(g, lead.clubId)} lidera a ${div.name} com ${lead.points} pontos${second ? `, ${lead.points - second.points === 0 ? 'empatado em pontos com' : `${lead.points - second.points} à frente do`} ${nm(g, second.clubId)}` : ''}.`, rng));
    const z = table.slice(-4);
    out.push(mk(g, 'tabela', 'bad', `Zona de perigo: ${z.map((r) => nm(g, r.clubId)).join(', ')} ocupam as últimas posições da ${div.name}.`, rng));
  }
  return out;
}

/** Boato de mercado: um clube de peso monitora um jogador de destaque de outro clube (só clubes e jogadores que existem no jogo). */
export function rumorStory(g: GameState, rng: Rng): NewsItem | null {
  const stars: { p: Player; clubId: string }[] = [];
  for (const [clubId, t] of Object.entries(g.teams)) { if (clubId === g.userClubId) continue; for (const p of t.players) if (p.strength >= 78 && p.age <= 33) stars.push({ p, clubId }); }
  if (!stars.length) return null;
  const s = pick(stars, rng);
  const need = s.p.strength >= 86 ? 4 : s.p.strength >= 82 ? 3.5 : 2.5;
  const buyers = Object.keys(g.teams).filter((id) => id !== s.clubId && id !== g.userClubId && (g.clubs[id]?.reputation ?? 1) >= need);
  if (!buyers.length) return null;
  const b = pick(buyers, rng);
  const v = s.p.contract && s.p.contract.until - g.season <= 1;
  return mk(g, 'mercado', 'info', pick([
    `Segundo fontes, o ${nm(g, b)} monitora ${s.p.name} (${s.p.strength}), do ${nm(g, s.clubId)}${v ? '; o contrato termina em breve e ele pode sair de graça' : ''}.`,
    `${nm(g, b)} prepara sondagem por ${s.p.name}. O ${nm(g, s.clubId)} diz que não negocia, mas o empresário do jogador já conversou com dirigentes.`,
    `Bastidores: ${s.p.name} é pedida pelo ${nm(g, b)}${v ? ' e o vínculo curto facilita a negociação' : ', mas o preço alto pode travar o negócio'}.`,
  ], rng), rng);
}

/** Matérias sobre o seu clube: sequência de vitórias ou derrotas e a pressão sobre o treinador. */
export function ownStories(g: GameState, rng: Rng): NewsItem[] {
  const res = g.results.filter((r) => r.divisionId === userDivision(g).id);
  const s = streakOf(res, g.userClubId);
  const club = nm(g, g.userClubId), coach = g.coach.name;
  if (s >= 3) return [mk(g, 'pressao', 'good', `${coach} vive ótima fase: ${club} soma ${s} vitórias seguidas e a torcida aprova o trabalho.`, rng)];
  if (s <= -3) return [mk(g, 'pressao', 'bad', `Pressão sobre ${coach}: ${club} perde ${-s} jogos seguidos e a imprensa cobra mudanças.`, rng)];
  return [];
}

/** Depois de cada rodada: publica as matérias novas (as mais recentes ficam no topo). */
export function pressTick(g: GameState, rng: Rng = makeRng(g.seed * 83 + g.season * 19 + g.round * 11 + 5)): GameState {
  if (g.observer) return g;
  const lastSeen = g.pressRound;
  const key = g.season * 1000 + g.round;
  if (lastSeen === key) return g;
  const items = [...ownStories(g, rng), ...roundStories(g, rng)];
  if (rng() < 0.4) { const r = rumorStory(g, rng); if (r) items.push(r); }
  const fresh = items.slice(0, MAX_PER_TICK);
  return { ...g, pressRound: key, news: [...fresh, ...g.news].slice(0, 80) };
}
