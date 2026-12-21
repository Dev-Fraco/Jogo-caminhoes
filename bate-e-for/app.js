// Bate e For, etapa 1: câmera do Quest 3 + medidor de iluminação + painel em realidade mista.
import * as THREE from './lib/three.module.min.js';

const $ = (id) => document.getElementById(id);
const ui = { start: $('start'), cam: $('cam'), xr: $('xr'), msg: $('msg'), stage: $('stage'), light: $('light'),
  verdict: $('verdict'), tips: $('tips'), meters: $('meters'), report: $('report'), copy: $('copy') };

const state = { stream: null, video: null, devices: [], errors: [], m: null, result: null, fps: 0, xrAR: null, xrUsed: false };
const say = (t) => { ui.msg.textContent = t; };
const logErr = (where, e) => { state.errors.push(`${where}: ${e?.name || ''} ${e?.message || e}`.trim()); renderReport(); };

// ---------- Câmera ----------
async function listCameras() {
  const all = await navigator.mediaDevices.enumerateDevices();
  state.devices = all.filter((d) => d.kind === 'videoinput');
  ui.cam.innerHTML = state.devices.map((d, i) => `<option value="${i}">${esc(d.label || `Câmera ${i + 1}`)}</option>`).join('');
  ui.cam.hidden = state.devices.length < 2;
}

function pickDefault() {
  // No Quest as câmeras de passthrough costumam aparecer como duas; preferimos uma que pareça "de fora" (ambiente).
  const i = state.devices.findIndex((d) => /passthrough|left|esq|environment|back|world|traseira/i.test(d.label));
  return i >= 0 ? i : 0;
}

async function openCamera(index) {
  stopCamera();
  const dev = state.devices[index];
  const video = { width: { ideal: 1280 }, height: { ideal: 960 }, frameRate: { ideal: 30 } };
  if (dev?.deviceId) video.deviceId = { exact: dev.deviceId }; else video.facingMode = 'environment';
  const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
  state.stream = stream;
  const v = document.createElement('video');
  v.playsInline = true; v.muted = true; v.autoplay = true; v.srcObject = stream;
  await v.play();
  state.video = v;
  ui.stage.replaceChildren(v);
  if (xr.renderer) setVideoTexture(v);
  countFps(v);
}

function stopCamera() {
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
}

async function start() {
  ui.start.disabled = true;
  say('Pedindo permissão para a câmera…');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador não oferece acesso à câmera (getUserMedia).');
    // 1º pedido genérico: só depois da permissão os nomes das câmeras aparecem.
    const probe = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    probe.getTracks().forEach((t) => t.stop());
    await listCameras();
    if (!state.devices.length) throw new Error('Nenhuma câmera encontrada.');
    const i = pickDefault();
    ui.cam.value = String(i);
    await openCamera(i);
    say(state.devices.length > 1 ? 'Câmera ligada. Se a imagem não for a da sua mesa, troque a câmera na lista.' : 'Câmera ligada.');
    ui.start.textContent = 'Reiniciar câmera';
  } catch (e) {
    logErr('câmera', e);
    say(e?.name === 'NotAllowedError'
      ? 'Permissão negada. No Quest: Configurações > Privacidade > Permissões > Câmera do headset, e permita para o navegador. Depois recarregue a página.'
      : `Não consegui ligar a câmera: ${e?.message || e}`);
  } finally {
    ui.start.disabled = false;
    renderReport();
  }
}

function countFps(v) {
  if (!v.requestVideoFrameCallback) return;
  let n = 0, t0 = performance.now();
  const tick = () => {
    if (state.video !== v) return;
    n++;
    const t = performance.now();
    if (t - t0 >= 1000) { state.fps = (n * 1000) / (t - t0); n = 0; t0 = t; }
    v.requestVideoFrameCallback(tick);
  };
  v.requestVideoFrameCallback(tick);
}

// ---------- Análise da iluminação ----------
const W = 160, H = 120;
const can = document.createElement('canvas'); can.width = W; can.height = H;
const ctx = can.getContext('2d', { willReadFrequently: true });
const gray = new Float32Array(W * H);

function measure(v) {
  if (!v || v.readyState < 2) return null;
  ctx.drawImage(v, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  let sum = 0, sum2 = 0, hot = 0, dark = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    gray[p] = y; sum += y; sum2 += y * y;
    if (y > 245) hot++; else if (y < 20) dark++;
  }
  const n = W * H, mean = sum / n;
  let lap = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x;
    lap += Math.abs(4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - W] - gray[p + W]);
  }
  return { mean, contrast: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), hot: hot / n, dark: dark / n,
    sharp: lap / ((W - 2) * (H - 2)) };
}

function smooth(prev, next, a = 0.3) {
  if (!prev) return next;
  const o = {};
  for (const k in next) o[k] = prev[k] + a * (next[k] - prev[k]);
  return o;
}

