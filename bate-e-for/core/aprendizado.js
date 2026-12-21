// AdaptiveLearningAI — aprende com o que foi OBSERVADO, partida após partida.
// - Observação: os números de 1 jogador em 1 partida (fato observado, guardado para sempre no acervo).
// - Perfil: a soma de todas as observações daquele jogador (padrão estatístico). Como é só soma,
//   ele pode ser refeito exatamente a qualquer momento (ex.: depois de apagar uma partida).
// - Mudança de estilo: compara as partidas recentes com as antigas por um teste estatístico.
//   Pouca evidência = hipótese. Evidência forte = padrão estatístico. Nunca vira "fato" nem "validado".
// Nada aqui muda regras nem a matemática.
import { NAIPES, valor, naipe } from './cartas.js';
import { isTrinca } from './regras.js';

const zeroNaipes = () => ({ s: 0, h: 0, d: 0, c: 0 });

// ---------- observação de uma partida ----------
export function extrairObservacao(e, j) {
  const m = e.memoria[j];
  const naipesLixo = zeroNaipes(), naipesDesc = zeroNaipes();
  m.comprasLixo.forEach((c) => naipesLixo[naipe(c.carta)]++);
  m.descartes.forEach((d) => naipesDesc[naipe(d.carta)]++);
  const jogos = [];
  if (e.batedor === j && e.jogosBatida) jogos.push(...e.jogosBatida);
  if (e.forFeito?.jogador === j && !jogos.some((g) => g.join() === e.forFeito.jogo.join())) jogos.push(e.forFeito.jogo);
  m.reveladas.filter((r) => r.motivo === 'baixou').forEach((r) => { for (let i = 0; i + 3 <= r.cartas.length; i += 3) jogos.push(r.cartas.slice(i, i + 3)); });
  return {
    classe: 'fato observado',
    comprasLixo: m.comprasLixo.length,
    comprasMonte: m.comprasMonte,
    descartes: m.descartes.length,
    devolveuNaHora: m.descartes.filter((d) => d.mesmaDaCompra === true).length,
    naipesLixo, naipesDesc,
    bateu: e.batedor === j, fezFor: e.forFeito?.jogador === j,
    turnos: m.descartes.length,
    jogos, // combinações que a pessoa mostrou (batida, for, jogo baixado)
  };
}

// ---------- perfil = soma das observações ----------
export function perfilVazio(nome) {
  return {
    nome, classe: 'padrão estatístico', partidas: 0,
    compras: { lixo: 0, monte: 0 }, descartes: 0, devolveuNaHora: 0,
    naipesPegosDoLixo: zeroNaipes(), naipesDescartados: zeroNaipes(),
    batidas: 0, fors: 0, turnosBater: { soma: 0, n: 0 },
    recente: { taxaLixo: null }, // média móvel (peso maior para as últimas partidas)
  };
}
export function somarObservacao(p0, o) {
  const p = structuredClone(p0);
  p.partidas++;
  p.compras.lixo += o.comprasLixo; p.compras.monte += o.comprasMonte;
  p.descartes += o.descartes; p.devolveuNaHora += o.devolveuNaHora;
  for (const s of NAIPES) { p.naipesPegosDoLixo[s] += o.naipesLixo[s]; p.naipesDescartados[s] += o.naipesDesc[s]; }
  if (o.bateu) { p.batidas++; p.turnosBater.soma += o.turnos; p.turnosBater.n++; }
  if (o.fezFor) p.fors++;
  const n = o.comprasLixo + o.comprasMonte;
  if (n) { const t = o.comprasLixo / n; p.recente.taxaLixo = p.recente.taxaLixo == null ? t : 0.8 * p.recente.taxaLixo + 0.2 * t; }
  return p;
}
// Conferência antes de gravar uma atualização (proteção contra aprendizado errado)
export function perfilValido(p) {
  const nums = [p.partidas, p.compras.lixo, p.compras.monte, p.descartes, p.devolveuNaHora, p.batidas, p.fors, ...Object.values(p.naipesPegosDoLixo), ...Object.values(p.naipesDescartados)];
  if (nums.some((x) => !Number.isInteger(x) || x < 0)) return 'contagem inválida';
  if (p.batidas > p.partidas || p.fors > p.partidas) return 'mais batidas/fors do que partidas';
  if (p.devolveuNaHora > p.compras.monte) return 'devolveu mais do que comprou do monte';
  if (NAIPES.reduce((a, s) => a + p.naipesPegosDoLixo[s], 0) !== p.compras.lixo) return 'naipes do lixo não fecham';
  return null;
}

// ---------- padrões de combinações ----------
export function padraoVazio(nome) { return { id: nome, nome, classe: 'padrão estatístico', n: 0, trincas: 0, sequencias: 0, naipes: zeroNaipes(), valores: {} }; }
export function somarPadrao(p0, o) {
  const p = structuredClone(p0);
  for (const g of o.jogos) {
    p.n++;
    if (isTrinca(g)) p.trincas++; else { p.sequencias++; p.naipes[naipe(g[0])]++; }
    for (const k of g) p.valores[valor(k)] = (p.valores[valor(k)] || 0) + 1;
  }
  return p;
}

