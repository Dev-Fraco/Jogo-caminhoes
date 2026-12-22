/**
 * Distância pelo tipo espectral: magnitude absoluta típica do tipo e da classe de luminosidade (valores arredondados das
 * tabelas-padrão de Schmidt-Kaler 1982 / Allen) comparada com a magnitude aparente. Erro típico de 30 a 50%. Sem extinção interestelar.
 */
const X = { O: 0, B: 10, A: 20, F: 30, G: 40, K: 50, M: 60 };
const V = [[5, -5.7], [9, -4.5], [10, -4.0], [12, -2.45], [15, -1.2], [18, -0.25], [20, 0.65], [22, 1.3], [25, 1.95], [30, 2.7], [35, 3.5], [40, 4.4], [42, 4.8], [45, 5.1], [50, 5.9], [55, 7.35], [60, 8.8], [65, 12.3]];
const III = [[5, -6], [10, -5.1], [12, -3.9], [15, -2.2], [18, -1.2], [20, 0], [25, 0.7], [30, 1.5], [35, 1.6], [40, 1], [45, 0.9], [50, 0.7], [52, 0.5], [55, -0.2], [60, -0.4], [65, -0.3]];
const II = [[5, -6.2], [10, -5.4], [20, -3], [30, -2.5], [60, -2.5]], IB = [[5, -6.3], [10, -6.1], [20, -5.2], [30, -5.1], [40, -4.6], [60, -4.6]], IA = [[5, -6.8], [20, -7.1], [30, -8], [60, -7]];
const at = (table, x) => { const i = table.findIndex(([k]) => k >= x); if (i < 0) return table.at(-1)[1]; if (i === 0) return table[0][1]; const [[a, p], [b, q]] = [table[i - 1], table[i]]; return p + ((q - p) * (x - a)) / (b - a); };

/** @returns {number} distância em parsecs */
export function spectralDistance(type, v, bv) {
  const m = /([OBAFGKM])(\d(?:\.\d)?)?/.exec(type), rest = m ? type.slice(m.index + m[0].length) : '';
  // Sem tipo utilizável, a cor dá uma ideia da classe.
  const x = m ? X[m[1]] + Number(m[2] ?? 5) : bv === null ? 40 : 20 + 26 * Math.min(1.6, Math.max(-0.3, bv));
  let M;
  if (/(^|[^I])Iab/.test(rest)) M = (at(IA, x) + at(IB, x)) / 2; else if (/(^|[^I])Ia/.test(rest)) M = at(IA, x); else if (/(^|[^I])Ib/.test(rest)) M = at(IB, x);
  else if (/IV/.test(rest)) M = (at(V, x) + at(III, x)) / 2; else if (/III/.test(rest)) M = at(III, x); else if (/II/.test(rest)) M = at(II, x);
  else if (/V/.test(rest)) M = at(V, x); else M = x < 40 ? at(V, x) : at(III, x);   // sem classe: quentes na sequência principal, frias gigantes
  return 10 ** ((v - M + 5) / 5);
}
