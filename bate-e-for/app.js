// Bate e For: realidade mista no Quest 3. Você vê 100% a câmera do óculos (passthrough)
// e os objetos 3D flutuam na sua frente. Aponte e aperte (gatilho ou pinça) para agarrar.
import * as THREE from './lib/three.module.min.js';
import { cam, startCamera, analyze } from './light.js';
import { RoomEnvironment } from './lib/RoomEnvironment.js';
import { buildWidgets, SLOTS, glowTexture } from './widgets.js';
import { rec, onRec, startRecognition, estadoAtual } from './recognizer.js';
import { EXEMPLO } from './rules.js';

// Espera a fonte do tema (Plus Jakarta Sans) carregar antes de desenhar os painéis; se a internet demorar, segue com a fonte do sistema.
await Promise.race([
  Promise.all([400, 500, 600, 700, 800].map((w) => document.fonts.load(`${w} 40px "Plus Jakarta Sans"`))).catch(() => {}),
  new Promise((r) => setTimeout(r, 3000)),
]);

const $ = (id) => document.getElementById(id);
const errors = [];
let session = null, preview = false, arSupported = null;

// ---------- cena ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 0); // transparente: o passthrough aparece atrás de tudo
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.domElement.id = 'gl';
renderer.domElement.style.display = ''; // o Three força display:block; quem decide é o CSS
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.01, 30);
camera.position.set(0, 1.5, 0);
// Reflexos suaves nas bordas de vidro e nas cartas.
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 0.8));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(0.5, 3, 1); scene.add(sun);

const widgets = buildWidgets({ reset: () => layout(), exit: () => exit() });
widgets.forEach((w) => scene.add(w));
const pickables = [];
widgets.forEach((w) => (w.userData.pick || []).forEach((m) => { m.userData.root = w; pickables.push(m); }));

// Coloca tudo em volta da sua cabeça, virado para você.
function layout() {
  const head = session ? renderer.xr.getCamera() : camera;
  const pos = new THREE.Vector3(), q = new THREE.Quaternion();
  head.getWorldPosition(pos); head.getWorldQuaternion(q);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
  for (const w of widgets) {
    const [r, u, f] = SLOTS[w.userData.id] || [0, 0, 0.8];
    if (w.parent !== scene) scene.attach(w);
    w.scale.setScalar(1);
    w.position.copy(pos).addScaledVector(right, r).addScaledVector(fwd, f);
    w.position.y += u;
    if (w.userData.id === 'lixo') w.lookAt(pos.x, w.position.y, pos.z); // fica deitado na mesa, só gira para você
    else w.lookAt(pos);
  }
}

// ---------- apontar e agarrar ----------
const ray = new THREE.Raycaster();
const tmpM = new THREE.Matrix4();
function hitFrom(obj) {
  obj.updateMatrixWorld();
  tmpM.identity().extractRotation(obj.matrixWorld);
  ray.ray.origin.setFromMatrixPosition(obj.matrixWorld);
  ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
  const hits = ray.intersectObjects(pickables, false);
  return hits[0] || null;
}

function makePointer(obj, withLine) {
  obj.userData.held = null; obj.userData.scaling = null; obj.userData.hover = null;
  if (withLine) {
    // Raio: violeta na mão, ciano, sumindo até a ponta.
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    g.setAttribute('color', new THREE.Float32BufferAttribute([0.55, 0.36, 0.96, 0.9, 0.13, 0.83, 0.93, 0.05], 4));
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    // Cursor: ponto brilhante + anel onde o raio encosta.
    const dot = new THREE.Group();
    dot.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x22d3ee, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    dot.children[0].scale.setScalar(0.03);
    dot.add(new THREE.Mesh(new THREE.SphereGeometry(0.0035, 12, 8), new THREE.MeshBasicMaterial({ color: 0xeafcff })));
    obj.add(line, dot); obj.userData.line = line; obj.userData.dot = dot;
  }
  return obj;
}

