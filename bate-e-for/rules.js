// Regras do Bate e For e cálculo do for. Sem nada de 3D aqui: é a "matemática" do jogo.
// Carta = { r: 'A'|'2'..'10'|'J'|'Q'|'K', s: 's'|'h'|'d'|'c' }  (s = espadas, h = copas, d = ouros, c = paus)

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['s', 'h', 'd', 'c'];
export const SYM = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const COPIES = 2;           // dois baralhos: cada carta existe 2 vezes
export const DECK = 52 * COPIES;   // 104 cartas

export const card = (txt) => { const m = /^(10|[2-9AJQK])([shdc])$/.exec(txt); if (!m) throw new Error(`carta inválida: ${txt}`); return { r: m[1], s: m[2] }; };
export const key = (c) => c.r + c.s;
export const label = (c) => c.r + SYM[c.s];
const val = (r) => RANKS.indexOf(r) + 1; // A=1 … K=13 (o Ás também vale 14)

// Sequência: 3+ cartas seguidas do mesmo naipe. O Ás pode ser 1 (A-2-3) ou 14 (Q-K-A).
export function isSequence(cards) {
  if (cards.length < 3 || cards.some((c) => c.s !== cards[0].s)) return false;
  for (const aceHigh of [false, true]) {
    const v = cards.map((c) => (c.r === 'A' && aceHigh ? 14 : val(c.r))).sort((a, b) => a - b);
    if (v.every((x, i) => i === 0 || x === v[i - 1] + 1)) return true;
  }
  return false;
}

// Trinca: 3 cartas do mesmo valor com naipes diferentes.
export function isTrinca(cards) {
  return cards.length === 3 && cards.every((c) => c.r === cards[0].r) && new Set(cards.map((c) => c.s)).size === 3;
}

// Cartas que fazem o for de um jogo pronto: as pontas da sequência, ou o naipe que falta na trinca.
export function forCards(jogo) {
  if (isTrinca(jogo)) {
    const s = SUITS.find((x) => !jogo.some((c) => c.s === x));
    return [{ r: jogo[0].r, s }];
  }
  if (isSequence(jogo)) {
    const s = jogo[0].s;
    const aceHigh = jogo.some((c) => c.r === 'K') && jogo.some((c) => c.r === 'A');
    const v = jogo.map((c) => (c.r === 'A' && aceHigh ? 14 : val(c.r))).sort((a, b) => a - b);
    const out = [];
    const lo = v[0] - 1, hi = v[v.length - 1] + 1;
    if (lo >= 1) out.push({ r: RANKS[lo - 1], s });          // ex.: 4♠ para 5-6-7♠ ; A♠ para 2-3-4♠
    if (hi <= 14) out.push({ r: RANKS[(hi - 1) % 13], s });   // ex.: 8♠ para 5-6-7♠ ; A♠ para J-Q-K♠
    return out;
  }
  return [];
}

// Hipergeométrica: chance de vir pelo menos uma das `good` cartas em `draws` compras, num total de `pool` cartas desconhecidas.
export function chanceAtLeastOne(good, pool, draws) {
  if (good <= 0 || pool <= 0) return 0;
  let none = 1;
  for (let i = 0; i < Math.min(draws, pool); i++) none *= Math.max(0, pool - good - i) / (pool - i);
  return 1 - none;
}

/**
 * Analisa o for dos seus jogos prontos.
 * estado = { meusJogos: [[carta,…],…], minhaMao: [carta,…] (as 9), lixo: [carta,…], mesa: [{ jogador, cartas: [carta,…] }] }
 * Cartas "vistas" = sua mão + lixo + jogos baixados na mesa. O resto (monte + mãos dos outros) é desconhecido.
 */
export function analyzeFor(estado, draws = 1) {
  const seen = new Map(); // chave -> [{ onde }]
  const note = (c, onde) => { const k = key(c); if (!seen.has(k)) seen.set(k, []); seen.get(k).push(onde); };
  estado.minhaMao.forEach((c) => note(c, 'sua mão'));
  estado.lixo.forEach((c) => note(c, 'lixo'));
  (estado.mesa || []).forEach((m) => m.cartas.forEach((c) => note(c, `jogo baixado do ${m.jogador}`)));
  const totalSeen = [...seen.values()].reduce((a, l) => a + l.length, 0);
  const pool = DECK - totalSeen;

  const jogos = estado.meusJogos.filter((j) => isSequence(j) || isTrinca(j)).map((jogo) => {
    const outs = forCards(jogo).map((c) => {
      const where = (seen.get(key(c)) || []);
      const restam = Math.max(0, COPIES - where.length);
      return { carta: c, restam, saiu: where };
    });
    const good = outs.reduce((a, o) => a + o.restam, 0);
    return { jogo, tipo: isTrinca(jogo) ? 'trinca' : 'sequência', outs, good, chance: chanceAtLeastOne(good, pool, draws) };
  });
  const good = jogos.reduce((a, j) => a + j.good, 0);
  return { jogos, pool, good, draws, chance: chanceAtLeastOne(good, pool, draws) };
}

// EXEMPLO até a câmera ler as cartas de verdade (é o exemplo que você deu: 5-6-7♠ e a trinca de 10).
const L = (s) => s.split(' ').map(card);
export const EXEMPLO = {
  meusJogos: [L('5s 6s 7s'), L('10c 10d 10h')],
  minhaMao: L('5s 6s 7s 10c 10d 10h Qh Qd Kd'),
  lixo: L('3c Kh 8s 2c Js 6h 9c 4d Qc 7h 2d 9h Ac 5d'),
  mesa: [{ jogador: 'Jogador 3', cartas: L('10s 10c 10d') }],
};
