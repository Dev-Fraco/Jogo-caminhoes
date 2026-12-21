// Objetos 3D que flutuam na sua visão. Cada um é um "widget" que você agarra, move, gira e muda de tamanho.
// Tema "noite dourada": vidro escuro, brilho dourado, cartas de papel creme.
// Os dados do jogo ainda são de EXEMPLO (etiqueta "exemplo"): o reconhecimento das cartas vem nas próximas etapas.
import * as THREE from './lib/three.module.min.js';

export const C = {
  gold: '#f5c76b', gold2: '#e39a2d', ink: '#f7f3ea', muted: '#9aa3b5', dim: '#5d6578',
  ok: '#45e3a6', mid: '#ffc857', bad: '#ff5e6e', red: '#d7263d', black: '#1b1f2a',
};
const F = '"Sora", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const PX = 2800; // pixels de textura por metro: texto nítido no óculos
const SUITS = { s: ['♠', C.black], h: ['♥', C.red], d: ['♦', C.red], c: ['♣', C.black] };
const suitColorUI = (s) => (s === 'h' || s === 'd' ? '#ff6b7d' : C.ink);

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

function goldGrad(g, x0, y0, x1, y1) {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  gr.addColorStop(0, '#ffe3a3'); gr.addColorStop(0.5, C.gold); gr.addColorStop(1, C.gold2);
  return gr;
}

// Vidro escuro com borda dourada que some para baixo e um reflexo fino no topo.
function glass(g, w, h, r = 56) {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, 'rgba(30,34,50,0.90)'); bg.addColorStop(1, 'rgba(11,13,22,0.92)');
  g.fillStyle = bg; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, r); g.fill();
  const bd = g.createLinearGradient(0, 0, w * 0.4, h);
  bd.addColorStop(0, 'rgba(255,214,140,0.85)'); bd.addColorStop(0.45, 'rgba(255,214,140,0.18)'); bd.addColorStop(1, 'rgba(255,255,255,0.06)');
  g.strokeStyle = bd; g.lineWidth = 5; g.stroke();
  const hl = g.createLinearGradient(0, 0, w, 0);
  hl.addColorStop(0, 'rgba(255,255,255,0)'); hl.addColorStop(0.5, 'rgba(255,255,255,0.22)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
  g.strokeStyle = hl; g.lineWidth = 3; g.beginPath(); g.moveTo(r, 10); g.lineTo(w - r, 10); g.stroke();
}

// Cabeçalho: medalhão dourado com ícone + título + (opcional) etiqueta "exemplo".
function header(g, w, icon, title, sub, sample = true) {
  const cx = 78, cy = 82;
  g.fillStyle = goldGrad(g, cx - 34, cy - 34, cx + 34, cy + 34);
  g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.fill();
  txt(g, icon, cx, cy + 2, 38, '#2a1d08', 800, 'center');
  const tw = txt(g, title, 132, cy - (sub ? 14 : 0), 46, C.ink, 700);
  if (sub) txt(g, sub, 132, cy + 30, 30, C.muted, 500);
  if (sample) pill(g, w - 40, cy, 'exemplo', 26, 'right', 'rgba(245,199,107,0.14)', C.gold, 'rgba(245,199,107,0.45)');
  return tw;
}

function pill(g, x, y, s, size, align, fill, color, stroke) {
  g.font = `600 ${size}px ${F}`;
  const w = g.measureText(s).width + size * 1.3, h = size * 1.7;
  const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  g.fillStyle = fill; g.beginPath(); g.roundRect(x0, y - h / 2, w, h, h / 2); g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
  txt(g, s, x0 + w / 2, y + 1, size, color, 600, 'center');
  return w;
}

function bar(g, x, y, w, h, frac, color) {
  g.fillStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.roundRect(x, y - h / 2, w, h, h / 2); g.fill();
  const f = Math.max(h / w, Math.min(1, frac));
  g.fillStyle = color || goldGrad(g, x, 0, x + w, 0); g.beginPath(); g.roundRect(x, y - h / 2, w * f, h, h / 2); g.fill();
}

// Brilho redondo (usado em halos, no ponteiro e no lixo).
let glowTex = null;
export function glowTexture() {
  glowTex ??= canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  }).tex;
  return glowTex;
}
function glowSprite(color, size, opacity = 0.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size);
  return s;
}

