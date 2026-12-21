// Objetos 3D que flutuam na sua visão. Cada um é um "widget" que você agarra, move, gira e muda de tamanho.
// Os dados do jogo ainda são de EXEMPLO (marcados com a etiqueta "exemplo"): o reconhecimento das cartas vem nas próximas etapas.
import * as THREE from './lib/three.module.min.js';

const GOLD = '#f2c14e', INK = '#f4f1e8', MUTED = '#a9c4b8', GLASS = 'rgba(9,28,21,0.86)';
const SUITS = { s: ['♠', '#111'], h: ['♥', '#c8102e'], d: ['♦', '#c8102e'], c: ['♣', '#111'] };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// ---------- texturas desenhadas em canvas ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const redraw = (fn = draw) => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); fn(g, w, h); t.needsUpdate = true; };
  redraw();
  return { tex: t, redraw };
}

function plane(w, h, map, opts = {}) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, ...opts }));
}

function glass(g, w, h, r = 40) {
  g.fillStyle = GLASS; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, r); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 4; g.stroke();
}

function text(g, s, x, y, size, color = INK, weight = 600, align = 'left') {
  g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
}

function tag(g, x, y) { // etiqueta "exemplo"
  g.font = `600 26px ${FONT}`;
  const w = g.measureText('exemplo').width + 28;
  g.fillStyle = 'rgba(242,193,78,0.18)'; g.beginPath(); g.roundRect(x - w, y - 20, w, 40, 20); g.fill();
  text(g, 'exemplo', x - w / 2, y + 1, 26, GOLD, 600, 'center');
}

// ---------- cartas 3D ----------
const faceCache = new Map();
function cardFace(rank, suit) {
  const k = rank + suit;
  if (faceCache.has(k)) return faceCache.get(k);
  const [sym, col] = SUITS[suit];
  const { tex } = canvasTex(256, 358, (g, w, h) => {
    g.fillStyle = '#fbfaf6'; g.beginPath(); g.roundRect(0, 0, w, h, 22); g.fill();
    g.strokeStyle = '#d9d6cc'; g.lineWidth = 3; g.stroke();
    text(g, rank, 26, 44, rank.length > 1 ? 54 : 62, col, 800);
    text(g, sym, 26, 102, 46, col, 400);
    text(g, sym, w / 2, h / 2 + 20, 150, col, 400, 'center');
    g.save(); g.translate(w, h); g.rotate(Math.PI);
    text(g, rank, 26, 44, rank.length > 1 ? 54 : 62, col, 800); text(g, sym, 26, 102, 46, col, 400);
    g.restore();
  });
  faceCache.set(k, tex);
  return tex;
}

let backTex = null;
function cardBack() {
  backTex ??= canvasTex(256, 358, (g, w, h) => {
    g.fillStyle = '#fbfaf6'; g.beginPath(); g.roundRect(0, 0, w, h, 22); g.fill();
    g.fillStyle = '#1d5c8f'; g.beginPath(); g.roundRect(16, 16, w - 32, h - 32, 14); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3;
    for (let i = -h; i < w + h; i += 22) { g.beginPath(); g.moveTo(i, 16); g.lineTo(i + h, h); g.stroke(); }
  }).tex;
  return backTex;
}

const edge = new THREE.MeshStandardMaterial({ color: 0xf2f0e8, roughness: 0.6 });
export function card3D(rank, suit, size = 0.063, opts = {}) {
  // Face sem sombreamento: a carta fica sempre bem branca e legível, de qualquer ângulo.
  const front = new THREE.MeshBasicMaterial({ map: cardFace(rank, suit), transparent: !!opts.opacity, opacity: opts.opacity ?? 1 });
  const back = new THREE.MeshBasicMaterial({ map: cardBack(), transparent: !!opts.opacity, opacity: opts.opacity ?? 1 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size * 1.4, 0.0012), [edge, edge, edge, edge, front, back]);
  return m;
}

// ---------- base comum: painel de vidro + alça para agarrar ----------
function widget(id, w, h, drawPanel) {
  const root = new THREE.Group();
  root.userData = { id, grab: true };
  const panel = canvasTex(Math.round(w * 2400), Math.round(h * 2400), drawPanel);
  const bg = plane(w, h, panel.tex);
  bg.renderOrder = -1; // o vidro é desenhado primeiro; cartas e botões ficam por cima
  root.add(bg);
  // alça (como as janelas do Quest): acende quando você aponta
  const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.07, 4, 12).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
  bar.position.y = -h / 2 - 0.022;
  root.add(bar);
  root.userData.hover = (on) => { bar.material.opacity = on ? 0.95 : 0.35; bar.material.color.set(on ? GOLD : 0xffffff); };
  root.userData.panel = panel;
  root.userData.pick = [bg, bar];
  return root;
}

