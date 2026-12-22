// Câmera do Quest (passthrough) em segundo plano + medidor de iluminação.
// A imagem da câmera NÃO é mostrada: você já vê a mesa pelo passthrough. Ela só alimenta as análises.

export const cam = { stream: null, video: null, devices: [], fps: 0, error: null, m: null, result: null };

let ligando = null;
export function startCamera() { return (ligando ??= ligar().finally(() => { ligando = null; })); }
async function ligar() {
  if (cam.video) return;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Navegador sem acesso à câmera');
    const probe = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    probe.getTracks().forEach((t) => t.stop());
    cam.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const pick = cam.devices.find((d) => /passthrough|left|esq|environment|back|world/i.test(d.label)) || cam.devices[0];
    const video = { width: { ideal: 1280 }, height: { ideal: 960 }, frameRate: { ideal: 30 } };
    if (pick?.deviceId) video.deviceId = { exact: pick.deviceId };
    cam.stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    const v = document.createElement('video');
    v.playsInline = true; v.muted = true; v.srcObject = cam.stream;
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
    document.body.appendChild(v);
    await v.play();
    cam.video = v; cam.error = null;
    countFps(v);
  } catch (e) {
    cam.error = e?.name === 'NotAllowedError' ? 'Sem permissão da câmera' : (e?.message || String(e));
  }
}

function countFps(v) {
  if (!v.requestVideoFrameCallback) return;
  let n = 0, t0 = performance.now();
  const tick = () => {
    n++;
    const t = performance.now();
    if (t - t0 >= 1000) { cam.fps = (n * 1000) / (t - t0); n = 0; t0 = t; }
    v.requestVideoFrameCallback(tick);
  };
  v.requestVideoFrameCallback(tick);
}

const W = 160, H = 120;
const can = document.createElement('canvas'); can.width = W; can.height = H;
const ctx = can.getContext('2d', { willReadFrequently: true });
const gray = new Float32Array(W * H);

function measure(v) {
  ctx.drawImage(v, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  let sum = 0, sum2 = 0, hot = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    gray[p] = y; sum += y; sum2 += y * y;
    // Reflexo = pixel estourado (os 3 canais no máximo). O branco das cartas fica abaixo disso e não conta.
    if (d[i] >= 252 && d[i + 1] >= 252 && d[i + 2] >= 252) hot++;
  }
  const n = W * H, mean = sum / n;
  let lap = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x;
    lap += Math.abs(4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - W] - gray[p + W]);
  }
  return { mean, contrast: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), hot: hot / n, sharp: lap / ((W - 2) * (H - 2)) };
}

// Limites iniciais: serão ajustados com as fotos da sua mesa.
function classify(m, fps) {
  const tips = []; let s = 0, score = 100;
  const add = (lvl, t) => { tips.push(t); s = Math.max(s, lvl); score -= lvl === 2 ? 35 : 12; };
  if (m.mean < 50) add(2, 'Muito escuro: acenda mais uma luz');
  else if (m.mean < 85) add(1, 'Um pouco escuro');
  if (m.mean > 215) add(2, 'Claro demais');
  if (m.hot > 0.06) add(2, 'Reflexo forte nas cartas');
  else if (m.hot > 0.015) add(1, 'Um pouco de reflexo');
  if (m.contrast < 22) add(2, 'Pouco contraste');
  if (m.sharp < 3) add(1, 'Imagem tremida');
  if (fps && fps < 10) add(1, 'Câmera lenta');
  return { score: Math.max(5, score), s: ['ok', 'mid', 'bad'][s], verdict: ['Luz boa', 'Luz razoável', 'Luz ruim'][s], tips: tips.length ? tips : ['Pronto para ler as cartas'] };
}

export function analyze() {
  const v = cam.video;
  if (!v || v.readyState < 2) return null;
  const raw = measure(v);
  cam.m = cam.m ? Object.fromEntries(Object.keys(raw).map((k) => [k, cam.m[k] + 0.3 * (raw[k] - cam.m[k])])) : raw;
  cam.result = classify(cam.m, cam.fps);
  return cam.result;
}
