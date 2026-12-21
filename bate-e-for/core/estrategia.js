// StrategyEngine — recomendações com o motivo matemático de cada uma.
// Usa a matemática exata (probabilidade.js) e, só como desempate, os sinais dos adversários.
import { nome, subtrair } from './cartas.js';
import { cartasDoFor, isJogo, separarEmJogos } from './regras.js';
import { restantes, fontes } from './inventario.js';
import { quantoFalta, analisarMinhaMao, chanceAoMenosUma, maoConhecida, pct } from './probabilidade.js';
import { riscoAlimentar } from './adversarios.js';

const mao = (e) => e.maos[e.eu].conhecidas.map((c) => c.c);
const disp = (e) => (k) => restantes(e, k);
const somaMonte = (e, cartas) => { const f = fontes(e).monte; return [...new Set(cartas)].reduce((a, k) => a + f.copias(k), 0); };

// Ordena as cartas da mão (10 cartas, depois de comprar) da melhor para a pior de descartar.
export function rankingDescarte(e, analises = null) {
  const m = mao(e), f = fontes(e).monte;
  const vistos = new Set();
  const lista = [];
  for (const k of m) {
    if (vistos.has(k)) continue; vistos.add(k);
    const resto = subtrair(m, [k]);
    const r = quantoFalta(resto, disp(e));
    const bons = somaMonte(e, [...r.uteis]);
    const risco = riscoAlimentar(e, k, analises);
    lista.push({ carta: k, falta: r.falta, uteis: [...r.uteis], bons, chance: chanceAoMenosUma(bons, f.slots, 1), risco });
  }
  lista.sort((a, b) => (a.falta ?? 99) - (b.falta ?? 99) || b.bons - a.bons || a.risco.pontos - b.risco.pontos);
  lista.forEach((x, i) => {
    const r = [];
    r.push(x.falta === 0 ? 'sem ela você fica com 3 jogos' : `sem ela faltam ${x.falta} carta(s) para bater`);
    r.push(`${x.bons.toFixed(x.bons % 1 ? 1 : 0)} carta(s) útil(eis) ainda podem vir do monte (${pct(x.chance)} na próxima)`);
    if (x.risco.nivel === 'alto' || x.risco.nivel === 'médio') r.push(`risco ${x.risco.nivel} de ajudar: ${x.risco.motivo}`);
    x.razoes = r; x.posicao = i + 1;
  });
  return lista;
}

