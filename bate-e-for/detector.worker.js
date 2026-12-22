// Roda o modelo de cartas (YOLO11n em ONNX) fora da tela principal, para não travar a realidade mista.
// Recebe imagens da câmera, devolve as cartas encontradas: [{ name: '10H', score, box: [x, y, w, h] (0–1) }].
let ort = null, session = null, size = 640, inputName = 'images', names = [];
const CONF = 0.4, IOU = 0.45;

// Nomes das 52 classes do conjunto "Playing Cards" (ordem alfabética, como o modelo foi treinado).
const DEFAULT_NAMES = (() => {
  const ranks = ['10', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'J', 'K', 'Q'];
  return ranks.flatMap((r) => ['C', 'D', 'H', 'S'].map((s) => r + s));
})();

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') await init(m);
    else if (m.type === 'frame') await frame(m);
  } catch (err) {
    self.postMessage({ type: 'error', where: m.type, message: String(err?.message || err) });
    if (m.bitmap) m.bitmap.close?.();
  }
};

async function init({ modelUrl, modelUrlGrande, ortBase, inputSize, simples }) {
  size = inputSize || 640;
  ort = await import(`${ortBase}ort.webgpu.min.mjs`);
  ort.env.wasm.wasmPaths = ortBase;
  ort.env.wasm.numThreads = 1; // sem isolamento entre origens o navegador não deixa usar várias threads
  const t0 = performance.now();
  const baixar = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`modelo de cartas não encontrado (${res.status})`);
    return res.arrayBuffer();
  };
  // Com placa de vídeo (WebGPU) lê a imagem em 960 px: as cartas da mão ficam pequenas na câmera.
  // Sem ela, usa o modelo de 640 px para não ficar lento demais.
  let ep = 'webgpu', buf = null;
  try {
    if (simples || !('gpu' in navigator)) throw new Error('sem WebGPU');
    buf = await baixar(modelUrlGrande || modelUrl);
    session = await ort.InferenceSession.create(buf, { executionProviders: ['webgpu'] });
    if (modelUrlGrande) size = 960;
  } catch {
    ep = 'wasm'; size = inputSize || 640;
    buf = await baixar(modelUrl);
    session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
  }
  inputName = session.inputNames[0];
  names = DEFAULT_NAMES;
  // aquecimento: a 1ª execução é sempre lenta
  await session.run({ [inputName]: new ort.Tensor('float32', new Float32Array(3 * size * size), [1, 3, size, size]) });
  self.postMessage({ type: 'ready', ep, size, loadMs: Math.round(performance.now() - t0), bytes: buf.byteLength });
}

let canvas = null, ctx = null;
async function frame({ bitmap, id }) {
  const t0 = performance.now();
  const W = bitmap.width, H = bitmap.height;
  // "letterbox": encaixa a imagem num quadrado sem distorcer
  const scale = Math.min(size / W, size / H), nw = Math.round(W * scale), nh = Math.round(H * scale);
  const px = Math.floor((size - nw) / 2), py = Math.floor((size - nh) / 2);
  canvas ??= new OffscreenCanvas(size, size);
  ctx ??= canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = 'rgb(114,114,114)'; ctx.fillRect(0, 0, size, size);
  ctx.drawImage(bitmap, px, py, nw, nh);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, size, size).data, n = size * size;
  const input = new Float32Array(3 * n);
  for (let i = 0, p = 0; p < n; i += 4, p++) { input[p] = rgba[i] / 255; input[n + p] = rgba[i + 1] / 255; input[2 * n + p] = rgba[i + 2] / 255; }
  const out = await session.run({ [inputName]: new ort.Tensor('float32', input, [1, 3, size, size]) });
  const t = out[session.outputNames[0]];
  const dets = decode(t.data, t.dims, { scale, px, py, W, H });
  self.postMessage({ type: 'dets', id, dets, ms: Math.round(performance.now() - t0) });
}

// Saída do YOLO11: [1, 4 + classes, N] → caixas (cx, cy, w, h) + nota de cada classe.
export function decode(data, dims, { scale, px, py, W, H }) {
  const C = dims[1] - 4, N = dims[2];
  const cand = [];
  for (let i = 0; i < N; i++) {
    let best = 0, cls = -1;
    for (let c = 0; c < C; c++) { const s = data[(4 + c) * N + i]; if (s > best) { best = s; cls = c; } }
    if (best < CONF) continue;
    const cx = data[i], cy = data[N + i], w = data[2 * N + i], h = data[3 * N + i];
    const x = (cx - w / 2 - px) / scale, y = (cy - h / 2 - py) / scale;
    cand.push({ cls, score: best, box: [x / W, y / H, w / scale / W, h / scale / H] });
  }
  cand.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const d of cand) if (!keep.some((k) => k.cls === d.cls && iou(k.box, d.box) > IOU)) keep.push(d);
  return keep.map((d) => ({ name: names[d.cls] ?? String(d.cls), score: d.score, box: d.box }));
}

function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a[2] * a[3] + b[2] * b[3] - inter + 1e-9);
}
