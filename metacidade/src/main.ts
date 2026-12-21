import * as THREE from 'three';
import { CITY } from './config';
import { buildLayout } from './city/layout';
import { buildCity } from './city/buildCity';
import { TrafficLights } from './city/trafficLights';
import { Traffic } from './city/traffic';
import { Physics } from './physics';
import { Props } from './props';
import { Player } from './player';
import { LocalMarketApi } from './market/api';
import { Buildings } from './market/builder';
import { askAddress, Interaction } from './interaction';
import { openForm, toast } from './ui/modal';
import { fmtCents } from './market/types';

const SKY = 0xa9d4f5;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 140, 460);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 700);
scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6b48, 1.2));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
sun.position.set(120, 220, 80);
scene.add(sun);

const layout = buildLayout();
const city = buildCity(layout);
scene.add(city.group);
const lights = new TrafficLights(layout);
scene.add(lights.group);
const physics = new Physics(layout, [...city.pillars, ...lights.pillars]);
const traffic = new Traffic(80, physics);
scene.add(traffic.group);

// Objetos com física perto de onde o jogador nasce e no Lote Central.
const m = layout.mega;
const cones: THREE.Vector3[] = [], balls: THREE.Vector3[] = [], crates: THREE.Vector3[] = [];
for (let x = -24; x <= 24; x += 3) cones.push(new THREE.Vector3(x, CITY.CURB + 0.5, m.z1 + 2));
for (let i = 0; i < 8; i++) balls.push(new THREE.Vector3(-12 + i * 3.2, CITY.CURB + 1 + i * 0.3, m.z1 - 18));
for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) crates.push(new THREE.Vector3(14 + (i % 2) * 0.85, CITY.CURB + 0.45 + k * 0.82, m.z1 - 14 - Math.floor(i / 2) * 0.85));
const props = new Props(physics, { cones, balls, crates });
scene.add(props.group);

const player = new Player(camera, renderer, physics);
scene.add(player.rig);
const SPAWN = { x: 4, z: m.z1 + CITY.SIDEWALK + CITY.ROAD + 2 };
player.teleport(SPAWN.x, CITY.CURB, SPAWN.z, 0);

const api = new LocalMarketApi();
const buildings = new Buildings(physics);
scene.add(buildings.group);
const ui = new Interaction(scene, layout, city, player, api, buildings);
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
renderer.xr.addEventListener('sessionstart', () => { start.classList.add('hidden'); ui.exitBuild(); });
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
  traffic.update(dt, t, { x: f.x, z: f.z });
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
Object.assign(window as any, { __city: { layout, api, player, ui, traffic, physics } });
