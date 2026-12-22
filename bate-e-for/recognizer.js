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
  hand: [], lixo: [], log: [],
  listeners: new Set(),
};
const emit = (ev) => rec.listeners.forEach((f) => f(ev));
export const onRec = (f) => rec.listeners.add(f);

// ---------- memória (sobrevive a recarregar a página) ----------
function save() { try { localStorage.setItem(STORE, JSON.stringify({ hand: rec.hand, lixo: rec.lixo, mode: rec.mode })); } catch {} }
(function load() {
  try { const d = JSON.parse(localStorage.getItem(STORE) || 'null'); if (d) Object.assign(rec, { hand: d.hand || [], lixo: d.lixo || [], mode: d.mode || 'mao' }); } catch {}
})();

export function setMode(m) { rec.mode = m; lastLixo = null; save(); emit({ type: 'mode' }); }
export function undo() {
  const last = rec.log.pop();
  if (last?.kind === 'lixo') { rec.lixo.splice(last.index, 1); lastLixo = null; }
  if (last?.kind === 'mao') rec.hand = last.before;
  save(); emit({ type: 'change', what: 'undo' });
}
export function newGame() { rec.hand = []; rec.lixo = []; rec.log = []; lastLixo = null; save(); emit({ type: 'change', what: 'reset' }); }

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
    // Minha mão: o conjunto de cartas à vista vira a sua mão quando fica parado por um instante.
    const sig = [...rec.stable].sort().join(',');
    if (sig !== handCandidate) { handCandidate = sig; handSince = performance.now(); }
    else if (sig && performance.now() - handSince > HAND_SETTLE_MS && sig !== rec.hand.map(keyOf).sort().join(',') && rec.stable.length <= 10) {
      rec.log.push({ kind: 'mao', before: rec.hand });
      rec.hand = rec.stable.map((k) => ({ r: k.slice(0, -1), s: k.slice(-1) }));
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
let worker = null, busy = false, frameId = 0;
export function startRecognition({ ortBase = ORT_CDN, modelUrl = MODEL, modelUrlGrande = MODEL_GRANDE } = {}) {
  if (worker) return;
  rec.status = 'carregando';
  emit({ type: 'status' });
  worker = new Worker(new URL('./detector.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'ready') { rec.status = 'pronto'; rec.ep = m.ep; rec.size = m.size; emit({ type: 'status' }); }
    else if (m.type === 'dets') { busy = false; rec.ms = m.ms; update(m.dets); }
    else if (m.type === 'error') { busy = false; rec.error = m.message; if (m.where === 'init') rec.status = 'erro'; emit({ type: 'status' }); }
  };
  worker.onerror = (e) => { rec.status = 'erro'; rec.error = e.message || 'falha no leitor'; emit({ type: 'status' }); };
  worker.postMessage({ type: 'init', modelUrl, modelUrlGrande, ortBase, inputSize: 640 });
  setInterval(tick, 50);
}

async function tick() {
  if (busy || rec.status !== 'pronto' || rec.mode === 'pausa') return;
  const v = cam.video;
  if (!v || v.readyState < 2) return;
  busy = true;
  try {
    const bitmap = await createImageBitmap(v);
    worker.postMessage({ type: 'frame', bitmap, id: ++frameId }, [bitmap]);
  } catch (e) { busy = false; rec.error = String(e?.message || e); }
}
