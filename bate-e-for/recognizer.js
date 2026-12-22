// Reconhecimento das cartas pela câmera + memória da partida.
// 1) Manda imagens da câmera para o modelo (detector.worker.js), uma de cada vez.
// 2) Só considera uma carta "vista" quando ela aparece em várias leituras seguidas (evita salvar carta errada).
// 3) A memória visual (core/memoria-visual.js) separa sozinha a sua mão (leque) do lixo (carta solta na mesa).
import { cam } from './light.js';
import { isSequence, isTrinca } from './rules.js';
import { MemoriaVisual } from './core/memoria-visual.js';

const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
const MODEL = new URL('./model/cards-640.onnx', import.meta.url).href;
const MODEL_GRANDE = new URL('./model/cards-960.onnx', import.meta.url).href;
const STABLE_HITS = 3, WINDOW = 5, MIN_SCORE = 0.6; // carta confirmada = vista em 3 das últimas 5 leituras
const STORE = 'bef-partida-v1';

// '10H' (nome do modelo) → { r: '10', s: 'h' }
export const fromModel = (n) => ({ r: n.slice(0, -1), s: n.slice(-1).toLowerCase() });
export const keyOf = (c) => c.r + c.s;

export const rec = {
  status: 'parado', ep: '', ms: 0, error: '',
  now: [],          // leitura mais recente: [{ name, score, box }]
  stable: [],       // cartas confirmadas que estão à vista agora (chaves '10h', 'qs' …)
  mode: 'auto',     // 'auto' (lendo) | 'pausa'
  leque: [], mesa: [],
  hand: [], lixo: [], log: [], vistasMao: [],
  listeners: new Set(),
};
const emit = (ev) => rec.listeners.forEach((f) => f(ev));
export const onRec = (f) => rec.listeners.add(f);

// ---------- memória (sobrevive a recarregar a página) ----------
function save() { try { localStorage.setItem(STORE, JSON.stringify({ hand: rec.hand, lixo: rec.lixo, mode: rec.mode })); } catch {} }
(function load() {
  try { const d = JSON.parse(localStorage.getItem(STORE) || 'null'); if (d) Object.assign(rec, { hand: d.hand || [], lixo: d.lixo || [], mode: d.mode === 'pausa' ? 'pausa' : 'auto' }); } catch {}
})();

export function setMode(m) { rec.mode = m; save(); emit({ type: 'mode' }); }
export function undo() {
  const last = rec.log.pop();
  if (last?.kind === 'lixo') rec.lixo.splice(last.index, 1);
  if (last?.kind === 'mao') rec.hand = last.before;
  save(); emit({ type: 'change', what: 'undo' });
}
export function newGame() { esquecerMao(); rec.hand = []; rec.lixo = []; rec.log = []; save(); emit({ type: 'change', what: 'reset' }); }

// Separa a mão nos jogos prontos (sequências e trincas que não usam a mesma carta), pegando o máximo possível.
export function findJogos(hand) {
  const cards = hand.map((c, i) => ({ ...c, i }));
  const triples = [];
  for (let a = 0; a < cards.length; a++) for (let b = a + 1; b < cards.length; b++) for (let c = b + 1; c < cards.length; c++) {
    const t = [cards[a], cards[b], cards[c]];
    if (isSequence(t) || isTrinca(t)) triples.push(t);
  }
  let best = [];
  const go = (start, used, chosen) => {
    if (chosen.length > best.length) best = chosen.slice();
    for (let k = start; k < triples.length; k++) {
      const t = triples[k];
      if (t.some((c) => used.has(c.i))) continue;
      t.forEach((c) => used.add(c.i)); chosen.push(t);
      go(k + 1, used, chosen);
      chosen.pop(); t.forEach((c) => used.delete(c.i));
    }
  };
  go(0, new Set(), []);
  return best.map((t) => t.map(({ r, s }) => ({ r, s })));
}

export const estadoAtual = () => ({ meusJogos: findJogos(rec.hand), minhaMao: rec.hand, lixo: rec.lixo, mesa: [] });

// ---------- estabilização + memória visual ----------
// Não há mais modo "mão" ou "lixo": a memória visual separa sozinha o leque (sua mão) da carta solta na mesa (lixo).
const history = []; // últimas WINDOW leituras: Set de chaves (só para mostrar o que está à vista agora)
export const memoria = new MemoriaVisual({ nota: MIN_SCORE });
let limiteMao = () => 10;
export function setLimiteMao(f) { limiteMao = f; }
const MEM = 'bef-memoria-visual-v1';
try { memoria.carregar(JSON.parse(localStorage.getItem(MEM) || 'null')); } catch {}
let salvarDepois = 0;
const salvarMemoria = () => { try { localStorage.setItem(MEM, JSON.stringify(memoria.paraSalvar())); } catch {} };
export function esquecerMao() { memoria.zerar(); rec.vistasMao = []; salvarMemoria(); emit({ type: 'change', what: 'mao', cartas: [] }); }
export function esquecerCarta(k) { memoria.esquecer(k); rec.vistasMao = memoria.maoVista(limiteMao()); salvarMemoria(); }

