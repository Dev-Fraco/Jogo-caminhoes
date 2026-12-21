// AdaptiveLearningAI — perfil estatístico de cada jogador, acumulado partida após partida.
// Só conta o que foi observado. Cada número vem com quantas observações o sustentam e o nível de confiança.
// Nada aqui muda regras nem a matemática: é informação extra, mostrada separada.
import { NAIPES } from './cartas.js';

export function perfilVazio(nome) {
  return { nome, partidas: 0, compras: { lixo: 0, monte: 0 }, descartes: 0, devolveuNaHora: 0, naipesPegosDoLixo: { s: 0, h: 0, d: 0, c: 0 }, naipesDescartados: { s: 0, h: 0, d: 0, c: 0 }, batidas: 0, fors: 0, turnosAteBater: [] };
}

// Atualiza os perfis com uma partida (chamado quando a partida é arquivada). Não altera o original.
export function aprenderPartida(perfis, e) {
  const novo = structuredClone(perfis || {});
  e.jogadores.forEach((n, j) => {
    if (j === e.eu) return; // aprende sobre os adversários
    const p = novo[n] || perfilVazio(n);
    const m = e.memoria[j];
    p.partidas++;
    p.compras.lixo += m.comprasLixo.length;
    p.compras.monte += m.comprasMonte;
    p.descartes += m.descartes.length;
    p.devolveuNaHora += m.descartes.filter((d) => d.mesmaDaCompra === true).length;
    m.comprasLixo.forEach((c) => p.naipesPegosDoLixo[c.carta.slice(-1)]++);
    m.descartes.forEach((d) => p.naipesDescartados[d.carta.slice(-1)]++);
    if (e.batedor === j) { p.batidas++; p.turnosAteBater.push(m.descartes.length); }
    if (e.forFeito?.jogador === j) p.fors++;
    novo[n] = p;
  });
  return novo;
}

export const confianca = (n) => (n < 8 ? 'baixa' : n < 30 ? 'média' : 'alta');

// Intervalo de Wilson (95%) para uma proporção
export function wilson(sucessos, n) {
  if (!n) return { media: null, de: 0, ate: 1 };
  const z = 1.96, p = sucessos / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, m = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { media: p, de: Math.max(0, c - m), ate: Math.min(1, c + m) };
}

export function resumoPerfil(p) {
  if (!p) return null;
  const nc = p.compras.lixo + p.compras.monte;
  const lixo = { ...wilson(p.compras.lixo, nc), n: nc, confianca: confianca(nc) };
  const devolve = { ...wilson(p.devolveuNaHora, p.compras.monte), n: p.compras.monte, confianca: confianca(p.compras.monte) };
  const totalLixo = NAIPES.reduce((a, s) => a + p.naipesPegosDoLixo[s], 0);
  const naipePreferido = totalLixo >= 5 ? NAIPES.reduce((a, s) => (p.naipesPegosDoLixo[s] > p.naipesPegosDoLixo[a] ? s : a), 's') : null;
  const media = p.turnosAteBater.length ? p.turnosAteBater.reduce((a, b) => a + b, 0) / p.turnosAteBater.length : null;
  return {
    nome: p.nome, partidas: p.partidas,
    preferenciaLixo: lixo,              // fração das compras feitas no lixo
    devolveCompraDoMonte: devolve,      // fração das compras do monte descartadas na mesma hora
    naipePreferido, naipePreferidoN: totalLixo,
    batidas: { n: p.batidas, de: p.partidas, ...wilson(p.batidas, p.partidas), confianca: confianca(p.partidas) },
    fors: p.fors,
    turnosAteBaterMedia: media, turnosAteBaterN: p.turnosAteBater.length,
  };
}
