// LUME — mundo aberto em VR (Meta Quest). Arquivo principal: carrega tudo, monta o mundo e roda o laço do jogo.
import { THREE, renderer, scene, camera, rig, world, manager, tex, G, Q, perf, settings, readHead, headPos, FOG_COLOR, wind, smooth, lerp } from './core.js';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from '../lib/addons/loaders/DRACOLoader.js';
import { buildTerrain, heightAt, regionAt, WATER_Y, POI } from './terrain.js';
import { skyUniforms, MOON_DIR, moonMesh } from './sky.js';
import { buildFlora, treeLayer, rockLayer, updateGrass, updateFlora, canopyTex, requestGrassRebuild } from './flora.js';
import { buildWater, setUnderwater } from './water.js';
import { initWeather, updateWeather, setWeather, W } from './weather.js';
import { buildWildlife, updateWildlife } from './wildlife.js';
import { updatePlayer, preUpdatePlayer, resetPlayer, resetLook, setLook, hands } from './player.js';
import { initMap, updateUI, onQuality, menuOpen, toggleMenu } from './ui.js';
import { buildCairns, setupFireflies, updateFireflies, debug as ffDebug, cairns } from './fireflies.js';
import { A } from './audio.js';
import { buildTower, updateTower, towerDebug, TOWER } from './tower.js';
import { impostorU, prepareRocks } from './flora.js';
import { buildPlaces, startPlaceSounds, updatePlaces } from './places.js';
import { buildBoats, updateBoats, boatDebug } from './boats.js';
import { buildFauna, updateFauna } from './fauna.js';

// luzes da noite
const hemi = new THREE.HemisphereLight(0x6680b8, 0x262a22, 2.3);
const moonLight = new THREE.DirectionalLight(0xc0d2f4, 3.2);
moonLight.position.copy(MOON_DIR).multiplyScalar(100);
scene.add(hemi, moonLight);

// ---------------------------------------------------------------- carregamento
const T = {
  grass: tex('grass.jpg'), dirt: tex('dirt_color.jpg'), dirtN: tex('dirt_normal.jpg', false), waterN: tex('waternormals.jpg', false),
  barkPine: tex('bark_pine_color.jpg'), barkPineN: tex('bark_pine_normal.jpg', false), barkPineAO: tex('bark_pine_ao.jpg', false),
  barkOak: tex('bark_oak_color.jpg'), barkOakN: tex('bark_oak_normal.jpg', false), barkOakAO: tex('bark_oak_ao.jpg', false),
  leafPine: tex('leaves_pine.png'), leafOak: tex('leaves_oak.png'), leafAsh: tex('leaves_ash.png'), moon: tex('moon.jpg'),
};
moonMesh.material.map = T.moon;
const gltf = new GLTFLoader(manager); const draco = new DRACOLoader(); draco.setDecoderPath('./lib/draco/'); gltf.setDRACOLoader(draco);
const models = {};
for (const n of ['rock1', 'rock2', 'rock3', 'grass', 'fox', 'stork']) gltf.load(`./assets/models/${n}.glb`, (g) => { models[n] = n === 'fox' || n === 'stork' ? g : g.scene; });

const menuEl = document.getElementById('menu'), note = document.getElementById('note'), hudEl = document.getElementById('hud');
const btnVR = document.getElementById('btnVR'), btnAR = document.getElementById('btnAR'), btnDesk = document.getElementById('btnDesk');
let xrSupport = { vr: false, ar: false }, soundsReady = false, assetsReady = false, progress = { a: 0, s: 0 };
const showProgress = () => { if (!G.ready) note.textContent = `Carregando o mundo… ${Math.round((progress.a * 0.7 + progress.s * 0.3) * 100)}%`; };
manager.onProgress = (_u, done, total) => { progress.a = done / total; showProgress(); };
manager.onLoad = () => { assetsReady = true; maybeBuild(); };
A.load((p) => { progress.s = p; showProgress(); }).then(() => { soundsReady = true; maybeBuild(); });

let water = null, terrainU = null;
const ambient = {};
function maybeBuild() {
  if (!assetsReady || !soundsReady || G.ready) return;
  note.textContent = 'Plantando a floresta…';
  setTimeout(async () => {
    models._rocks = await prepareRocks(models);
    const flora = buildFlora(T, models);
    T.rockMap = flora.rocks[0].mat.map;
    const terrain = buildTerrain(T, canopyTex); terrainU = terrain.uniforms;
    water = buildWater(T);
    buildTower();
    buildPlaces(T);
    buildBoats();
    buildFauna(models.stork);
    buildWildlife(models.fox);
    buildCairns(flora.rocks);
    initWeather(hemi, moonLight, terrainU);
    initMap();
    G.ready = true;
    setMode('menu');
    renderer.compile(scene, camera);
    refreshMenu();
  }, 30);
}