// Limites iniciais: serão ajustados com as fotos da sua mesa.
function classify(m, fps) {
  const tips = []; let s = 0; // 0 boa, 1 razoável, 2 ruim
  const add = (lvl, t) => { tips.push(t); s = Math.max(s, lvl); };
  if (m.mean < 50) add(2, 'Muito escuro: acenda mais uma luz em cima da mesa.');
  else if (m.mean < 85) add(1, 'Um pouco escuro: mais luz ajuda a ler as cartas.');
  if (m.mean > 215) add(2, 'Claro demais: a imagem está estourada.');
  if (m.hot > 0.12) add(2, 'Reflexo forte: tem luz batendo direto nas cartas. Mude a lâmpada de lugar ou incline as cartas.');
  else if (m.hot > 0.04) add(1, 'Um pouco de reflexo nas cartas.');
  if (m.contrast < 22) add(2, 'Pouco contraste: a cena está "lavada". Uma toalha escura na mesa ajuda muito.');
  else if (m.contrast < 35) add(1, 'Contraste baixo.');
  if (m.sharp < 3) add(1, 'Imagem tremida ou fora de foco: segure a cabeça parada ou chegue mais perto.');
  if (fps && fps < 10) add(1, `Câmera lenta (${fps.toFixed(0)} quadros/s).`);
  const verdict = ['Iluminação boa', 'Iluminação razoável', 'Iluminação ruim'][s];
  if (!tips.length) tips.push('Tudo certo para ler as cartas.');
  return { s: ['ok', 'mid', 'bad'][s], verdict, tips };
}

const METERS = [
  { k: 'mean', label: 'Brilho', max: 255, fmt: (v) => v.toFixed(0) },
  { k: 'contrast', label: 'Contraste', max: 80, fmt: (v) => v.toFixed(0) },
  { k: 'hot', label: 'Reflexo', max: 0.3, fmt: (v) => `${(v * 100).toFixed(1)}%` },
  { k: 'sharp', label: 'Nitidez', max: 20, fmt: (v) => v.toFixed(1) },
];
ui.meters.innerHTML = METERS.map((x) => `<span>${x.label}</span><span class="bar"><i id="bar-${x.k}"></i></span><span id="val-${x.k}">–</span>`).join('');

function tickAnalysis() {
  const raw = measure(state.video);
  if (!raw) return;
  state.m = smooth(state.m, raw);
  state.result = classify(state.m, state.fps);
  const r = state.result;
  ui.light.dataset.s = r.s;
  ui.verdict.textContent = r.verdict;
  ui.tips.innerHTML = r.tips.map((t) => `<li>${esc(t)}</li>`).join('');
  for (const x of METERS) {
    const v = state.m[x.k];
    $(`bar-${x.k}`).style.width = `${Math.min(100, (v / x.max) * 100)}%`;
    $(`val-${x.k}`).textContent = x.fmt(v);
  }
  if (xr.session) drawPanel();
}
setInterval(tickAnalysis, 160); // setInterval (não requestAnimationFrame): continua rodando dentro da realidade mista
setInterval(renderReport, 2000);

// ---------- Realidade mista (WebXR + Three.js) ----------
const xr = { renderer: null, scene: null, camera: null, panel: null, vid: null, videoTex: null, statusTex: null, statusCan: null, session: null };

async function checkXR() {
  try { state.xrAR = !!(await navigator.xr?.isSessionSupported('immersive-ar')); }
  catch (e) { state.xrAR = false; logErr('webxr', e); }
  ui.xr.disabled = !state.xrAR;
  if (!state.xrAR) ui.xr.title = 'Este navegador não oferece realidade mista (WebXR immersive-ar).';
  renderReport();
}

function buildScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x000000, 0); // fundo transparente = passthrough aparece
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.domElement.style.display = 'none';
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20);

  const panel = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.66), new THREE.MeshBasicMaterial({ color: 0x0e3b2c, transparent: true, opacity: 0.85 }));
  frame.position.set(0, -0.05, -0.002);
  panel.add(frame);

  const vid = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.375), new THREE.MeshBasicMaterial({ color: 0x145a41 }));
  vid.position.y = 0.06;
  panel.add(vid);

  const statusCan = document.createElement('canvas'); statusCan.width = 1000; statusCan.height = 460;
  const statusTex = new THREE.CanvasTexture(statusCan);
  statusTex.colorSpace = THREE.SRGBColorSpace;
  const status = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.23), new THREE.MeshBasicMaterial({ map: statusTex, transparent: true }));
  status.position.y = -0.25;
  panel.add(status);
  scene.add(panel);

  // Gatilho do controle ou pinça com a mão: traz o painel para a frente de novo.
  for (const i of [0, 1]) renderer.xr.getController(i).addEventListener('select', placePanel);

  renderer.setAnimationLoop(() => renderer.render(scene, camera));
  Object.assign(xr, { renderer, scene, camera, panel, vid, statusTex, statusCan });
  if (state.video) setVideoTexture(state.video);
}

function setVideoTexture(v) {
  xr.videoTex?.dispose();
  xr.videoTex = new THREE.VideoTexture(v);
  xr.videoTex.colorSpace = THREE.SRGBColorSpace;
  xr.vid.material.map = xr.videoTex;
  xr.vid.material.color.set(0xffffff);
  xr.vid.material.needsUpdate = true;
}