// ---------- cartas ----------
const faceCache = new Map();
function cardFace(rank, suit) {
  const k = rank + suit;
  if (faceCache.has(k)) return faceCache.get(k);
  const [sym, col] = SUITS[suit];
  const { tex } = canvasTex(320, 448, (g, w, h) => {
    const p = g.createLinearGradient(0, 0, w, h);
    p.addColorStop(0, '#fffdf8'); p.addColorStop(1, '#efe8d8');
    g.fillStyle = p; g.beginPath(); g.roundRect(0, 0, w, h, 30); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 3; g.stroke();
    const corner = () => {
      txt(g, rank, 38, 52, rank.length > 1 ? 58 : 66, col, 800, 'center');
      txt(g, sym, 38, 108, 48, col, 400, 'center');
    };
    corner();
    g.save(); g.translate(w, h); g.rotate(Math.PI); corner(); g.restore();
    if ('JQK'.includes(rank)) { // figuras: moldura dourada com a letra grande
      g.strokeStyle = goldGrad(g, 70, 70, w - 70, h - 70); g.lineWidth = 6;
      g.beginPath(); g.roundRect(74, 70, w - 148, h - 140, 18); g.stroke();
      g.fillStyle = 'rgba(245,199,107,0.12)'; g.fill();
      txt(g, rank, w / 2, h / 2 - 28, 130, col, 800, 'center');
      txt(g, sym, w / 2, h / 2 + 82, 74, col, 400, 'center');
    } else {
      txt(g, sym, w / 2, h / 2 + 8, rank === 'A' ? 210 : 160, col, 400, 'center');
    }
  });
  faceCache.set(k, tex);
  return tex;
}

let backTex = null;
function cardBack() {
  backTex ??= canvasTex(320, 448, (g, w, h) => {
    g.fillStyle = '#fffdf8'; g.beginPath(); g.roundRect(0, 0, w, h, 30); g.fill();
    const b = g.createLinearGradient(0, 0, w, h); b.addColorStop(0, '#1d2340'); b.addColorStop(1, '#0d1020');
    g.fillStyle = b; g.beginPath(); g.roundRect(18, 18, w - 36, h - 36, 18); g.fill();
    g.save(); g.beginPath(); g.roundRect(18, 18, w - 36, h - 36, 18); g.clip();
    g.strokeStyle = 'rgba(245,199,107,0.35)'; g.lineWidth = 2;
    for (let i = -h; i < w + h; i += 28) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); }
    g.restore();
    g.fillStyle = goldGrad(g, w / 2 - 50, h / 2 - 50, w / 2 + 50, h / 2 + 50);
    g.beginPath(); g.arc(w / 2, h / 2, 50, 0, Math.PI * 2); g.fill();
    txt(g, 'B·F', w / 2, h / 2 + 2, 40, '#2a1d08', 800, 'center');
  }).tex;
  return backTex;
}

const edge = new THREE.MeshBasicMaterial({ color: 0xe9e2d0 });
export function card3D(rank, suit, size = 0.063, opts = {}) {
  const tr = opts.opacity != null;
  const front = new THREE.MeshBasicMaterial({ map: cardFace(rank, suit), transparent: tr, opacity: opts.opacity ?? 1 });
  const back = new THREE.MeshBasicMaterial({ map: cardBack(), transparent: tr, opacity: opts.opacity ?? 1 });
  return new THREE.Mesh(new THREE.BoxGeometry(size, size * 1.4, 0.0016), [edge, edge, edge, edge, front, back]);
}

// ---------- base: halo + vidro + alça; "body" flutua e cresce um pouco quando você aponta ----------
function widget(id, w, h, draw) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const halo = plane(w * 1.35, h * 1.6, glowTexture(), { color: new THREE.Color(C.gold), opacity: 0.0, blending: THREE.AdditiveBlending });
  halo.position.z = -0.004; halo.renderOrder = -2;
  const panel = canvasTex(Math.round(w * PX), Math.round(h * PX), draw);
  const bg = plane(w, h, panel.tex);
  bg.renderOrder = -1;
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.0055, 0.08, 4, 16).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 }));
  handle.position.y = -h / 2 - 0.022;
  body.add(halo, bg, handle);
  const ud = { id, body, panel, pick: [bg, handle], hoverT: 0, hoverK: 0, phase: Math.random() * 6 };
  ud.hover = (on) => { ud.hoverT = on ? 1 : 0; };
  ud.baseTick = (t, dt) => {
    ud.hoverK += (ud.hoverT - ud.hoverK) * Math.min(1, dt * 10);
    const k = ud.hoverK;
    body.scale.setScalar(1 + 0.035 * k);
    body.position.y = 0.004 * Math.sin(t * 0.9 + ud.phase);
    halo.material.opacity = 0.05 + 0.28 * k;
    handle.material.opacity = 0.3 + 0.65 * k;
    handle.material.color.set(k > 0.5 ? C.gold : 0xffffff);
  };
  root.userData = ud;
  return root;
}

