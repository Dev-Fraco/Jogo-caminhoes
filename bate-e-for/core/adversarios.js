// OpponentAnalysisAI — o que dá para dizer de cada adversário, separado em 3 níveis:
//   comprovada: carta que a pessoa com certeza tem (pegou do lixo, mostrou, bateu com ela)
//   possível:   jogo que ela pode estar montando com essas cartas (as cartas que faltam ainda existem)
//   provável:   carta que ela provavelmente quer, com peso pelo que foi observado (nunca é certeza)
// Uma carta não revela a mão inteira: o resto da mão continua desconhecido.
import { nome, naipe, valor, NAIPES } from './cartas.js';
import { CATALOGO, cartasDoFor } from './regras.js';
import { restantes, slotsDesconhecidos } from './inventario.js';
import { chanceJogadorTem, chanceAoMenosUma } from './probabilidade.js';
import { fontes } from './inventario.js';
import { resumoComportamento } from './memoria.js';

const ORIGEM = { lixo: 'pegou do lixo', batida: 'bateu com ela', for: 'fez o for', baixou: 'baixou na mesa', revelada: 'mostrou', monte: 'comprou do monte à vista', mao: 'na mão' };

export function analisarJogador(e, j, perfil = null, padrao = null, conhecimento = []) {
  const mao = e.maos[j], mem = e.memoria[j];
  const conhecidas = mao.conhecidas.map((c) => c.c);
  const comprovadas = mao.conhecidas.map((c) => ({ carta: c.c, origem: c.origem, motivo: ORIGEM[c.origem] || c.origem, turno: c.turno, nivel: 'comprovada' }));
  const descartadas = new Set(mem.descartes.map((d) => d.carta));
  const bateu = e.batedor === j;

  // ---- combinações possíveis com as cartas comprovadas ----
  const combinacoes = [];
  if (!bateu) for (const g of CATALOGO) {
    const tem = g.filter((k) => conhecidas.includes(k));
    if (!tem.length) continue;
    const faltam = g.filter((k) => !conhecidas.includes(k)).map((k) => ({ carta: k, restam: restantes(e, k) }));
    const bloqueada = faltam.some((f) => f.restam === 0);
    const largou = g.filter((k) => !conhecidas.includes(k) && descartadas.has(k));
    combinacoes.push({ jogo: g, tem, faltam, bloqueada, largou, forca: tem.length, nivel: tem.length === 3 ? 'comprovada' : 'possível' });
  }
  combinacoes.sort((a, b) => b.forca - a.forca || a.largou.length - b.largou.length);

  // ---- cartas que provavelmente quer (peso, não certeza) ----
  const peso = new Map();
  const soma = (k, p, motivo) => { if (restantes(e, k) === 0) return; const x = peso.get(k) || { carta: k, peso: 0, motivos: [] }; x.peso += p; if (!x.motivos.includes(motivo)) x.motivos.push(motivo); peso.set(k, x); };
  // histórico de combinações (só pesa se houver pelo menos 5 jogos mostrados em partidas anteriores)
  const hist = padrao && padrao.n >= 5 ? { trinca: padrao.trincas / padrao.n, seq: padrao.sequencias / padrao.n } : null;
  for (const c of combinacoes) {
    if (c.bloqueada || c.forca === 3) continue;
    const tipo = new Set(c.jogo.map(valor)).size === 1 ? 'trinca' : 'seq';
    for (const f of c.faltam) {
      let p = c.forca === 2 ? 1 : 0.25;
      if (hist) p *= 0.5 + hist[tipo];
      if (descartadas.has(f.carta)) p *= 0.3; // descartou essa carta antes: interesse menor (mas há 2 cópias)
      soma(f.carta, p, c.forca === 2 ? `fecha ${c.jogo.filter((k) => k !== f.carta).map(nome).join(' ')}` : `combina com ${c.tem.map(nome).join(' ')}`);
    }
  }
  // jogo pronto à mostra: o for dele interessa (só vale se vier do monte)
  const jogosVisiveis = bateu ? e.jogosBatida : [];
  if (bateu && !e.forFeito) jogosVisiveis.forEach((g) => cartasDoFor(g).forEach((k) => soma(k, 1, `for de ${g.map(nome).join(' ')} (só vale do monte)`)));
  const desejadas = [...peso.values()].sort((a, b) => b.peso - a.peso).slice(0, 8)
    .map((d) => ({ ...d, nivel: 'provável', forca: d.peso >= 0.9 ? 'forte' : d.peso >= 0.4 ? 'média' : 'fraca' }));

  // ---- comportamento observado ----
  const comp = resumoComportamento(mem);
  const evitados = NAIPES.filter((s) => comp.descartesPorNaipe[s] >= 2 && !conhecidas.some((k) => naipe(k) === s));
  const comportamento = {
    ...comp,
    taxaLixo: comp.total ? comp.comprasLixo / comp.total : null,
    naipesDescartadosMuito: evitados,
    observacoes: comp.total,
  };

  // ---- quão perto está de bater (estimativa, nunca certeza) ----
  const sinais = [];
  const prontas = combinacoes.filter((c) => c.forca === 3).length;
  const quase = combinacoes.filter((c) => c.forca === 2 && !c.bloqueada).length;
  if (prontas) sinais.push(`${prontas} jogo(s) comprovado(s)`);
  if (quase) sinais.push(`${quase} par(es) comprovado(s) esperando 1 carta`);
  if (comp.comprasLixo) sinais.push(`pegou ${comp.comprasLixo} carta(s) do lixo`);
  const turnos = mem.descartes.length;
  let pontos = Math.min(1, prontas * 0.3 + quase * 0.12 + Math.min(turnos, 12) * 0.03);
  if (bateu) pontos = 1;
  const proximidade = {
    nivel: bateu ? 'bateu' : pontos >= 0.6 ? 'alta' : pontos >= 0.3 ? 'média' : 'baixa',
    pontos, sinais,
    confianca: bateu ? 'certeza' : 'estimativa',
    escondidas: slotsDesconhecidos(e, j),
  };

  // ---- for de quem já bateu: chance exata (os jogos estão à mostra) ----
  let chanceFor = null;
  if (bateu && !e.forFeito) {
    const fm = fontes(e).monte;
    const outs = [...new Set(jogosVisiveis.flatMap(cartasDoFor))];
    chanceFor = { outs, bons: outs.reduce((a, k) => a + fm.copias(k), 0), proxima: chanceAoMenosUma(outs.reduce((a, k) => a + fm.copias(k), 0), fm.slots, 1) };
  }

  return {
    jogador: j, nome: e.jogadores[j], cartasNaMao: mao.n, escondidas: slotsDesconhecidos(e, j),
    bateu, jogosVisiveis, comprovadas, combinacoes: combinacoes.slice(0, 10), desejadas, comportamento, proximidade, chanceFor,
    perfil,
    historicoCombinacoes: hist ? { ...hist, n: padrao.n, classe: 'padrão estatístico' } : null,
    conhecimento: conhecimento.map((k) => ({ texto: k.texto, tipo: k.tipo, classe: k.classe, confianca: k.confianca, observacoes: k.observacoes })),
  };
}