async function checkXR() {
  if (!navigator.xr) return;
  const [vr, ar] = await Promise.all([navigator.xr.isSessionSupported('immersive-vr').catch(() => false), navigator.xr.isSessionSupported('immersive-ar').catch(() => false)]);
  xrSupport = { vr, ar }; refreshMenu();
}
function refreshMenu() {
  btnVR.disabled = !G.ready || !xrSupport.vr; btnAR.disabled = !G.ready || !xrSupport.ar; btnDesk.disabled = !G.ready;
  if (!G.ready) return;
  note.textContent = !navigator.xr ? 'WebXR não encontrado: abra esta página no navegador do Meta Quest (precisa ser https).'
    : xrSupport.vr ? 'Use fones ou o áudio do Quest: o som 3D é metade da experiência.' : 'Este navegador não tem VR. Abra no navegador do Meta Quest.';
}
checkXR(); refreshMenu();

// ---------------------------------------------------------------- sons fixos do mundo
function startWorldSounds() {
  if (ambient.started || !A.ctx) return; ambient.started = true;
  startPlaceSounds();
  ambient.fall = A.loop('cachoeira', water.base, { vol: 2.2, ref: 6, roll: 0.9, env: 0.3 });
  ambient.fallTop = A.loop('riacho', water.top, { vol: 0.8, ref: 4, roll: 1 });
  // marolas espalhadas pela margem do lago (as mais próximas de você são as que você ouve)
  ambient.shore = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    for (let r = POI.lago.r * 1.3; r > 5; r -= 1) {
      const x = POI.lago.x + Math.cos(a) * r, z = POI.lago.z + Math.sin(a) * r;
      if (heightAt(x, z) < WATER_Y) { ambient.shore.push(A.loop('marola', new THREE.Vector3(x, WATER_Y + 0.2, z), { vol: 0.9, ref: 2.5, roll: 1.4 })); break; }
    }
  }
}
function updateAmbience() {
  if (!A.ctx) return;
  const x = headPos.x, z = headPos.z, region = regionAt(x, z); G.region = region;
  const lakeD = Math.hypot(x - POI.lago.x, z - POI.lago.z) - POI.lago.r;
  const ar = G.mode === 'ar', menu = G.mode === 'menu';
  const under = G.underwater;
  A.setBed('noite', ar || under ? 0 : (menu ? 0.5 : 0.75) * (1 - W.cur.rain * 0.5) * (region === 'alto' ? 0.4 : 1) * (1 - 0.75 * smooth(5, 50, G.alt || 0)));
  A.setBed('lago', ar || under ? 0 : 0.7 * (1 - smooth(0, 60, lakeD)));
  A.setBed('submerso', under ? 0.9 : 0, 0.15); A.setBed('bolhas', under ? 0.5 : 0, 0.15);
  if (under) { A.setBed('chuva', 0, 0.15); A.setBed('vento', 0, 0.15); }
  // acústica do lugar
  const cliffD = Math.hypot(x - POI.cachoeira.x, z - POI.cachoeira.z);
  if (ar) A.setAcoustics({ forest: 0.3, open: 0, echo: 0 });
  else if (region === 'lago') A.setAcoustics({ forest: 0.15, open: 0.7, echo: cliffD < 140 ? 0.8 : 0.3 });
  else if (region === 'alto') A.setAcoustics({ forest: 0.05, open: 0.9, echo: 0.7 });
  else if (region === 'vale') A.setAcoustics({ forest: 0.2, open: 0.8, echo: 0.5 });
  else A.setAcoustics({ forest: 0.8, open: 0.2, echo: 0.05 });
}

// ---------------------------------------------------------------- modos
function setMode(m) {
  G.mode = m;
  const ar = m === 'ar';
  world.visible = !ar;
  scene.background = ar ? null : FOG_COLOR.clone();
  scene.fog = ar ? null : new THREE.FogExp2(FOG_COLOR.getHex(), 0.022);
  hemi.intensity = ar ? 1.6 : 2.3; moonLight.intensity = ar ? 0.8 : 3.2; initWeather(hemi, moonLight, terrainU);
  if (ar) { rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); } else resetPlayer(0, 2);
  if (m === 'desktop') resetLook();
  setupFireflies(m);
  skyUniforms.uWake.value = 0;
  if (m !== 'menu') startWorldSounds();
  updateGrass(true);
}
onQuality(() => updateGrass(true));

