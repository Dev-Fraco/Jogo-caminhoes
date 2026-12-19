import { inflate } from './economy';
import { makeRng, type Rng } from './rng';
import type { GameState, Player } from './types';

/* =====================================================================
   Vestiário: acontecimentos com gente de verdade do seu elenco que pedem uma decisão.
   Aparecem como aviso na tela principal (não ficam escondidos no celular). Cada escolha mexe em
   ânimo do elenco, diretoria, torcida e/ou dinheiro do clube. Ignorar custa caro.
   ===================================================================== */

export interface DramaOption { id: string; label: string; hint: string }
export interface DramaEvent {
  id: string; kind: DramaKind; emoji: string; title: string; body: string; options: DramaOption[];
  /** contador de jogos em que surgiu e até quando vale (depois disso vira “ignorado”) */
  abs: number; expires: number;
  /** valor em R$ envolvido (aumento, multa, festa) */
  amount?: number;
}
export interface DramaState { open?: DramaEvent; /** jogos do seu clube já disputados (contador) e quando surgiu o último evento */ n?: number; lastAbs: number; seq: number; log: { title: string; result: string; season: number; round: number }[]; answered: number }
export type DramaKind = 'raise' | 'fight' | 'bench' | 'party' | 'rumor' | 'protest' | 'rookie' | 'captain';

