// Texturas pintadas na hora com canvas: nada para baixar, e cada peça sai um pouco diferente.
import { THREE, ANISO, rand } from './core.js';

// ---------------------------------------------------------------- texturas pintadas na hora (sem baixar nada)
export function canvasTex(w, h, draw, { srgb = true, rep = [1, 1] } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function speckle(g, w, h, n, a, cols) {
  for (let i = 0; i < n; i++) { g.fillStyle = cols[Math.floor(Math.random() * cols.length)]; g.globalAlpha = Math.random() * a; const s = Math.random() * 2 + 0.5; g.fillRect(Math.random() * w, Math.random() * h, s, s); }
  g.globalAlpha = 1;
}
export const metalTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#c9c9c4'; g.fillRect(0, 0, w, h); speckle(g, w, h, 9000, 0.25, ['#777', '#fff', '#a59a8a']);
  for (let i = 0; i < 40; i++) { // escorridos de ferrugem
    const x = Math.random() * w, y = Math.random() * h, l = 20 + Math.random() * 90;
    const gr = g.createLinearGradient(x, y, x, y + l); gr.addColorStop(0, 'rgba(120,60,25,0.55)'); gr.addColorStop(1, 'rgba(120,60,25,0)');
    g.fillStyle = gr; g.fillRect(x, y, 1 + Math.random() * 3, l);
  }
  for (let i = 0; i < 25; i++) { g.fillStyle = `rgba(90,45,20,${0.2 + Math.random() * 0.4})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, Math.random() * 6, 0, 7); g.fill(); }
});
export const grateTex = () => canvasTex(128, 128, (g, w, h) => { // grade de piso: dá para ver o chão lá embaixo
  g.clearRect(0, 0, w, h); g.fillStyle = '#8d8d88';
  for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 4, h);
  for (let y = 0; y < h; y += 42) g.fillRect(0, y, w, 3);
  speckle(g, w, h, 600, 0.5, ['#5a4636', '#bbb']);
}, { rep: [6, 6] });
export const wireTex = () => canvasTex(128, 128, (g, w, h) => { // tela de arame (paredes da cabine)
  g.clearRect(0, 0, w, h); g.strokeStyle = '#9a9a94'; g.lineWidth = 1.6;
  for (let i = -w; i < w * 2; i += 21) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
}, { rep: [2.6, 3] });
export const treadTex = () => canvasTex(256, 256, (g, w, h) => { // chapa xadrez do piso da cabine
  g.fillStyle = '#7b7b77'; g.fillRect(0, 0, w, h); speckle(g, w, h, 5000, 0.3, ['#555', '#ccc', '#6b5544']);
  g.fillStyle = '#9e9e98';
  for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < w; x += 16) { g.save(); g.translate(x + 4, y + 4); g.rotate(((x + y) / 16) % 2 ? 0.8 : -0.8); g.fillRect(-5, -1.2, 10, 2.4); g.restore(); }
}, { rep: [3, 3] });
export const woodTex = () => canvasTex(1024, 64, (g, w, h) => { // tábua velha: veios, nós, rachaduras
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
export const concreteTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#8c8a84'; g.fillRect(0, 0, w, h); speckle(g, w, h, 14000, 0.3, ['#5e5c58', '#b5b2aa', '#6d6a60']);
  g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 128); g.lineTo(256, 128); g.moveTo(128, 0); g.lineTo(128, 256); g.stroke();
}, { rep: [3, 3] });
export const corrugTex = () => canvasTex(256, 256, (g, w, h) => {
  for (let x = 0; x < w; x++) { const k = 0.5 + 0.5 * Math.sin(x * 0.6); g.fillStyle = `rgb(${120 + k * 60},${124 + k * 58},${120 + k * 50})`; g.fillRect(x, 0, 1, h); }
  speckle(g, w, h, 4000, 0.3, ['#6b4a2e', '#ddd']);
}, { rep: [2, 1] });
export function signTex(lines, { bg = '#f2c230', fg = '#1a1a1a', w = 512, h = 256, stripe = true } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (stripe) { g.fillStyle = fg; for (let x = -h; x < w; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 24, 0); g.lineTo(x + 24 - 20, 20); g.lineTo(x - 20, 20); g.fill(); g.beginPath(); g.moveTo(x, h - 20); g.lineTo(x + 24, h - 20); g.lineTo(x + 4, h); g.lineTo(x - 20, h); g.fill(); } }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length; lines.forEach((l, i) => { g.font = `bold ${i === 0 ? 0.24 * h : 0.13 * h}px sans-serif`; g.fillText(l, w / 2, h * (0.5 + (i - (n - 1) / 2) * (n > 2 ? 0.22 : 0.3))); });
    speckle(g, w, h, 1500, 0.2, ['#000', '#7a5a2a']);
  });
}


/** Tábuas de deck/píer/ponte: madeira gasta, tábuas lado a lado com frestas. */
export const deckTex = () => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#0c0805'; g.fillRect(0, 0, w, h);
  const n = 8, bw = w / n;
  for (let i = 0; i < n; i++) {
    const t = 0.75 + Math.random() * 0.4; g.fillStyle = `rgb(${110 * t},${82 * t},${56 * t})`; g.fillRect(i * bw + 2, 0, bw - 4, h);
    for (let k = 0; k < 30; k++) { g.strokeStyle = `rgba(40,25,12,${0.1 + Math.random() * 0.25})`; g.lineWidth = 0.5 + Math.random(); const x = i * bw + 4 + Math.random() * (bw - 8); g.beginPath(); g.moveTo(x, 0); for (let y = 0; y < h; y += 32) g.lineTo(x + Math.sin(y * 0.02 + k) * 2, y); g.stroke(); }
    const cut = Math.random() * h; g.fillStyle = '#0c0805'; g.fillRect(i * bw + 2, cut, bw - 4, 2);
    for (const y of [cut + 10, cut - 10, (cut + h / 2) % h]) { g.fillStyle = '#2a2622'; g.beginPath(); g.arc(i * bw + bw * 0.3, y, 2.2, 0, 7); g.arc(i * bw + bw * 0.7, y, 2.2, 0, 7); g.fill(); }
  }
  speckle(g, w, h, 6000, 0.25, ['#1d140b', '#a58a68', '#4a5a3a']);
});
/** Casca/tora para cabana e corrimãos rústicos. */
export const logTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#5b4430'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 300; i++) { g.strokeStyle = `rgba(${30 + Math.random() * 40},${20 + Math.random() * 25},10,${0.2 + Math.random() * 0.4})`; g.lineWidth = 1 + Math.random() * 2; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y < h; y += 16) g.lineTo(x + Math.sin(y * 0.05 + i) * 3, y); g.stroke(); }
  speckle(g, w, h, 4000, 0.3, ['#2b1d10', '#8a7458']);
});
/** Pedra de muro (ruínas, lareira). */
export const stoneTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#2a2824'; g.fillRect(0, 0, w, h);
  let y = 0; while (y < h) { const rh = 18 + Math.random() * 22; let x = -Math.random() * 30; while (x < w) { const rw = 26 + Math.random() * 40, t = 0.6 + Math.random() * 0.5; g.fillStyle = `rgb(${120 * t},${116 * t},${106 * t})`; g.beginPath(); g.roundRect(x + 2, y + 2, rw - 4, rh - 4, 5); g.fill(); x += rw; } y += rh; }
  speckle(g, w, h, 9000, 0.3, ['#3c3a34', '#cfc8b8', '#4f5a3c']);
});
