// Reconhecimento das cartas pela câmera + memória da partida.
// 1) Manda imagens da câmera para o modelo (detector.worker.js), uma de cada vez.
// 2) Só considera uma carta "vista" quando ela aparece em várias leituras seguidas (evita salvar carta errada).
// 3) Guarda o que foi visto conforme o modo: "Minha mão" ou "Lixo".
import { cam } from './light.js';
import { isSequence, isTrinca } from './rules.js';

const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
const MODEL = new URL('./model/cards-640.onnx', import.meta.url).href;
const MODEL_GRANDE = new URL('./model/cards-960.onnx', import.meta.url).href;
const STABLE_HITS = 3, WINDOW = 5, MIN_SCORE = 0.6; // carta confirmada = vista em 3 das últimas 5 leituras
const HAND_SETTLE_MS = 800;                         // a mão precisa ficar igual por 0,8 s para ser salva
const STORE = 'bef-partida-v1';

// '10H' (nome do modelo) → { r: '10', s: 'h' }
export const fromModel = (n) => ({ r: n.slice(0, -1), s: n.slice(-1).toLowerCase() });
export const keyOf = (c) => c.r + c.s;

export const rec = {
  status: 'parado', ep: '', ms: 0, error: '',
  now: [],          // leitura mais recente: [{ name, score, box }]
  stable: [],       // cartas confirmadas que estão à vista agora (chaves '10h', 'qs' …)
  mode: 'mao',      // 'mao' | 'lixo' | 'pausa'
  hand: [], lixo: [], log: [], vistasMao: [],
  listeners: new Set(),
};
const emit = (ev) => rec.listeners.forEach((f) => f(ev));
export const onRec = (f) => rec.listeners.add(f);

// ---------- memória (sobrevive a recarregar a página) ----------
function save() { try { localStorage.setItem(STORE, JSON.stringify({ hand: rec.hand, lixo: rec.lixo, mode: rec.mode })); } catch {} }
(function load() {
  try { const d = JSON.parse(localStorage.getItem(STORE) || 'null'); if (d) Object.assign(rec, { hand: d.hand || [], lixo: d.lixo || [], mode: d.mode || 'mao' }); } catch {}
})();

export function setMode(m) { rec.mode = m; lastLixo = null; if (m !== 'mao') esquecerMao(); save(); emit({ type: 'mode' }); }
export function undo() {
  const last = rec.log.pop();
  if (last?.kind === 'lixo') { rec.lixo.splice(last.index, 1); lastLixo = null; }
  if (last?.kind === 'mao') rec.hand = last.before;
  save(); emit({ type: 'change', what: 'undo' });
}
export function newGame() { esquecerMao(); rec.hand = []; rec.lixo = []; rec.log = []; lastLixo = null; save(); emit({ type: 'change', what: 'reset' }); }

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

// ---------- estabilização ----------
const history = []; // últimas WINDOW leituras: Set de chaves
let handCandidate = '', handSince = 0, lastLixo = null;
const MAO_ESQUECE_MS = 8000;
let ultimaEnviada = '';
const acumulada = new Map(); // carta → { n: 1 ou 2, visto: quando foi vista, duplas: leituras com duas iguais }
export function esquecerMao() { acumulada.clear(); rec.vistasMao = []; handCandidate = ''; ultimaEnviada = ''; }
// Quantas cópias de cada carta aparecem numa leitura: duas caixas iguais lado a lado (mesma altura) contam 2.
// (O canto de baixo da mesma carta fica na diagonal, então não conta.)
function contarRepetidas(dets) {
  const por = new Map();
  for (const d of dets) if (d.score >= MIN_SCORE) { const k = keyOf(fromModel(d.name)); (por.get(k) || por.set(k, []).get(k)).push(d.box); }
  const out = new Map();
  for (const [k, bs] of por) {
    let n = 1;
    for (let i = 0; i < bs.length && n < 2; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j], h = Math.max(a[3], b[3]), w = Math.max(a[2], b[2]);
      if (Math.abs(a[1] - b[1]) < 0.8 * h && Math.abs(a[0] - b[0]) > 0.6 * w) { n = 2; break; }
    }
    out.set(k, n);
  }
  return out;
}

function update(dets) {
  rec.now = dets;
  const seen = new Set(dets.filter((d) => d.score >= MIN_SCORE).map((d) => keyOf(fromModel(d.name))));
  history.push(seen); if (history.length > WINDOW) history.shift();
  const count = new Map();
  history.forEach((s) => s.forEach((k) => count.set(k, (count.get(k) || 0) + 1)));
  const before = new Set(rec.stable);
  rec.stable = [...count].filter(([, n]) => n >= STABLE_HITS).map(([k]) => k);
  const appeared = rec.stable.filter((k) => !before.has(k));

  if (rec.mode === 'mao') {
    // Minha mão: junta as cartas confirmadas ao longo de alguns segundos, enquanto você mexe o leque
    // (o dedo tampa uma, a outra fica borrada). Carta que some por mais de MAO_ESQUECE_MS sai da lista.
    const t = performance.now();
    const vezes = contarRepetidas(dets);
    for (const k of rec.stable) {
      const a = acumulada.get(k) || { n: 1, visto: t, duplas: 0 };
      a.visto = t;
      a.duplas = (vezes.get(k) || 0) >= 2 ? a.duplas + 1 : Math.max(0, a.duplas - 0.25);
      if (a.duplas >= STABLE_HITS) a.n = 2; // duas cartas iguais (2 baralhos), lado a lado, em várias leituras
      acumulada.set(k, a);
    }
    for (const [k, a] of acumulada) if (t - a.visto > MAO_ESQUECE_MS) acumulada.delete(k);
    rec.vistasMao = [...acumulada].flatMap(([k, a]) => Array(a.n).fill(k)).sort();
    const sig = rec.vistasMao.join(',');
    if (sig !== handCandidate) { handCandidate = sig; handSince = t; }
    else if (sig && t - handSince > HAND_SETTLE_MS && sig !== ultimaEnviada && rec.vistasMao.length <= 11) {
      ultimaEnviada = sig;
      rec.log.push({ kind: 'mao', before: rec.hand });
      rec.hand = rec.vistasMao.map((k) => ({ r: k.slice(0, -1), s: k.slice(-1) }));
      save(); emit({ type: 'change', what: 'mao' });
    }
  } else if (rec.mode === 'lixo') {
    // Lixo: cada carta nova que aparece em cima do lixo é salva uma vez (olhar de novo para a mesma não conta de novo).
    for (const k of appeared) {
      if (k === lastLixo) continue;
      if (rec.lixo.filter((c) => keyOf(c) === k).length >= 2) continue; // só existem 2 de cada
      const c = { r: k.slice(0, -1), s: k.slice(-1) };
      rec.lixo.push(c); rec.log.push({ kind: 'lixo', index: rec.lixo.length - 1 });
      lastLixo = k;
      save(); emit({ type: 'change', what: 'lixo', card: c });
    }
  }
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
