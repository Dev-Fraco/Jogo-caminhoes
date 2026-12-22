// Bate e For: realidade mista no Quest 3. Você vê 100% a câmera do óculos (passthrough)
// e os objetos 3D flutuam na sua frente. Aponte e aperte (gatilho ou pinça) para agarrar.
import * as THREE from './lib/three.module.min.js';
import { cam, startCamera, analyze } from './light.js';
import { RoomEnvironment } from './lib/RoomEnvironment.js';
import { buildWidgets, glowTexture } from './widgets.js';
import { rec, onRec, startRecognition, keyOf, pump, setLimiteMao, esquecerCarta, esquecerMao } from './recognizer.js';
import { construirPaineis, SLOTS, VISIVEIS_PADRAO, VERSAO_LAYOUT } from './paineis.js';
import { cartasNoAr } from './cartas-no-ar.js';
import { Partida } from './core/partida.js';
import { Acervo } from './core/acervo/acervo.js';
import { armazemIDB, armazemMemoria } from './core/acervo/armazem.js';
import { ligarTelaMemoria } from './memoria-ui.js';
import { paraObjeto, nome } from './core/cartas.js';
import { isTrinca } from './core/regras.js';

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
// Nitidez no óculos: desenha a imagem maior que o padrão e sem foveação (as bordas ficam tão nítidas quanto o centro).
renderer.xr.setFramebufferScaleFactor(1.3);
renderer.xr.setFoveation(0);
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

// ---------- núcleo do jogo (regras, memória, probabilidades, IA) ----------
// Memória de longo prazo (IndexedDB do navegador; cresce até o espaço do aparelho).
let acervo;
try { acervo = await new Acervo(globalThis.indexedDB ? armazemIDB() : armazemMemoria()).iniciar(); }
catch (e) { errors.push(`acervo: ${e?.message || e} (usando memória temporária)`); acervo = await new Acervo(armazemMemoria()).iniciar(); }
navigator.storage?.persist?.().catch(() => {}); // pede para o navegador não apagar o acervo quando faltar espaço
const partida = new Partida({ acervo });
if (!partida.ativa) partida.nova({ jogadores: ['Você', 'Jogador 2', 'Jogador 3'], eu: 0, primeiro: 0 });
partida.processarPendentes(); // termina de arquivar o que ficou pendente se o app fechou de repente
partida.carregarContexto();
ligarTelaMemoria(acervo, partida);
let widgets = [];
const byId = (id) => widgets.find((w) => w.userData.id === id);
const ctx = {
  partida,
  analise: (compras = 1) => partida.analise(compras),
  visao: () => ({ vistas: rec.vistasMao, temCam: !!cam.video, status: rec.status, pausa: rec.mode === 'pausa' }),
  visivel: (id) => byId(id)?.visible ?? false,
  alternar: (id) => setVisivel(id, !ctx.visivel(id), true),
  arrumar: () => layout(true),
  cadastrados: [],
  sair: () => exit(),
};

widgets = [...buildWidgets({ desfazer: () => partida.desfazer(), partida: () => setVisivel('partida', true, true) }), ...construirPaineis(ctx), cartasNoAr(ctx)];
widgets.forEach((w) => scene.add(w));
const pickables = [];
widgets.forEach((w) => (w.userData.pick || []).forEach((m) => { m.userData.root = w; pickables.push(m); }));

