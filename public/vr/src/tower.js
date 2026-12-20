// Torre de 90 m com elevador de obra e uma tábua no topo.
// Tudo para o corpo acreditar na altura: o elevador sacode e ronca, as vigas passam rente,
// o vento aumenta lá em cima, a tábua enverga e range, e o coração acelera.
import { THREE, world, scene, camera, rig, G, V, clamp, lerp, smooth, rand, headPos, readHead, settings, GLOW, ANISO } from './core.js';
import { heightAt, POI } from './terrain.js';
import { addCollider } from './flora.js';
import { structures, hands, haptic, hapticAll, fall, body, keyDown, comfortVignette, resetPlayer } from './player.js';
import { A } from './audio.js';
import { W } from './weather.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';

export const TOWER = { H: 90, x: 0, z: 0, pad: 0, top: 0 };
const HALF_T = 3;          // treliça: 6 × 6 m
const PLAT = 4.2;          // plataforma do topo: 8,4 × 8,4 m
const CAGE = 1.0;          // cabine: 2 × 2 m
const PLANK0 = 2.7, PLANK1 = 7.2, PLANK_W = 0.3; // tábua: de dentro da plataforma até 3 m para fora
const VMAX = 2.8, ACC = 0.75;

// ---------------------------------------------------------------- texturas pintadas na hora (sem baixar nada)
function canvasTex(w, h, draw, { srgb = true, rep = [1, 1] } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function speckle(g, w, h, n, a, cols) {
  for (let i = 0; i < n; i++) { g.fillStyle = cols[Math.floor(Math.random() * cols.length)]; g.globalAlpha = Math.random() * a; const s = Math.random() * 2 + 0.5; g.fillRect(Math.random() * w, Math.random() * h, s, s); }
  g.globalAlpha = 1;
}
const metalTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#c9c9c4'; g.fillRect(0, 0, w, h); speckle(g, w, h, 9000, 0.25, ['#777', '#fff', '#a59a8a']);
  for (let i = 0; i < 40; i++) { // escorridos de ferrugem
    const x = Math.random() * w, y = Math.random() * h, l = 20 + Math.random() * 90;
    const gr = g.createLinearGradient(x, y, x, y + l); gr.addColorStop(0, 'rgba(120,60,25,0.55)'); gr.addColorStop(1, 'rgba(120,60,25,0)');
    g.fillStyle = gr; g.fillRect(x, y, 1 + Math.random() * 3, l);
  }
  for (let i = 0; i < 25; i++) { g.fillStyle = `rgba(90,45,20,${0.2 + Math.random() * 0.4})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, Math.random() * 6, 0, 7); g.fill(); }
});
const grateTex = () => canvasTex(128, 128, (g, w, h) => { // grade de piso: dá para ver o chão lá embaixo
  g.clearRect(0, 0, w, h); g.fillStyle = '#8d8d88';
  for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 4, h);
  for (let y = 0; y < h; y += 42) g.fillRect(0, y, w, 3);
  speckle(g, w, h, 600, 0.5, ['#5a4636', '#bbb']);
}, { rep: [6, 6] });
const wireTex = () => canvasTex(128, 128, (g, w, h) => { // tela de arame (paredes da cabine)
  g.clearRect(0, 0, w, h); g.strokeStyle = '#9a9a94'; g.lineWidth = 1.6;
  for (let i = -w; i < w * 2; i += 21) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
}, { rep: [2.6, 3] });
const treadTex = () => canvasTex(256, 256, (g, w, h) => { // chapa xadrez do piso da cabine
  g.fillStyle = '#7b7b77'; g.fillRect(0, 0, w, h); speckle(g, w, h, 5000, 0.3, ['#555', '#ccc', '#6b5544']);
  g.fillStyle = '#9e9e98';
  for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < w; x += 16) { g.save(); g.translate(x + 4, y + 4); g.rotate(((x + y) / 16) % 2 ? 0.8 : -0.8); g.fillRect(-5, -1.2, 10, 2.4); g.restore(); }
}, { rep: [3, 3] });
const woodTex = () => canvasTex(1024, 64, (g, w, h) => { // tábua velha: veios, nós, rachaduras
  g.fillStyle = '#7a5a3a'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    const k = Math.sin(y * 0.7) * 0.5 + Math.sin(y * 0.23 + 1) * 0.5;
    g.fillStyle = `rgba(${60 + k * 30},${40 + k * 20},${22 + k * 10},0.35)`; g.fillRect(0, y, w, 1);
  }
  for (let i = 0; i < 160; i++) { const y = Math.random() * h; g.strokeStyle = `rgba(40,25,12,${0.15 + Math.random() * 0.3})`; g.lineWidth = 0.6 + Math.random(); g.beginPath(); g.moveTo(0, y); for (let x = 0; x < w; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 3); g.stroke(); }
  for (let i = 0; i < 4; i++) { const x = 80 + Math.random() * (w - 160), y = 10 + Math.random() * 44; const gr = g.createRadialGradient(x, y, 0, x, y, 9); gr.addColorStop(0, '#2e1d0f'); gr.addColorStop(1, 'rgba(46,29,15,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, 14, 7, 0, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(20,12,6,0.8)'; g.lineWidth = 1.2; for (let i = 0; i < 6; i++) { const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40 + Math.random() * 120, y + rand(-3, 3)); g.stroke(); }
  speckle(g, w, h, 3000, 0.25, ['#2a1a0c', '#b08a60']);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
});
const concreteTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#8c8a84'; g.fillRect(0, 0, w, h); speckle(g, w, h, 14000, 0.3, ['#5e5c58', '#b5b2aa', '#6d6a60']);
  g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 128); g.lineTo(256, 128); g.moveTo(128, 0); g.lineTo(128, 256); g.stroke();
}, { rep: [3, 3] });
const corrugTex = () => canvasTex(256, 256, (g, w, h) => {
  for (let x = 0; x < w; x++) { const k = 0.5 + 0.5 * Math.sin(x * 0.6); g.fillStyle = `rgb(${120 + k * 60},${124 + k * 58},${120 + k * 50})`; g.fillRect(x, 0, 1, h); }
  speckle(g, w, h, 4000, 0.3, ['#6b4a2e', '#ddd']);
}, { rep: [2, 1] });
function signTex(lines, { bg = '#f2c230', fg = '#1a1a1a', w = 512, h = 256, stripe = true } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (stripe) { g.fillStyle = fg; for (let x = -h; x < w; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 24, 0); g.lineTo(x + 24 - 20, 20); g.lineTo(x - 20, 20); g.fill(); g.beginPath(); g.moveTo(x, h - 20); g.lineTo(x + 24, h - 20); g.lineTo(x + 4, h); g.lineTo(x - 20, h); g.fill(); } }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length; lines.forEach((l, i) => { g.font = `bold ${i === 0 ? 0.24 * h : 0.13 * h}px sans-serif`; g.fillText(l, w / 2, h * (0.5 + (i - (n - 1) / 2) * (n > 2 ? 0.22 : 0.3))); });
    speckle(g, w, h, 1500, 0.2, ['#000', '#7a5a2a']);
  });
}

// ---------------------------------------------------------------- vigas: geometria juntada numa malha só (uma chamada de desenho)
const UPV = new THREE.Vector3(0, 1, 0);
function beam(list, a, b, w, d = w, color = null) {
  const dir = V().subVectors(b, a), len = dir.length();
  const g = new THREE.BoxGeometry(w, len, d);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len * 0.5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  if (color) { const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) c.set([color.r, color.g, color.b], i); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  list.push(g);
}
const box = (list, x, y, z, sx, sy, sz, color) => beam(list, V().set(x, y - sy / 2, z), V().set(x, y + sy / 2, z), sx, sz, color);

// ---------------------------------------------------------------- estado
const tw = TOWER;
const el = { y: 0, v: 0, at: 0, target: 0, state: 'parado', t: 0, door: 1, doorT: 1, dip: 0, dipV: 0, lastGirt: 0, chainT: 5, hapT: 0, called: null };
let cage, door, topGate, botGate, plank, plankU, cageLight, beacon, flag, buttons = [], walls = [], loops = {}, fear = 0, heartT = 0, breathT = 0, plankBend = 0, plankV = 0, creakT = 0, altWind = null, prevE = false;
const tmp = V(), tmp2 = V();

export function buildTower() {
  tw.x = POI.torre.x; tw.z = POI.torre.z;
  tw.pad = heightAt(tw.x, tw.z) + 0.2; tw.top = tw.pad + tw.H;
  el.y = tw.pad + 0.12; el.at = 0; el.target = 0;
  const root = new THREE.Group(); root.position.set(tw.x, 0, tw.z); world.add(root);
  const P = tw.pad, TOP = tw.top;

  // materiais
  const steelMap = metalTex();
  const steel = new THREE.MeshPhongMaterial({ map: steelMap, vertexColors: true, shininess: 40, specular: 0x333333 });
  const steelPlain = new THREE.MeshPhongMaterial({ map: steelMap, color: 0x8d8f8f, shininess: 50, specular: 0x444444 });
  const grate = new THREE.MeshPhongMaterial({ map: grateTex(), alphaTest: 0.5, side: THREE.DoubleSide, shininess: 30, specular: 0x333333 });
  const wire = new THREE.MeshPhongMaterial({ map: wireTex(), alphaTest: 0.4, side: THREE.DoubleSide, shininess: 30, color: 0xbbbbbb });
  const tread = new THREE.MeshPhongMaterial({ map: treadTex(), bumpMap: null, shininess: 60, specular: 0x555555 });
  const wood = woodTex();
  const concrete = new THREE.MeshPhongMaterial({ map: concreteTex(), shininess: 4 });
  const corrug = new THREE.MeshPhongMaterial({ map: corrugTex(), shininess: 30, color: 0x9aa0a0 });

  // ---- treliça: faixas vermelhas e brancas (pintura de aviso para aviões)
  const RED = new THREE.Color(0xa3352a), WHITE = new THREE.Color(0xd9d8d0);
  const parts = [], BAY = 6, nb = Math.round(tw.H / BAY);
  for (let b = 0; b < nb; b++) {
    const y0 = P + b * BAY, y1 = y0 + BAY, col = Math.floor(b / 2) % 2 ? WHITE : RED;
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { // colunas em "L"
      const x = cx * HALF_T, z = cz * HALF_T;
      beam(parts, V().set(x, y0, z), V().set(x, y1, z), 0.28, 0.05, col);
      beam(parts, V().set(x - cx * 0.115, y0, z - cz * 0.115 + cz * 0.115), V().set(x - cx * 0.115, y1, z), 0.05, 0.28, col);
      box(parts, x, y0 + 0.15, z, 0.4, 0.3, 0.4, col); // chapa de emenda
    }
    const faces = [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]];
    faces.forEach(([[ax, az], [bx, bz]], fi) => {
      const A0 = V().set(ax * HALF_T, y1, az * HALF_T), B0 = V().set(bx * HALF_T, y1, bz * HALF_T);
      beam(parts, A0, B0, 0.16, 0.16, col); // travessa horizontal
      const entrance = b === 0 && fi === 1; // face leste do térreo: entrada
      if (!entrance) {
        beam(parts, V().set(ax * HALF_T, y0 + 0.2, az * HALF_T), V().set(bx * HALF_T, y1 - 0.2, bz * HALF_T), 0.1, 0.1, col); // X
        beam(parts, V().set(bx * HALF_T, y0 + 0.2, bz * HALF_T), V().set(ax * HALF_T, y1 - 0.2, az * HALF_T), 0.1, 0.1, col);
      }
    });
  }
  // escada de marinheiro com gaiola (face oeste, por fora)
  const lx = -HALF_T - 0.35;
  for (const z of [-0.25, 0.25]) beam(parts, V().set(lx, P, z), V().set(lx, TOP, z), 0.05, 0.05, WHITE);
  for (let y = P + 0.3; y < TOP; y += 0.3) beam(parts, V().set(lx, y, -0.25), V().set(lx, y, 0.25), 0.03, 0.03, WHITE);
  for (let y = P + 2.5; y < TOP; y += 1.1) for (let i = 0; i < 8; i++) {
    const a0 = Math.PI * 0.5 + (i / 8) * Math.PI, a1 = Math.PI * 0.5 + ((i + 1) / 8) * Math.PI;
    beam(parts, V().set(lx + Math.cos(a0) * 0.42 * -1, y, Math.sin(a0) * 0.42), V().set(lx + Math.cos(a1) * 0.42 * -1, y, Math.sin(a1) * 0.42), 0.03, 0.03, WHITE);
  }
  // trilhos do elevador e cremalheira (atrás da cabine)
  for (const z of [-0.55, 0.55]) beam(parts, V().set(-CAGE - 0.12, P, z), V().set(-CAGE - 0.12, TOP + 3, z), 0.12, 0.08, WHITE);
  beam(parts, V().set(-CAGE - 0.18, P, 0), V().set(-CAGE - 0.18, TOP + 3, 0), 0.08, 0.12, RED);
  // travessas que ligam o trilho à treliça a cada lance (passam rente durante a subida)
  for (let b = 1; b <= nb; b++) { const y = P + b * BAY; beam(parts, V().set(-HALF_T, y, -0.55), V().set(-CAGE - 0.12, y, -0.55), 0.1, 0.1, WHITE); beam(parts, V().set(-HALF_T, y, 0.55), V().set(-CAGE - 0.12, y, 0.55), 0.1, 0.1, WHITE); }
  // estrutura da plataforma
  for (let k = -PLAT; k <= PLAT + 0.01; k += 1.4) { beam(parts, V().set(-PLAT, TOP - 0.12, k), V().set(PLAT, TOP - 0.12, k), 0.12, 0.2, WHITE); }
  for (const s of [-1, 1]) for (const ax of [0, 1]) { // mãos-francesas
    const a = ax ? V().set(s * HALF_T, TOP - 2.5, 0) : V().set(0, TOP - 2.5, s * HALF_T);
    const b = ax ? V().set(s * PLAT, TOP - 0.2, 0) : V().set(0, TOP - 0.2, s * PLAT);
    for (const o of [-2.5, 2.5]) { const off = ax ? V().set(0, 0, o) : V().set(o, 0, 0); beam(parts, a.clone().add(off), b.clone().add(off), 0.1, 0.1, WHITE); }
  }
  const lattice = new THREE.Mesh(mergeGeometries(parts), steel); root.add(lattice);

  // ---- base: laje de concreto, entrada, placas
  const pad = new THREE.Mesh(new THREE.BoxGeometry(11, 0.5, 11), concrete); pad.position.y = P - 0.25; root.add(pad);
  for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) addCollider(tw.x + cx * HALF_T, tw.z + cz * HALF_T, 0.35);
  const warn = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshPhongMaterial({ map: signTex(['PERIGO', 'TORRE · 90 m', 'NÃO SE DEBRUCE NA TÁBUA']) }));
  warn.position.set(HALF_T + 0.05, P + 1.7, -1.6); warn.rotation.y = Math.PI / 2; root.add(warn);
  const warn2 = warn.clone(); warn2.position.set(HALF_T + 0.05, P + 1.7, 1.6); root.add(warn2);

  // ---- postes de luz na base: a luz no chão lá embaixo é o que mostra a altura à noite
  const poolTex = canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,200,130,0.5)'); gr.addColorStop(0.4, 'rgba(255,170,90,0.2)'); gr.addColorStop(1, 'rgba(255,150,70,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
  const lampHead = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
  const postParts = [];
  for (const [lx2, lz] of [[9, 0], [-7, 6], [-7, -6], [6, 8], [6, -8], [16, 3]]) {
    const gx = tw.x + lx2, gz = tw.z + lz, gy = heightAt(gx, gz);
    beam(postParts, V().set(lx2, gy, lz), V().set(lx2, gy + 4.2, lz), 0.1, 0.1);
    beam(postParts, V().set(lx2, gy + 4.2, lz), V().set(lx2 - Math.sign(lx2) * 0.6, gy + 4.35, lz), 0.07, 0.07);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.2), lampHead); head.position.set(lx2 - Math.sign(lx2) * 0.6, gy + 4.3, lz); root.add(head);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffc888, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    glow.scale.setScalar(1.6); glow.position.copy(head.position); root.add(glow);
    const poolM = new THREE.Mesh(new THREE.CircleGeometry(7, 24).rotateX(-Math.PI / 2), poolMat); poolM.position.set(lx2 - Math.sign(lx2) * 0.6, Math.max(gy, P) + 0.03, lz); root.add(poolM);
    addCollider(gx, gz, 0.2);
  }
  root.add(new THREE.Mesh(mergeGeometries(postParts), new THREE.MeshPhongMaterial({ color: 0x3a3c3c, shininess: 30 })));

  // ---- plataforma do topo (grade vazada) com buraco do poço do elevador
  const H2 = CAGE + 0.05;
  for (const [x0, x1, z0, z1] of [[-PLAT, PLAT, -PLAT, -H2], [-PLAT, PLAT, H2, PLAT], [-PLAT, -H2, -H2, H2], [H2, PLAT, -H2, H2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), grate);
    m.material.map.repeat.set(1, 1); m.geometry.attributes.uv.array.forEach((v, i, arr) => { arr[i] = v * (i % 2 ? (z1 - z0) : (x1 - x0)) * 0.8; });
    m.position.set((x0 + x1) / 2, TOP, (z0 + z1) / 2); root.add(m);
  }
  // guarda-corpo (com a abertura da tábua no lado leste)
  const rail = [];
  const railLine = (ax, az, bx, bz, y = TOP) => {
    const a = V().set(ax, y, az), b = V().set(bx, y, bz), len = a.distanceTo(b), n = Math.max(1, Math.round(len / 1.4));
    for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); beam(rail, p, p.clone().setY(y + 1.1), 0.05, 0.05); }
    beam(rail, a.clone().setY(y + 1.1), b.clone().setY(y + 1.1), 0.05, 0.05); beam(rail, a.clone().setY(y + 0.55), b.clone().setY(y + 0.55), 0.035, 0.035);
    beam(rail, a.clone().setY(y + 0.08), b.clone().setY(y + 0.08), 0.01, 0.16);
    walls.push({ ax: ax + tw.x, az: az + tw.z, bx: bx + tw.x, bz: bz + tw.z, y0: y - 0.5, y1: y + 1.1 });
  };
  const G2 = 0.45;
  railLine(-PLAT, -PLAT, PLAT, -PLAT); railLine(PLAT, PLAT, -PLAT, PLAT); railLine(-PLAT, PLAT, -PLAT, -PLAT);
  railLine(PLAT, -PLAT, PLAT, -G2); railLine(PLAT, G2, PLAT, PLAT);
  // proteção em volta do poço (só o lado do portão fica aberto, com cancela)
  const S = CAGE + 0.18;
  railLine(-S, -S, S, -S); railLine(S, S, -S, S); railLine(-S, S, -S, -S);
  root.add(new THREE.Mesh(mergeGeometries(rail), steelPlain));

  // casa de máquinas (o motor do elevador ronca aqui dentro) e luz de aviso para aviões
  const house = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.4, 3), corrug); house.position.set(-3.1, TOP + 1.2, 0); root.add(house);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 3.2), steelPlain); roof.position.set(-3.1, TOP + 2.44, 0); root.add(roof);
  const hdoor = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2), new THREE.MeshPhongMaterial({ color: 0x5a6a6c, map: steelMap })); hdoor.position.set(-2.19, TOP + 1, 0.6); hdoor.rotation.y = Math.PI / 2; root.add(hdoor);
  for (const [ax, az, bx, bz] of [[-4, -1.5, -2.2, -1.5], [-2.2, -1.5, -2.2, 1.5], [-2.2, 1.5, -4, 1.5]]) walls.push({ ax: ax + tw.x, az: az + tw.z, bx: bx + tw.x, bz: bz + tw.z, y0: TOP - 0.5, y1: TOP + 2.4 });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 3, 8), steelPlain); mast.position.set(-3.1, TOP + 4, -1); root.add(mast);
  beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff2a1a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
  beacon.position.set(-3.1, TOP + 5.6, -1); beacon.scale.setScalar(2.5); root.add(beacon);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 6), new THREE.MeshBasicMaterial({ color: 0xff3020, toneMapped: false })); bulb.position.copy(beacon.position); root.add(bulb); beacon.userData.bulb = bulb;
  // bandeira no canto (mostra o vento)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 5, 8), steelPlain); pole.position.set(3.9, TOP + 2.5, 3.9); root.add(pole);
  const flagMat = new THREE.MeshPhongMaterial({ map: canvasTex(128, 64, (g) => { g.fillStyle = '#e8e2d4'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#c0392b'; g.fillRect(0, 0, 128, 21); g.fillRect(0, 43, 128, 21); speckle(g, 128, 64, 600, 0.3, ['#555']); }), side: THREE.DoubleSide });
  flagMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = { value: 0 }; sh.uniforms.uW = { value: 0.5 }; flagMat.userData.sh = sh;
    sh.vertexShader = 'uniform float uT, uW;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float k = position.x + 0.7; transformed.z += sin(k*4.0 - uT*(6.0+uW*6.0)) * 0.12 * k * (0.4+uW) + sin(k*9.0 - uT*13.0)*0.03*k;
      transformed.y -= k*k*0.1*(1.0-uW);`);
  };
  flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8, 20, 4), flagMat); flag.position.set(3.9 + 0.7, TOP + 4.55, 3.9); root.add(flag);

  // ---- a tábua: madeira velha presa com grampos, a ponta enverga quando você pisa
  plankU = { uBend: { value: 0 } };
  const plankMat = new THREE.MeshPhongMaterial({ map: wood, bumpMap: wood, bumpScale: 1.5, shininess: 8 });
  plankMat.onBeforeCompile = (sh) => {
    sh.uniforms.uBend = plankU.uBend;
    sh.vertexShader = 'uniform float uBend;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float over = max(0.0, position.x + ${((PLANK1 - PLANK0) / 2 - (PLAT - PLANK0)).toFixed(3)}) / ${(PLANK1 - PLAT).toFixed(3)};
      transformed.y -= uBend * over * over;`);
  };
  const pg = new THREE.BoxGeometry(PLANK1 - PLANK0, 0.05, PLANK_W, 40, 1, 2);
  plank = new THREE.Mesh(pg, plankMat); plank.position.set((PLANK0 + PLANK1) / 2, TOP + 0.025, 0); root.add(plank);
  for (const x of [PLANK0 + 0.25, PLAT - 0.2]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, PLANK_W + 0.08), steelPlain); c.position.set(x, TOP + 0.05, 0); root.add(c); }
  const tip = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.12), new THREE.MeshPhongMaterial({ map: signTex(['FIM'], { w: 128, h: 64, stripe: false }) }));
  tip.rotation.set(-Math.PI / 2, 0, Math.PI / 2); tip.position.set((PLANK1 - PLANK0) / 2 - 0.15, 0.027, 0); plank.add(tip); plank.userData.tip = tip;

  // ---- cabine do elevador
  cage = new THREE.Group(); root.add(cage);
  const cp = [];
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) beam(cp, V().set(x * CAGE, 0, z * CAGE), V().set(x * CAGE, 2.35, z * CAGE), 0.07, 0.07);
  for (const y of [0.02, 1.05, 2.33]) for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, 1, -1, 1], [-1, 1, -1, -1]]) beam(cp, V().set(ax * CAGE, y, az * CAGE), V().set(bx * CAGE, y, bz * CAGE), 0.05, 0.05);
  beam(cp, V().set(CAGE, 2.33, -CAGE), V().set(CAGE, 2.33, CAGE), 0.06, 0.06);
  box(cp, -0.55, 2.55, 0, 0.7, 0.4, 0.8); // motor sobre a cabine
  const cageFrame = new THREE.Mesh(mergeGeometries(cp), new THREE.MeshPhongMaterial({ color: 0xd8a020, map: steelMap, shininess: 40 })); cage.add(cageFrame);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2 * CAGE, 0.12, 2 * CAGE), tread); floor.position.y = -0.06; cage.add(floor);
  for (const [x, z, ry] of [[-CAGE, 0, Math.PI / 2], [0, -CAGE, 0], [0, CAGE, 0]]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(2 * CAGE, 2.2), wire); w.position.set(x, 1.15, z); w.rotation.y = ry; cage.add(w); }
  const roofC = new THREE.Mesh(new THREE.PlaneGeometry(2 * CAGE, 2 * CAGE).rotateX(-Math.PI / 2), wire); roofC.position.y = 2.34; cage.add(roofC);
  // portão que sobe (lado leste)
  door = new THREE.Group(); cage.add(door);
  const dw = new THREE.Mesh(new THREE.PlaneGeometry(2 * CAGE, 2.15), wire); dw.rotation.y = Math.PI / 2; dw.position.set(CAGE + 0.03, 1.12, 0); door.add(dw);
  const dp = []; for (const y of [0.05, 1.1, 2.2]) beam(dp, V().set(CAGE + 0.03, y, -CAGE), V().set(CAGE + 0.03, y, CAGE), 0.04, 0.04);
  door.add(new THREE.Mesh(mergeGeometries(dp), new THREE.MeshPhongMaterial({ color: 0xd8a020, map: steelMap })));
  // lâmpada da cabine
  const bulbC = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6), new THREE.MeshBasicMaterial({ color: 0xffe2b0, toneMapped: false })); bulbC.position.set(0, 2.25, 0); cage.add(bulbC);
  cageLight = new THREE.PointLight(0xffd29a, 6, 11, 1.6); cageLight.position.set(0, 2.15, 0); cage.add(cageLight);
  // marcas de altura: placas a cada 10 m (você vê os números passando)
  for (let m = 10; m <= tw.H; m += 10) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.3), new THREE.MeshPhongMaterial({ map: signTex([`${m} m`], { w: 256, h: 128, bg: '#e9e6dc', stripe: false }) }));
    s.position.set(0.6, P + m - 0.6, CAGE + 0.25); s.rotation.y = Math.PI; root.add(s);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, HALF_T - CAGE - 0.25), steelPlain); b.position.set(0.6, P + m - 0.6, (HALF_T + CAGE + 0.25) / 2); root.add(b);
  }
  // cancelas dos andares
  const gateMesh = () => { const g = new THREE.Group(); const w = new THREE.Mesh(new THREE.PlaneGeometry(2 * CAGE, 1.1), wire); w.rotation.y = Math.PI / 2; w.position.y = 0.6; g.add(w); const f = []; for (const y of [0.05, 1.15]) beam(f, V().set(0, y, -CAGE), V().set(0, y, CAGE), 0.04, 0.04); g.add(new THREE.Mesh(mergeGeometries(f), steelPlain)); return g; };
  botGate = gateMesh(); botGate.position.set(CAGE + 0.25, P, 0); root.add(botGate);
  topGate = gateMesh(); topGate.position.set(CAGE + 0.25, TOP, 0); root.add(topGate);

  // ---- botões (painel dentro da cabine + chamada em baixo e em cima)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.06), new THREE.MeshPhongMaterial({ color: 0x3b3f42, shininess: 40 }));
  panel.position.set(0.55, 1.2, CAGE - 0.05); cage.add(panel);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.08), new THREE.MeshBasicMaterial({ map: signTex(['ELEVADOR'], { w: 256, h: 96, bg: '#d8d4c8', stripe: false }) }));
  label.position.set(0.55, 1.42, CAGE - 0.085); label.rotation.y = Math.PI; cage.add(label);
  const mkButton = (parent, pos, rotY, color, act, name) => {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.02, 20).rotateX(Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x222222 }));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.025, 20).rotateX(Math.PI / 2), new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: 0.25, shininess: 80 }));
    const g = new THREE.Group(); g.add(base, cap); cap.position.z = 0.018; g.position.copy(pos); g.rotation.y = rotY; parent.add(g);
    buttons.push({ g, cap, act, name, cool: 0, press: 0 });
  };
  mkButton(cage, V().set(0.55, 1.27, CAGE - 0.085), Math.PI, 0x2fbf4a, () => go(1), 'SUBIR');
  mkButton(cage, V().set(0.55, 1.13, CAGE - 0.085), Math.PI, 0xd23a2a, () => go(0), 'DESCER');
  for (const [lvl, y] of [[0, P], [1, TOP]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.08), steelPlain); post.position.set(CAGE + 0.6, y + 0.6, -CAGE - 0.35); root.add(post);
    const box2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.08), new THREE.MeshPhongMaterial({ color: 0x3b3f42 })); box2.position.set(CAGE + 0.6, y + 1.25, -CAGE - 0.35); root.add(box2);
    mkButton(root, V().set(CAGE + 0.6, y + 1.25, -CAGE - 0.3), 0, 0xf0b020, () => go(lvl), 'CHAMAR');
  }

  // ---- paredes da cabine (portão aberto deixa passar) e do térreo
  structures.push({ ground: groundTower, blocks: blocksTower });
  for (const [ax, az, bx, bz] of [[-HALF_T, -HALF_T, HALF_T, -HALF_T], [HALF_T, HALF_T, -HALF_T, HALF_T], [-HALF_T, HALF_T, -HALF_T, -HALF_T]]) walls.push({ ax: ax + tw.x, az: az + tw.z, bx: bx + tw.x, bz: bz + tw.z, y0: P - 1, y1: P + 3 });

  // queda: você acorda na base da torre
  fall.respawn = () => {
    readHead();
    if (Math.hypot(headPos.x - tw.x, headPos.z - tw.z) < 120) { resetPlayer(tw.x + 7, tw.z - 2.5); rig.rotation.y = Math.PI / 2; }
    else resetPlayer(headPos.x, headPos.z);
  };
}

// ---------------------------------------------------------------- chão e paredes da torre
const gRes = { y: 0, mat: 'metal' };
function plankDrop(rx) { const o = Math.max(0, rx - PLAT) / (PLANK1 - PLAT); return plankBend * o * o; }
function groundTower(x, z, feet) {
  const rx = x - tw.x, rz = z - tw.z;
  if (Math.abs(rx) > PLANK1 + 0.5 || Math.abs(rz) > 6) return null;
  let best = -1e9, mat = 'metal';
  const cand = (y, m) => { if (y <= feet + 0.45 && y > best) { best = y; mat = m; } };
  const tol = el.state === 'movendo' ? 0.5 : 0.05;
  if (Math.abs(rx) < CAGE + tol && Math.abs(rz) < CAGE + tol) cand(el.y + el.dip, 'metal');
  if (Math.abs(rx) < 5.5 && Math.abs(rz) < 5.5) cand(tw.pad, 'terra');
  if (Math.abs(rx) < PLAT && Math.abs(rz) < PLAT && !(Math.abs(rx) < CAGE + 0.05 && Math.abs(rz) < CAGE + 0.05)) cand(tw.top, 'metal');
  if (rx > PLANK0 && rx < PLANK1 + 0.08 && Math.abs(rz) < PLANK_W / 2 + 0.1) cand(tw.top + 0.05 - plankDrop(rx), 'madeira');
  if (best < -1e8) return null;
  gRes.y = best; gRes.mat = mat; return gRes;
}
function segX(ax, az, bx, bz, cx, cz, dx, dz) { // os segmentos AB e CD se cruzam?
  const d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (Math.abs(d) < 1e-9) return false;
  const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
function blocksTower(x0, z0, x1, z1, feet) {
  if (Math.abs(x1 - tw.x) > 12 || Math.abs(z1 - tw.z) > 12) return false;
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, ex = x1 + dx / l * 0.22, ez = z1 + dz / l * 0.22;
  for (const w of walls) if (feet + 0.3 > w.y0 && feet < w.y1 && segX(x0, z0, ex, ez, w.ax, w.az, w.bx, w.bz)) return true;
  // cabine: três paredes fixas + portão
  const cy = el.y;
  if (feet > cy - 0.6 && feet < cy + 2.3) {
    const X = tw.x, Z = tw.z, C = CAGE;
    const cw = [[X - C, Z - C, X + C, Z - C], [X - C, Z + C, X + C, Z + C], [X - C, Z - C, X - C, Z + C]];
    if (el.door < 0.85) cw.push([X + C, Z - C, X + C, Z + C]);
    for (const [ax, az, bx, bz] of cw) if (segX(x0, z0, ex, ez, ax, az, bx, bz)) return true;
  }
  // cancela do andar onde a cabine não está
  for (const [lvl, y] of [[0, tw.pad], [1, tw.top]]) {
    const open = el.state === 'parado' && el.at === lvl && el.door > 0.85;
    if (!open && Math.abs(feet - y) < 1 && segX(x0, z0, ex, ez, tw.x + CAGE + 0.25, tw.z - CAGE, tw.x + CAGE + 0.25, tw.z + CAGE)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- elevador
function go(lvl) {
  if (el.state !== 'parado') return;
  if (el.at === lvl) { if (el.door < 0.5) { el.state = 'abrindo'; A.play('portao_abre', tmp.set(tw.x + CAGE, el.y + 1, tw.z), { vol: 0.9, rate: 0.85 }); } return; }
  el.target = lvl; el.state = 'fechando'; el.t = 0;
  A.play('portao_fecha', tmp.set(tw.x + CAGE, el.y + 1, tw.z), { vol: 1, rate: 0.8, ref: 2 });
}
function inCage() {
  return Math.abs(headPos.x - tw.x) < CAGE + 0.15 && Math.abs(headPos.z - tw.z) < CAGE + 0.15 && Math.abs(rig.position.y - el.y) < 0.7;
}
function fingertips(out) {
  out.length = 0;
  for (const h of hands) {
    if (!h.active) continue;
    if (h.isHand) { const j = h.hand.joints['index-finger-tip']; if (j && j.visible) out.push([h, j.getWorldPosition(V()), false]); }
    else { const p = h.ray.getWorldPosition(V()); p.add(V().set(0, 0, -0.05).applyQuaternion(h.ray.getWorldQuaternion(new THREE.Quaternion()))); out.push([h, p, !!h.btn[0] && !h.prev[0]]); }
  }
  return out;
}
const tips = [];
function updateButtons(dt) {
  G.hint = '';
  const desk = G.mode === 'desktop', eNow = keyDown('KeyE'), ePress = eNow && !prevE; prevE = eNow;
  fingertips(tips);
  let near = null, nd = 2.2;
  for (const b of buttons) {
    b.cool -= dt; b.press = Math.max(0, b.press - dt * 4); b.cap.position.z = 0.018 - b.press * 0.012;
    b.g.getWorldPosition(tmp);
    for (const [h, p, trig] of tips) {
      const d = p.distanceTo(tmp);
      if ((d < 0.055 || (trig && d < 0.22)) && b.cool <= 0) { b.cool = 0.8; b.press = 1; haptic(h, 'botao'); A.play('botao', tmp, { vol: 0.8 }); b.act(); }
    }
    if (desk) { const d = tmp.distanceTo(headPos); if (d < nd) { nd = d; near = b; } }
  }
  if (desk && near) {
    G.hint = `E: ${near.name}`;
    if (ePress && near.cool <= 0) { near.cool = 0.8; near.press = 1; near.g.getWorldPosition(tmp); A.play('botao', tmp, { vol: 0.8 }); near.act(); }
  }
}
function updateElevator(dt) {
  const ride = inCage();
  const yTarget = el.target ? tw.top : tw.pad + 0.12;
  const cagePos = tmp2.set(tw.x - 0.55, el.y + 2.6, tw.z);
  if (el.state === 'fechando') {
    el.door = Math.max(0, el.door - dt * 0.7);
    if (el.door === 0) { el.state = 'partindo'; el.t = 0; A.play('trava', cagePos, { vol: 0.9 }); }
  } else if (el.state === 'partindo') {
    el.t += dt;
    if (el.t > 0.6) {
      el.state = 'movendo'; A.play('hidraulico', cagePos, { vol: 1.1, rate: 0.8 }); A.play('baque_metal', cagePos, { vol: 0.6, rate: 0.7 });
      el.dipV = el.target ? -0.25 : 0.2; if (ride) hapticAll('tranco');
    }
  } else if (el.state === 'movendo') {
    const rem = yTarget - el.y, dir = Math.sign(rem);
    const want = dir * Math.min(VMAX, Math.sqrt(2 * ACC * Math.abs(rem)) * 0.95);
    el.v += clamp(want - el.v, -ACC * dt, ACC * dt);
    let dy = el.v * dt; if (Math.abs(dy) > Math.abs(rem)) dy = rem;
    el.y += dy; if (ride) rig.position.y += dy;
    // vigas passando rente: um sopro de ar a cada lance
    const lvlIdx = Math.floor((el.y - tw.pad) / 6);
    if (lvlIdx !== el.lastGirt) { el.lastGirt = lvlIdx; if (Math.abs(el.v) > 1.5) A.play('sopro', tmp.set(tw.x - CAGE - 0.4, el.y + (el.v > 0 ? 2.4 : -0.2), tw.z), { vol: 0.22, rate: rand(0.8, 1.1), ref: 1 }); }
    el.chainT -= dt; if (el.chainT < 0) { el.chainT = rand(5, 11); A.play('correntes', cagePos, { vol: 0.25, rate: rand(0.8, 1) }); }
    // vibração do motor nas mãos
    el.hapT -= dt; if (ride && el.hapT < 0) { el.hapT = 0.11; for (const h of hands) if (h.active) { const a = h.source?.gamepad?.hapticActuators?.[0]; try { a?.pulse?.(0.04 + 0.06 * Math.abs(el.v) / VMAX, 90); } catch { /* */ } } }
    // vinheta só durante aceleração/freada (se ligada)
    if (ride && settings.vignette && Math.abs(want - el.v) > 0.05) comfortVignette(0.25);
    if (Math.abs(yTarget - el.y) < 0.002 && Math.abs(el.v) < 0.12) {
      el.y = yTarget; el.v = 0; el.at = el.target; el.state = 'chegou'; el.t = 0;
      A.play('baque_metal', cagePos, { vol: 0.9, rate: 0.6 }); A.play('trava', cagePos, { vol: 0.7, rate: 0.9 });
      el.dipV = el.target ? -0.18 : 0.12; if (ride) hapticAll('tranco');
    }
  } else if (el.state === 'chegou') {
    el.t += dt; if (el.t > 0.9) { el.state = 'abrindo'; A.play('portao_abre', tmp.set(tw.x + CAGE, el.y + 1, tw.z), { vol: 1, rate: 0.8, ref: 2 }); }
  } else if (el.state === 'abrindo') {
    el.door = Math.min(1, el.door + dt * 0.7); if (el.door === 1) el.state = 'parado';
  }
  // tranco: mola amortecida (1-2 cm, só no começo e no fim)
  const prevDip = el.dip;
  el.dipV += (-el.dip * 90 - el.dipV * 9) * dt; el.dip += el.dipV * dt;
  if (ride) rig.position.y += el.dip - prevDip;
  // malhas
  const shake = el.state === 'movendo' ? (Math.random() - 0.5) * 0.004 * Math.abs(el.v) / VMAX : 0;
  cage.position.set(shake, el.y + el.dip, shake * 0.7);
  door.position.y = el.door * 2.1;
  botGate.position.y = tw.pad + (el.at === 0 && el.state !== 'movendo' ? el.door * 1.3 : 0);
  topGate.position.y = tw.top + (el.at === 1 && el.state !== 'movendo' ? el.door * 1.3 : 0);
  // sons contínuos: guincho na cabine e motor na casa de máquinas
  if (A.ctx && !loops.guincho) {
    loops.guincho = A.loop('guincho', cagePos.clone(), { vol: 0, ref: 2, roll: 1.2 });
    loops.motor = A.loop('motor', V().set(tw.x - 3.1, tw.top + 1.2, tw.z), { vol: 0.25, ref: 2, roll: 1.3 });
    loops.bandeira = A.loop('bandeira', V().set(tw.x + 4.5, tw.top + 4.5, tw.z + 3.9), { vol: 0.6, ref: 1.5, roll: 1.4 });
  }
  if (loops.guincho) {
    const sp = Math.abs(el.v) / VMAX, t = A.ctx.currentTime;
    loops.guincho.setPos(cagePos); loops.guincho.g.gain.setTargetAtTime(el.state === 'movendo' ? 0.35 + sp * 1.1 : 0, t, 0.15);
    loops.guincho.s.playbackRate.setTargetAtTime(0.75 + sp * 0.35, t, 0.2);
    loops.motor.g.gain.setTargetAtTime(el.state === 'movendo' ? 0.9 : 0.15, t, 0.4);
    loops.motor.s.playbackRate.setTargetAtTime(el.state === 'movendo' ? 0.95 + sp * 0.15 : 0.8, t, 0.4);
  }
}

// ---------------------------------------------------------------- tábua, medo, vento da altura
function updatePlankAndFear(dt, t) {
  readHead();
  const rx = headPos.x - tw.x, rz = headPos.z - tw.z;
  const onPlank = body.onStructure && body.ground === 'madeira' && rx > PLANK0 && Math.abs(rz) < 0.5 && Math.abs(rig.position.y - tw.top - 0.05) < 0.4;
  const out = onPlank ? Math.max(0, rx - PLAT) / (PLANK1 - PLAT) : 0;
  // a tábua enverga com o peso (mola: balança quando você pisa)
  const target = onPlank ? 0.015 + 0.075 * Math.pow(out, 1.3) : 0;
  plankV += ((target - plankBend) * 160 - plankV * 7) * dt; plankBend += plankV * dt;
  plankU.uBend.value = plankBend; plank.userData.tip.position.y = 0.027 - plankDrop(PLANK1 - 0.15);
  if (onPlank && rx > PLAT) rig.position.y = Math.min(rig.position.y, tw.top + 0.05 - plankDrop(rx)); // acompanha a curva
  creakT -= dt;
  if (onPlank && (Math.abs(plankV) > 0.06 || (out > 0.6 && Math.random() < dt * 0.25)) && creakT < 0) {
    creakT = rand(0.8, 2); A.play('rangido', tmp.set(headPos.x, tw.top, headPos.z), { vol: 0.5 + out * 0.6, rate: rand(0.85, 1.1), ref: 1 }); hapticAll('rangido');
  }
  // medo: altura de verdade abaixo de você, borda perto, ponta da tábua, queda
  const below = heightAt(headPos.x, headPos.z), alt = rig.position.y - below;
  let k = 0;
  if (alt > 4) {
    const edge = Math.min(PLAT - Math.abs(rx), PLAT - Math.abs(rz));
    k = inCage() ? 0.35 : edge < 1.2 ? 0.6 : 0.4;
    if (onPlank) k = 0.7 + out * 0.3;
    if (rx > PLAT && !onPlank && fall.air > 0) k = 1;
  }
  if (fall.air > 0.3) k = 1;
  const fearT = k * smooth(4, 70, alt);
  fear += (fearT - fear) * Math.min(1, dt * (fearT > fear ? 0.6 : 0.15));
  G.fear = fear;
  // coração: tum-tum no fone e no controle
  const bpm = 66 + fear * 84; heartT -= dt;
  if (heartT < 0) {
    heartT = 60 / bpm;
    if (fear > 0.18 && A.ctx) A.heartbeat(0.12 + fear * 0.55);
    if (fear > 0.4) for (const h of hands) if (h.active) { const a = h.source?.gamepad?.hapticActuators?.[0]; try { a?.pulse?.(0.15 + fear * 0.4, 45); } catch { /* */ } }
  }
  breathT -= dt; if (fear > 0.55 && breathT < 0) { breathT = rand(3.5, 5.5) - fear * 1.5; A.play('respiracao', tmp.set(headPos.x, headPos.y - 0.1, headPos.z), { vol: 0.25 + fear * 0.35, ref: 0.4, env: 0 }); }
  // vento de altura com rajadas
  if (!altWind && A.ctx) altWind = A.windLoop();
  const gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.91 + 1.3);
  altWind?.set(smooth(8, 85, alt) * (0.75 + 0.35 * W.cur.wind), gust);
  if (flag?.material.userData.sh) { flag.material.userData.sh.uniforms.uT.value = t; flag.material.userData.sh.uniforms.uW.value = 0.4 + gust * 0.5; }
}

export function updateTower(dt, t) {
  if (!cage) return;
  updateButtons(dt);
  updateElevator(dt);
  updatePlankAndFear(dt, t);
  const blink = (t % 1.6) < 0.5;
  beacon.material.opacity = blink ? 0.95 : 0.05; beacon.userData.bulb.visible = blink;
}
export const towerDebug = { el, go, get fear() { return fear; } };
