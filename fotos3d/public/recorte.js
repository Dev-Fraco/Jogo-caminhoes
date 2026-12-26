// Trabalhador da IA de recorte: recebe uma foto 1024 x 1024 e devolve quanto cada ponto pertence ao objeto (0 a 255).
importScripts('ia/ort.wasm.min.js');
let session;
onmessage = async ({ data }) => {
  try {
    if (data.model) {
      ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('ia/', location.href).href;
      session = await ort.InferenceSession.create(new Uint8Array(data.model), { executionProviders: ['wasm'] });
      postMessage({ ready: true });
      return;
    }
    const N = 1024, n = N * N, x = new Float32Array(n * 3), px = data.pixels;
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = px[i * 4 + c] / 255 - 0.5;
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }), y = out[session.outputNames[0]].data;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i]); }
    const a = new Uint8Array(n);
    for (let i = 0; i < n; i++) a[i] = ((y[i] - lo) / (hi - lo || 1)) * 255;
    postMessage({ id: data.id, alpha: a }, [a.buffer]);
  } catch (e) { postMessage({ id: data.id, error: String(e?.message ?? e) }); }
};
