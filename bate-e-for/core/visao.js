// CardRecognitionEngine (parte de interpretação) — transforma o que a câmera confirmou em eventos do jogo,
// usando de quem é a vez e em que fase a jogada está. O modelo que acha as cartas na imagem fica em
// ../detector.worker.js; a confirmação em várias leituras fica em ../recognizer.js.
// Regra de privacidade: compra do monte com a carta virada para baixo vira "carta desconhecida".
// Nada aqui inventa carta: se a leitura não fecha com o jogo, vira aviso, não evento.
import { contido, subtrair, mesmasCartas, nome } from './cartas.js';

const base = (conf) => ({ origem: 'camera', confianca: conf ?? 0.9 });

// vistas: cartas confirmadas na sua mão agora
export function interpretarMao(e, vistas, conf) {
  const eu = e.eu, mao = e.maos[eu];
  const conhecidas = mao.conhecidas.map((c) => c.c);
  const n = mao.n;
  if (e.fase === 'fim' || e.batedor === eu) return { eventos: [] };
  if (conhecidas.length < n) {
    if (vistas.length === n) return { eventos: [{ tipo: 'minha_mao', cartas: vistas.slice(), ...base(conf) }] };
    return { eventos: [], aviso: `vi ${vistas.length} de ${n} cartas da sua mão` };
  }
  if (mesmasCartas(vistas, conhecidas)) return { eventos: [] };
  if (e.vez === eu && e.fase === 'comprar' && vistas.length === n + 1 && contido(conhecidas, vistas)) {
    const nova = subtrair(vistas, conhecidas)[0];
    const topo = e.lixo[e.lixo.length - 1];
    if (nova === topo) return { eventos: [{ tipo: 'compra_lixo', jogador: eu, carta: nova, ...base(conf) }], obs: 'igual à carta do lixo: registrei como compra do lixo' };
    return { eventos: [{ tipo: 'compra_monte', jogador: eu, carta: nova, ...base(conf) }] };
  }
  if (e.vez === eu && e.fase === 'descartar' && vistas.length === n - 1 && contido(vistas, conhecidas)) {
    const saiu = subtrair(conhecidas, vistas)[0];
    return { eventos: [{ tipo: 'descarte', jogador: eu, carta: saiu, ...base(conf) }] };
  }
  if (vistas.length === n) return { eventos: [], sugestao: { tipo: 'minha_mao', cartas: vistas.slice(), ...base(conf) }, aviso: 'a câmera vê cartas diferentes da sua mão salva: confirme para corrigir' };
  return { eventos: [], aviso: `vi ${vistas.length} cartas, sua mão tem ${n}` };
}

// Uma carta nova apareceu, confirmada, em cima do lixo
export function interpretarNovaNoLixo(e, carta, conf) {
  const topo = e.lixo[e.lixo.length - 1];
  if (carta === topo || e.fase === 'fim') return { eventos: [] };
  const j = e.vez;
  // Antes da primeira jogada: é a carta virada do lixo no começo da partida.
  if (!e.lixo.length && e.turno === 1 && !e.ultimaCompra) return { eventos: [{ tipo: 'lixo_inicial', carta, ...base(conf) }], obs: `lixo começou com ${nome(carta)}` };
  // A carta de cima foi pega e a de baixo apareceu de novo: quem está na vez comprou do lixo.
  if (e.fase === 'comprar' && e.lixo.length >= 2 && carta === e.lixo[e.lixo.length - 2] && e.batedor !== j) {
    return { eventos: [{ tipo: 'compra_lixo', jogador: j, ...base(conf) }], obs: `${e.jogadores[j]} pegou ${nome(topo)} do lixo` };
  }
  if (e.fase === 'descartar') return { eventos: [{ tipo: 'descarte', jogador: j, carta, ...base(conf) }] };
  // ainda na fase de comprar: a pessoa comprou do monte sem a câmera ver (carta desconhecida) e descartou
  return {
    eventos: [{ tipo: 'compra_monte', jogador: j, carta: null, ...base(conf) }, { tipo: 'descarte', jogador: j, carta, ...base(conf) }],
    obs: `${e.jogadores[j]} comprou do monte (carta não vista) e descartou ${nome(carta)}`,
  };
}

// A carta de cima do lixo sumiu: quem está na vez pegou ela
export function interpretarTopoSumiu(e, conf) {
  if (e.fase !== 'comprar' || !e.lixo.length || e.batedor === e.vez) return { eventos: [] };
  return { eventos: [{ tipo: 'compra_lixo', jogador: e.vez, ...base(conf) }] };
}