// ---------- layout: o que está aberto e onde (salvo no aparelho) ----------
// As posições são guardadas em relação à sua cabeça no momento em que tudo foi arrumado;
// na próxima vez os painéis voltam ao mesmo lugar em volta de você.
let salvo = partida.banco.layout() || {};
if (salvo.versao !== VERSAO_LAYOUT) salvo = { versao: VERSAO_LAYOUT };
const abertos = new Set(salvo.abertos || VISIVEIS_PADRAO);
const ancora = { pos: new THREE.Vector3(), yaw: 0, ok: false };
const EIXO_Y = new THREE.Vector3(0, 1, 0);
widgets.forEach((w) => { w.visible = abertos.has(w.userData.id); w.userData.fechar = () => setVisivel(w.userData.id, false, true); });
function setVisivel(id, on, salvar) {
  const w = byId(id); if (!w) return;
  if (on && !w.visible && ancora.ok) colocar(w, true); // abre na sua frente
  w.visible = on;
  if (on) abertos.add(id); else abertos.delete(id);
  if (on) w.userData.sujo?.();
  byId('menu')?.userData.sujo?.();
  if (salvar) salvarLayout();
}
function lerCabeca() {
  const head = session ? renderer.xr.getCamera() : camera;
  const pos = new THREE.Vector3(), q = new THREE.Quaternion();
  head.getWorldPosition(pos); head.getWorldQuaternion(q);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  return { pos, yaw: Math.atan2(-fwd.x, -fwd.z) };
}
function colocar(w, naFrente = false) {
  const id = w.userData.id;
  const ref = naFrente ? lerCabeca() : ancora;
  const [r, u, f] = naFrente ? [0, -0.02, 0.6] : (SLOTS[id] || [0, 0, 0.8]);
  const fwd = new THREE.Vector3(-Math.sin(ref.yaw), 0, -Math.cos(ref.yaw));
  const right = new THREE.Vector3().crossVectors(fwd, EIXO_Y);
  if (w.parent !== scene) scene.attach(w);
  w.scale.setScalar(1);
  w.position.copy(ref.pos).addScaledVector(right, r).addScaledVector(fwd, f);
  w.position.y += u;
  if (id === 'lixo') w.lookAt(ref.pos.x, w.position.y, ref.pos.z); // fica deitado na mesa, só gira para você
  else w.lookAt(ref.pos);
}
// Coloca tudo em volta da sua cabeça. padrao = true ignora o layout salvo (botão Arrumar).
function layout(padrao = false) {
  const c = lerCabeca();
  ancora.pos.copy(c.pos); ancora.yaw = c.yaw; ancora.ok = true;
  const giro = new THREE.Quaternion().setFromAxisAngle(EIXO_Y, ancora.yaw);
  for (const w of widgets) {
    const s = !padrao && salvo.pos?.[w.userData.id];
    if (s) {
      if (w.parent !== scene) scene.attach(w);
      w.position.fromArray(s.p).applyAxisAngle(EIXO_Y, ancora.yaw).add(ancora.pos);
      w.quaternion.copy(giro).multiply(new THREE.Quaternion().fromArray(s.q));
      w.scale.setScalar(s.s || 1);
    } else colocar(w);
  }
  if (padrao) salvarLayout();
}
function salvarLayout() {
  if (!ancora.ok) return;
  const inv = new THREE.Quaternion().setFromAxisAngle(EIXO_Y, -ancora.yaw);
  const pos = {};
  for (const w of widgets) {
    if (w.parent !== scene) continue;
    pos[w.userData.id] = { p: w.position.clone().sub(ancora.pos).applyAxisAngle(EIXO_Y, -ancora.yaw).toArray(), q: inv.clone().multiply(w.quaternion).toArray(), s: w.scale.x };
  }
  salvo.pos = pos; salvo.abertos = [...abertos]; salvo.versao = VERSAO_LAYOUT;
  partida.banco.gravarLayout(salvo);
}

// ---------- apontar e agarrar ----------
const ray = new THREE.Raycaster();
const tmpM = new THREE.Matrix4();
const visivelDeVerdade = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
function hitFrom(obj) {
  obj.updateMatrixWorld();
  tmpM.identity().extractRotation(obj.matrixWorld);
  ray.ray.origin.setFromMatrixPosition(obj.matrixWorld);
  ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
  const hits = ray.intersectObjects(pickables, false).filter((h) => visivelDeVerdade(h.object));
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
  if (p.userData.held) { scene.attach(p.userData.held); p.userData.held = null; salvarLayout(); }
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
  for (const w of widgets) if (w.visible) w.userData.tick?.(t, dt);
  if (preview && cam.video && !scene.background) { const vt = new THREE.VideoTexture(cam.video); vt.colorSpace = THREE.SRGBColorSpace; scene.background = vt; }
  pump(); // leitura das cartas no ritmo do desenho (funciona dentro da realidade mista)
  renderer.render(scene, camera);
});

