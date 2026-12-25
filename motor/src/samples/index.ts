import '../engine/components';
import type { Project } from '../engine/engine';
import { Vec3 } from '../engine/math';
import { roadCurve } from '../engine/geometry';
import { Scene, type GameObject } from '../engine/scene';

type V = [number, number, number];
type Mat = Record<string, any>;
const wrap = (name: string, scene: Scene): Project => ({ format: 'boleia', version: 1, name, scene: { ...scene.toJSON(), name }, assets: [] });

/** Peça de malha: posição, tamanho, material. */
function part(p: GameObject, name: string, mesh: string, pos: V, scl: V, mat: Mat, rot: V = [0, 0, 0]) {
  const g = p.scene!.create(name, p);
  g.position = new Vec3(...pos); g.scale = new Vec3(...scl); g.euler = new Vec3(...rot);
  g.add('MeshRenderer', { mesh, ...mat });
  return g;
}
function empty(s: Scene, name: string, pos: V, parent: GameObject | null = null) {
  const g = s.create(name, parent); g.position = new Vec3(...pos); return g;
}
function sunAndCamera(s: Scene, sunRot: V, sun: Mat, camPos: V, camRot: V) {
  const l = empty(s, 'Sol', [0, 30, 0]); l.euler = new Vec3(...sunRot);
  l.add('Light', { kind: 'Direcional', intensity: 3.2, color: '#fff0d8', ...sun });
  const c = empty(s, 'Câmera principal', camPos); c.euler = new Vec3(...camRot); c.add('Camera');
  return { sun: l, camera: c };
}
function ground(s: Scene, size: number, mat: Mat) {
  const g = s.create('Chão'); g.scale = new Vec3(size / 10, 1, size / 10);
  g.add('MeshRenderer', { mesh: 'Plano', roughness: 0.95, castShadow: false, ...mat });
  g.add('Collider', { shape: 'Plano', friction: 0.8 });
  return g;
}

export function emptyProject(): Project {
  const s = new Scene();
  sunAndCamera(s, [-45, 35, 0], {}, [0, 3, 9], [-14, 0, 0]);
  ground(s, 100, { color: '#8d8f8a', texture: 'Concreto', tiling: 0.5 });
  const c = s.create('Cubo'); c.position = new Vec3(0, 0.5, 0); c.add('MeshRenderer', { color: '#ff5b33' }); c.add('Collider');
  return wrap('Cena vazia', s);
}

const RUBBER = { color: '#1b1b1c', roughness: 0.92 }, DARK = { color: '#232427', roughness: 0.55, metallic: 0.2 }, CHROME = { color: '#d5d8dc', metallic: 1, roughness: 0.18 }, STEEL = { color: '#8a8d92', metallic: 0.8, roughness: 0.45 };

function wheel(p: GameObject, name: string, pos: V, width: number, opt: Mat) {
  const w = empty(p.scene!, name, pos, p); w.add('Wheel', { radius: 0.52, ...opt });
  const side = Math.sign(pos[0]), face = side * width / 2;
  part(w, 'Pneu', 'Cilindro', [0, 0, 0], [1.04, width, 1.04], RUBBER, [0, 0, 90]);
  part(w, 'Aro', 'Cilindro', [face, 0, 0], [0.64, 0.03, 0.64], { color: '#b9bdc2', metallic: 0.9, roughness: 0.3 }, [0, 0, 90]);
  part(w, 'Cubo da roda', 'Cilindro', [face + side * 0.05, 0, 0], [0.24, 0.12, 0.24], DARK, [0, 0, 90]);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; part(w, 'Furo', 'Cilindro', [face + side * 0.014, Math.sin(a) * 0.23, Math.cos(a) * 0.23], [0.085, 0.02, 0.085], { color: '#111111' }, [0, 0, 90]); }
  return w;
}

