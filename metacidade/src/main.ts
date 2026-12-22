import * as THREE from 'three';
import { CITY } from './config';
import { buildLayout } from './city/layout';
import { buildCity } from './city/buildCity';
import { Shopping } from './city/shopping';
import { TrafficLights } from './city/trafficLights';
import { Traffic } from './city/traffic';
import { Physics } from './physics';
import { Props } from './props';
import { Player } from './player';
import { LocalMarketApi } from './market/api';
import { Buildings, setBuilderAssets } from './market/builder';
import { loadAssets } from './assets';
import { IdbBlobStore, UserAssets } from './market/userAssets';
import { askAddress, Interaction } from './interaction';
import { openForm, toast } from './ui/modal';
import { fmtCents } from './market/types';

const HAZE = 0xc9d6e2;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
document.body.prepend(renderer.domElement);

// Carregamento dos modelos e texturas reais (mostra o progresso na tela inicial).
const btnDesktop = document.getElementById('btn-desktop') as HTMLButtonElement;
btnDesktop.disabled = true;
const setLoading = (f: number) => { btnDesktop.textContent = f < 1 ? `Carregando cidade… ${Math.round(f * 100)}%` : 'Entrar (teclado e mouse)'; };
setLoading(0);
const assets = await loadAssets(renderer, setLoading);
setLoading(1);
btnDesktop.disabled = false;
setBuilderAssets(assets);

const scene = new THREE.Scene();
scene.background = assets.sky;
scene.backgroundRotation.y = 0;
scene.environment = assets.env;
scene.environmentIntensity = 0.9;
scene.fog = new THREE.Fog(HAZE, 160, 650);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 1200);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const SH = 45;
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 260 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
const SUN_DIR = new THREE.Vector3(0.45, 0.8, 0.35).normalize();
scene.add(sun, sun.target);

const layout = buildLayout();
const city = buildCity(layout, assets);
scene.add(city.group);
const lights = new TrafficLights(layout);
scene.add(lights.group);
// Alguns navegadores (ou páginas incorporadas) bloqueiam o localStorage: usa memória nesse caso.
function storage(): Pick<Storage, 'getItem' | 'setItem'> {
  try { const k = '__teste'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; }
  catch { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; }
}
const api = new LocalMarketApi(storage());
const userAssets = new UserAssets(new IdbBlobStore());
// Shopping no Lote Central: a logo do anúncio vem dos arquivos que o dono enviou para o terreno dele.
const shopping = new Shopping(layout, assets, async (ad) => {
  const up = api.lots().get(ad.lotId)?.uploads.find((u) => u.id === ad.logoAssetId);
  if (!up) return null;
  return (await userAssets.texture(up)).image as CanvasImageSource;
});
scene.add(shopping.group);
const physics = new Physics(layout, [...city.pillars, ...lights.pillars, ...shopping.pillars]);
const traffic = new Traffic(80, physics, assets.models.car_hi, assets.models.car_lo);
scene.add(traffic.group);

// Objetos com física perto de onde o jogador nasce e no Lote Central.
const m = layout.mega;
const cones: THREE.Vector3[] = [], boxes: THREE.Vector3[] = [], barriers: THREE.Vector3[] = [];
for (let x = -24; x <= 24; x += 3) cones.push(new THREE.Vector3(x, CITY.CURB + 0.02, m.z1 + 2));
for (let i = 0; i < 3; i++) for (let k = 0; k < 3 - i; k++) boxes.push(new THREE.Vector3(12 + k * 0.6 + i * 0.3, CITY.CURB + 0.02 + i * 0.36, m.z1 - 14));
for (let i = 0; i < 4; i++) boxes.push(new THREE.Vector3(-14 + i * 0.7, CITY.CURB + 0.02, m.z1 - 10));
for (let i = 0; i < 6; i++) barriers.push(new THREE.Vector3(-30 + i * 1.6, CITY.CURB + 0.02, m.z1 - 4));
const props = new Props(physics, { cones, boxes, barriers }, { box: assets.models.cardboard_box_01, barrier: assets.models.concrete_road_barrier });
scene.add(props.group);

