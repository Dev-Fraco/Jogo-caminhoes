// Interface dentro do mundo: painéis de texto, mapa no pulso e menu de opções (conforto, qualidade, clima).
import { THREE, scene, camera, settings, saveSettings, G, V, headPos, headDir, readHead } from './core.js';
import { mapImage, toMap, POI, regionAt, SIZE } from './terrain.js';
import { hands, byHand, pressed, haptic, keyDown } from './player.js';
import { W, setWeather } from './weather.js';
import { A } from './audio.js';

const tmpA = V(), tmpQ = new THREE.Quaternion();

export function textPanel(w, h, px = 1024) {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * h / w);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = 10;
  const draw = (title, lines, opts = {}) => {
    const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = 'rgba(3,6,14,0.6)'; g.beginPath(); g.roundRect(4, 4, c.width - 8, c.height - 8, c.height * 0.12); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = c.width / 1024, size = opts.size || 40;
    let y = title ? c.height * 0.2 : c.height * 0.5 - (lines.length - 1) * size * 0.65 * s;
    if (title) { g.fillStyle = '#f2f6e4'; g.font = `${Math.round(76 * s)}px Georgia, serif`; g.fillText(title, c.width / 2, y); y += 95 * s; }
    g.fillStyle = '#d8e0ee'; g.font = `${Math.round(size * s)}px Georgia, serif`;
    for (const l of lines) { g.fillText(l, c.width / 2, y); y += size * 1.35 * s; }
    tx.needsUpdate = true;
  };
  return { mesh, draw, canvas: c, tex: tx };
}

// ---------------------------------------------------------------- mapa no pulso (levante a mão esquerda e olhe para ela)
const MAP_PX = 512, VIEW = 260; // mostra 260 m em volta de você
let mapBase = null;
const mapCanvas = document.createElement('canvas'); mapCanvas.width = mapCanvas.height = MAP_PX;
const mapTex = new THREE.CanvasTexture(mapCanvas); mapTex.colorSpace = THREE.SRGBColorSpace;
const wristMap = new THREE.Mesh(new THREE.CircleGeometry(0.085, 48), new THREE.MeshBasicMaterial({ map: mapTex, transparent: true, fog: false, toneMapped: false, depthWrite: false }));
const ring = new THREE.Mesh(new THREE.RingGeometry(0.085, 0.091, 48), new THREE.MeshBasicMaterial({ color: 0x2a2f38, fog: false }));
wristMap.add(ring); wristMap.renderOrder = 11; wristMap.visible = false; scene.add(wristMap);
export const markers = []; // { x, z, cor, rotulo }
export function initMap() {
  mapBase = mapImage(1024);
  markers.push({ x: POI.clareira.x, z: POI.clareira.z, cor: '#dfff8a', rotulo: 'Vaga-lumes' });
  markers.push({ x: POI.cachoeira.x, z: POI.cachoeira.z, cor: '#8fd3ff', rotulo: 'Cachoeira' });
  markers.push({ x: POI.lago.x, z: POI.lago.z, cor: '#8fd3ff', rotulo: 'Lago' });
  markers.push({ x: POI.montanha.x, z: POI.montanha.z, cor: '#ddd', rotulo: 'Montanha' });
  markers.push({ x: POI.torre.x, z: POI.torre.z, cor: '#ff6a5a', rotulo: 'Torre' });
  markers.push({ x: POI.pier.x, z: POI.pier.z, cor: '#e8c48a', rotulo: 'Píer' });
  markers.push({ x: POI.cabana.x, z: POI.cabana.z, cor: '#ffb060', rotulo: 'Cabana' });
  markers.push({ x: POI.ruinas.x, z: POI.ruinas.z, cor: '#c8c0a8', rotulo: 'Ruínas' });
  markers.push({ x: POI.mirante.x, z: POI.mirante.z, cor: '#e8c48a', rotulo: 'Mirante' });
}
let mapTimer = 0;
function drawMap() {
  const g = mapCanvas.getContext('2d'), c = MAP_PX / 2;
  g.clearRect(0, 0, MAP_PX, MAP_PX);
  g.save(); g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.clip();
  // gira o mapa com a sua cabeça: "para frente" é sempre para cima
  const ang = Math.atan2(headDir.x, -headDir.z);
  g.translate(c, c); g.rotate(-ang);
  const k = MAP_PX / VIEW, [bx, bz] = toMap(headPos.x, headPos.z, 1024), bk = 1024 / SIZE;
  g.drawImage(mapBase, bx - (VIEW / 2) * bk * 1.5, bz - (VIEW / 2) * bk * 1.5, VIEW * bk * 1.5, VIEW * bk * 1.5, -MAP_PX * 0.75, -MAP_PX * 0.75, MAP_PX * 1.5, MAP_PX * 1.5);
  g.font = 'bold 22px Georgia, serif'; g.textAlign = 'center';
  for (const m of markers) {
    const x = (m.x - headPos.x) * k, y = (m.z - headPos.z) * k;
    const d = Math.hypot(x, y), lim = c - 18, fx = d > lim ? x / d * lim : x, fy = d > lim ? y / d * lim : y;
    g.save(); g.translate(fx, fy); g.rotate(ang);
    g.fillStyle = m.cor; g.beginPath(); g.arc(0, 0, d > lim ? 7 : 10, 0, 6.29); g.fill();
    if (d <= lim) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(m.rotulo, 1, -15); g.fillStyle = '#fff'; g.fillText(m.rotulo, 0, -16); }
    g.restore();
  }
  g.restore();
  // você (seta no centro) e informações
  g.fillStyle = '#ffd166'; g.beginPath(); g.moveTo(c, c - 18); g.lineTo(c - 11, c + 12); g.lineTo(c, c + 5); g.lineTo(c + 11, c + 12); g.fill();
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(c - 150, MAP_PX - 92, 300, 60);
  g.fillStyle = '#fff'; g.font = '26px Georgia, serif'; g.textAlign = 'center';
  const nomes = { floresta: 'Floresta', lago: 'Lago', alto: 'Montanha', vale: 'Vale' };
  const clima = { limpo: 'céu limpo', nublado: 'nublado', garoa: 'garoa', chuva: 'chuva', tempestade: 'tempestade' };
  g.fillText(`${nomes[regionAt(headPos.x, headPos.z)]} · ${clima[W.name]}`, c, MAP_PX - 54);
  g.fillStyle = '#ffd166'; g.fillText('N', c + Math.sin(-ang) * (c - 26), c - Math.cos(-ang) * (c - 26) + 9);
  mapTex.needsUpdate = true;
}
function updateWristMap(dt) {
  const L = byHand('left');
  if (!L || !mapBase || G.mode === 'menu') { wristMap.visible = false; return; }
  // aparece quando a mão está levantada na frente do rosto
  tmpA.copy(L.pos).sub(headPos); const d = tmpA.length();
  camera.getWorldDirection(fwd);
  const look = tmpA.normalize().dot(fwd);
  const show = d < 0.65 && look > 0.8 && L.pos.y > headPos.y - 0.55;
  wristMap.visible = show;
  if (!show) return;
  wristMap.position.copy(L.pos).add(tmpA.set(0, 0.07, 0));
  wristMap.lookAt(headPos);
  if ((mapTimer -= dt) < 0) { mapTimer = 0.15; drawMap(); }
}
const fwd = V();