export const dramaOf = (g: GameState): DramaState => g.drama ?? { lastAbs: -99, seq: 1, log: [], answered: 0 };
export const openDrama = (g: GameState): DramaEvent | undefined => dramaOf(g).open;
const MIN_GAP = 4; // jogos entre um evento e outro
const brl = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`;
const clamp = (v: number) => Math.max(0, Math.min(100, v));
const bump = (g: GameState, d: { team?: number; board?: number; fans?: number }): GameState => ({ ...g, morale: { team: clamp(g.morale.team + (d.team ?? 0)), board: clamp(g.morale.board + (d.board ?? 0)), fans: clamp(g.morale.fans + (d.fans ?? 0)) } });
const pay = (g: GameState, v: number): GameState => ({ ...g, budgets: { ...g.budgets, [g.userClubId]: (g.budgets[g.userClubId] ?? 0) - v } });
const first = (n: string) => n.split(' ')[0];
const squad = (g: GameState): Player[] => g.teams[g.userClubId]?.players ?? [];
const starters = (g: GameState): Player[] => { const ids = new Set(g.teams[g.userClubId]?.lineup ?? []); const s = squad(g); const l = s.filter((p) => ids.has(p.id)); return l.length >= 6 ? l : [...s].sort((a, b) => b.strength - a.strength).slice(0, 11); };
const pick = <T,>(a: T[], rng: Rng): T => a[Math.floor(rng() * a.length)];
const last = (g: GameState) => g.social?.lastMatch;

interface Spec { kind: DramaKind; weight: (g: GameState) => number; make: (g: GameState, rng: Rng) => Omit<DramaEvent, 'id' | 'abs' | 'expires' | 'kind'> | null; apply: (g: GameState, ev: DramaEvent, opt: string, rng: Rng) => { state: GameState; result: string }; ignore: (g: GameState, ev: DramaEvent) => { state: GameState; result: string } }

const SPECS: Spec[] = [
  { kind: 'raise',
    weight: () => 3,
    make: (g, rng) => {
      const p = pick([...starters(g)].sort((a, b) => b.strength - a.strength).slice(0, 5), rng); if (!p) return null;
      const amount = Math.round(inflate(g, 60_000 + p.strength * 3_000) * (0.8 + 0.4 * rng()) / 1_000) * 1_000;
      return { emoji: '💰', title: `${p.name} quer aumento`, body: `${p.name} (${p.pos}, ${p.strength}) bateu na sua porta: “Estou jogando muito, quero ser valorizado.” Ele pede um bônus de ${brl(amount)} para ficar tranquilo.`, amount, options: [{ id: 'pay', label: `Pagar ${brl(amount)}`, hint: 'Elenco feliz; sai do caixa do clube' }, { id: 'half', label: 'Oferecer metade', hint: 'Pode aceitar ou ficar chateado' }, { id: 'no', label: 'Negar', hint: 'Diretoria aprova; o elenco estranha' }] };
    },
    apply: (g, ev, o, rng) => {
      if (o === 'pay') return { state: bump(pay(g, ev.amount!), { team: 4, board: -1 }), result: 'Pago. O elenco viu que você valoriza quem rende.' };
      if (o === 'half') return rng() < 0.6 ? { state: bump(pay(g, ev.amount! / 2), { team: 2 }), result: 'Ele aceitou a metade e ficou satisfeito.' } : { state: bump(pay(g, ev.amount! / 2), { team: -2 }), result: 'Ele aceitou, mas saiu de cara fechada.' };
      return { state: bump(g, { board: 2, team: -3 }), result: 'Você negou. A diretoria gostou; o vestiário comentou.' };
    },
    ignore: (g) => ({ state: bump(g, { team: -3 }), result: 'O pedido ficou sem resposta e o jogador ficou irritado.' }) },
  { kind: 'fight',
    weight: (g) => (g.morale.team < 55 ? 4 : 1.5),
    make: (g, rng) => {
      const s = starters(g); if (s.length < 2) return null;
      const a = pick(s, rng); const b = pick(s.filter((x) => x.id !== a.id), rng);
      return { emoji: '🥊', title: `Briga no vestiário: ${first(a.name)} x ${first(b.name)}`, body: `${a.name} e ${b.name} discutiram feio depois do treino e quase saíram no tapa. O grupo está olhando para você.`, options: [{ id: 'fine', label: 'Multar os dois', hint: 'Diretoria aprova; o elenco fica tenso' }, { id: 'talk', label: 'Reunir o grupo', hint: 'Une o elenco, mas é desgastante' }, { id: 'ignore', label: 'Deixar quieto', hint: 'Pode virar problema' }] };
    },
    apply: (g, _e, o, rng) => o === 'fine' ? { state: bump(g, { board: 3, team: -2 }), result: 'Os dois foram multados. Clima pesado, mas a ordem foi mantida.' } : o === 'talk' ? { state: bump(g, { team: 4, fans: 1 }), result: 'A conversa limpou o ambiente: o grupo saiu mais unido.' } : (rng() < 0.5 ? { state: bump(g, { team: -4 }), result: 'A briga voltou a acontecer no treino seguinte.' } : { state: g, result: 'A poeira baixou sozinha.' }),
    ignore: (g) => ({ state: bump(g, { team: -4, board: -1 }), result: 'Ninguém interveio e a briga ficou na boca do vestiário.' }) },
  { kind: 'bench',
    weight: (g) => (squad(g).length > 14 ? 2.5 : 0),
    make: (g, rng) => {
      const ids = new Set(g.teams[g.userClubId]?.lineup ?? []); const bench = squad(g).filter((p) => !ids.has(p.id)).sort((a, b) => b.strength - a.strength).slice(0, 4);
      const p = pick(bench, rng); if (!p) return null;
      return { emoji: '🪑', title: `${p.name} reclama do banco`, body: `${p.name} (${p.strength}) está de fora e diz que merece uma chance. “Se for para ficar de reserva, prefiro sair.”`, options: [{ id: 'promise', label: 'Prometer minutos', hint: 'Ele acalma; o titular pode sentir' }, { id: 'earn', label: 'Mandar treinar mais', hint: 'Diretoria gosta; ele fica com raiva' }, { id: 'sell', label: 'Dizer que pode sair', hint: 'Mostra autoridade' }] };
    },
    apply: (g, _e, o) => o === 'promise' ? { state: bump(g, { team: 2 }), result: 'Ele ficou motivado. Agora é cumprir e dar uns minutos a ele.' } : o === 'earn' ? { state: bump(g, { board: 2, team: -1 }), result: 'Ele engoliu seco e voltou ao treino.' } : { state: bump(g, { board: 1, team: -2 }), result: 'O recado foi dado. O elenco percebeu quem manda.' },
    ignore: (g) => ({ state: bump(g, { team: -2 }), result: 'O reserva reclamou para todo mundo.' }) },
  { kind: 'party',
    weight: (g) => (last(g)?.result === 'win' ? 3.5 : 0),
    make: (g) => { const amount = Math.round(inflate(g, 30_000) / 1_000) * 1_000; return { emoji: '🎉', title: 'Os jogadores querem comemorar', body: `Depois da vitória, o elenco quer fazer um jantar de comemoração (${brl(amount)} por conta do clube). Dar folga também ajuda a descansar.`, amount, options: [{ id: 'yes', label: 'Liberar a festa', hint: 'Elenco e torcida adoram; gasta caixa' }, { id: 'dinner', label: 'Só um churrasco', hint: 'Meio-termo' }, { id: 'no', label: 'Foco no próximo jogo', hint: 'Diretoria aprova; elenco murcha' }] }; },
    apply: (g, ev, o) => o === 'yes' ? { state: bump(pay(g, ev.amount!), { team: 5, fans: 1, board: -1 }), result: 'Festa boa. O grupo voltou com a moral lá em cima.' } : o === 'dinner' ? { state: bump(pay(g, ev.amount! / 3), { team: 2 }), result: 'Churrasco simples e todo mundo feliz.' } : { state: bump(g, { board: 2, team: -2 }), result: 'Sem festa: foco total na próxima rodada.' },
    ignore: (g) => ({ state: bump(g, { team: -1 }), result: 'A festa não saiu e o clima esfriou.' }) },
  { kind: 'rumor',
    weight: (g) => (g.clubs[g.userClubId].reputation > 0.35 ? 2 : 1),
    make: (g, rng) => {
      const p = pick([...starters(g)].sort((a, b) => b.strength - a.strength).slice(0, 3), rng); if (!p) return null;
      return { emoji: '🗞️', title: `${p.name} nos jornais`, body: `A imprensa diz que um clube gigante quer ${p.name}. A torcida está nervosa e o jogador não desmentiu.`, options: [{ id: 'stay', label: 'Garantir que fica', hint: 'Torcida e elenco gostam' }, { id: 'open', label: 'Dizer que ouve propostas', hint: 'Diretoria gosta; torcida chia' }, { id: 'silence', label: 'Não comentar', hint: 'Sem efeito' }] };
    },
    apply: (g, _e, o) => o === 'stay' ? { state: bump(g, { fans: 3, team: 2, board: -1 }), result: 'Você bateu o pé: ele fica. A torcida respirou.' } : o === 'open' ? { state: bump(g, { board: 3, fans: -3 }), result: 'A diretoria curtiu a abertura; a torcida nem tanto.' } : { state: g, result: 'O assunto morreu sozinho.' },
    ignore: (g) => ({ state: bump(g, { fans: -2 }), result: 'Sem resposta, o boato cresceu.' }) },
  { kind: 'protest',
    weight: (g) => { const l = last(g); return l?.result === 'loss' && g.morale.fans < 55 ? 4 : 0; },
    make: () => ({ emoji: '📢', title: 'Torcida protesta no CT', body: 'Depois dos resultados ruins, um grupo de torcedores cobrou o elenco na porta do centro de treinamento. Eles querem uma palavra sua.', options: [{ id: 'talk', label: 'Ir conversar com eles', hint: 'Acalma a torcida; expõe você' }, { id: 'promise', label: 'Prometer reação', hint: 'Torcida e elenco confiam; a pressão aumenta' }, { id: 'police', label: 'Chamar a segurança', hint: 'Diretoria aprova; torcida revolta' }] }),
    apply: (g, _e, o) => o === 'talk' ? { state: bump(g, { fans: 5, board: 1 }), result: 'Você deu a cara. A torcida respeitou.' } : o === 'promise' ? { state: bump(g, { fans: 3, team: 1, board: -1 }), result: 'Agora o time tem que responder em campo.' } : { state: bump(g, { board: 2, fans: -5 }), result: 'A segurança dispersou o grupo, mas a torcida ficou furiosa.' },
    ignore: (g) => ({ state: bump(g, { fans: -4 }), result: 'O protesto saiu na TV e a pressão aumentou.' }) },
  { kind: 'rookie',
    weight: (g) => (squad(g).some((p) => p.age <= 21) ? 2 : 0),
    make: (g, rng) => {
      const p = pick(squad(g).filter((x) => x.age <= 21), rng); if (!p) return null;
      return { emoji: '🌱', title: `${p.name} brilha no treino`, body: `O garoto ${p.name} (${p.age} anos, ${p.strength}) está impressionando todo mundo. O preparador pede mais espaço para ele.`, options: [{ id: 'mentor', label: 'Colocar um veterano de tutor', hint: 'Elenco gosta; ele evolui' }, { id: 'spot', label: 'Dar uma chance no jogo', hint: 'Torcida adora garotos da casa' }, { id: 'calm', label: 'Segurar a empolgação', hint: 'Evita pressão' }] };
    },
    apply: (g, _e, o) => o === 'mentor' ? { state: bump(g, { team: 3 }), result: 'O veterano abraçou a missão: bom para o garoto e para o grupo.' } : o === 'spot' ? { state: bump(g, { fans: 3, team: 1 }), result: 'A torcida quer ver o garoto jogar. Considere escalá-lo!' } : { state: g, result: 'Você manteve o garoto no ritmo normal.' },
    ignore: (g) => ({ state: bump(g, { team: -1 }), result: 'O garoto ficou sem atenção.' }) },
  { kind: 'captain',
    weight: (g) => (squad(g).length >= 11 ? 1.5 : 0),
    make: (g, rng) => {
      const p = pick([...squad(g)].sort((a, b) => b.age - a.age).slice(0, 5).filter((x) => x.age >= 28), rng); if (!p) return null;
      return { emoji: '🎖️', title: `${p.name} quer a faixa`, body: `${p.name} (${p.age} anos) pede para ser o capitão do time. Os outros veteranos ouviram e ficaram de olho na sua resposta.`, options: [{ id: 'yes', label: 'Dar a faixa', hint: 'Ele cresce; o grupo respeita' }, { id: 'vote', label: 'Deixar o grupo votar', hint: 'Elenco gosta da democracia' }, { id: 'no', label: 'Você decide depois', hint: 'Sem efeito' }] };
    },
    apply: (g, _e, o) => o === 'yes' ? { state: bump(g, { team: 3, board: 1 }), result: 'Capitão definido. Ele vai liderar o grupo.' } : o === 'vote' ? { state: bump(g, { team: 4 }), result: 'O elenco gostou de ter voz na escolha.' } : { state: g, result: 'A decisão ficou para depois.' },
    ignore: (g) => ({ state: bump(g, { team: -1 }), result: 'A falta de definição gerou ciúme entre os veteranos.' }) },
];

/** Chamado depois de cada rodada: pode abrir um novo acontecimento e fecha o vencido. */
export function dramaTick(g: GameState, rng: Rng = makeRng(g.seed * 53 + g.season * 29 + g.round * 7 + 11)): GameState {
  if (g.unemployed || g.observer) return g;
  let d = dramaOf(g);
  const now = (d.n ?? 0) + 1;
  d = { ...d, n: now };
  let s = g;
  if (d.open && now > d.open.expires) { // ignorou
    const spec = SPECS.find((x) => x.kind === d.open!.kind)!;
    const r = spec.ignore(s, d.open);
    s = r.state; d = { ...d, log: [{ title: d.open.title, result: r.result, season: g.season, round: g.round }, ...d.log].slice(0, 20), open: undefined };
  }
  if (!d.open && now >= 3 && now - d.lastAbs >= MIN_GAP && rng() < 0.45) {
    const weights = SPECS.map((x) => ({ x, w: x.weight(s) })).filter((e) => e.w > 0);
    const total = weights.reduce((a, e) => a + e.w, 0);
    let t = rng() * total;
    for (const e of weights) {
      t -= e.w;
      if (t > 0) continue;
      const made = e.x.make(s, rng);
      if (made) { d = { ...d, open: { ...made, id: `D${d.seq}`, kind: e.x.kind, abs: now, expires: now + 3 }, lastAbs: now, seq: d.seq + 1 }; }
      break;
    }
  }
  return { ...s, drama: d };
}

/** Responde o acontecimento aberto. */
export function answerDrama(g: GameState, optionId: string): GameState {
  const d = dramaOf(g);
  const ev = d.open;
  if (!ev || !ev.options.some((o) => o.id === optionId)) return g;
  const spec = SPECS.find((x) => x.kind === ev.kind)!;
  const rng = makeRng(g.seed * 61 + g.season * 31 + g.round * 13 + d.seq);
  const r = spec.apply(g, ev, optionId, rng);
  return { ...r.state, drama: { ...d, open: undefined, answered: d.answered + 1, log: [{ title: ev.title, result: r.result, season: g.season, round: g.round }, ...d.log].slice(0, 20) } };
}

export const DRAMA_KINDS = SPECS.map((x) => x.kind);
