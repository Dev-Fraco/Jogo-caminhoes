// Banco rápido (localStorage): a partida em andamento (gravada a cada evento), partidas pendentes de arquivar e o lugar dos painéis.
// O histórico de longo prazo fica no acervo (core/acervo/, IndexedDB).
// Só no próprio aparelho (localStorage do navegador). Nenhuma imagem é guardada: só eventos de cartas.
const CHAVES = { partida: 'bef2-partida', historico: 'bef2-historico', perfis: 'bef2-perfis', layout: 'bef2-layout' };
const MAX_HISTORICO = 40;

function armazenamentoEmMemoria() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

export function criarBanco(storage) {
  let s = storage;
  if (!s) { try { s = globalThis.localStorage; s.getItem('x'); } catch { s = null; } }
  if (!s) s = armazenamentoEmMemoria();
  const ler = (k, padrao) => { try { const v = s.getItem(k); return v == null ? padrao : JSON.parse(v); } catch { return padrao; } };
  const gravar = (k, v) => { try { s.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  return {
    CHAVES,
    lerPartida: () => ler(CHAVES.partida, null),
    gravarPartida: (d) => gravar(CHAVES.partida, d),
    apagarPartida: () => s.removeItem(CHAVES.partida),
    historico: () => ler(CHAVES.historico, []),
    arquivar: (resumo) => { const h = ler(CHAVES.historico, []); h.push(resumo); while (h.length > MAX_HISTORICO) h.shift(); gravar(CHAVES.historico, h); },
    perfis: () => ler(CHAVES.perfis, {}),
    gravarPerfis: (p) => gravar(CHAVES.perfis, p),
    apagarPerfis: () => s.removeItem(CHAVES.perfis),
    layout: () => ler(CHAVES.layout, null),
    gravarLayout: (l) => gravar(CHAVES.layout, l),
    lerExtra: (k, padrao) => ler(k, padrao),
    gravarExtra: (k, v) => gravar(k, v),
    apagarTudo: () => Object.values(CHAVES).forEach((k) => s.removeItem(k)),
  };
}