const TRUCK_SCRIPT = `// Painel do caminhão: velocímetro, faróis, câmera e reposicionar.
const aviso = param('mostrarAjuda', true);
const veiculo = self.getComponent('Vehicle');
const corpo = self.getComponent('Rigidbody');
const cam = scene.find('Câmera principal').getComponent('CameraFollow');
const vistas = [[25, 9.5], [13, 4], [40, 24]];
const reboque = scene.find('Reboque');
const farois = ['Farol E', 'Farol D'].map(n => self.find(n).getComponent('Light'));
let vista = 0;
let inicio, inicioReboque;

function start() {
  inicio = [self.position.clone(), self.rotation.clone()];
  inicioReboque = [reboque.position.clone(), reboque.rotation.clone()];
  if (aviso) hud.set('topo', 'Leve a carga até o posto. WASD ou alavanca dirige, espaço freia, L faróis, C câmera, R recomeça');
}

function update(dt) {
  hud.set('base-direita', Math.abs(veiculo.speed).toFixed(0) + ' km/h');
  if (time.total > 9 && aviso) hud.set('topo', '');
  if (input.keyDown('l')) farois.forEach(f => f.enabled = !f.enabled);
  if (input.keyDown('c')) {
    vista = (vista + 1) % vistas.length;
    cam.distance = vistas[vista][0];
    cam.height = vistas[vista][1];
  }
  if (input.keyDown('r')) scene.restart();
}
`;

const GOAL_SCRIPT = `// Zona de entrega: fica verde quando o caminhão para aqui dentro.
let dentro = false, entregue = false;

function onTrigger(outro) { if (outro.name === 'Caminhão') dentro = true; }
function onTriggerExit(outro) { if (outro.name === 'Caminhão') dentro = false; }

function update() {
  if (entregue || !dentro) return;
  const v = Math.abs(scene.find('Caminhão').getComponent('Vehicle').speed);
  hud.set('centro', v > 2 ? 'Pare aqui' : '');
  if (v < 2) {
    entregue = true;
    self.getComponent('MeshRenderer').emission = '#2bd66b';
    hud.set('centro', 'Entrega concluída em ' + time.total.toFixed(0) + ' s');
    log('Entrega concluída');
  }
}
`;

