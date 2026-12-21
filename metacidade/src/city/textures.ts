import * as THREE from 'three';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}
function tex(c: HTMLCanvasElement, repeat = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function noise(g: CanvasRenderingContext2D, w: number, h: number, base: [number, number, number], amp: number, n: number) {
  g.fillStyle = `rgb(${base.join(',')})`;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - 0.5) * amp;
    g.fillStyle = `rgba(${base.map((b) => Math.max(0, Math.min(255, b + v))).join(',')},0.9)`;
    const s = 1 + Math.random() * 2;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

export function asphaltTexture(repeat: number) {
  const { c, g } = canvas(256, 256);
  noise(g, 256, 256, [58, 60, 64], 40, 9000);
  return tex(c, repeat);
}
export function sidewalkTexture() {
  const { c, g } = canvas(256, 256);
  noise(g, 256, 256, [178, 174, 168], 25, 3000);
  g.strokeStyle = 'rgba(90,85,80,0.55)';
  g.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }
  return tex(c, 1);
}
export function grassTexture(repeat: number) {
  const { c, g } = canvas(256, 256);
  noise(g, 256, 256, [92, 140, 70], 45, 12000);
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(${120 + Math.random() * 40},${105 + Math.random() * 30},70,0.5)`;
    g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 4, 0, Math.PI * 2); g.fill();
  }
  return tex(c, repeat);
}

export function forSaleSign() {
  const { c, g } = canvas(256, 160);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#e53935'; g.fillRect(0, 0, 256, 56);
  g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.fillText('À VENDA', 128, 43);
  g.fillStyle = '#222'; g.font = 'bold 22px sans-serif'; g.fillText('MetaCidade', 128, 94);
  g.font = '18px sans-serif'; g.fillText('Aponte e clique', 128, 130);
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function billboardTexture(title: string, sub: string) {
  const { c, g } = canvas(1024, 384);
  const grd = g.createLinearGradient(0, 0, 1024, 384);
  grd.addColorStop(0, '#0d47a1'); grd.addColorStop(1, '#6a1b9a');
  g.fillStyle = grd; g.fillRect(0, 0, 1024, 384);
  g.fillStyle = '#ffeb3b'; g.font = 'bold 92px sans-serif'; g.textAlign = 'center'; g.fillText(title, 512, 150);
  g.fillStyle = '#fff'; g.font = '44px sans-serif'; g.fillText(sub, 512, 250);
  g.font = '30px sans-serif'; g.fillText('Aponte para o chão do lote e clique', 512, 330);
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
