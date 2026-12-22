// Objetos 3D que flutuam na sua visão. Cada um é um "widget" que você agarra, move, gira e muda de tamanho.
// Tema "Aurora": peças de vidro grafite com volume de verdade (borda chanfrada que reflete a luz),
// detalhes em gradiente violeta → ciano, cartas em leque.
// Os dados do jogo ainda são de EXEMPLO (etiqueta "exemplo"): o reconhecimento das cartas vem nas próximas etapas.
import * as THREE from './lib/three.module.min.js';
import { analyzeFor, EXEMPLO, label as cardLabel } from './rules.js';
import { rec, onRec, setMode, undo, newGame, fromModel, esquecerMao } from './recognizer.js';
import { cam } from './light.js';

export const C = {
  a1: '#8b5cf6', a2: '#22d3ee', ink: '#ffffff', sub: 'rgba(235,238,248,0.66)', faint: 'rgba(235,238,248,0.38)',
  ok: '#34d399', mid: '#fbbf24', bad: '#fb7185', red: '#e11d48', black: '#111827',
};
const F = '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const PX = 2800; // pixels de textura por metro: texto nítido no óculos
const SUITS = { s: ['♠', C.black], h: ['♥', C.red], d: ['♦', C.red], c: ['♣', C.black] };
const uiSuit = (s) => (s === 'h' || s === 'd' ? '#ff8aa0' : C.ink);