function truck(s: Scene, pos: V) {
  const t = empty(s, 'Caminhão', pos), paint = { color: '#c8201c', metallic: 0.25, roughness: 0.28 };
  t.tag = 'Jogador';
  t.add('Rigidbody', { mass: 8000, drag: 0.02, angularDrag: 0.2 });
  t.add('Collider', { size: [2.4, 2.5, 2.2], center: [0, 0.85, -2.45], friction: 0.3 });
  t.add('Collider', { size: [2.2, 0.5, 4.8], center: [0, -0.1, 1], friction: 0.3 });
  t.add('Vehicle', { engine: 62000, brake: 7, maxSteer: 38, topSpeed: 110, stiffness: 32, travel: 0.3, grip: 2.4 });
  t.add('Script', { name: 'PainelCaminhao', code: TRUCK_SCRIPT });

  const chassi = empty(s, 'Chassi', [0, 0, 0], t);
  for (const x of [-0.42, 0.42]) part(chassi, 'Longarina', 'Cubo', [x, 0.02, 0.1], [0.12, 0.26, 6.4], DARK);
  part(chassi, 'Quinta roda', 'Cilindro', [0, 0.24, 1.8], [1, 0.1, 1], STEEL);
  part(chassi, 'Passarela', 'Cubo', [0, 0.18, -0.6], [1.5, 0.05, 1.3], { ...STEEL, texture: 'Chapa', tiling: 1 });
  for (const x of [-1, 1]) {
    part(chassi, 'Tanque', 'Cilindro', [x * 0.9, -0.12, -0.35], [0.66, 1.7, 0.66], CHROME, [90, 0, 0]);
    for (const z of [-0.85, 0.15]) part(chassi, 'Cinta', 'Cilindro', [x * 0.9, -0.12, z], [0.69, 0.07, 0.69], DARK, [90, 0, 0]);
    part(chassi, 'Para-lama', 'Cubo chanfrado', [x * 1.0, 0.42, 1.82], [0.62, 0.05, 2.5], DARK);
    part(chassi, 'Lanterna', 'Cubo', [x * 0.85, 0.02, 3.32], [0.42, 0.15, 0.05], { color: '#5a0a08', emission: '#ff1a0d', emissionPower: 2.5 });
  }
  const cab = empty(s, 'Cabine', [0, 0, 0], t);
  part(cab, 'Corpo', 'Cubo chanfrado', [0, 0.95, -2.45], [2.44, 2.45, 2.15], paint);
  part(cab, 'Teto alto', 'Cubo chanfrado', [0, 2.35, -2.2], [2.3, 0.6, 1.6], paint);
  part(cab, 'Defletor', 'Rampa', [0, 2.37, -3.2], [2.2, 0.52, 0.5], paint, [0, 180, 0]);
  part(cab, 'Para-brisa', 'Cubo chanfrado', [0, 1.45, -3.5], [2.2, 0.95, 0.12], { color: '#0b1116', roughness: 0.06, metallic: 0.3 });
  part(cab, 'Quebra-sol', 'Cubo chanfrado', [0, 2.02, -3.66], [2.3, 0.2, 0.3], DARK, [12, 0, 0]);
  part(cab, 'Grade', 'Cubo chanfrado', [0, 0.42, -3.52], [1.7, 0.95, 0.1], DARK);
  for (let i = 0; i < 5; i++) part(cab, 'Friso', 'Cubo', [0, 0.08 + i * 0.17, -3.58], [1.6, 0.04, 0.04], CHROME);
  part(cab, 'Para-choque', 'Cubo chanfrado', [0, -0.3, -3.5], [2.48, 0.5, 0.4], paint);
  part(cab, 'Placa', 'Cubo', [0, -0.32, -3.71], [0.5, 0.17, 0.02], { color: '#e9eaec' });
  for (const x of [-1, 1]) {
    part(cab, 'Janela', 'Cubo chanfrado', [x * 1.2, 1.45, -2.7], [0.06, 0.8, 1.05], { color: '#0b1116', roughness: 0.06, metallic: 0.3 });
    part(cab, 'Maçaneta', 'Cubo chanfrado', [x * 1.24, 0.85, -2.15], [0.05, 0.06, 0.22], CHROME);
    part(cab, 'Degrau', 'Cubo chanfrado', [x * 1.12, -0.42, -1.55], [0.3, 0.08, 0.6], STEEL);
    part(cab, 'Braço do retrovisor', 'Cubo', [x * 1.36, 1.75, -3.35], [0.32, 0.05, 0.05], DARK);
    part(cab, 'Retrovisor', 'Cubo chanfrado', [x * 1.48, 1.45, -3.35], [0.24, 0.62, 0.12], DARK);
    part(cab, 'Bloco óptico', 'Cubo chanfrado', [x * 0.95, -0.22, -3.7], [0.42, 0.26, 0.08], { color: '#ffffff', emission: '#fff3d6', emissionPower: 3 });
    const h = empty(s, x < 0 ? 'Farol E' : 'Farol D', [x * 0.95, -0.2, -3.85], t); h.euler = new Vec3(-4, 0, 0);
    h.add('Light', { kind: 'Holofote', intensity: 220, range: 75, angle: 55, color: '#fff0cf' });
    part(cab, 'Escapamento', 'Cilindro', [x * 1.02, 1.3, -1.15], [0.16, 2.7, 0.16], CHROME);
    const f = empty(s, 'Fumaça', [x * 1.02, 2.7, -1.15], t);
    f.add('Particles', { rate: 14, life: 1.6, speed: 1.6, spread: 12, gravity: -0.05, sizeStart: 0.12, sizeEnd: 0.9, colorStart: '#55565a', colorEnd: '#a9abae', opacity: 0.28 });
  }
  for (const x of [-0.8, -0.4, 0, 0.4, 0.8]) part(cab, 'Luz de teto', 'Esfera', [x, 2.7, -2.75], [0.14, 0.1, 0.1], { color: '#ff9a1f', emission: '#ff8a10', emissionPower: 3 });
  for (const x of [-1, 1]) {
    const L = x < 0 ? 'E' : 'D';
    wheel(t, `Roda dianteira ${L}`, [x * 1.02, -0.48, -2.45], 0.34, { steer: true, motor: false });
    wheel(t, `Roda traseira 1 ${L}`, [x * 0.92, -0.48, 1.2], 0.6, {});
    wheel(t, `Roda traseira 2 ${L}`, [x * 0.92, -0.48, 2.42], 0.6, {});
  }
  return t;
}