const player = new Player(camera, renderer, physics);
scene.add(player.rig);
const SPAWN = { x: 4, z: m.z1 + CITY.SIDEWALK + CITY.ROAD + 2 };
player.teleport(SPAWN.x, CITY.CURB, SPAWN.z, 0);

const buildings = new Buildings(physics, userAssets);
buildings.setStaticEmitters('SHOPPING', shopping.emitters);
scene.add(buildings.group);
const ui = new Interaction(scene, layout, city, player, api, buildings, userAssets, shopping);
ui.refreshLots();

// ---------- tela inicial ----------
const start = document.getElementById('start')!;
const vrButton = document.createElement('button');
vrButton.className = 'vr';
vrButton.textContent = 'Verificando VR…';
vrButton.disabled = true;
document.getElementById('vr-slot')!.appendChild(vrButton);
const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
(xr ? xr.isSessionSupported('immersive-vr') : Promise.resolve(false)).catch(() => false).then((ok) => {
  vrButton.disabled = !ok;
  vrButton.textContent = ok ? 'ENTRAR NO VR' : (isSecureContext ? 'VR indisponível neste aparelho' : 'VR precisa de HTTPS');
});
vrButton.onclick = async () => {
  if (renderer.xr.isPresenting) return;
  try {
    const session = await xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    await renderer.xr.setSession(session);
  } catch (e) {
    console.error(e);
    toast('Não foi possível entrar no VR.');
  }
};
document.getElementById('btn-desktop')!.onclick = () => { start.classList.add('hidden'); renderer.domElement.requestPointerLock(); };
const row = start.querySelector('.row')!;
const btnProfile = document.createElement('button');
btnProfile.className = 'ghost'; btnProfile.textContent = 'Meu perfil e endereço';
btnProfile.onclick = async () => { start.classList.add('hidden'); await askAddress(api); start.classList.remove('hidden'); };
const btnOrders = document.createElement('button');
btnOrders.className = 'ghost'; btnOrders.textContent = 'Minhas compras';
btnOrders.onclick = async () => {
  const list = api.myOrders().slice(-8).reverse();
  start.classList.add('hidden');
  await openForm('Minhas compras', [], 'OK', list.length ? list.map((o) => `${o.productName} — ${fmtCents(o.priceCents)} — ${o.storeName} — ${o.status}`).join(' | ') : 'Você ainda não comprou nada.');
  start.classList.remove('hidden');
};
row.append(btnProfile, btnOrders);
renderer.xr.addEventListener('sessionstart', () => {
  start.classList.add('hidden'); ui.exitBuild();
  // No óculos: sombra menor para manter 72 quadros por segundo.
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null;
});
renderer.xr.addEventListener('sessionend', () => { start.classList.remove('hidden'); ui.exitBuild(); });
document.addEventListener('pointerlockchange', () => {
  const hud = document.getElementById('help')!;
  hud.style.opacity = document.pointerLockElement ? '1' : '0.6';
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- laço principal ----------
let t = 0, last = -1;
renderer.setAnimationLoop((now: number) => {
  const dt = last < 0 ? 0 : Math.min((now - last) / 1000, 0.05);
  last = now;
  t += dt;
  player.preStep(dt);
  const f = player.feet;
  traffic.update(dt, t, f);
  for (const l of city.lods) l.update(f);
  buildings.updateLights(f, dt);
  shopping.update(t);
  // A sombra do sol acompanha o jogador (área de 90 m), presa à grade do mapa de sombra para não "tremer".
  const texel = (2 * SH) / sun.shadow.mapSize.x;
  const sx = Math.round(f.x / texel) * texel, sz = Math.round(f.z / texel) * texel;
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + SUN_DIR.x * 150, SUN_DIR.y * 150, sz + SUN_DIR.z * 150);
  physics.step(dt);
  player.postStep();
  props.update();
  lights.update(t);
  ui.handle(player.takeActions());
  ui.update();
  renderer.render(scene, camera);
});

toast('Bem-vindo à MetaCidade! Aponte para um terreno e clique.');
// Para depuração no console do navegador.
Object.assign(window as any, { __city: { layout, api, player, ui, traffic, physics, shopping } });