// Risco de uma carta descartada ajudar alguém. Só o PRÓXIMO jogador pode pegar a carta do lixo.
// Quem já bateu não pega do lixo, então não há risco por ele.
export function riscoAlimentar(e, carta, analises = null) {
  const prox = (e.vez + 1) % e.jogadores.length;
  const j = e.vez === e.eu ? prox : (e.eu + 1) % e.jogadores.length;
  if (e.batedor === j) return { nivel: 'nenhum', jogador: j, motivo: `${e.jogadores[j]} já bateu e não pega do lixo`, pontos: 0 };
  const a = analises?.[j] || analisarJogador(e, j);
  let pontos = 0, motivo = 'nada indica que ajude';
  const fecha = a.combinacoes.find((c) => c.forca === 2 && !c.bloqueada && c.faltam.some((f) => f.carta === carta));
  const liga = a.combinacoes.find((c) => c.forca === 1 && !c.bloqueada && c.faltam.some((f) => f.carta === carta));
  if (fecha) { pontos = 0.9; motivo = `${a.nome} tem ${fecha.tem.map(nome).join(' ')} comprovado: ${nome(carta)} fecha o jogo`; }
  else if (liga) { pontos = 0.4; motivo = `${a.nome} pegou ${liga.tem.map(nome).join(' ')}: ${nome(carta)} combina`; }
  if (a.comportamento.descartes && e.memoria[j].descartes.some((d) => d.carta === carta)) { pontos *= 0.5; motivo += ` (mas já descartou ${nome(carta)} antes)`; }
  // chance de a pessoa já ter uma carta que forma par com esta (só matemática, sem palpite)
  const parceiras = CATALOGO.filter((g) => g.includes(carta)).flatMap((g) => g.filter((k) => k !== carta));
  const chancePar = Math.max(0, ...parceiras.map((k) => chanceJogadorTem(e, j, k)));
  return { nivel: pontos >= 0.8 ? 'alto' : pontos >= 0.35 ? 'médio' : 'baixo', jogador: j, motivo, pontos, chancePar };
}

export const valorNaipe = { valor, naipe };