function trailer(s: Scene, pos: V, truckId: string) {
  const r = empty(s, 'Reboque', pos), side = { color: '#dcdad4', roughness: 0.72, metallic: 0.1 };
  r.add('Rigidbody', { mass: 9000, drag: 0.02, angularDrag: 0.3 });
  r.add('Collider', { size: [2.5, 2.8, 11.4], center: [0, 1.85, 0], friction: 0.3 });
  r.add('Vehicle', { control: 'Rebocado', engine: 0, brake: 7, stiffness: 32, travel: 0.3, grip: 2.4 });
  r.add('Joint', { target: truckId, anchor: [0, 0.3, -4.3] });
  part(r, 'Baú', 'Cubo', [0, 1.9, 0], [2.5, 2.75, 11.4], { ...side, texture: 'Chapa', tiling: 0.8, bump: 1.4 });
  for (const y of [0.53, 3.28]) for (const x of [-1.25, 1.25]) part(r, 'Friso', 'Cubo', [x, y, 0], [0.08, 0.12, 11.5], STEEL);
  for (const x of [-1, 1]) {
    part(r, 'Faixa', 'Cubo', [x * 1.262, 1.35, 0], [0.02, 0.5, 11.3], { color: '#c8201c', roughness: 0.35 });
    part(r, 'Faixa fina', 'Cubo', [x * 1.262, 1.72, 0], [0.02, 0.1, 11.3], { color: '#23262b', roughness: 0.35 });
    part(r, 'Lanterna', 'Cubo', [x * 0.95, 0.2, 5.72], [0.42, 0.15, 0.05], { color: '#5a0a08', emission: '#ff1a0d', emissionPower: 2.5 });
    part(r, 'Pé de apoio', 'Cubo', [x * 0.75, -0.05, -2.1], [0.14, 0.9, 0.14], STEEL);
    for (const z of [2.5, 3.7, 4.9]) wheel(r, `Roda ${z} ${x < 0 ? 'E' : 'D'}`, [x * 0.96, -0.48, z], 0.55, { motor: false });
  }
  for (const x of [-0.42, 0.42]) part(r, 'Longarina', 'Cubo', [x, 0.3, 0.6], [0.14, 0.4, 10.2], DARK);
  part(r, 'Porta', 'Cubo', [0, 1.9, 5.71], [2.3, 2.5, 0.04], side);
  for (const x of [-0.45, -0.1, 0.1, 0.45]) part(r, 'Trava', 'Cilindro', [x, 1.9, 5.76], [0.05, 2.5, 0.05], CHROME);
  part(r, 'Para-choque traseiro', 'Cubo', [0, -0.15, 5.7], [2.3, 0.12, 0.1], { color: '#d8352c', texture: 'Xadrez', tiling: 1 });
}

function tree(s: Scene, parent: GameObject, x: number, z: number, k: number, pine: boolean) {
  const t = empty(s, pine ? 'Pinheiro' : 'Árvore', [x, 0, z], parent); t.scale = new Vec3(k, k, k); t.euler = new Vec3(0, (x * 53 + z * 17) % 360, 0);
  const leaf = (c: string) => ({ color: c, roughness: 0.95, texture: 'Grama', tiling: 0.5, bump: 3 });
  part(t, 'Tronco', 'Cilindro', [0, 1.4, 0], [0.4, 2.8, 0.4], { color: '#6b4a32', roughness: 0.95, texture: 'Madeira', tiling: 1 });
  if (pine) [[2.6, 3.4, 2.6], [4.1, 2.7, 2.3], [5.5, 1.9, 2]].forEach(([y, w, h]) => part(t, 'Copa', 'Cone', [0, y, 0], [w, h, w], leaf('#4b7a45')));
  else ([[0, 3.9, 0, 3.4], [1, 3.4, 0.5, 2.3], [-0.9, 3.5, -0.6, 2.5], [0.1, 5, -0.3, 2.3]] as const).forEach(([a, b, c, d], i) => part(t, 'Copa', 'Esfera', [a, b, c], [d, d * 0.85, d], leaf(['#6d9a42', '#5f8d3b', '#64933f', '#7ba84c'][i])));
  t.add('Collider', { shape: 'Cilindro', size: [0.5, 4, 0.5], center: [0, 2, 0] });
}