async function enterXR(kind) {
  await A.init();
  try {
    const session = await navigator.xr.requestSession(kind, { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'bounded-floor'] });
    setMode(kind === 'immersive-ar' ? 'ar' : 'vr');
    renderer.setClearColor(0x000000, kind === 'immersive-ar' ? 0 : 1);
    await renderer.xr.setSession(session);
    try { if (session.supportedFrameRates?.includes(72)) await session.updateTargetFrameRate(72); } catch { /* sem escolha de taxa */ }
    menuEl.style.display = 'none'; hudEl.style.display = 'none';
    session.addEventListener('end', () => { menuEl.style.display = 'flex'; setMode('menu'); renderer.setClearColor(0x000000, 1); });
  } catch (err) { note.textContent = 'Não foi possível iniciar: ' + (err?.message || err); }
}
btnVR.onclick = () => enterXR('immersive-vr');
btnAR.onclick = () => enterXR('immersive-ar');
btnDesk.onclick = async () => { await A.init(); setMode('desktop'); menuEl.style.display = 'none'; hudEl.style.display = 'block'; };
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && G.mode === 'desktop') { if (menuOpen()) toggleMenu(false); menuEl.style.display = 'flex'; hudEl.style.display = 'none'; setMode('menu'); }
});

// ---------------------------------------------------------------- laço do jogo
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(raw, 0.05); last = now;
  // desempenho automático no óculos: se perder quadros, desenha menos longe e menos capim; se sobrar, volta
  if (renderer.xr.isPresenting && raw < 0.5) {
    perf.acc += raw; perf.n++;
    if (perf.acc > 1.5) {
      const avg = perf.acc / perf.n, target = 1 / (renderer.xr.getSession()?.frameRate || 72);
      if (avg > target * 1.18 && perf.scale > 0.55) { perf.scale = Math.max(0.55, perf.scale - 0.1); perf.good = 0; requestGrassRebuild(); }
      else if (avg < target * 1.04) { if (++perf.good >= 4 && perf.scale < 1) { perf.scale = Math.min(1, perf.scale + 0.05); perf.good = 0; } }
      else perf.good = 0;
      perf.acc = 0; perf.n = 0;
    }
  }
  G.time += dt; G.dt = dt;
  const t = G.time;
  wind.uTime.value = t; skyUniforms.uTime.value = t;
  if (G.mode === 'menu') { rig.position.set(0, heightAt(0, 2), 2); camera.position.set(0, 1.7, 0); camera.rotation.set(0.06, Math.sin(t * 0.04) * 0.7, 0, 'YXZ'); }
  if (G.ready) {
    preUpdatePlayer();
    if (G.mode !== 'menu') updatePlayer(dt);
    if (G.mode !== 'menu' && G.mode !== 'ar') { updateTower(dt, t); updatePlaces(dt, t, headPos); updateBoats(dt, t); }
    readHead();
    const q = Q();
    impostorU.uNear.value = q.far - 4;
    G.alt = Math.max(0, headPos.y - 1.6 - heightAt(headPos.x, headPos.z)); // altura acima do chão de verdade
    if (G.mode !== 'ar') {
      treeLayer.update(q.hi, q.far); rockLayer.update(q.hi * 1.5, Math.max(q.far, 130));
      updateGrass(); updateFlora(t, G.alt); water.update(t); updateWildlife(dt); updateFauna(dt, t);
      updateWeather(dt, t);
      // lá de cima a neblina rasteira fica embaixo de você: o ar fica mais limpo e se vê longe
      if (scene.fog && !G.underwater) scene.fog.density = 0.022 * q.fog * W.cur.fog * lerp(1, 0.2, smooth(4, 60, G.alt));
    }
    setUnderwater(G.underwater);
    updateFireflies(dt, t, renderer);
    updateUI(dt);
    updateAmbience();
  }
  A.update();
  renderer.render(scene, camera);
});

window.lume = { perf, boatDebug, setLook, towerDebug, TOWER, G, W, A, setWeather, resetPlayer, resetLook, hands, cairns, feed: (s, n = 12) => { for (let i = 0; i < n; i++) ffDebug.feed(s); }, rig, camera, renderer, treeLayer, heightAt, POI, settings };