// ---------- desenho em canvas ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const redraw = (fn = draw) => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); fn(g, w, h); t.needsUpdate = true; };
  redraw();
  return { tex: t, redraw };
}
function plane(w, h, map, opts = {}) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, ...opts }));
}
function txt(g, s, x, y, size, color = C.ink, weight = 600, align = 'left') {
  g.font = `${weight} ${size}px ${F}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
  return g.measureText(s).width;
}
const aurora = (g, x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, C.a1); gr.addColorStop(1, C.a2); return gr; };

function chip(g, x, y, s, size, { fill = 'rgba(255,255,255,0.10)', color = C.ink, align = 'left', weight = 700 } = {}) {
  g.font = `${weight} ${size}px ${F}`;
  const w = g.measureText(s).width + size * 1.25, h = size * 1.75;
  const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  g.fillStyle = typeof fill === 'function' ? fill(x0, w) : fill;
  g.beginPath(); g.roundRect(x0, y - h / 2, w, h, h / 2); g.fill();
  txt(g, s, x0 + w / 2, y + 1, size, color, weight, 'center');
  return w;
}
const sample = (g, w, y) => chip(g, w - 46, y, 'exemplo', 24, { fill: 'rgba(139,92,246,0.22)', color: '#c4b5fd', align: 'right', weight: 600 });

// Título com um ponto em gradiente na frente (estilo dos sistemas de realidade mista).
function title(g, w, s, sub, withSample = true) {
  g.fillStyle = aurora(g, 46, 60, 74, 88); g.beginPath(); g.arc(60, 74, 11, 0, Math.PI * 2); g.fill();
  txt(g, s, 86, 74, 40, C.ink, 700);
  if (sub) txt(g, sub, 46, 124, 28, C.sub, 500);
  if (withSample) sample(g, w, 74);
}

// Medidor circular (anel) com número no meio.
function ring(g, cx, cy, r, frac, lw, color, label, size) {
  g.lineCap = 'round'; g.lineWidth = lw;
  g.strokeStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = color; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, Math.min(1, frac))); g.stroke();
  if (label) txt(g, label, cx, cy + 2, size, C.ink, 800, 'center');
}

let glowTex = null;
export function glowTexture() {
  glowTex ??= canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  }).tex;
  return glowTex;
}
function glow(color, size, opacity = 0.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size);
  return s;
}

// ---------- peça de vidro 3D: retângulo arredondado com espessura e chanfro ----------
function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function slab(shape, depth = 0.006) {
  const bt = 0.0025;
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.0025, bevelSegments: 4, curveSegments: 12 });
  geo.translate(0, 0, -(depth + bt)); // a face da frente fica em z = 0
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x05060b, roughness: 0.5, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.22,
    transparent: true, opacity: 0.9, emissive: new THREE.Color(C.a2), emissiveIntensity: 0,
  });
  return new THREE.Mesh(geo, mat);
}

// ---------- cartas ----------
const faceCache = new Map();
function cardFace(rank, suit) {
  const k = rank + suit;
  if (faceCache.has(k)) return faceCache.get(k);
  const [sym, col] = SUITS[suit];
  const { tex } = canvasTex(320, 448, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(0, 0, w, h, 30); g.fill();
    const sh = g.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(17,24,39,0.06)');
    g.fillStyle = sh; g.fill();
    const corner = () => { txt(g, rank, 40, 52, rank.length > 1 ? 56 : 64, col, 800, 'center'); txt(g, sym, 40, 106, 46, col, 400, 'center'); };
    corner(); g.save(); g.translate(w, h); g.rotate(Math.PI); corner(); g.restore();
    if ('JQK'.includes(rank)) {
      const gr = g.createLinearGradient(76, 72, w - 76, h - 72);
      gr.addColorStop(0, 'rgba(139,92,246,0.16)'); gr.addColorStop(1, 'rgba(34,211,238,0.16)');
      g.fillStyle = gr; g.beginPath(); g.roundRect(78, 74, w - 156, h - 148, 20); g.fill();
      txt(g, rank, w / 2, h / 2 - 26, 128, col, 800, 'center');
      txt(g, sym, w / 2, h / 2 + 80, 70, col, 400, 'center');
    } else txt(g, sym, w / 2, h / 2 + 8, rank === 'A' ? 210 : 160, col, 400, 'center');
  });
  faceCache.set(k, tex);
  return tex;
}
let backTex = null;
function cardBack() {
  backTex ??= canvasTex(320, 448, (g, w, h) => {
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, w, h, 30); g.fill();
    g.fillStyle = aurora(g, 0, 0, w, h); g.beginPath(); g.roundRect(16, 16, w - 32, h - 32, 18); g.fill();
    g.save(); g.clip(); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2;
    for (let r = 20; r < 400; r += 26) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, Math.PI * 2); g.stroke(); }
    g.restore();
  }).tex;
  return backTex;
}
const edge = new THREE.MeshBasicMaterial({ color: 0xe6e8ef });
export function card3D(rank, suit, size = 0.063, opacity) {
  const tr = opacity != null;
  const front = new THREE.MeshStandardMaterial({ map: cardFace(rank, suit), roughness: 0.35, emissive: 0xffffff, emissiveMap: cardFace(rank, suit), emissiveIntensity: 0.55, transparent: tr, opacity: opacity ?? 1 });
  const back = new THREE.MeshBasicMaterial({ map: cardBack(), transparent: tr, opacity: opacity ?? 1 });
  return new THREE.Mesh(new THREE.BoxGeometry(size, size * 1.4, 0.0016), [edge, edge, edge, edge, front, back]);
}

// ---------- base dos widgets: peça de vidro + face desenhada + alça ----------
let closeTex = null;
function closeTexture() {
  closeTex ??= canvasTex(128, 128, (g, w) => {
    g.fillStyle = 'rgba(20,22,32,0.92)'; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 4; g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.moveTo(44, 44); g.lineTo(84, 84); g.moveTo(84, 44); g.lineTo(44, 84); g.stroke();
  }).tex;
  return closeTex;
}
export function widget(id, w, h, draw, { r = 0.022, closable = true } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const glass = slab(roundedShape(w, h, r));
  const face = canvasTex(Math.round(w * PX), Math.round(h * PX), draw);
  const front = plane(w, h, face.tex); front.position.z = 0.0006;
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.005, 0.07, 4, 16).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32 }));
  handle.position.y = -h / 2 - 0.02;
  body.add(glass, front, handle);
  // botão ✕ no canto de cima: fecha o painel (volta pelo Menu)
  const xs = 0.024;
  const xb = new THREE.Mesh(new THREE.CircleGeometry(xs / 2, 32), new THREE.MeshBasicMaterial({ map: closeTexture(), transparent: true, depthWrite: false }));
  xb.position.set(w / 2 - 0.004, h / 2 + 0.006, 0.004); xb.renderOrder = 4;
  xb.userData.button = () => root.userData.fechar?.();
  if (closable) body.add(xb);
  const ud = { id, body, face, front, glass, pick: closable ? [front, glass, handle, xb] : [front, glass, handle], hoverT: 0, k: 0, phase: Math.random() * 6 };
  ud.hover = (on) => { ud.hoverT = on ? 1 : 0; };
  ud.baseTick = (t, dt) => {
    ud.k += (ud.hoverT - ud.k) * Math.min(1, dt * 10);
    body.scale.setScalar(1 + 0.03 * ud.k);
    body.position.z = 0.012 * ud.k; // vem um pouco para a frente quando você aponta
    body.position.y = 0.003 * Math.sin(t * 0.9 + ud.phase);
    glass.material.emissiveIntensity = 0.18 * ud.k;
    handle.material.opacity = 0.32 + 0.6 * ud.k;
    handle.material.color.set(ud.k > 0.5 ? C.a2 : 0xffffff);
  };
  ud.tick = ud.baseTick;
  root.userData = ud;
  return root;
}

// ---------- 1. Jogada recomendada ----------
function playWidget() {
  const W = 0.34, H = 0.15;
  const root = widget('jogada', W, H, (g, w, h) => {
    title(g, w, 'Jogada recomendada', null, false);
    g.font = `700 40px ${F}`;
    chip(g, 86 + g.measureText('Jogada recomendada').width + 18, 74, 'exemplo', 24, { fill: 'rgba(139,92,246,0.22)', color: '#c4b5fd', weight: 600 });
    txt(g, 'Pegue o 8♠', 46, 186, 84, C.ink, 800);
    txt(g, 'do lixo', 46, 268, 52, C.sub, 600);
    let x = 46;
    for (const c of ['7♠', '8♠', '9♠']) x += chip(g, x, 352, c, 32, c === '8♠' ? { fill: (x0, cw) => aurora(g, x0, 0, x0 + cw, 0) } : {}) + 10;
    txt(g, 'fecha a sequência', x + 8, 352, 30, C.sub, 500);
  });
  const ud = root.userData;
  const card = card3D('8', 's', 0.075);
  const halo = glow(C.a2, 0.2, 0.45);
  card.position.set(W / 2 + 0.005, 0.0, 0.035); halo.position.set(W / 2 + 0.005, 0.0, 0.015); // a carta sai para fora do painel
  ud.body.add(halo, card);
  ud.tick = (t, dt) => {
    ud.baseTick(t, dt);
    card.position.y = 0.008 * Math.sin(t * 1.4);
    card.rotation.set(0.08 * Math.sin(t * 1.1), -0.35 + 0.25 * Math.sin(t * 0.7), 0.12);
    halo.material.opacity = 0.35 + 0.15 * Math.sin(t * 1.4);
  };
  return root;
}

// ---------- 2. Histórico: as cartas que saíram, em leque ----------
const HIST = [['K', 'c'], ['4', 'h'], ['9', 'd'], ['2', 's'], ['J', 'h'], ['6', 'c'], ['Q', 's'], ['3', 'd'], ['10', 'h'], ['A', 'c'], ['5', 's'], ['7', 'd']];
function historyWidget() {
  const W = 0.36, H = 0.17;
  let list = HIST.map(([r, s]) => ({ r, s })), example = true;
  const root = widget('historico', W, H, () => {});
  const ud = root.userData;
  const fan = new THREE.Group(); ud.body.add(fan);
  const last = glow(C.a2, 0.09, 0.4); ud.body.add(last);
  const render = () => {
    ud.face.redraw((g, w) => {
      title(g, w, 'Já saíram', null, example);
      txt(g, `${list.length}`, w - (example ? 230 : 120), 74, 40, C.ink, 800, 'right');
      txt(g, '/104', w - (example ? 228 : 118), 76, 28, C.faint, 600);
      if (!list.length) txt(g, 'Nenhuma carta no lixo ainda', 46, 230, 32, C.sub, 500);
    });
    fan.clear();
    const shown = list.slice(-14), n = shown.length, step = Math.min(0.026, 0.3 / Math.max(1, n));
    shown.forEach((c, i) => {
      const m = card3D(c.r, c.s, 0.05);
      const u = i - (n - 1) / 2;
      m.position.set(u * step, -0.022 - u * u * 0.0006, 0.004 + i * 0.0009);
      m.rotation.z = -u * 0.045;
      if (i === n - 1) { m.position.y += 0.012; m.position.z += 0.004; } // a última que saiu fica destacada
      fan.add(m);
    });
    last.visible = n > 0;
    last.position.set(((n - 1) / 2) * step, -0.01, 0.003);
  };
  render();
  ud.setCards = (cards, isExample) => { list = cards; example = isExample; render(); };
  return root;
}

// ---------- 3. Possíveis cartas de um amigo ----------
const GUESS = [['J', 'd', 62], ['A', 'd', 48], ['5', 'h', 35], ['5', 'c', 30], ['10', 's', 22]];
function friendWidget() {
  const W = 0.36, H = 0.2;
  const root = widget('amigo', W, H, (g, w, h) => {
    g.fillStyle = aurora(g, 40, 40, 110, 110); g.beginPath(); g.arc(76, 78, 34, 0, Math.PI * 2); g.fill();
    txt(g, 'J2', 76, 80, 30, C.ink, 800, 'center');
    txt(g, 'Jogador 2', 128, 62, 40, C.ink, 700);
    txt(g, 'cartas prováveis na mão', 128, 102, 26, C.sub, 500);
    sample(g, w, 74);
  });
  const ud = root.userData;
  GUESS.forEach(([r, s, p], i) => {
    const u = i - 2;
    const c = card3D(r, s, 0.05, 0.55 + p / 220);
    c.position.set(u * 0.062, -0.018 - u * u * 0.002, 0.005);
    c.rotation.z = -u * 0.08;
    const lab = canvasTex(260, 100, (g, w, h) => chip(g, w / 2, h / 2, `${p}%`, 46, p >= 50 ? { fill: (x0, cw) => aurora(g, x0, 0, x0 + cw, 0), align: 'center' } : { fill: 'rgba(255,255,255,0.16)', align: 'center' }));
    const l = plane(0.052, 0.02, lab.tex);
    l.position.set(u * 0.062, -0.077 - u * u * 0.002, 0.008); l.renderOrder = 3;
    ud.body.add(c, l);
  });
  return root;
}

// ---------- 4. Chance na próxima compra ----------
const ODDS = [['J', 'd', 'Fecha Q♦ K♦', 2, 4.1], ['A', 'd', 'Fecha Q♦ K♦', 1, 2.0], ['10', 's', 'For na trinca de 10', 2, 4.1]];
function oddsWidget() {
  const W = 0.34, H = 0.17;
  return widget('chances', W, H, (g, w, h) => {
    title(g, w, 'Próxima compra', null, true);
    ODDS.forEach(([r, s, why, left, p], i) => {
      const y = 170 + i * 96;
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.roundRect(40, y - 38, w - 80, 76, 24); g.fill();
      txt(g, r + SUITS[s][0], 98, y + 2, 40, uiSuit(s), 800, 'center');
      txt(g, why, 160, y - 12, 32, C.ink, 600);
      txt(g, `restam ${left} no jogo`, 160, y + 22, 24, C.sub, 500);
      ring(g, w - 104, y, 26, p / 10, 7, aurora(g, w - 130, y - 26, w - 78, y + 26));
      txt(g, `${p.toFixed(1)}%`, w - 148, y + 2, 32, C.ink, 700, 'right');
    });
  });
}

// ---------- 5. Luz: medidor circular (dados reais da câmera) ----------
function lightWidget() {
  const D = 0.12;
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const disc = slab(roundedShape(D, D, D / 2 - 0.0001));
  const face = canvasTex(Math.round(D * PX), Math.round(D * PX), () => {});
  const front = plane(D, D, face.tex); front.position.z = 0.0006;
  const tipTex = canvasTex(760, 110, () => {});
  const tip = plane(0.19, 0.0275, tipTex.tex); tip.position.set(0, -D / 2 - 0.026, 0.001);
  const halo = glow(C.ok, 0.22, 0); halo.position.z = -0.01;
  body.add(halo, disc, front, tip);
  const colors = { ok: C.ok, mid: C.mid, bad: C.bad, none: '#94a3b8' };
  let k = 0, target = 0, state = 'none';
  root.userData = {
    id: 'luz', body, pick: [front, disc, tip],
    hover: (on) => { target = on ? 1 : 0; },
    set: (res, error) => {
      state = res?.s || 'none';
      const col = colors[state];
      halo.material.color.set(col);
      face.redraw((g, w, h) => {
        ring(g, w / 2, h / 2, w * 0.36, res ? res.score / 100 : 0.02, 26, col);
        txt(g, res ? `${Math.round(res.score)}` : '–', w / 2, h / 2 - 14, 92, C.ink, 800, 'center');
        txt(g, res ? res.verdict.replace('Luz ', '') : 'luz', w / 2, h / 2 + 52, 24, C.sub, 600, 'center');
      });
      tipTex.redraw((g, w, h) => chip(g, w / 2, h / 2, res ? res.tips[0] : (error || 'Ligando a câmera…'), 36, { fill: 'rgba(27,29,39,0.85)', align: 'center', weight: 600 }));
    },
    tick: (t, dt) => {
      k += (target - k) * Math.min(1, dt * 10);
      body.scale.setScalar(1 + 0.05 * k);
      body.position.set(0, 0.003 * Math.sin(t * 1.1), 0.012 * k);
      disc.material.emissiveIntensity = 0.18 * k;
      halo.material.opacity = (state === 'none' ? 0 : 0.28) + 0.1 * Math.sin(t * 2) + 0.15 * k;
    },
  };
  root.userData.set(null, null);
  return root;
}

// ---------- 6. Lixo: as cartas descartadas sobem da mesa e ficam flutuando ----------
const DISCARDS = [['3', 'c'], ['K', 'h'], ['8', 'd'], ['2', 'c'], ['J', 's'], ['6', 'h'], ['9', 'c'], ['4', 'd'], ['Q', 'c'], ['7', 'h']];
function discardWidget() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const base = canvasTex(512, 512, (g) => {
    const r = g.createRadialGradient(256, 256, 120, 256, 256, 250);
    r.addColorStop(0, 'rgba(34,211,238,0)'); r.addColorStop(0.8, 'rgba(34,211,238,0.18)'); r.addColorStop(1, 'rgba(139,92,246,0)');
    g.fillStyle = r; g.beginPath(); g.arc(256, 256, 250, 0, Math.PI * 2); g.fill();
    g.lineWidth = 7; g.strokeStyle = aurora(g, 0, 0, 512, 512); g.setLineDash([4, 18]); g.lineCap = 'round';
    g.beginPath(); g.arc(256, 256, 214, 0, Math.PI * 2); g.stroke();
  });
  const disk = plane(0.2, 0.2, base.tex, { side: THREE.DoubleSide });
  disk.rotation.x = -Math.PI / 2;
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.0016, 8, 128).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: C.a2, transparent: true, opacity: 0.9 }));
  const lt = canvasTex(420, 110, (g, w, h) => { chip(g, w / 2, h / 2, 'Lixo · exemplo', 38, { fill: 'rgba(27,29,39,0.88)', align: 'center' }); });
  const label = plane(0.1, 0.026, lt.tex); label.position.set(0, 0.02, 0.105); label.rotation.x = -0.45;
  body.add(disk, ring1, label);
  let k = 0, target = 0, next = 0, n = 0;
  const flying = [];
  root.userData = {
    id: 'lixo', body, pick: [disk, label],
    hover: (on) => { target = on ? 1 : 0; },
    tick: (t, dt) => {
      k += (target - k) * Math.min(1, dt * 10);
      ring1.scale.setScalar(1 + 0.06 * k + 0.012 * Math.sin(t * 2));
      disk.rotation.z = t * 0.2;
      if (t > next) {
        next = t + 2.4;
        const [r, s] = DISCARDS[n++ % DISCARDS.length];
        const c = card3D(r, s, 0.05, 1), gl = glow(C.a2, 0.1, 0);
        body.add(c, gl); flying.push({ c, gl, born: t });
        if (flying.length > 6) { const o = flying.shift(); body.remove(o.c, o.gl); }
      }
      flying.forEach((f, i) => {
        const slot = flying.length - 1 - i, a = Math.min(1, (t - f.born) / 1.8), e = 1 - (1 - a) ** 3;
        f.c.position.set(0.01 * Math.sin(t * 0.7 + i), e * (0.1 + slot * 0.03), -slot * 0.01 * e);
        f.c.rotation.set(-Math.PI / 2 * (1 - e), Math.sin(t * 0.8 + i) * 0.15 * e, 0);
        f.c.material[4].opacity = f.c.material[5].opacity = 1 - slot * 0.12;
        f.gl.position.copy(f.c.position); f.gl.position.z -= 0.004; f.gl.material.opacity = (1 - a) * 0.8;
      });
    },
  };
  return root;
}

// ---------- 7. Menu: dois botões redondos de vidro ----------
function menuWidget(actions) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const pick = [];
  const D = 0.052;
  const btns = [['⟲', 'Arrumar', -0.036, true, actions.reset], ['✕', 'Sair', 0.036, false, actions.exit]].map(([icon, label, x, primary, onClick]) => {
    const g0 = new THREE.Group(); g0.position.x = x;
    const disc = slab(roundedShape(D, D, D / 2 - 0.0001), 0.008);
    if (primary) { disc.material.color.set(0x2a2150); }
    const ft = canvasTex(300, 300, (g, w, h) => {
      if (primary) { g.fillStyle = aurora(g, 0, 0, w, h); g.globalAlpha = 0.9; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
      txt(g, icon, w / 2, h / 2 + 4, 120, C.ink, 700, 'center');
    });
    const face = plane(D, D, ft.tex); face.position.z = 0.0006;
    const lt = canvasTex(260, 80, (g, w, h) => txt(g, label, w / 2, h / 2, 40, C.sub, 600, 'center'));
    const lab = plane(0.045, 0.014, lt.tex); lab.position.y = -D / 2 - 0.012;
    face.userData.button = onClick; disc.userData.button = onClick;
    g0.add(disc, face, lab); body.add(g0);
    pick.push(face, disc);
    return { g0, disc, face };
  });
  // alça para mover o menu
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.05, 4, 16).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32 }));
  handle.position.y = -D / 2 - 0.034; body.add(handle); pick.push(handle);
  let k = 0, target = 0;
  root.userData = {
    id: 'menu', body, pick,
    hover: (on) => { target = on ? 1 : 0; },
    tick: (t, dt) => {
      k += (target - k) * Math.min(1, dt * 10);
      handle.material.opacity = 0.32 + 0.6 * k; handle.material.color.set(k > 0.5 ? C.a2 : 0xffffff);
      btns.forEach((b, i) => { b.g0.position.y = 0.003 * Math.sin(t * 1.2 + i); });
    },
  };
  return root;
}


// ---------- 8. Chance do For (painel clicável) ----------
// Analisa os seus jogos prontos: qual carta faz o for de cada um, quantas cópias ainda podem vir,
// onde está a cópia que já saiu (lixo ou jogo baixado de alguém) e a % de vir um for do monte.
const pct = (x) => `${(x * 100).toFixed(1).replace('.', ',')}%`;
const isRed = (c) => c.s === 'h' || c.s === 'd';
function forWidget(estado = EXEMPLO) {
  let example = true;
  const W = 0.4, H = 0.26, CW = Math.round(W * PX), CH = Math.round(H * PX);
  let view = 'resumo', draws = 1, regions = [], fonte = null;
  const area = (x, y, w, h, fn) => regions.push({ x, y, w, h, fn });
  const root = widget('for', W, H, () => {});
  const ud = root.userData;

  const drawResumo = (g, w, h, a) => {
    title(g, w, 'Chance do For', null, false);
    g.font = `700 40px ${F}`;
    if (example) chip(g, 86 + g.measureText('Chance do For').width + 18, 74, 'exemplo', 24, { fill: 'rgba(139,92,246,0.22)', color: '#c4b5fd', weight: 600 });
    // número grande
    g.font = `800 132px ${F}`; g.fillStyle = aurora(g, 46, 150, 420, 260); g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(pct(a.chance), 42, 200);
    txt(g, draws === 1 ? 'de vir um for na próxima compra do monte' : `de vir um for nas próximas ${draws} compras do monte`, 48, 282, 28, C.sub, 500);
    // escolha do horizonte: 1, 3 ou 5 compras (clicável)
    let x = w - 46;
    for (const d of [5, 3, 1]) {
      const on = d === draws;
      const cw = chip(g, x, 200, d === 1 ? '1 compra' : `${d}`, 30, { align: 'right', fill: on ? (x0, cw2) => aurora(g, x0, 0, x0 + cw2, 0) : 'rgba(255,255,255,0.10)' });
      area(x - cw, 200 - 30, cw, 60, () => { draws = d; });
      x -= cw + 12;
    }
    // uma linha por jogo pronto
    if (!a.jogos.length) txt(g, a.aviso || 'Você ainda não tem jogo pronto na mão', 48, 380, 32, C.sub, 500);
    a.jogos.forEach((j, i) => {
      const y = 360 + i * 104;
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.beginPath(); g.roundRect(40, y - 44, w - 80, 88, 26); g.fill();
      let cx = 60;
      for (const c of j.jogo) cx += chip(g, cx, y, cardLabel(c), 28, { color: isRed(c) ? '#ff8aa0' : C.ink, fill: 'rgba(255,255,255,0.08)' }) + 6;
      txt(g, '→', cx + 6, y, 32, C.faint, 600); cx += 46;
      for (const o of j.outs) {
        const gone = o.restam === 0, partial = o.saiu.length > 0 && !gone;
        const t = `${cardLabel(o.carta)} ×${o.restam}`;
        const cw = chip(g, cx, y, t, 30, gone ? { fill: 'rgba(251,113,133,0.16)', color: C.bad } : partial ? { fill: 'rgba(251,191,36,0.16)', color: C.mid } : { fill: (x0, cw2) => aurora(g, x0, 0, x0 + cw2, 0) });
        if (o.saiu.length) { g.strokeStyle = gone ? C.bad : C.mid; g.lineWidth = 4; g.beginPath(); g.moveTo(cx + 14, y + 28); g.lineTo(cx + cw - 14, y + 28); g.stroke(); }
        cx += cw + 10;
      }
      txt(g, pct(j.chance), w - 64, y + 2, 38, C.ink, 800, 'right');
    });
    const fy = h - 62;
    const cw = chip(g, w / 2, fy, 'Toque para ver onde saíram as cartas', 28, { align: 'center', fill: 'rgba(34,211,238,0.14)', color: '#a5f3fc', weight: 600 });
    area(w / 2 - cw / 2, fy - 30, cw, 60, () => { view = 'detalhes'; });
  };

  const drawDetalhes = (g, w, h, a) => {
    title(g, w, 'For: carta por carta', null, example);
    let y = 160;
    for (const j of a.jogos) {
      txt(g, `${j.tipo === 'trinca' ? 'Trinca' : 'Sequência'} ${j.jogo.map(cardLabel).join(' ')}`, 46, y, 30, C.sub, 600);
      y += 52;
      for (const o of j.outs) {
        const c = o.carta, gone = o.restam === 0;
        txt(g, cardLabel(c), 70, y, 44, isRed(c) ? '#ff8aa0' : C.ink, 800);
        txt(g, `restam ${o.restam} de 2`, 190, y - 4, 32, gone ? C.bad : o.saiu.length ? C.mid : C.ok, 700);
        const onde = o.saiu.length ? `já saiu: ${o.saiu.map((s) => (/^(no|na|com) /.test(s) ? s : s === 'lixo' ? 'no lixo' : s === 'sua mão' ? 'na sua mão' : `no ${s}`)).join(', ')}` : 'nenhuma saiu ainda';
        txt(g, onde, 440, y - 4, 28, C.sub, 500);
        y += 58;
      }
      y += 14;
    }
    txt(g, `${+a.good.toFixed(1)} cartas de for entre ${a.pool} que podem vir do monte`, 46, h - 130, 26, C.faint, 500);
    const fy = h - 62;
    const cw = chip(g, w / 2, fy, '← Voltar', 30, { align: 'center', fill: 'rgba(34,211,238,0.14)', color: '#a5f3fc' });
    area(w / 2 - cw / 2, fy - 30, cw, 60, () => { view = 'resumo'; });
  };

  const render = () => {
    regions = [];
    const a = fonte ? fonte(draws) : analyzeFor(estado, draws);
    ud.face.redraw((g, w, h) => (view === 'resumo' ? drawResumo : drawDetalhes)(g, w, h, a));
  };
  render();

  // Clique: botões do painel; tocar em qualquer outro lugar da face alterna resumo/detalhes.
  let pulse = 0;
  ud.front.userData.click = (u, v) => {
    const x = u * CW, y = v * CH;
    const r = regions.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    if (r) r.fn(); else view = view === 'resumo' ? 'detalhes' : 'resumo';
    pulse = 1; render();
    return true;
  };
  ud.setEstado = (e, isExample) => { estado = e; example = isExample; render(); };
  ud.setFonte = (f) => { fonte = f; example = false; render(); }; // f(compras) → análise do núcleo, já no formato do painel
  ud.tick = (t, dt) => { ud.baseTick(t, dt); pulse = Math.max(0, pulse - dt * 5); ud.body.scale.multiplyScalar(1 - 0.025 * pulse); };
  return root;
}

// ---------- 9. Leitura da câmera (painel clicável) ----------
// Escolha o que o óculos está lendo: a sua mão ou o lixo. Mostra o que ele vê agora e o que já salvou.
const fromModelKey = (k) => ({ r: k.slice(0, -1), s: k.slice(-1) });
function readerWidget(actions = {}) {
  const W = 0.38, H = 0.25, CW = Math.round(W * PX), CH = Math.round(H * PX);
  let regions = [], toast = '', toastAt = 0, dirty = true;
  const area = (x, y, w, h, fn) => regions.push({ x, y, w, h, fn });
  const root = widget('leitura', W, H, () => {});
  const ud = root.userData;
  const MODES = [['auto', 'Lendo (automático)'], ['pausa', 'Pausar']];
  const statusChip = () => {
    if (!cam.video) return ['sem câmera', C.bad];
    if (rec.status === 'pronto') return [`lendo · ${rec.ms || '…'} ms`, C.ok];
    if (rec.status === 'carregando') return ['carregando o leitor…', C.mid];
    if (rec.status === 'erro') return ['erro no leitor', C.bad];
    return ['desligado', C.faint];
  };
  const draw = (g, w, h) => {
    regions = [];
    title(g, w, 'Leitura da câmera', null, false);
    const [st, col] = statusChip();
    chip(g, w - 46, 74, st, 26, { align: 'right', fill: 'rgba(255,255,255,0.08)', color: col, weight: 600 });
    txt(g, toast && performance.now() - toastAt < 4000 ? toast : (!cam.video ? (cam.error ? `Câmera: ${cam.error}`.slice(0, 60) : 'Saia e toque em "Ligar câmera e leitor"') : rec.status === 'erro' ? rec.error.slice(0, 60) : rec.status === 'carregando' ? 'Baixando o leitor, espere um pouco…' : 'Olhe para as cartas por um instante para salvar'), 46, 126, 26, toast ? '#a5f3fc' : C.sub, 500);
    // modo (botões)
    let x = 46;
    for (const [m, lab] of MODES) {
      const on = rec.mode === m;
      const cw = chip(g, x, 196, lab, 32, { fill: on ? (x0, c2) => aurora(g, x0, 0, x0 + c2, 0) : 'rgba(255,255,255,0.10)' });
      area(x, 196 - 32, cw, 64, () => setMode(m));
      x += cw + 12;
    }
    // o que vê agora
    txt(g, 'Vendo agora', 46, 278, 26, C.faint, 600);
    const uniq = new Map();
    for (const d of rec.now) if (!uniq.has(d.name) || uniq.get(d.name) < d.score) uniq.set(d.name, d.score);
    x = 220;
    if (!uniq.size) txt(g, rec.status === 'pronto' ? 'nenhuma carta' : '–', x, 278, 28, C.sub, 500);
    for (const [n, sc] of [...uniq].slice(0, 7)) {
      const c = fromModel(n), stable = rec.stable.includes(c.r + c.s);
      x += chip(g, x, 278, `${cardLabel(c)} ${Math.round(sc * 100)}%`, 26, { fill: stable ? 'rgba(52,211,153,0.18)' : 'rgba(255,255,255,0.08)', color: stable ? C.ok : C.ink, weight: 600 }) + 8;
    }
    // mão salva
    const juntando = !rec.hand.length && rec.mode !== 'pausa' && rec.vistasMao?.length;
    const lista = juntando ? rec.vistasMao.map(fromModelKey) : rec.hand;
    txt(g, juntando ? `Juntando (${lista.length})` : `Sua mão (${rec.hand.length})`, 46, 352, 26, juntando ? '#a5f3fc' : C.faint, 600);
    x = 260;
    for (const c of lista.slice(0, 11)) x += chip(g, x, 352, cardLabel(c), 26, { color: c.s === 'h' || c.s === 'd' ? '#ff8aa0' : C.ink, weight: 700 }) + 6;
    txt(g, `Lixo: ${rec.lixo.length} cartas`, 46, 420, 26, C.faint, 600);
    // ações
    const fy = h - 62;
    let bw = chip(g, 46, fy, '↶ Desfazer', 28, { fill: 'rgba(255,255,255,0.10)' });
    area(46, fy - 30, bw, 60, actions.desfazer || undo);
    const nx = 46 + bw + 12;
    bw = chip(g, nx, fy, 'Partida…', 28, { fill: 'rgba(255,255,255,0.10)' });
    area(nx, fy - 30, bw, 60, actions.partida || newGame);
    const ex = nx + bw + 12;
    bw = chip(g, ex, fy, 'Esquecer mão vista', 28, { fill: 'rgba(255,255,255,0.10)' });
    area(ex, fy - 30, bw, 60, esquecerMao);
  };
  const render = () => { ud.face.redraw(draw); dirty = false; };
  render();
  onRec((ev) => {
    if (ev.type === 'change' && ev.what === 'lixo') { toast = `Salvo no lixo: ${cardLabel(ev.card)}`; toastAt = performance.now(); }
    if (ev.type === 'change' && ev.what === 'mao' && ev.cartas?.length) { toast = `Mão vista: ${ev.cartas.length} cartas`; toastAt = performance.now(); }
    if (ev.type === 'aviso') { toast = ev.texto; toastAt = performance.now(); }
    dirty = true;
  });
  let pulse = 0, acc = 0;
  ud.front.userData.click = (u, v) => {
    const x = u * CW, y = v * CH;
    const r = regions.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    if (!r) return false; // fora dos botões: deixa agarrar o painel
    r.fn(); pulse = 1; render();
    return true;
  };
  ud.tick = (t, dt) => {
    ud.baseTick(t, dt);
    pulse = Math.max(0, pulse - dt * 5); ud.body.scale.multiplyScalar(1 - 0.025 * pulse);
    const temCam = !!cam.video; if (temCam !== ud.temCam) { ud.temCam = temCam; dirty = true; }
    acc += dt; if (dirty && acc > 0.2) { acc = 0; render(); } // redesenha no máximo 5 vezes por segundo
  };
  return root;
}

// Posição inicial de cada um, relativa à sua cabeça: [direita, cima, frente] em metros.
export const SLOTS_ANTIGOS = {
  jogada: [0, 0.14, 0.85], luz: [0.4, 0.15, 0.8], historico: [-0.46, 0.1, 0.8], chances: [-0.46, -0.13, 0.8],
  amigo: [0.86, 0.02, 0.8], for: [0, -0.1, 0.8], leitura: [0.46, -0.13, 0.8], menu: [-0.32, -0.36, 0.6], lixo: [0.3, -0.55, 0.5],
};

export function buildWidgets(actions) {
  // Painéis de exemplo antigos (jogada, amigo, próxima compra) foram trocados pelos painéis com dados reais (paineis.js).
  return [readerWidget(actions), forWidget(), lightWidget(), historyWidget(), discardWidget()];
}

export { chip, txt, title, aurora, canvasTex, plane, slab, roundedShape, F, PX, isRed, pct };
