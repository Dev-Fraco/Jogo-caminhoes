// PlayerMemory — a memória separada de cada jogador nesta partida.
// Guarda só fatos observados (compras, descartes, cartas mostradas). Hipóteses ficam no módulo de adversários.

export function memoriaVazia(nome) {
  return {
    nome,
    comprasMonte: 0,
    comprasLixo: [],   // [{ carta, turno, t, descartadaNoTurno: null|n }]
    comprasMonteVistas: [], // cartas do monte que ficaram visíveis legitimamente (ou deduzidas)
    descartes: [],     // [{ carta, turno, t, aposCompra: 'monte'|'lixo'|null, mesmaDaCompra: bool|null }]
    reveladas: [],     // [{ cartas, motivo, turno, t }]
  };
}

export function registrarCompra(mem, { origem, carta, turno, t }) {
  if (origem === 'lixo') mem.comprasLixo.push({ carta, turno, t, descartadaNoTurno: null });
  else { mem.comprasMonte++; if (carta) mem.comprasMonteVistas.push({ carta, turno, t, deduzida: false }); }
}

export function registrarDescarte(mem, { carta, turno, t, ultimaCompra }) {
  const mesma = ultimaCompra && ultimaCompra.carta ? ultimaCompra.carta === carta : null;
  mem.descartes.push({ carta, turno, t, aposCompra: ultimaCompra ? ultimaCompra.origem : null, mesmaDaCompra: mesma });
  // Se essa carta tinha sido pega do lixo antes (e ainda não descartada), liga as duas coisas.
  const pega = mem.comprasLixo.find((c) => c.carta === carta && c.descartadaNoTurno === null);
  if (pega) pega.descartadaNoTurno = turno;
}

export function registrarDeducao(mem, { carta, turno, t }) {
  mem.comprasMonteVistas.push({ carta, turno, t, deduzida: true });
}

export function registrarRevelacao(mem, { cartas, motivo, turno, t }) {
  mem.reveladas.push({ cartas: cartas.slice(), motivo, turno, t });
}

// Resumo do comportamento (só contagens; nada de adivinhação)
export function resumoComportamento(mem) {
  const lixo = mem.comprasLixo.length, monte = mem.comprasMonte;
  const naipes = { s: 0, h: 0, d: 0, c: 0 };
  mem.descartes.forEach((d) => naipes[d.carta.slice(-1)]++);
  const devolveuNaHora = mem.descartes.filter((d) => d.mesmaDaCompra === true).length;
  return { comprasLixo: lixo, comprasMonte: monte, total: lixo + monte, descartesPorNaipe: naipes, devolveuNaHora, descartes: mem.descartes.length };
}