// ---------------------------------------------------------------- menu de opções
const OPTIONS = [
  { k: 'move', rotulo: 'Locomoção', vals: [['smooth', 'Andar'], ['teleport', 'Teletransporte'], ['both', 'Os dois']] },
  { k: 'turn', rotulo: 'Girar', vals: [['snap', 'Em passos'], ['smooth', 'Suave']] },
  { k: 'vignette', rotulo: 'Vinheta anti-enjoo', vals: [[true, 'Ligada'], [false, 'Desligada']] },
  { k: 'seated', rotulo: 'Postura', vals: [[false, 'Em pé'], [true, 'Sentado']] },
  { k: 'quality', rotulo: 'Qualidade', vals: [['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']] },
  { k: 'volume', rotulo: 'Volume', vals: [[0.4, '40%'], [0.7, '70%'], [1, '100%']] },
  { k: '_clima', rotulo: 'Clima', vals: [['auto', 'Automático'], ['limpo', 'Limpo'], ['chuva', 'Chuva'], ['tempestade', 'Tempestade']] },
];
const menu = textPanel(0.9, 0.78, 1024);
menu.mesh.visible = false; scene.add(menu.mesh);
let buttons = [], onQualityChange = null;
export function onQuality(fn) { onQualityChange = fn; }
function getVal(k) { return k === '_clima' ? (W.locked ? W.name : 'auto') : settings[k]; }
function drawMenu() {
  const c = menu.canvas, g = c.getContext('2d'), Wd = c.width, H = c.height;
  g.clearRect(0, 0, Wd, H);
  g.fillStyle = 'rgba(6,10,20,0.88)'; g.beginPath(); g.roundRect(4, 4, Wd - 8, H - 8, 40); g.fill();
  g.fillStyle = '#f2f6e4'; g.font = '54px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('Opções', Wd / 2, 60);
  buttons = [];
  let y = 140;
  for (const o of OPTIONS) {
    g.fillStyle = '#c9d3e6'; g.font = '30px Georgia, serif'; g.textAlign = 'left'; g.fillText(o.rotulo, 40, y);
    let x = 330; const bw = (Wd - 370) / o.vals.length;
    for (const [v, label] of o.vals) {
      const on = getVal(o.k) === v;
      g.fillStyle = on ? '#e6ff9a' : 'rgba(255,255,255,0.08)'; g.beginPath(); g.roundRect(x + 4, y - 30, bw - 8, 60, 14); g.fill();
      g.fillStyle = on ? '#10140a' : '#e8eefc'; g.font = '26px Georgia, serif'; g.textAlign = 'center'; g.fillText(label, x + bw / 2, y);
      buttons.push({ x0: x + 4, x1: x + bw - 4, y0: y - 30, y1: y + 30, k: o.k, v });
      x += bw;
    }
    y += 88;
  }
  g.fillStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.roundRect(Wd / 2 - 130, H - 80, 260, 56, 14); g.fill();
  g.fillStyle = '#fff'; g.font = '28px Georgia, serif'; g.textAlign = 'center'; g.fillText('Fechar (Y)', Wd / 2, H - 52);
  buttons.push({ x0: Wd / 2 - 130, x1: Wd / 2 + 130, y0: H - 80, y1: H - 24, k: '_fechar' });
  menu.tex.needsUpdate = true;
}
function click(px, py) {
  const b = buttons.find((b) => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1);
  if (!b) return false;
  A.play('ui_ok', null, { vol: 0.6, env: 0 });
  if (b.k === '_fechar') { toggleMenu(false); return true; }
  if (b.k === '_clima') { if (b.v === 'auto') W.locked = false; else { W.locked = true; setWeather(b.v); } }
  else { settings[b.k] = b.v; saveSettings(); if (b.k === 'quality') onQualityChange?.(); }
  drawMenu(); return true;
}
export const menuOpen = () => menu.mesh.visible;
export function toggleMenu(on = !menu.mesh.visible) {
  menu.mesh.visible = on;
  A.play(on ? 'ui_abre' : 'ui_fecha', null, { vol: 0.6, env: 0 });
  if (on) {
    readHead(); drawMenu();
    menu.mesh.position.copy(headPos).addScaledVector(headDir, 0.9); menu.mesh.position.y -= 0.15;
    menu.mesh.lookAt(headPos.x, menu.mesh.position.y, headPos.z);
  }
}
const raycaster = new THREE.Raycaster(), pointer = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xe6ff9a }));
pointer.visible = false; scene.add(pointer);
const dot = new THREE.Mesh(new THREE.SphereGeometry(0.006), new THREE.MeshBasicMaterial({ color: 0xe6ff9a })); dot.visible = false; scene.add(dot);
let pokeCool = 0;
function updateMenu(dt) {
  const L = byHand('left');
  if (pressed(L, 5) || (G.mode === 'desktop' && keyDown('KeyM') && !updateMenu.k)) toggleMenu();
  updateMenu.k = keyDown('KeyM');
  pointer.visible = false; dot.visible = false;
  if (!menu.mesh.visible) return;
  const R = byHand('right') || hands.find((h) => h.active);
  pokeCool -= dt;
  if (R && !R.isHand) { // raio do controle direito + gatilho
    R.ray.getWorldPosition(tmpA); const dir = V().set(0, 0, -1).applyQuaternion(R.ray.getWorldQuaternion(tmpQ));
    raycaster.set(tmpA, dir);
    const hit = raycaster.intersectObject(menu.mesh)[0];
    pointer.visible = true; pointer.position.copy(tmpA); pointer.quaternion.copy(tmpQ); pointer.scale.setScalar(hit ? hit.distance : 1.2);
    if (hit) {
      dot.visible = true; dot.position.copy(hit.point);
      if (pressed(R, 0)) { const px = hit.uv.x * menu.canvas.width, py = (1 - hit.uv.y) * menu.canvas.height; if (click(px, py)) haptic(R, 'ui'); }
    }
  } else if (R && R.isHand) { // dedo indicador encosta no botão
    const tip = R.hand.joints['index-finger-tip'];
    if (tip?.visible) {
      tip.getWorldPosition(tmpA);
      const local = menu.mesh.worldToLocal(tmpA.clone());
      if (Math.abs(local.z) < 0.015 && pokeCool < 0) {
        const px = (local.x / 0.9 + 0.5) * menu.canvas.width, py = (0.5 - local.y / 0.78) * menu.canvas.height;
        if (click(px, py)) pokeCool = 0.5;
      }
    }
  }
}
// desktop: clique do mouse no menu
addEventListener('click', (e) => {
  if (!menu.mesh.visible || G.mode !== 'desktop') return;
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObject(menu.mesh)[0];
  if (hit) click(hit.uv.x * menu.canvas.width, (1 - hit.uv.y) * menu.canvas.height);
});

export function updateUI(dt) { readHead(); updateWristMap(dt); updateMenu(dt); }