// Iluminação: continua medindo mesmo dentro da realidade mista.
const luz = widgets.find((w) => w.userData.id === 'luz');
setInterval(() => { const r = analyze(); luz.userData.set(r, cam.error); }, 200);

// ---------- câmera → eventos da partida ----------
// O leitor confirma as cartas; o núcleo decide o que aquilo significa (compra, descarte…) pela vez de cada um.
const confianca = () => { const s = rec.now.filter((d) => d.score >= 0.5).map((d) => d.score); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0.5; };
const aviso = (texto) => rec.listeners.forEach((f) => f({ type: 'aviso', texto }));
// Quantas cartas a sua mão pode ter agora (uma a mais na sua vez de comprar: a carta nova).
const tamMao = () => { const e = partida.estado; if (!e) return 10; const n = e.maos[e.eu].n; return n + (e.vez === e.eu && e.fase === 'comprar' ? 1 : 0); };
setLimiteMao(tamMao);
const sujarMesa = () => { byId('mesa')?.userData.sujo?.(); byId('ar')?.userData.sujo?.(); };
onRec((ev) => { if (ev.type === 'change' || ev.type === 'status' || ev.type === 'mode') sujarMesa(); });
setInterval(sujarMesa, 1000); // estado da câmera
let maoTimer = null;
onRec((ev) => {
  if (ev.type !== 'change') return;
  let i = null;
  if (ev.what === 'mao') {
    // espera a lista parar de mudar por um instante; só manda ao núcleo quando a mão está completa
    clearTimeout(maoTimer);
    maoTimer = setTimeout(() => {
      const e = partida.estado, cartas = rec.vistasMao;
      if (!e || cartas.length < e.maos[e.eu].n) return;
      const r = partida.daCameraMao(cartas, confianca());
      if (r?.aviso) aviso(r.aviso); else if (r?.obs) aviso(r.obs);
    }, 700);
    return;
  }
  if (ev.what === 'lixo') i = partida.daCameraLixo(keyOf(ev.card), confianca());
  if (i?.aviso) aviso(i.aviso);
  else if (i?.obs) aviso(i.obs);
});
// Análise do núcleo no formato que o painel "Chance do For" desenha
const paraPainelFor = (compras) => {
  const a = partida.analise(compras);
  if (!a) return { jogos: [], good: 0, pool: 0, chance: 0, aviso: 'Comece uma partida' };
  const f = a.for;
  if (f.saiu) return { jogos: [], good: 0, pool: Math.round(f.total), chance: 0, aviso: `O for já saiu: ${a.estado.jogadores[f.saiu.jogador]} fez com ${nome(f.saiu.carta)}` };
  if (!a.minhaMao.conhecida) return { jogos: [], good: 0, pool: Math.round(f.total), chance: 0, aviso: 'Mostre sua mão para a câmera' };
  return {
    jogos: f.jogos.map((g) => ({ jogo: g.jogo.map(paraObjeto), tipo: isTrinca(g.jogo) ? 'trinca' : 'sequência', outs: g.outs.map((o) => ({ carta: paraObjeto(o.carta), restam: o.restam, saiu: o.saiu })), good: g.bons, chance: g.chance })),
    good: f.bons, pool: Math.round(f.total), chance: f.chance, draws: compras,
  };
};
// Partida mudou → atualiza a memória do leitor e todos os painéis
function sincronizar(ev) {
  const e = partida.estado;
  if (e) {
    rec.hand = e.maos[e.eu].conhecidas.map((c) => paraObjeto(c.c));
    rec.lixo = e.lixo.map(paraObjeto);
  }
  if (ev?.tipo === 'recusado' && ev.evento?.origem === 'camera') aviso(`Não registrei: ${ev.motivo}`);
  byId('for').userData.setFonte(paraPainelFor);
  byId('historico').userData.setCards(rec.lixo, false);
  widgets.forEach((w) => w.userData.sujo?.());
}
partida.on(sincronizar);
partida.on((ev) => {
  const e = partida.estado;
  if (ev?.tipo === 'nova' || ev?.tipo === 'apagada') esquecerMao();
  if (ev?.tipo === 'evento' && ev.evento?.tipo === 'descarte' && e && ev.evento.jogador === e.eu && ev.evento.carta) esquecerCarta(ev.evento.carta);
});
const lerCadastro = async () => { ctx.cadastrados = (await acervo.listarJogadores()).map((j) => j.nome); byId('partida')?.userData.sujo?.(); };
partida.on((ev) => { if (ev?.tipo === 'contexto' || ev?.tipo === 'aprendeu') lerCadastro(); });
lerCadastro();
globalThis.befPartida = partida; globalThis.befRec = rec; // para diagnóstico e testes
globalThis.befUI = { mostrar: (id, on = true) => setVisivel(id, on, false), arrumar: () => layout(true), imagem: (id) => byId(id)?.userData.face?.tex.image.toDataURL() };
sincronizar();
// ?ort=local usa uma cópia local do leitor (para testes); o normal é baixar da CDN.
const ortBase = new URLSearchParams(location.search).get('ort') === 'local' ? new URL('./lib/ort/', location.href).href : undefined;
const startReader = () => startRecognition(ortBase ? { ortBase } : {});