function update(dets) {
  rec.now = dets;
  const seen = new Set(dets.filter((d) => d.score >= MIN_SCORE).map((d) => keyOf(fromModel(d.name))));
  history.push(seen); if (history.length > WINDOW) history.shift();
  const count = new Map();
  history.forEach((s) => s.forEach((k) => count.set(k, (count.get(k) || 0) + 1)));
  rec.stable = [...count].filter(([, n]) => n >= STABLE_HITS).map(([k]) => k);

  const t = performance.now();
  const r = memoria.quadro(dets, t, limiteMao());
  rec.leque = r.leque; rec.mesa = r.mesa;
  for (const ev of r.eventos) {
    if (ev.tipo === 'mao') { rec.vistasMao = ev.cartas; emit({ type: 'change', what: 'mao', cartas: ev.cartas }); }
    if (ev.tipo === 'mesa_nova') emit({ type: 'change', what: 'lixo', card: fromModel(ev.carta) });
  }
  if (t - salvarDepois > 2000) { salvarDepois = t; salvarMemoria(); }
  emit({ type: 'dets' });
}

// ---------- laço de leitura ----------
// O leitor carrega mesmo sem câmera (assim já fica pronto). Se a placa de vídeo (WebGPU) demorar demais
// para carregar ou para ler, ele recomeça sozinho no modo simples (WebAssembly, 640 px).
let worker = null, busy = false, busySince = 0, frameId = 0, opts = null, lastSend = 0, lentas = [], loadTimer = null, timerTick = null;
export function startRecognition({ ortBase = ORT_CDN, modelUrl = MODEL, modelUrlGrande = MODEL_GRANDE } = {}) {
  if (worker) return;
  opts = { ortBase, modelUrl, modelUrlGrande };
  criarWorker(false);
  timerTick ??= setInterval(pump, 50);
}

function criarWorker(simples) {
  worker?.terminate();
  busy = false; lentas = []; rec.ep = ''; rec.size = 0; rec.ms = 0; rec.error = '';
  rec.status = 'carregando'; rec.simples = simples;
  emit({ type: 'status' });
  const w = new Worker(new URL('./detector.worker.js', import.meta.url), { type: 'module' });
  worker = w;
  w.onmessage = (e) => {
    if (w !== worker) return;
    const m = e.data;
    if (m.type === 'ready') { clearTimeout(loadTimer); rec.status = 'pronto'; rec.ep = m.ep; rec.size = m.size; emit({ type: 'status' }); }
    else if (m.type === 'dets') {
      busy = false; rec.ms = m.ms;
      if (rec.ep === 'webgpu' && !simples) { lentas.push(m.ms); if (lentas.length >= 3 && lentas.slice(-3).every((x) => x > 1500)) return trocarParaSimples('leitura lenta na placa de vídeo'); }
      update(m.dets);
    }
    else if (m.type === 'error') {
      busy = false; rec.error = m.message;
      if (m.where === 'init') { if (!simples) return trocarParaSimples(m.message); rec.status = 'erro'; }
      emit({ type: 'status' });
    }
  };
  w.onerror = (e) => { if (w !== worker) return; if (!simples) return trocarParaSimples(e.message || 'falha no leitor'); rec.status = 'erro'; rec.error = e.message || 'falha no leitor'; emit({ type: 'status' }); };
  w.postMessage({ type: 'init', modelUrl: opts.modelUrl, modelUrlGrande: simples ? null : opts.modelUrlGrande, ortBase: opts.ortBase, inputSize: 640, simples });
  clearTimeout(loadTimer);
  if (!simples) loadTimer = setTimeout(() => { if (rec.status === 'carregando') trocarParaSimples('placa de vídeo demorou para carregar'); }, 30000);
}
function trocarParaSimples(motivo) { rec.motivoSimples = motivo; criarWorker(true); }

// Chamado pelo laço de desenho (também funciona dentro da realidade mista) e por um relógio de reserva.
export function pump() {
  const t = performance.now();
  if (busy && t - busySince > 12000) { busy = false; if (!rec.simples) trocarParaSimples('leitura travou na placa de vídeo'); return; }
  if (busy || rec.status !== 'pronto' || rec.mode === 'pausa' || t - lastSend < 40) return;
  const v = cam.video;
  if (!v || v.readyState < 2) return;
  busy = true; busySince = t; lastSend = t;
  createImageBitmap(v).then((bitmap) => worker.postMessage({ type: 'frame', bitmap, id: ++frameId }, [bitmap]))
    .catch((e) => { busy = false; rec.error = String(e?.message || e); });
}