export function recomendar(e, analises = null) {
  const eu = e.eu;
  if (e.fase === 'fim') return { acao: 'fim', titulo: 'Partida encerrada', razoes: [] };
  if (!maoConhecida(e)) return { acao: 'ler_mao', titulo: 'Mostre sua mão para a câmera', razoes: [`faltam ${e.maos[eu].n - e.maos[eu].conhecidas.length} carta(s) da sua mão para eu calcular`], confianca: '—' };
  const minha = analisarMinhaMao(e, 1);
  const ehMinhaVez = e.vez === eu;
  const f = fontes(e).monte;

  // --- já bati: só posso ir atrás do for, comprando do monte ---
  if (e.batedor === eu) {
    const outs = [...new Set(e.jogosBatida.flatMap(cartasDoFor))];
    const bons = somaMonte(e, outs);
    if (ehMinhaVez && e.fase === 'comprar') return { acao: 'comprar_monte', titulo: 'Compre do monte (atrás do for)', razoes: [`você já bateu: só pode comprar do monte`, `${bons} carta(s) de for ainda podem vir: ${pct(chanceAoMenosUma(bons, f.slots, 1))} nesta compra`], confianca: 'matemática' };
    if (ehMinhaVez && e.fase === 'descartar') {
      const c = e.ultimaCompra?.carta;
      const g = c && !e.forFeito && e.jogosBatida.find((jg) => cartasDoFor(jg).includes(c));
      if (g) return { acao: 'declarar_for', titulo: `For! ${nome(c)} no jogo ${g.map(nome).join(' ')}`, carta: c, jogo: g, razoes: ['carta do monte que completa um jogo seu'], confianca: 'regra' };
      return { acao: 'descartar', carta: c, titulo: c ? `Descarte ${nome(c)}` : 'Descarte a carta que comprou', razoes: ['quem bateu devolve a carta comprada quando não é for'], confianca: 'regra' };
    }
    return { acao: 'aguardar', titulo: 'Aguarde sua vez', razoes: [`na sua vez: ${pct(chanceAoMenosUma(bons, f.slots, 1))} de vir o for`], confianca: 'matemática' };
  }

  if (!ehMinhaVez) {
    return { acao: 'aguardar', titulo: `Vez de ${e.jogadores[e.vez]}`, razoes: [minha.falta === 0 ? 'você já tem 3 jogos' : `faltam ${minha.falta} carta(s) para você bater`, minha.uteis.length ? `cartas que te servem: ${minha.uteis.slice(0, 6).map((u) => nome(u.carta)).join(' ')}` : 'nenhuma carta útil sobrando'], confianca: 'matemática' };
  }

  if (e.fase === 'comprar') {
    const topo = e.lixo[e.lixo.length - 1];
    const comMonte = { acao: 'comprar_monte', titulo: 'Compre do monte', razoes: [`${pct(minha.chanceMelhorar)} de vir carta que diminui o que falta (${minha.uteis.length} tipo(s) de carta útil)`, 'o for só vale com carta do monte'], confianca: 'matemática' };
    if (e.monte <= 0) return { acao: 'reembaralhar', titulo: 'O monte acabou: reembaralhe o lixo', razoes: [], confianca: 'regra' };
    if (!topo) return comMonte;
    const comTopo = quantoFalta([...minha.mao, topo], disp(e));
    if (comTopo.falta !== null && minha.falta !== null && comTopo.falta < minha.falta) {
      return { acao: 'comprar_lixo', carta: topo, titulo: `Pegue ${nome(topo)} do lixo`, razoes: [`com ${nome(topo)} faltam ${comTopo.falta} (agora faltam ${minha.falta}) — ganho certo`, `do monte a chance de melhorar é ${pct(minha.chanceMelhorar)}`, 'atenção: pegar do lixo mostra aos outros o que você quer'], alternativas: [comMonte], confianca: 'matemática' };
    }
    comMonte.razoes.unshift(`${nome(topo)} do lixo não diminui o que falta`);
    return comMonte;
  }

  // fase descartar (10 cartas na mão)
  const recs = [];
  const c = e.ultimaCompra?.carta;
  if (c && e.ultimaCompra.origem === 'monte' && !e.forFeito) {
    const resto = subtrair(minha.mao, [c]);
    const jogos = separarEmJogos(resto) || [];
    const g = jogos.find((jg) => cartasDoFor(jg).includes(c)) || minha.jogosProntos.find((jg) => isJogo(jg) && cartasDoFor(jg).includes(c) && !jg.includes(c));
    if (g) recs.push({ acao: 'declarar_for', carta: c, jogo: g, titulo: `For! ${nome(c)} em ${g.map(nome).join(' ')}`, razoes: ['carta comprada do monte que completa um jogo pronto seu'], confianca: 'regra' });
  }
  const ranking = rankingDescarte(e, analises);
  const melhor = ranking[0];
  if (melhor && melhor.falta === 0) {
    const r = { acao: 'bater', carta: melhor.carta, titulo: `Bata! Descarte ${nome(melhor.carta)}`, razoes: ['as outras 9 cartas formam 3 jogos', 'bater vale o prêmio principal; depois você ainda pode buscar o for no monte'], ranking, confianca: 'matemática' };
    return recs.length ? { ...recs[0], depois: r, ranking } : r;
  }
  const d = { acao: 'descartar', carta: melhor?.carta, titulo: melhor ? `Descarte ${nome(melhor.carta)}` : 'Descarte', razoes: melhor ? melhor.razoes : [], ranking, confianca: 'matemática' };
  // combinações sem saída: sugere abandonar
  const sem = minha.bloqueadas.map((b) => `${b.tem.map(nome).join(' ')} não fecha mais: as 2 ${nome(b.falta)} já saíram`);
  if (sem.length) d.razoes.push(...sem.slice(0, 2));
  return recs.length ? { ...recs[0], depois: d, ranking } : d;
}