// ---------- 1. Jogada recomendada ----------
function playWidget() {
  const W = 0.36, H = 0.15;
  const root = widget('jogada', W, H, (g, w, h) => {
    glass(g, w, h);
    header(g, w, '★', 'Jogada recomendada');
    txt(g, 'Pegue o 8♠ do lixo', 56, 228, 74, C.ink, 800);
    let x = 56;
    txt(g, 'Fecha', x, 318, 36, C.muted, 500); x += 118;
    for (const c of ['7♠', '8♠', '9♠']) x += pill(g, x, 318, c, 34, 'left', c === '8♠' ? goldGrad(g, x, 0, x + 90, 0) : 'rgba(255,255,255,0.1)', c === '8♠' ? '#2a1d08' : C.ink) + 12;
    txt(g, '· faltam 2 jogos', x + 6, 318, 34, C.muted, 500);
  });
  const ud = root.userData;
  const c = card3D('8', 's', 0.07);
  const glow = glowSprite(C.gold, 0.16, 0.5);
  c.position.set(W / 2 + 0.055, 0.005, 0.02); glow.position.set(W / 2 + 0.055, 0.005, 0.005);
  ud.body.add(glow, c);
  ud.tick = (t, dt) => {
    ud.baseTick(t, dt);
    c.position.y = 0.006 + 0.01 * Math.sin(t * 1.5);
    c.rotation.y = 0.4 * Math.sin(t * 0.7); c.rotation.z = 0.05 * Math.sin(t * 1.1);
    glow.material.opacity = 0.35 + 0.15 * Math.sin(t * 1.5);
  };
  return root;
}

// ---------- 2. Histórico ----------
const HIST = [['K', 'c'], ['4', 'h'], ['9', 'd'], ['2', 's'], ['J', 'h'], ['6', 'c'], ['Q', 's'], ['3', 'd'], ['10', 'h'], ['A', 'c'], ['5', 's'], ['7', 'd']];
function historyWidget() {
  const W = 0.38, H = 0.215;
  const root = widget('historico', W, H, (g, w, h) => {
    glass(g, w, h);
    header(g, w, '↺', 'Já saíram', `${HIST.length} de 104 cartas`);
  });
  HIST.forEach(([r, s], i) => {
    const c = card3D(r, s, 0.042);
    c.position.set(-W / 2 + 0.04 + (i % 6) * 0.06, 0.0 - Math.floor(i / 6) * 0.066, 0.004);
    c.rotation.z = ((i * 7) % 5 - 2) * 0.02;
    root.userData.body.add(c);
  });
  root.userData.tick = root.userData.baseTick;
  return root;
}

// ---------- 3. Possíveis cartas de um amigo ----------
const GUESS = [['J', 'd', 62], ['A', 'd', 48], ['5', 'h', 35], ['5', 'c', 30], ['10', 's', 22]];
function friendWidget() {
  const W = 0.38, H = 0.23, step = 0.068, x0 = -W / 2 + 0.054;
  const root = widget('amigo', W, H, (g, w, h) => {
    glass(g, w, h);
    header(g, w, 'J2', 'Jogador 2 deve ter', 'pelo que pegou e descartou');
    GUESS.forEach(([, , p], i) => {
      const x = (x0 + i * step + W / 2) * PX;
      pill(g, x, h - 70, `${p}%`, 32, 'center', p >= 50 ? goldGrad(g, x - 60, 0, x + 60, 0) : 'rgba(255,255,255,0.1)', p >= 50 ? '#2a1d08' : C.ink);
    });
  });
  GUESS.forEach(([r, s, p], i) => {
    const c = card3D(r, s, 0.048, { opacity: 0.5 + p / 130 });
    c.position.set(x0 + i * step, -0.012, 0.006);
    root.userData.body.add(c);
  });
  root.userData.tick = root.userData.baseTick;
  return root;
}