/** Cena de exemplo: circuito, caminhão articulado, posto e uma entrega para fazer. */
export function truckProject(): Project {
  const s = new Scene();
  Object.assign(s.env, { zenith: '#2767c9', horizon: '#eddcc8', ground: '#6b6a4a', clouds: 0.42, fogDensity: 0.002, bloom: 0.3 });
  const t = truck(s, [2.2, 1.02, 34]);
  trailer(s, [2.2, 1.0, 40.1], t.id);
  const { camera } = sunAndCamera(s, [-27, -128, 0], { color: '#ffdcb0', intensity: 2.9 }, [2.2, 10, 59], [-18, 0, 0]);
  camera.getComponent('Camera')!.props.fov = 55; camera.getComponent('Camera')!.props.near = 0.3;
  camera.add('CameraFollow', { target: t.id, distance: 25, height: 9.5, lookHeight: 1.2, smooth: 3 });
  ground(s, 1400, { color: '#8fae55', texture: 'Grama', tiling: 0.35, bump: 0.4 });

  const road = empty(s, 'Estrada', [0, 0.04, 0]); road.add('Road', { width: 10, closed: true });
  ([[0, 60], [0, 0], [0, -70], [-22, -130], [-85, -155], [-145, -115], [-150, -35], [-112, 25], [-100, 90], [-45, 118]] as const).forEach(([x, z], i) => empty(s, `Ponto ${i + 1}`, [x, 0, z], road));
  const curve = roadCurve(road, true, 14), clear = (x: number, z: number, r: number) => curve.every((p) => Math.hypot(p.x - x, p.z - z) > r);

  const hills = s.create('Serra');
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2, d = 330 + ((i * 71) % 90), w = 190 + ((i * 53) % 110);
    part(hills, 'Morro', 'Esfera', [Math.cos(a) * d - 60, -12, Math.sin(a) * d], [w, 60 + ((i * 37) % 65), w * 0.8], { color: ['#7c9a56', '#6f8f50', '#86a05c'][i % 3], roughness: 1, castShadow: false, texture: 'Grama', tiling: 0.08, bump: 2 }, [0, i * 40, 0]);
  }
  const forest = s.create('Árvores');
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0, tries = 0; n < 110 && tries < 900; tries++) {
    const x = rnd() * 330 - 230, z = rnd() * 400 - 230;
    if (!clear(x, z, 13) || (x > 4 && x < 46 && z > -115 && z < 25)) continue;
    tree(s, forest, x, z, 0.8 + rnd() * 0.9, rnd() < 0.35); n++;
  }

  const obra = s.create('Obstáculos');
  for (let i = 0; i < 7; i++) {
    const c = empty(s, 'Cone', [6.4, 0.42, 14 - i * 3.2], obra);
    part(c, 'Corpo', 'Cone', [0, 0, 0], [0.42, 0.76, 0.42], { color: '#ff5a1e', roughness: 0.5 }); part(c, 'Base', 'Cubo chanfrado', [0, -0.38, 0], [0.5, 0.06, 0.5], { color: '#ff5a1e' });
    c.add('Rigidbody', { mass: 4 }); c.add('Collider', { size: [0.46, 0.82, 0.46] });
  }
  for (let y = 0; y < 3; y++) for (let i = 0; i < 4 - y; i++) {
    const c = part(obra, 'Caixote', 'Cubo chanfrado', [11 + i * 1.25 + y * 0.62, 0.6 + y * 1.2, -8], [1.2, 1.2, 1.2], { color: '#c99a5f', texture: 'Madeira', tiling: 1.6, roughness: 0.8 });
    c.add('Rigidbody', { mass: 40 }); c.add('Collider');
  }

  const posto = empty(s, 'Posto', [24, 0, -72]);
  const piso = part(posto, 'Pátio', 'Cubo', [-3, 0, 0], [30, 0.1, 44], { color: '#a9a8a3', texture: 'Concreto', tiling: 0.4, castShadow: false, roughness: 0.9 }); piso.add('Collider');
  part(posto, 'Cobertura', 'Cubo chanfrado', [2, 6.6, 0], [13, 0.9, 20], { color: '#f1f0ec', roughness: 0.4 }).add('Collider');
  part(posto, 'Faixa da cobertura', 'Cubo', [2, 6.55, 0], [13.1, 0.35, 20.1], { color: '#c8201c', roughness: 0.4 });
  for (const z of [-7, 7]) for (const x of [-2, 6]) part(posto, 'Coluna', 'Cubo chanfrado', [x, 3.2, z], [0.5, 6.4, 0.5], { color: '#dcdad4' }).add('Collider');
  for (const z of [-3.5, 3.5]) {
    part(posto, 'Ilha', 'Cubo chanfrado', [2, 0.15, z], [1.6, 0.25, 4], { color: '#c9c7c0' });
    part(posto, 'Bomba', 'Cubo chanfrado', [2, 1.15, z], [0.7, 1.8, 1.1], { color: '#c8201c', roughness: 0.35 }).add('Collider');
    for (const x of [1.64, 2.36]) part(posto, 'Visor', 'Cubo', [x, 1.55, z], [0.03, 0.4, 0.7], { color: '#101418', emission: '#9fe3ff', emissionPower: 0.8 });
  }
  part(posto, 'Loja', 'Cubo', [16, 2, 0], [8, 4, 18], { color: '#e8e2d4', texture: 'Concreto', tiling: 0.4 }).add('Collider');
  part(posto, 'Vitrine', 'Cubo', [11.96, 1.7, 0], [0.1, 2.4, 14], { color: '#1a2731', roughness: 0.08, metallic: 0.2, emission: '#ffdba0', emissionPower: 0.25 });
  part(posto, 'Totem', 'Cubo chanfrado', [-14, 4.5, 18], [0.6, 9, 2.6], { color: '#c8201c', roughness: 0.4 }).add('Collider');
  for (const y of [7.4, 5.9, 4.6]) part(posto, 'Preço', 'Cubo', [-14, y, 18], [0.66, 0.8, 2.1], { color: '#ffffff', emission: '#fff5e0', emissionPower: 0.6 });
  const zona = part(posto, 'Zona de entrega', 'Cubo', [-10, 0.08, 0], [5, 0.04, 20], { color: '#ffffff', emission: '#ffb020', emissionPower: 0.5, opacity: 0.45, castShadow: false });
  zona.add('Collider', { trigger: true, size: [1, 80, 1], center: [0, 40, 0] });
  zona.add('Script', { name: 'ZonaDeEntrega', code: GOAL_SCRIPT });

  const postes = s.create('Postes');
  for (let z = 50; z >= -60; z -= 27) {
    const p = empty(s, 'Poste', [-6.6, 0, z], postes);
    part(p, 'Haste', 'Cilindro', [0, 4, 0], [0.16, 8, 0.16], STEEL); part(p, 'Braço', 'Cubo', [0.9, 7.95, 0], [1.9, 0.1, 0.1], STEEL);
    part(p, 'Luminária', 'Cubo chanfrado', [1.8, 7.88, 0], [0.7, 0.14, 0.3], { color: '#dddddd', emission: '#ffe2b0', emissionPower: 1.5 });
    const luz = empty(s, 'Luz do poste', [1.8, 7.7, 0], p); luz.euler = new Vec3(-90, 0, 0); luz.add('Light', { kind: 'Holofote', intensity: 30, range: 20, angle: 120, color: '#ffd9a0' });
    p.add('Collider', { shape: 'Cilindro', size: [0.2, 8, 0.2], center: [0, 4, 0] });
  }
  return wrap('Entrega no posto', s);
}

