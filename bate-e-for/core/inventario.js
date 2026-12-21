// CardInventory — onde está cada uma das 104 cartas, até onde se sabe.
// Lugares conhecidos: o lixo e as mãos (cartas que comprovadamente estão com alguém).
// O resto é "desconhecido": está no monte ou escondido na mão de alguém.
// Regra de ouro: nenhuma carta pode ter mais de 2 cópias conhecidas, e uma carta já usada
// (no lixo ou numa mão) nunca conta como disponível.
import { COPIAS, BARALHO, TODAS, nome } from './cartas.js';

export function contarConhecidas(e, k) {
  let n = 0;
  for (const c of e.lixo) if (c === k) n++;
  for (const m of e.maos) for (const c of m.conhecidas) if (c.c === k) n++;
  return n;
}

// Mapa carta -> lista de lugares onde ela foi vista
export function mapaConhecidas(e) {
  const m = new Map();
  const nota = (k, onde) => { if (!m.has(k)) m.set(k, []); m.get(k).push(onde); };
  e.lixo.forEach((k) => nota(k, { lugar: 'lixo' }));
  e.maos.forEach((mao, j) => mao.conhecidas.forEach((c) => nota(c.c, { lugar: 'mao', jogador: j, origem: c.origem })));
  return m;
}

export const restantes = (e, k) => Math.max(0, COPIAS - contarConhecidas(e, k));
export const slotsDesconhecidos = (e, j) => e.maos[j].n - e.maos[j].conhecidas.length;

// Total de cartas cuja identidade não se sabe (monte + cartas escondidas nas mãos)
export function totalDesconhecidas(e) {
  return e.monte + e.maos.reduce((a, _m, j) => a + slotsDesconhecidos(e, j), 0);
}

// Pode mais `extra` cópia(s) dessa carta ficar conhecida?
export const cabe = (e, k, extra = 1) => contarConhecidas(e, k) + extra <= COPIAS;

// De onde vem a próxima carta do monte, e o que pode estar escondido nas mãos.
// Antes de reembaralhar o lixo, monte e mãos escondidas são uma mistura só (qualquer carta desconhecida
// pode estar em qualquer lugar). Depois de reembaralhar, sabemos quais cartas foram para o monte
// (e.monteComp guarda a contagem esperada de cada uma).
export function fontes(e) {
  const U = totalDesconhecidas(e);
  if (!e.monteComp) {
    const copias = (k) => restantes(e, k);
    return { monte: { copias, slots: U }, maos: { copias, slots: U }, misturado: true };
  }
  const M = (k) => Math.min(restantes(e, k), e.monteComp[k] || 0);
  return {
    monte: { copias: M, slots: e.monte },
    maos: { copias: (k) => Math.max(0, restantes(e, k) - M(k)), slots: U - e.monte },
    misturado: false,
  };
}

// Mantém a composição esperada do monte depois de um reembaralhamento (aproximação por valor esperado).
export function retirarDoMonte(e, k) {
  if (!e.monteComp) return;
  const total = Object.values(e.monteComp).reduce((a, b) => a + b, 0);
  if (total <= 0) return;
  if (k) {
    e.monteComp[k] = Math.max(0, (e.monteComp[k] || 0) - 1);
    const novo = Object.values(e.monteComp).reduce((a, b) => a + b, 0);
    const alvo = Math.max(0, e.monte); // o monte já foi descontado
    if (novo > 0) for (const x in e.monteComp) e.monteComp[x] *= alvo / novo;
  } else {
    const f = Math.max(0, total - 1) / total;
    for (const x in e.monteComp) e.monteComp[x] *= f;
  }
}

// Confere todas as regras de contagem. Devolve a lista de problemas (vazia = tudo certo).
export function verificar(e) {
  const p = [];
  for (const k of TODAS) {
    const n = contarConhecidas(e, k);
    if (n > COPIAS) p.push(`${nome(k)} aparece ${n} vezes (só existem ${COPIAS})`);
  }
  e.maos.forEach((m, j) => {
    if (m.conhecidas.length > m.n) p.push(`${e.jogadores[j]} tem mais cartas conhecidas (${m.conhecidas.length}) do que cartas na mão (${m.n})`);
    if (m.n < 0) p.push(`${e.jogadores[j]} com número de cartas negativo`);
  });
  if (e.monte < 0) p.push('monte negativo');
  const soma = e.monte + e.lixo.length + e.maos.reduce((a, m) => a + m.n, 0);
  if (soma !== BARALHO) p.push(`as contas não fecham: monte + lixo + mãos = ${soma}, deveria ser ${BARALHO}`);
  const soma2 = TODAS.reduce((a, k) => a + restantes(e, k), 0);
  if (soma2 !== totalDesconhecidas(e)) p.push(`cartas desconhecidas não batem (${soma2} ≠ ${totalDesconhecidas(e)})`);
  return p;
}