const pointers = [];
function press(p) {
  const h = hitFrom(p);
  if (!h) return;
  if (h.object.userData.button) { h.object.userData.button(); return; }
  if (h.object.userData.click && h.uv && h.object.userData.click(h.uv.x, 1 - h.uv.y)) return; // painel clicável
  const root = h.object.userData.root;
  const other = pointers.find((o) => o !== p && o.userData.held === root);
  if (other) { // segunda mão no mesmo objeto: muda o tamanho
    p.userData.scaling = { root, other, d0: dist(p, other), s0: root.scale.x };
    return;
  }
  p.attach(root);
  p.userData.held = root;
}
function release(p) {
  if (p.userData.held) { scene.attach(p.userData.held); p.userData.held = null; }
  p.userData.scaling = null;
  for (const o of pointers) if (o.userData.scaling && !o.userData.scaling.other.userData.held) o.userData.scaling = null;
}
const va = new THREE.Vector3(), vb = new THREE.Vector3();
const dist = (a, b) => a.getWorldPosition(va).distanceTo(b.getWorldPosition(vb));

for (const i of [0, 1]) {
  const c = makePointer(renderer.xr.getController(i), true);
  c.visible = false;
  c.addEventListener('connected', (e) => { c.userData.src = e.data; c.visible = true; });
  c.addEventListener('disconnected', () => { release(c); c.visible = false; c.userData.src = null; });
  c.addEventListener('selectstart', () => press(c));
  c.addEventListener('selectend', () => release(c));
  c.addEventListener('squeezestart', () => press(c));
  c.addEventListener('squeezeend', () => release(c));
  scene.add(c);
  pointers.push(c);
}

// Prévia na tela (sem óculos): o mouse/dedo faz o papel do controle.
const mouse = makePointer(new THREE.Object3D(), false);
scene.add(mouse);
pointers.push(mouse);
const ndc = new THREE.Vector2(), md = new THREE.Raycaster();
let look = null;
function aimMouse(e) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  md.setFromCamera(ndc, camera);
  mouse.position.copy(camera.position);
  mouse.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), md.ray.direction);
}
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!preview) return;
  aimMouse(e); press(mouse);
  if (!mouse.userData.held) look = { x: e.clientX, y: e.clientY, yaw: camera.rotation.y, pitch: camera.rotation.x };
});
addEventListener('pointermove', (e) => {
  if (!preview) return;
  if (look) {
    camera.rotation.order = 'YXZ';
    camera.rotation.y = look.yaw + (e.clientX - look.x) * 0.004;
    camera.rotation.x = Math.max(-1.2, Math.min(1.2, look.pitch + (e.clientY - look.y) * 0.004));
  }
  aimMouse(e);
});
addEventListener('pointerup', () => { if (preview) { release(mouse); look = null; } });
renderer.domElement.addEventListener('wheel', (e) => {
  const h = mouse.userData.held; if (!h) return;
  h.position.z = Math.max(-4, Math.min(-0.15, h.position.z + e.deltaY * 0.0008)); e.preventDefault();
}, { passive: false });

// ---------- quadro a quadro ----------
const clock = new THREE.Clock();
let hovered = new Set();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
  const now = new Set();
  for (const p of pointers) {
    if (p === mouse && !preview) continue;
    if (p !== mouse && !p.visible) continue;
    const { held, scaling } = p.userData;
    if (scaling) scaling.root.scale.setScalar(Math.max(0.3, Math.min(4, scaling.s0 * dist(p, scaling.other) / scaling.d0)));
    if (held) { // alavanca do controle: empurra para longe / puxa para perto
      const ax = p.userData.src?.gamepad?.axes;
      if (ax && Math.abs(ax[3] || 0) > 0.15) held.position.z = Math.max(-4, Math.min(-0.15, held.position.z + ax[3] * dt * 0.8));
      now.add(held);
    }
    const h = held ? null : hitFrom(p);
    if (h) now.add(h.object.userData.root);
    if (p.userData.line) {
      const len = h ? h.distance : held ? -held.position.z : 1.2;
      p.userData.line.scale.z = len;
      p.userData.dot.position.z = -len;
      p.userData.dot.visible = !!h || !!held;
    }
  }
  for (const w of widgets) if (now.has(w) !== hovered.has(w)) w.userData.hover?.(now.has(w));
  hovered = now;
  for (const w of widgets) w.userData.tick?.(t, dt);
  if (preview && cam.video && !scene.background) { const vt = new THREE.VideoTexture(cam.video); vt.colorSpace = THREE.SRGBColorSpace; scene.background = vt; }
  renderer.render(scene, camera);
});

// Iluminação: continua medindo mesmo dentro da realidade mista.
const luz = widgets.find((w) => w.userData.id === 'luz');
setInterval(() => { const r = analyze(); luz.userData.set(r, cam.error); }, 200);

