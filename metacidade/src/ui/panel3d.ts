import * as THREE from 'three';

export interface PanelButton { label: string; onClick: () => void; color?: string; disabled?: boolean }
export interface PanelContent {
  title: string;
  subtitle?: string;
  lines?: string[];
  buttons?: PanelButton[];
  /** Área de desenho livre (ex.: mapa) entre o texto e os botões. */
  custom?: { height: number; draw: (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void; onClick?: (u: number, v: number, w: number, h: number) => void };
  columns?: number;
}

interface Rect { x: number; y: number; w: number; h: number }

/**
 * Painel dentro do mundo 3D (funciona igual no VR e no PC): um canvas virando textura num plano.
 * Os cliques chegam pelo raio do controle (VR) ou pela mira no centro da tela (PC).
 */
export class Panel3D {
  mesh: THREE.Mesh;
  private canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private content: PanelContent | null = null;
  private hits: { r: Rect; b: PanelButton }[] = [];
  private customRect: Rect | null = null;
  private hover = -1;

  constructor(private widthM = 1.1, private px = 1024, private py = 800) {
    this.canvas.width = px; this.canvas.height = py;
    this.g = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthM, (widthM * py) / px), mat);
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
  }

  get visible() { return this.mesh.visible; }

  show(c: PanelContent) { this.content = c; this.hover = -1; this.mesh.visible = true; this.draw(); }
  hide() { this.mesh.visible = false; this.content = null; }

  /** Coloca o painel na frente de quem olha, virado para a pessoa. */
  placeInFront(camera: THREE.Camera, dist = 1.15) {
    const pos = new THREE.Vector3(), dir = new THREE.Vector3();
    camera.getWorldPosition(pos); camera.getWorldDirection(dir);
    dir.y = 0; dir.normalize();
    this.mesh.position.copy(pos).addScaledVector(dir, dist);
    this.mesh.position.y = pos.y - 0.05;
    this.mesh.lookAt(pos.x, this.mesh.position.y, pos.z);
  }

  /** Testa o raio; devolve a distância se acertou o painel. */
  intersect(ray: THREE.Raycaster): { dist: number; uv: THREE.Vector2 } | null {
    if (!this.mesh.visible) return null;
    const hit = ray.intersectObject(this.mesh, false)[0];
    return hit?.uv ? { dist: hit.distance, uv: hit.uv } : null;
  }

  setHover(uv: THREE.Vector2 | null) {
    const i = uv ? this.hits.findIndex((h) => this.inside(h.r, uv)) : -1;
    if (i !== this.hover) { this.hover = i; this.draw(); }
  }

  click(uv: THREE.Vector2): boolean {
    const h = this.hits.find((x) => this.inside(x.r, uv));
    if (h && !h.b.disabled) { h.b.onClick(); return true; }
    const c = this.customRect;
    if (c && this.content?.custom?.onClick && this.inside(c, uv)) {
      const x = uv.x * this.px, y = (1 - uv.y) * this.py;
      this.content.custom.onClick((x - c.x) / c.w, (y - c.y) / c.h, c.w, c.h);
      return true;
    }
    return false;
  }

  redraw() { if (this.content) this.draw(); }

  private inside(r: Rect, uv: THREE.Vector2) {
    const x = uv.x * this.px, y = (1 - uv.y) * this.py;
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  private draw() {
    const g = this.g, W = this.px, H = this.py, c = this.content;
    if (!c) return;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(16,22,34,0.94)';
    roundRect(g, 0, 0, W, H, 36); g.fill();
    g.strokeStyle = '#4fc3f7'; g.lineWidth = 6; roundRect(g, 3, 3, W - 6, H - 6, 34); g.stroke();
    let y = 78;
    g.fillStyle = '#fff'; g.font = 'bold 54px sans-serif'; g.textAlign = 'left';
    g.fillText(fit(g, c.title, W - 80), 40, y);
    if (c.subtitle) { y += 52; g.fillStyle = '#80d8ff'; g.font = '36px sans-serif'; g.fillText(fit(g, c.subtitle, W - 80), 40, y); }
    y += 24;
    g.font = '34px sans-serif'; g.fillStyle = '#e0e0e0';
    for (const line of c.lines ?? []) { y += 46; g.fillText(fit(g, line, W - 80), 40, y); }

    const btns = c.buttons ?? [];
    const cols = c.columns ?? (btns.length > 3 ? 2 : btns.length || 1);
    const rows = Math.ceil(btns.length / cols);
    const bh = 92, gap = 18, bw = (W - 80 - gap * (cols - 1)) / cols;
    const top = H - 36 - rows * bh - (rows - 1) * gap;
    this.customRect = null;
    if (c.custom) {
      const r = { x: 40, y: y + 24, w: W - 80, h: Math.min(c.custom.height, top - y - 48) };
      this.customRect = r;
      g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
      c.custom.draw(g, r.x, r.y, r.w, r.h);
      g.restore();
    }
    this.hits = btns.map((b, i) => {
      const r = { x: 40 + (i % cols) * (bw + gap), y: top + Math.floor(i / cols) * (bh + gap), w: bw, h: bh };
      g.fillStyle = b.disabled ? '#37474f' : i === this.hover ? '#ffffff' : (b.color ?? '#1e88e5');
      roundRect(g, r.x, r.y, r.w, r.h, 20); g.fill();
      g.fillStyle = b.disabled ? '#90a4ae' : i === this.hover ? '#0d47a1' : '#fff';
      g.font = 'bold 36px sans-serif'; g.textAlign = 'center';
      g.fillText(fit(g, b.label, r.w - 24), r.x + r.w / 2, r.y + r.h / 2 + 13);
      g.textAlign = 'left';
      return { r, b };
    });
    this.tex.needsUpdate = true;
  }
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function fit(g: CanvasRenderingContext2D, s: string, max: number) {
  if (g.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
