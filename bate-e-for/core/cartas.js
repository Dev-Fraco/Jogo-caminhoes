// Cartas do Bate e For. Uma carta é uma chave de texto: valor + naipe, ex.: '10h', 'As', 'Qd'.
// Naipes: s = espadas ♠, h = copas ♥, d = ouros ♦, c = paus ♣.
// Este arquivo não depende de nada (nem de tela, nem de câmera).

export const VALORES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const NAIPES = ['s', 'h', 'd', 'c'];
export const SIMBOLO = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const NOME_NAIPE = { s: 'espadas', h: 'copas', d: 'ouros', c: 'paus' };
export const COPIAS = 2;            // dois baralhos: cada carta existe 2 vezes
export const BARALHO = 52 * COPIAS; // 104 cartas, sem coringa

export const TODAS = Object.freeze(VALORES.flatMap((v) => NAIPES.map((n) => v + n)));

const RE = /^(10|[2-9AJQK])([shdc])$/;
export const valida = (k) => typeof k === 'string' && RE.test(k);
export function normaliza(k) {
  // aceita 'AH', '10H', 'ah', {r,s}
  if (k && typeof k === 'object') k = k.r + k.s;
  const t = String(k).trim();
  const m = /^(10|[2-9AJQKajqk])([shdcSHDC])$/.exec(t);
  if (!m) throw new Error(`carta inválida: ${k}`);
  return m[1].toUpperCase() + m[2].toLowerCase();
}
export const valor = (k) => k.slice(0, -1);
export const naipe = (k) => k.slice(-1);
export const numero = (k) => VALORES.indexOf(valor(k)) + 1; // A=1 … K=13 (o Ás também vale 14 na sequência)
export const nome = (k) => valor(k) + SIMBOLO[naipe(k)];
export const deObjeto = (c) => c.r + c.s;
export const paraObjeto = (k) => ({ r: valor(k), s: naipe(k) });

// Multiconjunto (contagem de cada carta)
export function contar(lista) {
  const m = new Map();
  for (const k of lista) m.set(k, (m.get(k) || 0) + 1);
  return m;
}
// a ⊆ b como multiconjunto?
export function contido(a, b) {
  const cb = contar(b);
  for (const [k, n] of contar(a)) if ((cb.get(k) || 0) < n) return false;
  return true;
}
// b − a (remove uma cópia de cada carta de a)
export function subtrair(b, a) {
  const r = b.slice();
  for (const k of a) { const i = r.indexOf(k); if (i >= 0) r.splice(i, 1); }
  return r;
}
export const mesmasCartas = (a, b) => a.length === b.length && contido(a, b);