// ---------- 1. Indicador de luz (dados reais da câmera) ----------
function lightWidget() {
  const root = new THREE.Group();
  root.userData = { id: 'luz', grab: true };
  const colors = { ok: 0x3ddc84, mid: 0xffc83d, bad: 0xff5a4e, none: 0x8a9a94 };
  const orbMat = new THREE.MeshStandardMaterial({ color: colors.none, emissive: colors.none, emissiveIntensity: 0.9, roughness: 0.25 });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 40, 24), orbMat);
  root.add(orb);
  const haloMat = new THREE.MeshBasicMaterial({ color: colors.none, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.045, 0.052, 48), haloMat);
  root.add(halo);
  const label = canvasTex(640, 220, () => {});
  const lab = plane(0.16, 0.055, label.tex);
  lab.position.y = -0.075;
  root.add(lab);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  root.add(hit);
  const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.005, 0.05, 4, 12).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
  bar.position.y = -0.115; root.add(bar);
  root.userData.pick = [hit, lab, bar];
  root.userData.hover = (on) => { bar.material.opacity = on ? 0.95 : 0.35; bar.material.color.set(on ? GOLD : 0xffffff); };
  let state = 'none';
  root.userData.set = (res, error) => {
    state = res?.s || 'none';
    orbMat.color.set(colors[state]); orbMat.emissive.set(colors[state]); haloMat.color.set(colors[state]);
    label.redraw((g, w, h) => {
      glass(g, w, h, 50);
      text(g, res ? res.verdict : (error ? 'Câmera desligada' : 'Ligando câmera…'), w / 2, 78, 54, INK, 700, 'center');
      text(g, res ? res.tips[0] : (error || 'Permita o acesso à câmera'), w / 2, 152, 36, MUTED, 500, 'center');
    });
  };
  root.userData.set(null, null);
  root.userData.tick = (t) => { const p = 1 + 0.08 * Math.sin(t * 2.4); halo.scale.setScalar(p); haloMat.opacity = state === 'none' ? 0.2 : 0.25 + 0.2 * Math.sin(t * 2.4); };
  return root;
}

// ---------- 2. Jogada recomendada ----------
function playWidget() {
  const W = 0.30, H = 0.13;
  const root = widget('jogada', W, H, (g, w, h) => {
    glass(g, w, h);
    text(g, 'Jogada recomendada', 40, 56, 40, MUTED, 600);
    tag(g, w - 30, 56);
    text(g, 'Pegue o 8♠ do lixo', 40, 140, 62, INK, 800);
    text(g, 'Fecha 7♠ 8♠ 9♠ · faltam 2 jogos', 40, 222, 40, GOLD, 600);
  });
  const c = card3D('8', 's', 0.06);
  c.position.set(W / 2 + 0.045, 0.01, 0.02);
  root.add(c);
  root.userData.tick = (t) => { c.position.y = 0.01 + 0.008 * Math.sin(t * 1.6); c.rotation.y = 0.35 * Math.sin(t * 0.8); };
  return root;
}

// ---------- 3. Histórico de cartas que já saíram ----------
const HIST = [['K', 'c'], ['4', 'h'], ['9', 'd'], ['2', 's'], ['J', 'h'], ['6', 'c'], ['Q', 's'], ['3', 'd'], ['10', 'h'], ['A', 'c'], ['5', 's'], ['7', 'd']];
function historyWidget() {
  const W = 0.36, H = 0.19;
  const root = widget('historico', W, H, (g, w, h) => {
    glass(g, w, h);
    text(g, 'Já saíram', 40, 56, 44, INK, 700);
    text(g, `${HIST.length} de 104`, 270, 58, 36, MUTED, 500);
    tag(g, w - 30, 56);
  });
  HIST.forEach(([r, s], i) => {
    const c = card3D(r, s, 0.036);
    c.position.set(-W / 2 + 0.03 + (i % 6) * 0.06, 0.012 - Math.floor(i / 6) * 0.062, 0.004);
    root.add(c);
  });
  return root;
}

// ---------- 4. Possíveis cartas de um amigo ----------
const GUESS = [['J', 'd', 62], ['A', 'd', 48], ['5', 'h', 35], ['5', 'c', 30], ['10', 's', 22]];
function friendWidget() {
  const W = 0.36, H = 0.2;
  const root = widget('amigo', W, H, (g, w, h) => {
    glass(g, w, h);
    text(g, 'Jogador 2 deve ter', 40, 56, 44, INK, 700);
    tag(g, w - 30, 56);
    GUESS.forEach(([, , p], i) => text(g, `${p}%`, 40 + 70 + i * 156, h - 50, 38, p >= 50 ? GOLD : MUTED, 700, 'center'));
  });
  GUESS.forEach(([r, s, p], i) => {
    const c = card3D(r, s, 0.045, { opacity: 0.45 + p / 160 });
    c.position.set(-W / 2 + 0.047 + i * 0.065, -0.004, 0.006 + i * 0.001);
    c.rotation.z = (2 - i) * 0.06;
    root.add(c);
  });
  return root;
}