// ---------- preparar antes de entrar ----------
// No Quest o pedido de permissão da câmera pode não aparecer dentro da realidade mista,
// então a câmera e o leitor são ligados aqui na tela inicial.
function mostrarPreparo() {
  const camTxt = cam.video ? 'Câmera: ligada ✓' : cam.error ? `Câmera: ${cam.error}` : 'Câmera: desligada';
  const lt = rec.status === 'pronto' ? `Leitor: pronto ✓ (${rec.ep === 'webgpu' ? 'placa de vídeo' : 'modo simples'}, ${rec.size || 640} px${rec.ms ? `, ${rec.ms} ms` : ''})`
    : rec.status === 'carregando' ? 'Leitor: carregando… (na 1ª vez baixa uns 20 MB)' : rec.status === 'erro' ? `Leitor: erro (${rec.error})` : 'Leitor: desligado';
  $('prep').textContent = `${camTxt} · ${lt}`;
  $('ligar').textContent = cam.video ? 'Câmera ligada ✓' : '1. Ligar câmera e leitor';
}
async function preparar() {
  startReader();
  mostrarPreparo();
  await startCamera();
  mostrarPreparo(); report();
}
onRec((ev) => { if (ev.type === 'status' || ev.type === 'dets') mostrarPreparo(); });
setInterval(mostrarPreparo, 1000);
$('ligar').addEventListener('click', preparar);
// Se a permissão já foi dada antes, liga sozinho.
navigator.permissions?.query({ name: 'camera' }).then((p) => { if (p.state === 'granted') preparar(); }).catch(() => {});

// ---------- entrar / sair ----------
async function enterXR() {
  try {
    // A sessão precisa ser pedida já no toque do botão; a câmera liga em paralelo.
    const s = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
    startReader(); startCamera();
    await renderer.xr.setSession(s);
    session = s;
    document.body.classList.add('in-xr');
    s.addEventListener('end', () => { session = null; document.body.classList.remove('in-xr'); report(); });
    setTimeout(() => layout(), 400); // espera a primeira posição da cabeça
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
  startReader();
  await startCamera();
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
    `Leitor de cartas: ${rec.status}${rec.ep ? ` (${rec.ep}${rec.size ? `, ${rec.size} px` : ''}${rec.motivoSimples ? `, trocou para o modo simples: ${rec.motivoSimples}` : ''})` : ''}${rec.ms ? `, ${rec.ms} ms por leitura` : ''}${rec.error ? `, erro: ${rec.error}` : ''}`,
    `Partida: ${partida.ativa ? `${partida.estado.jogadores.length} jogadores, turno ${partida.estado.turno}, ${partida.log.length} eventos, problemas: ${partida.analise().problemas.join('; ') || 'nenhum'}` : 'nenhuma'}`,
    `Mão: ${rec.hand.length} cartas · lixo: ${rec.lixo.length}`,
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