const CANNON_SCRIPT = `// Espaço (ou o botão Freio) dispara. Setas miram.
const forca = param('forca', 45);
let giro = 0, altura = 12, espera = 0, tiros = 0;

function start() { hud.set('topo', 'Setas ou alavanca miram, espaço dispara'); }

function update(dt) {
  giro -= input.axis('horizontal') * 40 * dt;
  altura = Math.max(2, Math.min(50, altura + input.axis('vertical') * 30 * dt));
  self.euler = new Vec3(altura, giro, 0);
  espera -= dt;
  if (input.key('space') && espera <= 0) {
    espera = 0.35; tiros++;
    const bola = scene.create('Bola');
    bola.position = self.worldPosition.add(self.forward.scale(2));
    bola.add('MeshRenderer', { mesh: 'Esfera', color: '#2b2d31', metallic: 1, roughness: 0.25 });
    bola.add('Collider', { shape: 'Esfera' });
    const corpo = bola.add('Rigidbody', { mass: 12 });
    const direcao = self.forward;
    // o corpo físico nasce no próximo passo: o impulso vem de um pequeno script
    bola.add('Script', { name: 'Impulso', code: 'let ok=false; function update(){ const c=self.getComponent("Rigidbody"); if(!ok && c.addForce){ ok=true; c.velocity=new Vec3(' + [direcao.x, direcao.y, direcao.z].map(n => n * forca).join(',') + '); } if(time.total>' + (time.total + 8) + ') scene.destroy(self); }' });
  }
  hud.set('base-direita', tiros + ' tiros');
}
`;