// ---------- 5. Chance de sair do monte ----------
const ODDS = [['J♦', 'fecha Q♦ K♦', 2, 4.1], ['A♦', 'fecha Q♦ K♦', 1, 2.0], ['10♠', 'for na trinca de 10', 2, 4.1]];
function oddsWidget() {
  const W = 0.32, H = 0.15;
  return widget('chances', W, H, (g, w, h) => {
    glass(g, w, h);
    text(g, 'Chance na próxima compra', 40, 56, 40, INK, 700);
    tag(g, w - 30, 56);
    ODDS.forEach(([c, why, left, p], i) => {
      const y = 132 + i * 74;
      text(g, c, 40, y, 44, c.match(/[♥♦]/) ? '#ff6b6b' : INK, 800);
      text(g, `${why} · restam ${left}`, 150, y, 32, MUTED, 500);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(w - 260, y - 10, 150, 20);
      g.fillStyle = GOLD; g.fillRect(w - 260, y - 10, 150 * Math.min(1, p / 10), 20);
      text(g, `${p.toFixed(1)}%`, w - 40, y, 36, INK, 700, 'right');
    });
  });
}

// ---------- 6. Lixo: as cartas descartadas sobem da mesa e ficam flutuando ----------
const DISCARDS = [['3', 'c'], ['K', 'h'], ['8', 'd'], ['2', 'c'], ['J', 's'], ['6', 'h'], ['9', 'c'], ['4', 'd'], ['Q', 'c'], ['7', 'h']];
function discardWidget() {
  const root = new THREE.Group();
  root.userData = { id: 'lixo', grab: true };
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.078, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  const disk = new THREE.Mesh(new THREE.CircleGeometry(0.07, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b1f18, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  root.add(disk, ring);
  const lab = canvasTex(560, 120, (g, w, h) => { glass(g, w, h, 50); text(g, 'Lixo', 40, h / 2, 50, INK, 700); tag(g, w - 26, h / 2); });
  const label = plane(0.14, 0.03, lab.tex);
  label.position.set(0, 0.012, 0.1); label.rotation.x = -Math.PI / 2 + 0.6;
  root.add(label);
  root.userData.pick = [disk, label];
  root.userData.hover = (on) => { ring.material.opacity = on ? 1 : 0.8; ring.scale.setScalar(on ? 1.08 : 1); };

  const flying = [];
  let next = 0, k = 0;
  root.userData.tick = (t, dt) => {
    if (t > next) { // nova carta descartada: nasce na mesa e sobe
      next = t + 2.2;
      const [r, s] = DISCARDS[k++ % DISCARDS.length];
      const c = card3D(r, s, 0.05);
      c.rotation.x = -Math.PI / 2;
      root.add(c);
      flying.push({ c, born: t });
      if (flying.length > 6) { const old = flying.shift(); root.remove(old.c); }
    }
    flying.forEach((f, i) => {
      const slot = flying.length - 1 - i; // 0 = mais nova
      const a = Math.min(1, (t - f.born) / 1.6), e = 1 - (1 - a) ** 3;
      const ty = 0.09 + slot * 0.03, tz = -slot * 0.01;
      f.c.position.set(0, e * ty, e * tz);
      f.c.rotation.x = -Math.PI / 2 * (1 - e);
      f.c.rotation.y = Math.sin(t * 0.9 + i) * 0.12 * e;
      f.c.material[4].opacity = f.c.material[5].opacity = 1 - slot * 0.09;
      f.c.material[4].transparent = f.c.material[5].transparent = true;
    });
  };
  return root;
}

// ---------- 7. Menu ----------
function menuWidget(actions) {
  const W = 0.2, H = 0.1;
  const root = widget('menu', W, H, (g, w, h) => { glass(g, w, h); text(g, 'Bate e For', 36, 50, 40, INK, 700); });
  const btn = (label, x, onClick) => {
    const t = canvasTex(300, 110, (g, w, h) => { g.fillStyle = INK; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 50); g.fill(); text(g, label, w / 2, h / 2 + 2, 40, '#0e3b2c', 700, 'center'); });
    const m = plane(0.085, 0.031, t.tex);
    m.position.set(x, -0.016, 0.002);
    m.userData.button = onClick;
    m.userData.label = label;
    root.add(m);
    root.userData.pick.push(m);
    return m;
  };
  btn('Arrumar', -0.046, actions.reset);
  btn('Sair', 0.046, actions.exit);
  return root;
}

// Posição inicial de cada um, relativa à sua cabeça: [direita, cima, frente] em metros.
export const SLOTS = {
  jogada: [0, 0.13, 0.85], luz: [0.38, 0.13, 0.8], historico: [-0.46, 0.08, 0.8], chances: [-0.46, -0.17, 0.8],
  amigo: [0.46, -0.13, 0.85], menu: [-0.17, -0.36, 0.55], lixo: [0.12, -0.55, 0.5],
};

export function buildWidgets(actions) {
  return [playWidget(), lightWidget(), historyWidget(), friendWidget(), oddsWidget(), discardWidget(), menuWidget(actions)];
}