// ---------- estatística ----------
export const confianca = (n) => (n < 8 ? 'baixa' : n < 30 ? 'média' : 'alta');
export function wilson(sucessos, n) {
  if (!n) return { media: null, de: 0, ate: 1 };
  const z = 1.96, p = sucessos / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, m = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { media: p, de: Math.max(0, c - m), ate: Math.min(1, c + m) };
}
// Teste de duas proporções: as partidas recentes diferem das antigas?
export function duasProporcoes(s1, n1, s2, n2) {
  if (!n1 || !n2) return { z: 0, p1: null, p2: null };
  const p1 = s1 / n1, p2 = s2 / n2, p = (s1 + s2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return { z: se ? (p2 - p1) / se : 0, p1, p2 };
}

// Classifica a mudança de comportamento. Devolve um item de conhecimento ou null.
// recentes: observações das últimas partidas; perfil: soma de TODAS (inclui as recentes).
export function detectarMudanca(nome, perfil, recentes) {
  const r = recentes.reduce((a, o) => ({ l: a.l + o.comprasLixo, n: a.n + o.comprasLixo + o.comprasMonte }), { l: 0, n: 0 });
  const antes = { l: perfil.compras.lixo - r.l, n: perfil.compras.lixo + perfil.compras.monte - r.n };
  const t = duasProporcoes(antes.l, antes.n, r.l, r.n);
  const base = { id: `mudanca-lixo:${nome}`, sobre: nome, assunto: 'compra do lixo: recente × antes', origem: 'aprendizado (teste de duas proporções)', observacoes: antes.n + r.n, detalhes: { antes, recente: r, z: +t.z.toFixed(2) } };
  const txt = t.p1 == null ? '' : `pega do lixo ${Math.round(100 * t.p2)}% nas últimas ${recentes.length} partidas (antes ${Math.round(100 * t.p1)}%)`;
  if (antes.n >= 20 && r.n >= 20 && perfil.partidas - recentes.length >= 5 && recentes.length >= 5 && Math.abs(t.z) >= 2.58) return { ...base, tipo: 'padrao', ativo: true, texto: `Mudou de estilo: ${txt}`, confianca: 'alta' };
  if (antes.n >= 8 && r.n >= 8 && Math.abs(t.z) >= 1.96) return { ...base, tipo: 'hipotese', ativo: true, texto: `Talvez tenha mudado: ${txt}`, confianca: 'baixa' };
  return { ...base, tipo: 'hipotese', ativo: false, texto: t.p1 == null ? 'sem dados' : `Sem mudança comprovada (${txt})`, confianca: 'baixa' };
}
// Padrão geral de compra do lixo (só vira "padrão" com bastante observação e em várias partidas,
// porque jogadas da mesma partida não são independentes)
export function classificarPreferencia(nome, perfil) {
  const n = perfil.compras.lixo + perfil.compras.monte;
  const w = wilson(perfil.compras.lixo, n);
  const base = { id: `pref-lixo:${nome}`, sobre: nome, assunto: 'preferência pelo lixo', origem: 'aprendizado (contagem acumulada)', observacoes: n, detalhes: w };
  if (n >= 30 && perfil.partidas >= 5 && w.ate - w.de <= 0.25) return { ...base, tipo: 'padrao', ativo: true, confianca: confianca(n), texto: `Pega do lixo em ${Math.round(100 * w.de)}–${Math.round(100 * w.ate)}% das compras` };
  if (n >= 8) return { ...base, tipo: 'hipotese', ativo: true, confianca: 'baixa', texto: `Parece pegar do lixo ~${Math.round(100 * w.media)}% das vezes (poucos dados)` };
  return { ...base, tipo: 'hipotese', ativo: false, confianca: 'baixa', texto: 'Dados insuficientes' };
}

export function resumoPerfil(p) {
  if (!p) return null;
  const nc = p.compras.lixo + p.compras.monte;
  const lixo = { ...wilson(p.compras.lixo, nc), n: nc, confianca: confianca(nc) };
  const devolve = { ...wilson(p.devolveuNaHora, p.compras.monte), n: p.compras.monte, confianca: confianca(p.compras.monte) };
  const totalLixo = NAIPES.reduce((a, s) => a + p.naipesPegosDoLixo[s], 0);
  const naipePreferido = totalLixo >= 5 ? NAIPES.reduce((a, s) => (p.naipesPegosDoLixo[s] > p.naipesPegosDoLixo[a] ? s : a), 's') : null;
  const tb = p.turnosBater || { soma: 0, n: 0 };
  return {
    nome: p.nome, partidas: p.partidas, classe: 'padrão estatístico',
    preferenciaLixo: lixo, recenteLixo: p.recente?.taxaLixo ?? null,
    devolveCompraDoMonte: devolve,
    naipePreferido, naipePreferidoN: totalLixo,
    batidas: { n: p.batidas, de: p.partidas, ...wilson(p.batidas, p.partidas), confianca: confianca(p.partidas) },
    fors: p.fors,
    turnosAteBaterMedia: tb.n ? tb.soma / tb.n : null, turnosAteBaterN: tb.n,
  };
}

// Compatibilidade: aprende uma partida direto num mapa de perfis (usado nos testes antigos e sem acervo)
export function aprenderPartida(perfis, e, identificados = null) {
  const novo = structuredClone(perfis || {});
  e.jogadores.forEach((n, j) => {
    if (j === e.eu || (identificados && !identificados.includes(n))) return;
    novo[n] = somarObservacao(novo[n] || perfilVazio(n), extrairObservacao(e, j));
  });
  return novo;
}