// Cartas lidas pela câmera → painéis. Enquanto nada foi lido, os painéis mostram o exemplo.
const byId = (id) => widgets.find((w) => w.userData.id === id);
function syncPanels() {
  const real = rec.hand.length > 0 || rec.lixo.length > 0;
  byId('for').userData.setEstado(real ? estadoAtual() : EXEMPLO, !real);
  if (real) byId('historico').userData.setCards(rec.lixo, false);
  else byId('historico').userData.setCards(EXEMPLO.lixo, true);
}
onRec((ev) => { if (ev.type === 'change') syncPanels(); });
syncPanels();
// ?ort=local usa uma cópia local do leitor (para testes); o normal é baixar da CDN.
const ortBase = new URLSearchParams(location.search).get('ort') === 'local' ? new URL('./lib/ort/', location.href).href : undefined;
const startReader = () => { if (cam.video) startRecognition(ortBase ? { ortBase } : {}); };

// ---------- entrar / sair ----------
async function enterXR() {
  try {
    // A sessão precisa ser pedida já no toque do botão; a câmera liga em paralelo.
    const s = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
    startCamera().then(startReader);
    await renderer.xr.setSession(s);
    session = s;
    document.body.classList.add('in-xr');
    s.addEventListener('end', () => { session = null; document.body.classList.remove('in-xr'); report(); });
    setTimeout(layout, 400); // espera a primeira posição da cabeça
  } catch (e) {
    errors.push(`realidade mista: ${e?.name || ''} ${e?.message || e}`);
    $('status').textContent = `Não consegui entrar: ${e?.message || e}`;
  }
  report();
}

async function enterPreview() {
  preview = true;
  document.body.classList.add('preview');
  camera.rotation.set(-0.12, 0, 0);
  layout();
  await startCamera();
  startReader();
  report();
}

function exit() {
  if (session) session.end();
  if (preview) { preview = false; document.body.classList.remove('preview'); scene.background = null; }
}

// ---------- diagnóstico ----------
function report() {
  const tr = cam.stream?.getVideoTracks()[0], st = tr?.getSettings?.() || {};
  $('report').textContent = [
    'Bate e For: diagnóstico',
    `Navegador: ${navigator.userAgent}`,
    `Realidade mista: ${arSupported === null ? 'verificando' : arSupported ? 'sim' : 'não'}`,
    `Câmeras: ${cam.devices.map((d, i) => `[${i}] ${d.label || 'sem nome'}`).join(' | ') || 'nenhuma'}`,
    `Câmera em uso: ${tr ? `${tr.label} ${st.width || '?'}x${st.height || '?'}` : 'nenhuma'}${cam.error ? ` (erro: ${cam.error})` : ''}`,
    `Quadros/s: ${cam.fps ? cam.fps.toFixed(1) : '–'}`,
    cam.m ? `Luz: brilho ${cam.m.mean.toFixed(0)}, contraste ${cam.m.contrast.toFixed(0)}, reflexo ${(cam.m.hot * 100).toFixed(1)}%, nitidez ${cam.m.sharp.toFixed(1)} → ${cam.result?.verdict}` : 'Luz: –',
    `Leitor de cartas: ${rec.status}${rec.ep ? ` (${rec.ep})` : ''}${rec.ms ? `, ${rec.ms} ms por leitura` : ''}${rec.error ? `, erro: ${rec.error}` : ''}`,
    `Mão salva: ${rec.hand.length} cartas · lixo: ${rec.lixo.length}`,
    `Erros: ${errors.join(' || ') || 'nenhum'}`,
  ].join('\n');
}

$('enter').addEventListener('click', enterXR);
$('preview').addEventListener('click', enterPreview);
$('back').addEventListener('click', exit);
$('copy').addEventListener('click', async () => {
  report();
  try { await navigator.clipboard.writeText($('report').textContent); $('copy').textContent = 'Copiado'; }
  catch { $('report').hidden = false; getSelection().selectAllChildren($('report')); }
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

(async () => {
  try { arSupported = !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { arSupported = false; }
  $('enter').disabled = !arSupported;
  $('status').textContent = arSupported ? '' : 'Abra este link no navegador do Meta Quest 3 para entrar na realidade mista. Aqui você só vê a prévia.';
  report();
})();
