// ProbabilityEngine — só matemática exata a partir do que se sabe. Nada de palpite aqui.
// Toda carta que já saiu (lixo, sua mão, cartas comprovadas na mão dos outros) é descontada.
import { TODAS, COPIAS, nome, contar } from './cartas.js';
import { CATALOGO, cartasDoFor, isTrinca, melhoresJogos } from './regras.js';
const IDX = new Map();
const CATALOGO_IDX = [];
TODAS.forEach((k, i) => IDX.set(k, i));
for (const g of CATALOGO) CATALOGO_IDX.push(g.map((k) => IDX.get(k)));
import { mapaConhecidas, restantes, fontes, slotsDesconhecidos } from './inventario.js';

// Chance de vir pelo menos uma das `bons` cartas em `compras` compras, de um total de `total` cartas
// (hipergeométrica; aceita valores fracionários depois de reembaralhar).
export function chanceAoMenosUma(bons, total, compras = 1) {
  if (bons <= 0 || total <= 0 || compras <= 0) return 0;
  let nenhuma = 1;
  for (let i = 0; i < Math.min(compras, total); i++) nenhuma *= Math.max(0, total - bons - i) / (total - i);
  return Math.min(1, Math.max(0, 1 - nenhuma));
}

// Chance da próxima carta do monte ser `k`
export function chanceProximaDoMonte(e, k) {
  const f = fontes(e).monte;
  return f.slots > 0 ? f.copias(k) / f.slots : 0;
}

// Chance de o jogador j já ter pelo menos uma cópia de `k` escondida na mão
export function chanceJogadorTem(e, j, k) {
  if (e.maos[j].conhecidas.some((c) => c.c === k)) return 1;
  const u = slotsDesconhecidos(e, j);
  const f = fontes(e).maos;
  return chanceAoMenosUma(f.copias(k), f.slots, u);
}

/**
 * Quantas cartas faltam para bater (3 jogos), e quais planos chegam lá com menos cartas.
 * mao: cartas (9 ou 10). disponivel(k): quantas cópias de k ainda podem vir.
 * Devolve { falta, planos: [{ jogos, precisa:[cartas] }], uteis: Set de cartas que diminuem o que falta }
 */
export function quantoFalta(mao, disponivel, { maxPlanos = 60 } = {}) {
  // cartas viram números 0..51 para a conta ser rápida (roda várias vezes por jogada no óculos)
  const tem = new Int8Array(52), disp = new Int8Array(52);
  for (const k of mao) tem[IDX.get(k)]++;
  for (let i = 0; i < 52; i++) disp[i] = Math.max(0, Math.min(COPIAS, disponivel(TODAS[i])));
  const jogos = [];
  for (const g of CATALOGO_IDX) {
    if (!g.every((i) => tem[i] > 0 || disp[i] > 0)) continue;
    jogos.push({ g, ov: g.reduce((a, i) => a + (tem[i] > 0 ? 1 : 0), 0) });
  }
  jogos.sort((x, y) => y.ov - x.ov);
  const uso = new Int8Array(52), selo = new Int32Array(52), util = new Uint8Array(52);
  let melhor = Infinity, planos = [], marca = 0;
  const n = jogos.length;
  const nove = new Int32Array(9);
  for (let a = 0; a < n; a++) {
    if (9 - 3 * jogos[a].ov > melhor) break;
    const ga = jogos[a].g;
    for (let b = a; b < n; b++) {
      if (9 - jogos[a].ov - 2 * jogos[b].ov > melhor) break;
      const gb = jogos[b].g;
      for (let c = b; c < n; c++) {
        if (9 - jogos[a].ov - jogos[b].ov - jogos[c].ov > melhor) break;
        const gc = jogos[c].g;
        nove[0] = ga[0]; nove[1] = ga[1]; nove[2] = ga[2]; nove[3] = gb[0]; nove[4] = gb[1]; nove[5] = gb[2]; nove[6] = gc[0]; nove[7] = gc[1]; nove[8] = gc[2];
        for (let x = 0; x < 9; x++) uso[nove[x]]++;
        marca++;
        let falta = 0, ok = true;
        for (let x = 0; x < 9 && ok; x++) {
          const i = nove[x];
          if (selo[i] === marca) continue; selo[i] = marca;
          const q = uso[i];
          if (q > COPIAS) { ok = false; break; }
          const f = q - tem[i];
          if (f > 0) { if (f > disp[i]) ok = false; else falta += f; }
        }
        if (ok && falta <= melhor) {
          if (falta < melhor) { melhor = falta; planos = []; util.fill(0); }
          for (let x = 0; x < 9; x++) { const i = nove[x]; if (uso[i] > tem[i]) util[i] = 1; }
          if (planos.length < maxPlanos) {
            const precisa = [];
            marca++;
            for (let x = 0; x < 9; x++) { const i = nove[x]; if (selo[i] === marca) continue; selo[i] = marca; for (let q = uso[i] - tem[i]; q > 0; q--) precisa.push(TODAS[i]); }
            planos.push({ jogos: [ga, gb, gc].map((g) => g.map((i) => TODAS[i])), precisa });
          }
        }
        for (let x = 0; x < 9; x++) uso[nove[x]]--;
      }
    }
  }
  const uteis = new Set();
  for (let i = 0; i < 52; i++) if (util[i]) uteis.add(TODAS[i]);
  return { falta: melhor === Infinity ? null : melhor, planos, uteis };
}