/** Segundo exemplo: física pura, uma parede para derrubar. */
export function wallProject(): Project {
  const s = new Scene();
  Object.assign(s.env, { zenith: '#5b7fa8', horizon: '#dfe3e0', ground: '#6e6b66', clouds: 0.3 });
  sunAndCamera(s, [-42, 40, 0], {}, [3.5, 4.2, 15], [-9, 9, 0]);
  ground(s, 200, { color: '#b9b6ae', texture: 'Concreto', tiling: 0.35 });
  const wall = s.create('Parede'), colors = ['#c8201c', '#e9e5db', '#e08a2c', '#3c6e71'];
  for (let y = 0; y < 7; y++) for (let x = 0; x < 8; x++) {
    const b = part(wall, 'Bloco', 'Cubo chanfrado', [(x - 3.5 + (y % 2) * 0.5) * 1.02, 0.4 + y * 0.8, -8], [1, 0.8, 0.8], { color: colors[(x + y * 3) % 4], roughness: 0.55 });
    b.add('Rigidbody', { mass: 3 }); b.add('Collider', { bounce: 0 });
  }
  const c = empty(s, 'Canhão', [0, 1.2, 8]); c.add('Script', { name: 'Canhao', code: CANNON_SCRIPT });
  part(c, 'Cano', 'Cilindro', [0, 0, -0.6], [0.8, 2.6, 0.8], { color: '#33363c', metallic: 0.9, roughness: 0.35 }, [90, 0, 0]);
  part(c, 'Boca', 'Rosca', [0, 0, -1.85], [0.95, 0.8, 0.95], { color: '#33363c', metallic: 0.9, roughness: 0.35 }, [90, 0, 0]);
  for (const x of [-0.65, 0.65]) part(c, 'Roda', 'Cilindro', [x, -0.5, 0.2], [1.4, 0.2, 1.4], { color: '#8a5a34', texture: 'Madeira' }, [0, 0, 90]);
  return wrap('Derrube a parede', s);
}

export const SAMPLES = [
  { name: 'Entrega no posto', about: 'Caminhão articulado, estrada, posto e uma entrega', make: truckProject },
  { name: 'Derrube a parede', about: 'Física: canhão contra uma parede de blocos', make: wallProject },
  { name: 'Cena vazia', about: 'Chão, sol, câmera e um cubo', make: emptyProject },
];