function placePanel() {
  const cam = xr.renderer.xr.getCamera();
  const pos = new THREE.Vector3(), q = new THREE.Quaternion();
  cam.getWorldPosition(pos); cam.getWorldQuaternion(q);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  // 70 cm à frente, um pouco abaixo dos olhos (em cima da mesa), virado para você e inclinado.
  xr.panel.position.copy(pos).addScaledVector(fwd, 0.7);
  xr.panel.position.y -= 0.25;
  xr.panel.lookAt(pos.x, pos.y, pos.z);
}

function drawPanel() {
  const c = xr.statusCan.getContext('2d'), r = state.result;
  const color = { ok: '#3ddc84', mid: '#ffc83d', bad: '#ff5a4e' }[r?.s] || '#b9cfc4';
  c.clearRect(0, 0, 1000, 460);
  c.fillStyle = '#0a2a1f'; c.beginPath(); c.roundRect(0, 0, 1000, 460, 28); c.fill();
  c.strokeStyle = color; c.lineWidth = 10; c.stroke();
  c.fillStyle = color; c.beginPath(); c.arc(60, 66, 26, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#f4f1e8'; c.font = 'bold 54px system-ui, sans-serif'; c.textBaseline = 'middle';
  c.fillText(r?.verdict || 'Aguardando câmera', 105, 68);
  c.font = '34px system-ui, sans-serif'; c.fillStyle = '#d8e6de';
  let y = 140;
  for (const t of (r?.tips || [])) for (const line of wrap(c, t, 920)) { if (y < 330) c.fillText(line, 40, y); y += 44; }
  if (state.m) {
    c.font = '28px system-ui, sans-serif'; c.fillStyle = '#b9cfc4';
    c.fillText(METERS.map((x) => `${x.label} ${x.fmt(state.m[x.k])}`).join('   ·   ') + (state.fps ? `   ·   ${state.fps.toFixed(0)} q/s` : ''), 40, 410);
  }
  xr.statusTex.needsUpdate = true;
}

function wrap(c, text, max) {
  const out = []; let line = '';
  for (const w of text.split(' ')) {
    const t = line ? `${line} ${w}` : w;
    if (c.measureText(t).width > max && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

async function enterXR() {
  if (xr.session) { xr.session.end(); return; }
  try {
    if (!xr.renderer) buildScene();
    const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
    await xr.renderer.xr.setSession(session);
    xr.session = session; state.xrUsed = true;
    ui.xr.textContent = 'Sair da realidade mista';
    drawPanel();
    setTimeout(placePanel, 300); // espera a primeira pose da cabeça
    session.addEventListener('end', () => { xr.session = null; ui.xr.textContent = 'Entrar na realidade mista'; renderReport(); });
  } catch (e) {
    logErr('realidade mista', e);
    say(`Não consegui entrar na realidade mista: ${e?.message || e}`);
  }
}

// ---------- Relatório ----------
function renderReport() {
  const t = state.stream?.getVideoTracks()[0], st = t?.getSettings?.() || {};
  const lines = [
    'Bate e For: teste da câmera (etapa 1)',
    `Navegador: ${navigator.userAgent}`,
    `Realidade mista (immersive-ar): ${state.xrAR === null ? 'verificando' : state.xrAR ? 'sim' : 'não'}${state.xrUsed ? ' (entrou)' : ''}`,
    `Câmeras: ${state.devices.length ? state.devices.map((d, i) => `[${i}] ${d.label || 'sem nome'}`).join(' | ') : 'nenhuma listada'}`,
    `Câmera em uso: ${t ? `${t.label} ${st.width || '?'}x${st.height || '?'} ${st.frameRate ? st.frameRate.toFixed(0) + 'fps pedido' : ''}` : 'nenhuma'}`,
    `Quadros/s medidos: ${state.fps ? state.fps.toFixed(1) : '–'}`,
    state.m ? `Medidas: ${METERS.map((x) => `${x.label} ${x.fmt(state.m[x.k])}`).join(', ')}` : 'Medidas: –',
    `Resultado: ${state.result ? state.result.verdict : '–'}`,
    `Erros: ${state.errors.length ? state.errors.join(' || ') : 'nenhum'}`,
  ];
  ui.report.textContent = lines.join('\n');
}

async function copyReport() {
  renderReport();
  try { await navigator.clipboard.writeText(ui.report.textContent); say('Relatório copiado. Cole na conversa com o Claude.'); }
  catch { getSelection().selectAllChildren(ui.report); say('Não consegui copiar sozinho: o texto ficou selecionado, copie manualmente.'); }
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

ui.start.addEventListener('click', start);
ui.cam.addEventListener('change', async () => {
  try { await openCamera(Number(ui.cam.value)); say('Câmera trocada.'); } catch (e) { logErr('trocar câmera', e); say(`Não consegui trocar: ${e?.message || e}`); }
  renderReport();
});
ui.xr.addEventListener('click', enterXR);
ui.copy.addEventListener('click', copyReport);
checkXR();
renderReport();