const minhasCartas = (e) => e.maos[e.eu].conhecidas.map((c) => c.c);
export const maoConhecida = (e) => slotsDesconhecidos(e, e.eu) === 0;

function ondeSaiu(e, mapa, k) {
  return (mapa.get(k) || []).map((o) => (o.lugar === 'lixo' ? 'no lixo' : o.jogador === e.eu ? 'na sua mão' : `com ${e.jogadores[o.jogador]}${o.origem === 'lixo' ? ' (pegou do lixo)' : o.origem === 'batida' ? ' (bateu com ela)' : ''}`));
}

// Análise completa da sua mão: quanto falta, cartas que ajudam, chance de comprar uma delas.
export function analisarMinhaMao(e, compras = 1) {
  if (!maoConhecida(e)) return { conhecida: false };
  const mao = minhasCartas(e);
  const fm = fontes(e).monte;
  const r = quantoFalta(mao, (k) => restantes(e, k));
  const mapa = mapaConhecidas(e);
  const uteis = [...r.uteis].map((k) => ({ carta: k, restam: restantes(e, k), noMonte: fm.copias(k), chance: chanceProximaDoMonte(e, k), saiu: ondeSaiu(e, mapa, k) }))
    .sort((a, b) => b.chance - a.chance);
  const bons = uteis.reduce((a, u) => a + fm.copias(u.carta), 0);
  // valor de cada carta da mão = em quantos dos melhores planos ela é usada
  const valor = mao.map((k) => {
    const usado = r.planos.filter((p) => p.jogos.flat().includes(k)).length;
    return { carta: k, valor: r.planos.length ? usado / r.planos.length : 0 };
  });
  // combinações quase prontas (2 cartas) cujas cartas que faltam já se esgotaram = bloqueadas
  const cm = contar(mao), bloqueadas = [], vivas = [];
  for (const g of CATALOGO) {
    const tem = g.filter((k) => cm.has(k));
    if (tem.length !== 2) continue;
    const falta = g.find((k) => !cm.has(k));
    (restantes(e, falta) === 0 ? bloqueadas : vivas).push({ jogo: g, tem, falta, restam: restantes(e, falta) });
  }
  return {
    conhecida: true, mao, falta: r.falta, planos: r.planos.slice(0, 8), uteis, valor,
    chanceMelhorar: chanceAoMenosUma(bons, fm.slots, 1),
    chanceMelhorarN: chanceAoMenosUma(bons, fm.slots, compras), compras,
    jogosProntos: melhoresJogos(mao), bloqueadas, vivas,
  };
}

// For: as cartas que completam seus jogos prontos, quantas ainda podem vir e onde as outras foram parar.
export function analisarFor(e, compras = 1, j = e.eu) {
  const mao = e.maos[j].conhecidas.map((c) => c.c);
  const jogos = e.batedor === j ? e.jogosBatida : melhoresJogos(mao);
  const fm = fontes(e).monte;
  const mapa = mapaConhecidas(e);
  if (e.forFeito) return { jogos: [], saiu: e.forFeito, chance: 0, bons: 0, total: fm.slots, compras };
  const lista = jogos.map((jogo) => {
    const outs = cartasDoFor(jogo).map((k) => ({ carta: k, restam: restantes(e, k), noMonte: fm.copias(k), saiu: ondeSaiu(e, mapa, k) }));
    const bons = outs.reduce((a, o) => a + o.noMonte, 0);
    return { jogo, tipo: isTrinca(jogo) ? 'trinca' : 'sequência', outs, bons, chance: chanceAoMenosUma(bons, fm.slots, compras) };
  });
  // a mesma carta pode ser for de dois jogos: conta uma vez só
  const unicos = new Map();
  lista.forEach((g) => g.outs.forEach((o) => unicos.set(o.carta, o.noMonte)));
  const bons = [...unicos.values()].reduce((a, b) => a + b, 0);
  return { jogos: lista, bons, total: fm.slots, compras, chance: chanceAoMenosUma(bons, fm.slots, compras) };
}

// Cartas raras (1 cópia sobrando) e esgotadas (nenhuma)
export function raridade(e) {
  const esgotadas = [], raras = [];
  for (const k of TODAS) { const r = restantes(e, k); if (r === 0) esgotadas.push(k); else if (r === 1) raras.push(k); }
  return { esgotadas, raras };
}

export const pct = (x) => `${(100 * x).toFixed(x < 0.1 ? 1 : 0).replace('.', ',')}%`;
export { nome };