// ---------- 4. Chance na próxima compra ----------
const ODDS = [['J', 'd', 'fecha Q♦ K♦', 2, 4.1], ['A', 'd', 'fecha Q♦ K♦', 1, 2.0], ['10', 's', 'for na trinca de 10', 2, 4.1]];
function oddsWidget() {
  const W = 0.34, H = 0.17;
  const root = widget('chances', W, H, (g, w, h) => {
    glass(g, w, h);
    header(g, w, '%', 'Próxima compra', 'chance de vir do monte');
    ODDS.forEach(([r, s, why, left, p], i) => {
      const y = 196 + i * 84;
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.roundRect(44, y - 34, 110, 68, 18); g.fill();
      txt(g, r + SUITS[s][0], 99, y + 2, 40, suitColorUI(s), 800, 'center');
      txt(g, why, 178, y - 12, 32, C.ink, 600);
      txt(g, `restam ${left}`, 178, y + 22, 26, C.muted, 500);
      bar(g, w - 330, y, 170, 16, p / 10);
      txt(g, `${p.toFixed(1)}%`, w - 44, y + 1, 38, C.ink, 700, 'right');
    });
  });
  root.userData.tick = root.userData.baseTick;
  return root;
}

// ---------- 5. Indicador de luz (dados reais da câmera) ----------
function lightWidget() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const colors = { ok: C.ok, mid: C.mid, bad: C.bad, none: '#7b8496' };
  const orbMat = new THREE.MeshPhysicalMaterial({ color: colors.none, emissive: colors.none, emissiveIntensity: 0.55, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 48, 32), orbMat);
  const glow = glowSprite(colors.none, 0.17, 0.55);
  const ringMat = new THREE.MeshBasicMaterial({ color: C.gold, transparent: true, opacity: 0.8 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.0012, 8, 96), ringMat);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0007, 8, 96), ringMat.clone());
  ring2.material.opacity = 0.35;
  body.add(glow, orb, ring, ring2);
  const label = canvasTex(720, 200, () => {});
  const lab = plane(0.18, 0.05, label.tex);
  lab.position.y = -0.085; lab.renderOrder = 1;
  body.add(lab);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  body.add(hit);
  let state = 'none', hoverT = 0, hoverK = 0;
  root.userData = {
    id: 'luz', body, pick: [hit, lab],
    hover: (on) => { hoverT = on ? 1 : 0; },
    set: (res, error) => {
      state = res?.s || 'none';
      const col = colors[state];
      orbMat.color.set(col); orbMat.emissive.set(col); glow.material.color.set(col);
      label.redraw((g, w, h) => {
        glass(g, w, h, 90);
        g.fillStyle = col; g.beginPath(); g.arc(70, h / 2, 16, 0, Math.PI * 2); g.fill();
        txt(g, res ? res.verdict : (error ? 'Câmera desligada' : 'Ligando câmera…'), 108, h / 2 - 22, 48, C.ink, 700);
        txt(g, res ? res.tips[0] : (error || 'Permita o acesso à câmera'), 108, h / 2 + 30, 32, C.muted, 500);
      });
    },
    tick: (t, dt) => {
      hoverK += (hoverT - hoverK) * Math.min(1, dt * 10);
      body.scale.setScalar(1 + 0.06 * hoverK);
      body.position.y = 0.004 * Math.sin(t * 1.1);
      ring.rotation.set(1.1 + 0.2 * Math.sin(t * 0.6), t * 0.8, 0);
      ring2.rotation.set(-0.9, -t * 0.5, 0.3);
      glow.material.opacity = (state === 'none' ? 0.25 : 0.45) + 0.15 * Math.sin(t * 2.2) + 0.2 * hoverK;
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
  const ringMat = new THREE.MeshBasicMaterial({ color: C.gold, transparent: true, opacity: 0.9 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.0018, 8, 128).rotateX(Math.PI / 2), ringMat);
  const dash = canvasTex(512, 512, (g) => {
    g.strokeStyle = 'rgba(245,199,107,0.7)'; g.lineWidth = 6; g.setLineDash([18, 22]);
    g.beginPath(); g.arc(256, 256, 236, 0, Math.PI * 2); g.stroke();
    const r = g.createRadialGradient(256, 256, 0, 256, 256, 230);
    r.addColorStop(0, 'rgba(245,199,107,0.28)'); r.addColorStop(1, 'rgba(245,199,107,0)');
    g.fillStyle = r; g.beginPath(); g.arc(256, 256, 230, 0, Math.PI * 2); g.fill();
  });
  const disk = plane(0.2, 0.2, dash.tex, { side: THREE.DoubleSide });
  disk.rotation.x = -Math.PI / 2; disk.position.y = 0.001;
  const lab = canvasTex(520, 150, (g, w, h) => { glass(g, w, h, 75); txt(g, 'Lixo', 52, h / 2 + 2, 54, C.ink, 700); pill(g, w - 36, h / 2, 'exemplo', 26, 'right', 'rgba(245,199,107,0.14)', C.gold, 'rgba(245,199,107,0.45)'); });
  const label = plane(0.12, 0.035, lab.tex);
  label.position.set(0, 0.03, 0.11); label.rotation.x = -0.5;
  body.add(disk, ring, label);
  let hoverT = 0, hoverK = 0;
  const flying = [];
  let next = 0, k = 0;
  root.userData = {
    id: 'lixo', body, pick: [disk, label],
    hover: (on) => { hoverT = on ? 1 : 0; },
    tick: (t, dt) => {
      hoverK += (hoverT - hoverK) * Math.min(1, dt * 10);
      ring.scale.setScalar(1 + 0.06 * hoverK + 0.015 * Math.sin(t * 2));
      disk.rotation.z = t * 0.25;
      if (t > next) { // nova carta descartada: nasce deitada na mesa e sobe
        next = t + 2.4;
        const [r, s] = DISCARDS[k++ % DISCARDS.length];
        const c = card3D(r, s, 0.05, { opacity: 1 });
        const g = glowSprite(C.gold, 0.1, 0);
        body.add(c, g);
        flying.push({ c, g, born: t });
        if (flying.length > 6) { const old = flying.shift(); body.remove(old.c, old.g); }
      }
      flying.forEach((f, i) => {
        const slot = flying.length - 1 - i; // 0 = a mais nova
        const a = Math.min(1, (t - f.born) / 1.8), e = 1 - (1 - a) ** 3;
        f.c.position.set(0.012 * Math.sin(t * 0.7 + i), e * (0.1 + slot * 0.03), -slot * 0.01 * e);
        f.c.rotation.set(-Math.PI / 2 * (1 - e), Math.sin(t * 0.8 + i) * 0.15 * e, 0);
        const op = 1 - slot * 0.12;
        f.c.material[4].opacity = f.c.material[5].opacity = op;
        f.g.position.copy(f.c.position); f.g.position.z -= 0.004;
        f.g.material.opacity = (1 - a) * 0.8; // rastro dourado só na subida
      });
    },
  };
  return root;
}

// ---------- 7. Menu ----------
function menuWidget(actions) {
  const W = 0.23, H = 0.075;
  const root = widget('menu', W, H, (g, w, h) => glass(g, w, h, h / 2 - 6));
  const ud = root.userData;
  const btn = (icon, label, x, primary, onClick) => {
    const bw = 0.1, bh = 0.046;
    const t = canvasTex(Math.round(bw * PX), Math.round(bh * PX), (g, w, h) => {
      g.fillStyle = primary ? goldGrad(g, 0, 0, w, h) : 'rgba(255,255,255,0.1)';
      g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, (h - 6) / 2); g.fill();
      const col = primary ? '#2a1d08' : C.ink;
      txt(g, icon, 56, h / 2 + 2, 40, col, 700, 'center');
      txt(g, label, 92, h / 2 + 2, 38, col, 700);
    });
    const m = plane(bw, bh, t.tex);
    m.position.set(x, 0, 0.002);
    m.userData.button = onClick;
    ud.body.add(m);
    ud.pick.push(m);
  };
  btn('⟲', 'Arrumar', -0.055, true, actions.reset);
  btn('✕', 'Sair', 0.055, false, actions.exit);
  ud.tick = ud.baseTick;
  return root;
}

// Posição inicial de cada um, relativa à sua cabeça: [direita, cima, frente] em metros.
export const SLOTS = {
  jogada: [0, 0.14, 0.85], luz: [0.4, 0.15, 0.8], historico: [-0.47, 0.08, 0.8], chances: [-0.47, -0.17, 0.8],
  amigo: [0.47, -0.12, 0.85], menu: [-0.12, -0.34, 0.55], lixo: [0.14, -0.55, 0.5],
};

export function buildWidgets(actions) {
  return [playWidget(), lightWidget(), historyWidget(), friendWidget(), oddsWidget(), discardWidget(), menuWidget(actions)];
}
