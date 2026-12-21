import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY } from '../config';
import type { CityLayout } from './layout';
import { pbrMaterial, type Assets } from '../assets';
import { neonTexture } from '../market/builder';
import { AD_PANELS, ADS, slotShowing } from '../market/ads';
import { fmtCents, type Ad } from '../market/types';
import type { Pillar } from './buildCity';

/**
 * Shopping MetaCidade: prédio futurista no Lote Central, cheio de LED e neon,
 * com 10 painéis de publicidade (10 anúncios cada, girando).
 */

const Y0 = CITY.CURB + 0.012;
/** Meia largura / meia profundidade / raio dos cantos do prédio. */
const HW = 42, HD = 30, R = 14;
const FLOOR = 6, LEVELS = 3, H = FLOOR * LEVELS;
const DOOR_H = 5;
/** Átrio central (vão livre até a cúpula). */
const AW = 22, AD = 13, AR = 8;

type P2 = { x: number; z: number };

/** Contorno de um retângulo de cantos arredondados, no sentido em que a normal (-dz, dx) aponta para fora. */
function loop(hw: number, hd: number, r: number, step: number, arcSeg: number): P2[] {
  const pts: P2[] = [];
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
    for (let i = 0; i < n; i++) pts.push({ x: x0 + ((x1 - x0) * i) / n, z: z0 + ((z1 - z0) * i) / n });
  };
  const arc = (cx: number, cz: number, a0: number, a1: number) => {
    for (let i = 0; i < arcSeg; i++) { const a = a0 + ((a1 - a0) * i) / arcSeg; pts.push({ x: cx + r * Math.cos(a), z: cz + r * Math.sin(a) }); }
  };
  const ix = hw - r, iz = hd - r, P = Math.PI;
  line(-ix, hd, ix, hd); arc(ix, iz, P / 2, 0);
  line(hw, iz, hw, -iz); arc(ix, -iz, 0, -P / 2);
  line(ix, -hd, -ix, -hd); arc(-ix, -iz, -P / 2, -P);
  line(-hw, -iz, -hw, iz); arc(-ix, iz, P, P / 2);
  return pts;
}

/** Normal para fora em cada ponto (média dos dois trechos vizinhos). */
function normals(pts: P2[]): P2[] {
  const segN = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz); return { x: -dz / l, z: dx / l }; });
  return pts.map((_, i) => { const a = segN[(i - 1 + pts.length) % pts.length], b = segN[i]; const x = a.x + b.x, z = a.z + b.z, l = Math.hypot(x, z); return { x: x / l, z: z / l }; });
}

/** Faixa vertical seguindo o contorno. `span` pode encurtar ou pular um trecho (portas). */
function ribbon(pts: P2[], off: number, y0: number, y1: number, uPerM = 1 / 4, span?: (mid: P2) => [number, number] | null): THREE.BufferGeometry {
  const ns = normals(pts), pos: number[] = [], nor: number[] = [], uv: number[] = [];
  let u = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    const a = { x: pts[i].x + ns[i].x * off, z: pts[i].z + ns[i].z * off }, b = { x: pts[j].x + ns[j].x * off, z: pts[j].z + ns[j].z * off };
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const s = span ? span({ x: (pts[i].x + pts[j].x) / 2, z: (pts[i].z + pts[j].z) / 2 }) : [y0, y1] as [number, number];
    if (s) {
      const [lo, hi] = s, n = { x: -(b.z - a.z) / len, z: (b.x - a.x) / len };
      const v0 = (lo - y0) / (y1 - y0), v1 = (hi - y0) / (y1 - y0);
      const quad = [[a.x, lo, a.z, u, v0], [b.x, lo, b.z, u + len * uPerM, v0], [b.x, hi, b.z, u + len * uPerM, v1], [a.x, hi, a.z, u, v1]];
      for (const k of [0, 1, 2, 0, 2, 3]) { const q = quad[k]; pos.push(q[0], q[1], q[2]); nor.push(n.x, 0, n.z); uv.push(q[3], q[4]); }
    }
    u += len * uPerM;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Faixa deitada no chão em volta do contorno (de `off0` a `off1` para fora). */
function flatRing(pts: P2[], off0: number, off1: number, y: number): THREE.BufferGeometry {
  const ns = normals(pts), pos: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    const p = (k: number, o: number) => [pts[k].x + ns[k].x * o, y, pts[k].z + ns[k].z * o];
    const a = p(i, off0), b = p(j, off0), c = p(j, off1), d = p(i, off1);
    pos.push(...a, ...c, ...b, ...a, ...d, ...c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function roundedShape(hw: number, hd: number, r: number, path: THREE.Path | THREE.Shape = new THREE.Shape()) {
  path.moveTo(-hw + r, -hd);
  path.lineTo(hw - r, -hd); path.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
  path.lineTo(hw, hd - r); path.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
  path.lineTo(-hw + r, hd); path.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(-hw, -hd + r); path.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}

/** Laje com furo, deitada no plano XZ, de y a y + t. */
function slabGeo(outer: THREE.Shape, hole: THREE.Path | null, y: number, t: number, uvScale: number) {
  if (hole) outer.holes = [hole];
  const g = new THREE.ExtrudeGeometry(outer, { depth: t, bevelEnabled: false, curveSegments: 10 });
  g.rotateX(-Math.PI / 2).translate(0, y, 0);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale, uv.getY(i) * uvScale);
  return g;
}

/** Textura de LED em degradê que "corre" (animada pelo deslocamento). */
function ledStripTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 4;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 512, 0);
  ['#00e5ff', '#2979ff', '#d500f9', '#ff1744', '#d500f9', '#2979ff', '#00e5ff'].forEach((col, i, a) => gr.addColorStop(i / (a.length - 1), col));
  g.fillStyle = gr; g.fillRect(0, 0, 512, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/* ------------------------------ arte dos anúncios ------------------------------ */

export interface AdView {
  ad: Ad | null;
  slot: number;
  panelName: string;
  /** Rótulo do terreno anunciado (ex.: Q12-T3). */
  lotLabel?: string;
  logo?: CanvasImageSource | null;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
function fitText(g: CanvasRenderingContext2D, s: string, max: number) {
  if (g.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
function wrap(g: CanvasRenderingContext2D, s: string, max: number, lines: number) {
  const out: string[] = [];
  let cur = '';
  for (const w of s.split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = fitText(g, out[lines - 1] + '…', max); }
  return out;
}

/** Desenha um anúncio (ou o "Anuncie aqui" do espaço livre) em 1024 x 576, escalado para (x, y, w, h). */
export function drawAd(g: CanvasRenderingContext2D, v: AdView, x = 0, y = 0, w = 1024, h = 576) {
  g.save();
  g.translate(x, y); g.scale(w / 1024, h / 576);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const W = 1024, Hh = 576, ad = v.ad;
  if (!ad) {
    g.fillStyle = '#070b16'; g.fillRect(0, 0, W, Hh);
    g.strokeStyle = 'rgba(0,229,255,0.18)'; g.lineWidth = 2;
    for (let i = -Hh; i < W; i += 48) { g.beginPath(); g.moveTo(i, Hh); g.lineTo(i + Hh, 0); g.stroke(); }
    g.textAlign = 'center';
    g.shadowColor = '#00e5ff'; g.shadowBlur = 30; g.fillStyle = '#7ff6ff';
    g.font = 'bold 110px sans-serif'; g.fillText('ANUNCIE AQUI', W / 2, 235);
    g.shadowBlur = 0; g.fillStyle = '#ffffff'; g.font = '40px sans-serif';
    g.fillText(`Espaço ${v.slot + 1} de ${ADS.SLOTS} · ${v.panelName}`, W / 2, 315);
    g.fillStyle = '#ff80ff'; g.font = 'bold 40px sans-serif';
    g.fillText(ADS.PRICE_CENTS > 0 ? `${fmtCents(ADS.PRICE_CENTS)} por ${ADS.DAYS} dias` : 'Grátis', W / 2, 380);
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, 470, W, 106);
    g.fillStyle = '#cfd8dc'; g.font = '34px sans-serif';
    g.fillText('Exclusivo para donos de terreno · clique no painel', W / 2, 535);
  } else {
    const base = new THREE.Color(ad.color), dark = base.clone().multiplyScalar(0.35);
    const gr = g.createLinearGradient(0, 0, W, Hh);
    gr.addColorStop(0, hex(base.getHex())); gr.addColorStop(1, hex(dark.getHex()));
    g.fillStyle = gr; g.fillRect(0, 0, W, Hh);
    g.globalAlpha = 0.12; g.fillStyle = '#fff';
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(W - 60 - i * 30, 40 + i * 10, 260 - i * 30, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = 1;
    // Logo num cartão branco (ou a inicial da loja).
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(50, 80, 330, 330, 36); g.fill();
    if (v.logo) {
      const lw = (v.logo as { width: number }).width || 1, lh = (v.logo as { height: number }).height || 1;
      const s = Math.min(290 / lw, 290 / lh);
      g.drawImage(v.logo, 215 - (lw * s) / 2, 245 - (lh * s) / 2, lw * s, lh * s);
    } else {
      g.fillStyle = hex(ad.color); g.font = 'bold 210px sans-serif'; g.textAlign = 'center';
      g.fillText(ad.title.trim().charAt(0).toUpperCase(), 215, 320); g.textAlign = 'left';
    }
    g.fillStyle = '#ffffff'; g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 12;
    g.font = 'bold 86px sans-serif';
    wrap(g, ad.title, 580, 2).forEach((l, i, arr) => g.fillText(l, 420, (arr.length > 1 ? 175 : 215) + i * 92));
    g.shadowBlur = 0; g.font = '40px sans-serif'; g.fillStyle = 'rgba(255,255,255,0.92)';
    wrap(g, ad.slogan, 580, 2).forEach((l, i) => g.fillText(l, 420, 330 + i * 50));
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 470, W, 106);
    g.fillStyle = '#ffffff'; g.font = 'bold 34px sans-serif';
    g.fillText(fitText(g, `Visite a loja no terreno ${v.lotLabel ?? ''} · clique para ir até lá`, 820), 40, 535);
  }
  // Pontinhos: qual dos 10 anúncios está na tela.
  for (let i = 0; i < ADS.SLOTS; i++) {
    g.fillStyle = i === v.slot ? '#ffffff' : 'rgba(255,255,255,0.35)';
    g.beginPath(); g.arc(W - 30 - (ADS.SLOTS - 1 - i) * 16, 30, i === v.slot ? 6 : 4, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/* ------------------------------ o prédio ------------------------------ */

interface Screen { panel: number; meshes: THREE.Mesh[]; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string }
export interface ShopEmitter { pos: THREE.Vector3; color: number; power: number }

export class Shopping {
  group = new THREE.Group();
  pillars: Pillar[] = [];
  emitters: ShopEmitter[] = [];
  /** Telas clicáveis (userData.panel = índice do painel). */
  screenMeshes: THREE.Mesh[] = [];
  private screens: Screen[] = [];
  private ads: Ad[] = [];
  private logos = new Map<string, CanvasImageSource | null>();
  private ledTex = ledStripTexture();
  private fins: THREE.InstancedMesh;
  private finAngles: number[] = [];
  private ribMat: THREE.MeshBasicMaterial;
  private col = new THREE.Color();

  constructor(private layout: CityLayout, assets: Assets,
    private logoFor: (ad: Ad) => Promise<CanvasImageSource | null> = async () => null,
    private lotLabel: (lotId: string) => string = (id) => layout.lotById.get(id)?.label ?? id) {
    const m = layout.mega;
    const root = this.group;
    root.position.set(m.cx, 0, m.cz);

    const outer = loop(HW, HD, R, 4, 6);
    const isDoor = (p: P2) => (Math.abs(p.x) < 8 && Math.abs(p.z) > HD - 1) || (Math.abs(p.z) < 4 && Math.abs(p.x) > HW - 1);

    // Piso interno de porcelanato e lajes de concreto claro.
    const floorMat = pbrMaterial(assets.tex.floor, 1, { color: 0xf4f4f6, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const inner = new THREE.Mesh(new THREE.ShapeGeometry(roundedShape(HW, HD, R) as THREE.Shape, 10).rotateX(-Math.PI / 2), floorMat);
    { const uv = inner.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3); }
    inner.position.y = Y0 + 0.003;
    inner.receiveShadow = true;
    root.add(inner);

    // Emissivo leve: o forro fica claro mesmo sem sol direto.
    const slabMat = pbrMaterial(assets.tex.slab, 1, { color: 0xf4f5f7, roughness: 0.6, metalness: 0, emissive: 0x3a3c40 });
    const slabs: THREE.BufferGeometry[] = [];
    for (let k = 1; k <= LEVELS; k++) {
      const y = Y0 + k * FLOOR - 0.5;
      const hole = k < LEVELS ? roundedShape(AW, AD, AR, new THREE.Path()) as THREE.Path : new THREE.Path().absellipse(0, 0, AW, AD, 0, Math.PI * 2, false, 0);
      slabs.push(slabGeo(roundedShape(HW + 0.6, HD + 0.6, R + 0.6) as THREE.Shape, hole, y, 0.5, 1 / 4));
    }
    const slabMesh = new THREE.Mesh(mergeGeometries(slabs)!, slabMat);
    slabMesh.castShadow = slabMesh.receiveShadow = true;
    root.add(slabMesh);

    // Pele de vidro com reflexo do céu (portas no térreo).
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x5d7f99, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.38, envMapIntensity: 1.8, side: THREE.DoubleSide, depthWrite: false });
    const glass = new THREE.Mesh(ribbon(outer, 0, Y0, Y0 + H, 1 / 4, (p) => (isDoor(p) ? [Y0 + DOOR_H, Y0 + H] : [Y0, Y0 + H])), glassMat);
    glass.renderOrder = 2;
    root.add(glass);
    // Batentes escuros sobre as portas.
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1d2229, metalness: 0.8, roughness: 0.35 });
    root.add(new THREE.Mesh(ribbon(outer, 0.05, Y0 + DOOR_H - 0.3, Y0 + DOOR_H, 1, (p) => (isDoor(p) ? [Y0 + DOOR_H - 0.3, Y0 + DOOR_H] : null)), frameMat));

    // Brises de alumínio com uma linha de LED cada (as cores "correm" em volta do prédio).
    const ns = normals(outer);
    const alu = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.9, roughness: 0.3 });
    const finGeo = new THREE.BoxGeometry(0.18, 1, 0.7).translate(0, 0.5, 0.35);
    const finMesh = new THREE.InstancedMesh(finGeo, alu, outer.length);
    this.fins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 1, 0.08).translate(0, 0.5, 0.72), new THREE.MeshBasicMaterial({ toneMapped: false }), outer.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    outer.forEach((p, i) => {
      const door = isDoor(p) && isDoor(outer[(i + 1) % outer.length]) && isDoor(outer[(i - 1 + outer.length) % outer.length]);
      const y0 = door ? Y0 + DOOR_H : Y0;
      Q.setFromAxisAngle(UP, Math.atan2(ns[i].x, ns[i].z));
      M.compose(P.set(p.x, y0, p.z), Q, S.set(1, Y0 + H + 1.2 - y0, 1));
      finMesh.setMatrixAt(i, M);
      this.fins.setMatrixAt(i, M);
      this.finAngles.push(Math.atan2(p.z / HD, p.x / HW));
      this.fins.setColorAt(i, this.col.set(0x00e5ff));
      if (!door) this.pillars.push({ x: m.cx + p.x + ns[i].x * 0.4, z: m.cz + p.z + ns[i].z * 0.4, r: 0.45 });
    });
    finMesh.castShadow = true;
    root.add(finMesh, this.fins);

    // Paredes (colisão): círculos a cada 1 m ao longo do vidro, menos nas portas.
    for (const p of loop(HW, HD, R, 1, 22)) if (!isDoor(p)) this.pillars.push({ x: m.cx + p.x, z: m.cz + p.z, r: 0.5 });

    // Faixas de LED na borda de cada laje (por fora e no átrio) e no topo da platibanda.
    const ledMat = new THREE.MeshBasicMaterial({ map: this.ledTex, toneMapped: false, side: THREE.DoubleSide });
    const atrium = loop(AW, AD, AR, 4, 4);
    const bands: THREE.BufferGeometry[] = [];
    for (let k = 1; k <= LEVELS; k++) {
      const y = Y0 + k * FLOOR;
      bands.push(ribbon(outer, 0.62, y - 0.38, y - 0.12, 1 / 30));
      if (k < LEVELS) bands.push(ribbon(atrium, -0.02, y - 0.38, y - 0.12, 1 / 20));
    }
    bands.push(ribbon(outer, 0.64, Y0 + H + 1.15, Y0 + H + 1.35, 1 / 30));
    root.add(new THREE.Mesh(mergeGeometries(bands)!, ledMat));
    // Platibanda escura e guarda-corpo de vidro no átrio.
    root.add(new THREE.Mesh(ribbon(outer, 0.6, Y0 + H, Y0 + H + 1.15, 1 / 4), frameMat));
    const railMat = new THREE.MeshPhysicalMaterial({ color: 0xbfe9ff, roughness: 0.05, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false });
    root.add(new THREE.Mesh(mergeGeometries([1, 2].map((k) => ribbon(atrium, 0.1, Y0 + k * FLOOR, Y0 + k * FLOOR + 1.1)))!, railMat));

    // Pilares brancos em volta do átrio.
    const colGeo = new THREE.CylinderGeometry(0.45, 0.45, H, 20).translate(0, Y0 + H / 2, 0);
    const colPts = loop(AW + 2.5, AD + 2.5, AR + 2.5, 8, 2);
    const cols = new THREE.InstancedMesh(colGeo, new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.4 }), colPts.length);
    colPts.forEach((p, i) => { cols.setMatrixAt(i, M.makeTranslation(p.x, 0, p.z)); this.pillars.push({ x: m.cx + p.x, z: m.cz + p.z, r: 0.5 }); });
    cols.castShadow = true;
    root.add(cols);

    // Luzes de teto (pontos de LED embaixo das lajes).
    const dots: THREE.Matrix4[] = [];
    const inShape = (x: number, z: number, hw: number, hd: number, r: number) => {
      const dx = Math.max(Math.abs(x) - (hw - r), 0), dz = Math.max(Math.abs(z) - (hd - r), 0);
      return Math.hypot(dx, dz) <= r;
    };
    for (let k = 1; k <= LEVELS; k++) for (let x = -HW + 2; x <= HW - 2; x += 4) for (let z = -HD + 2; z <= HD - 2; z += 4) {
      if (inShape(x, z, HW - 1.5, HD - 1.5, R - 1.5) && !inShape(x, z, AW + 1, AD + 1, AR + 1)) dots.push(new THREE.Matrix4().makeTranslation(x, Y0 + k * FLOOR - 0.52, z));
    }
    const dotMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.28, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff6e8, toneMapped: false }), dots.length);
    dots.forEach((d, i) => dotMesh.setMatrixAt(i, d));
    root.add(dotMesh);

    // Cúpula de vidro sobre o átrio com nervuras de LED.
    const domeH = 9;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x9fd8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, envMapIntensity: 2, side: THREE.DoubleSide, depthWrite: false }));
    dome.scale.set(AW, domeH, AD);
    dome.position.y = Y0 + H;
    dome.renderOrder = 3;
    root.add(dome);
    const ribs: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 16; k++) {
      const phi = (k / 16) * Math.PI * 2, pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 12; s++) { const th = (s / 12) * (Math.PI / 2); pts.push(new THREE.Vector3(AW * Math.cos(th) * Math.cos(phi), Y0 + H + domeH * Math.sin(th), AD * Math.cos(th) * Math.sin(phi))); }
      ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.1, 5));
    }
    for (const th of [0.02, 0.45, 0.9]) {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s < 48; s++) { const phi = (s / 48) * Math.PI * 2; pts.push(new THREE.Vector3(AW * Math.cos(th) * Math.cos(phi), Y0 + H + domeH * Math.sin(th), AD * Math.cos(th) * Math.sin(phi))); }
      ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, 0.12, 5, true));
    }
    this.ribMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, toneMapped: false });
    root.add(new THREE.Mesh(mergeGeometries(ribs)!, this.ribMat));

    // Marquises nas entradas, com teto de LED.
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xe9ecef, metalness: 0.6, roughness: 0.3 });
    const panelMat = new THREE.MeshBasicMaterial({ color: 0xe8fbff, toneMapped: false });
    const canopy = (cx: number, cz: number, yaw: number, w: number, d: number) => {
      const g = new THREE.Group();
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), canopyMat);
      top.position.set(0, Y0 + DOOR_H + 0.45, d / 2); top.castShadow = true;
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.2, d - 1.2).rotateX(Math.PI / 2), panelMat);
      glow.position.set(0, Y0 + DOOR_H + 0.22, d / 2);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.12, 0.04), new THREE.MeshBasicMaterial({ map: this.ledTex, toneMapped: false }));
      edge.position.set(0, Y0 + DOOR_H + 0.45, d + 0.02);
      g.add(top, glow, edge);
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, DOOR_H + 0.25, 14), alu);
        post.position.set(sx * (w / 2 - 0.6), Y0 + (DOOR_H + 0.25) / 2, d - 0.6); post.castShadow = true;
        g.add(post);
      }
      g.position.set(cx, 0, cz); g.rotation.y = yaw;
      root.add(g);
      g.updateMatrixWorld(true);
      for (const sx of [-1, 1]) {
        const v = new THREE.Vector3(sx * (w / 2 - 0.6), 0, d - 0.6).applyAxisAngle(UP, yaw);
        this.pillars.push({ x: m.cx + cx + v.x, z: m.cz + cz + v.z, r: 0.3 });
      }
      const c = new THREE.Vector3(0, 0, d / 2).applyAxisAngle(UP, yaw);
      this.emitters.push({ pos: new THREE.Vector3(m.cx + cx + c.x, Y0 + DOOR_H - 0.3, m.cz + cz + c.z), color: 0xe8fbff, power: 25 });
    };
    canopy(0, HD + 0.6, 0, 22, 9);
    canopy(0, -HD - 0.6, Math.PI, 22, 9);
    canopy(HW + 0.6, 0, Math.PI / 2, 13, 5);
    canopy(-HW - 0.6, 0, -Math.PI / 2, 13, 5);

    // Letreiros de neon no topo.
    const sign = (text: string, color: number, width: number, x: number, z: number, yaw: number) => {
      const n = neonTexture(text, color);
      const h = width / n.aspect;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshBasicMaterial({ map: n.tex, transparent: true, toneMapped: false, depthWrite: false }));
      mesh.position.set(x, Y0 + H + 1.4 + h / 2 - h * 0.12, z); mesh.rotation.y = yaw;
      root.add(mesh);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.25, 0.25), frameMat);
      bar.position.set(x, Y0 + H + 1.5, z); bar.rotation.y = yaw;
      root.add(bar);
    };
    sign('SHOPPING METACIDADE', 0x00e5ff, 46, 0, HD + 0.4, 0);
    sign('SHOPPING METACIDADE', 0xff40ff, 46, 0, -HD - 0.4, Math.PI);
    sign('METACIDADE', 0xff40ff, 26, HW + 0.4, 0, Math.PI / 2);
    sign('METACIDADE', 0x00e5ff, 26, -HW - 0.4, 0, -Math.PI / 2);

    // Linhas de LED no piso da praça: anel em volta do prédio e caminhos até as calçadas.
    const groundLed = new THREE.MeshBasicMaterial({ color: 0x00e5ff, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const paths: THREE.BufferGeometry[] = [flatRing(outer, 3.2, 3.5, Y0 + 0.004)];
    for (const sz of [1, -1]) for (const sx of [-1, 1]) {
      const z0 = HD + 9.6, z1 = m.d / 2 - 1;
      paths.push(new THREE.PlaneGeometry(0.3, z1 - z0).rotateX(-Math.PI / 2).translate(sx * 8.5, Y0 + 0.004, sz * (z0 + z1) / 2));
    }
    root.add(new THREE.Mesh(mergeGeometries(paths.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; }))!, groundLed));

    // Painéis de publicidade: 4 totens na praça, 2 telões na fachada e o cubo de LED do átrio.
    const dark = new THREE.MeshStandardMaterial({ color: 0x15181d, metalness: 0.7, roughness: 0.35 });
    const edgeMat = new THREE.MeshBasicMaterial({ map: this.ledTex, toneMapped: false });
    const addScreen = (panel: number, w: number, place: (mesh: THREE.Mesh, face: number) => void, faces = 1) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024; canvas.height = 576;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
      const meshes: THREE.Mesh[] = [];
      for (let f = 0; f < faces; f++) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 9) / 16), mat);
        mesh.userData.panel = panel;
        place(mesh, f);
        root.add(mesh);
        meshes.push(mesh);
        this.screenMeshes.push(mesh);
      }
      this.screens.push({ panel, meshes, canvas, tex, key: '' });
    };
    const totem = (panel: number, x: number, z: number, yaw: number) => {
      const w = 12, h = (w * 9) / 16, cy = Y0 + 3.2 + h / 2;
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, h + 0.6, 0.5), dark); box.position.y = cy; box.castShadow = true;
      const rim = new THREE.Mesh(mergeGeometries([
        new THREE.BoxGeometry(w + 0.7, 0.1, 0.56).translate(0, h / 2 + 0.3, 0), new THREE.BoxGeometry(w + 0.7, 0.1, 0.56).translate(0, -h / 2 - 0.3, 0),
        new THREE.BoxGeometry(0.1, h + 0.7, 0.56).translate(w / 2 + 0.3, 0, 0), new THREE.BoxGeometry(0.1, h + 0.7, 0.56).translate(-w / 2 - 0.3, 0, 0),
      ])!, edgeMat);
      rim.position.y = cy;
      g.add(box, rim);
      for (const sx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.4, 0.4), dark); leg.position.set(sx * 3.5, Y0 + 1.7, 0); leg.castShadow = true; g.add(leg); }
      g.position.set(x, 0, z); g.rotation.y = yaw;
      root.add(g);
      for (const sx of [-1, 1]) { const v = new THREE.Vector3(sx * 3.5, 0, 0).applyAxisAngle(UP, yaw); this.pillars.push({ x: m.cx + x + v.x, z: m.cz + z + v.z, r: 0.4 }); }
      addScreen(panel, w, (mesh, f) => {
        const off = new THREE.Vector3(0, 0, f ? -0.26 : 0.26).applyAxisAngle(UP, yaw);
        mesh.position.set(x + off.x, cy, z + off.z); mesh.rotation.y = yaw + (f ? Math.PI : 0);
      }, 2);
      this.emitters.push({ pos: new THREE.Vector3(m.cx + x, cy, m.cz + z), color: 0xb388ff, power: 14 });
    };
    totem(0, -34, 50, 0);
    totem(1, 34, 50, 0);
    totem(2, -34, -50, Math.PI);
    totem(3, 34, -50, Math.PI);
    for (const [panel, sz] of [[4, 1], [5, -1]] as const) {
      const w = 19.2, h = (w * 9) / 16, cy = Y0 + 12.4;
      const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, h + 0.8, 0.3), dark);
      back.position.set(0, cy, sz * (HD + 0.95));
      const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 1, h + 1, 0.2), edgeMat);
      rim.position.set(0, cy, sz * (HD + 0.88));
      root.add(back, rim);
      addScreen(panel, w, (mesh) => { mesh.position.set(0, cy, sz * (HD + 1.12)); mesh.rotation.y = sz > 0 ? 0 : Math.PI; });
    }
    // Cubo de LED pendurado no átrio (cada face é um painel).
    const cw = 12, ch = (cw * 9) / 16, cy = Y0 + 10.5;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.02, ch + 0.4, cw - 0.02), dark);
    cube.position.y = cy;
    const rings = new THREE.Mesh(mergeGeometries([ch / 2 + 0.25, -ch / 2 - 0.25].flatMap((y) => [
      new THREE.BoxGeometry(cw + 0.1, 0.12, 0.12).translate(0, y, cw / 2), new THREE.BoxGeometry(cw + 0.1, 0.12, 0.12).translate(0, y, -cw / 2),
      new THREE.BoxGeometry(0.12, 0.12, cw + 0.1).translate(cw / 2, y, 0), new THREE.BoxGeometry(0.12, 0.12, cw + 0.1).translate(-cw / 2, y, 0),
    ]))!, edgeMat);
    rings.position.y = cy;
    root.add(cube, rings);
    const cables = mergeGeometries([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => new THREE.CylinderGeometry(0.03, 0.03, Y0 + H + 6 - cy, 4).translate(sx * (cw / 2 - 0.5), (Y0 + H + 6 + cy) / 2, sz * (cw / 2 - 0.5))))!;
    root.add(new THREE.Mesh(cables, frameMat));
    [[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]].forEach(([sx, sz, yaw], k) => {
      addScreen(6 + k, cw - 0.4, (mesh) => { mesh.position.set(sx * (cw / 2 + 0.01), cy, sz * (cw / 2 + 0.01)); mesh.rotation.y = yaw; });
    });
    this.emitters.push({ pos: new THREE.Vector3(m.cx, cy - ch / 2 - 1, m.cz), color: 0x80d8ff, power: 30 });

    root.updateMatrixWorld(true);
  }

  /** Lista de anúncios em vigor (chame depois de cada mudança). */
  setAds(ads: Ad[]) {
    this.ads = ads;
    for (const s of this.screens) s.key = '';
  }

  /** Anúncio do painel/espaço (ou null se o espaço está livre). */
  adAt(panel: number, slot: number) {
    const id = AD_PANELS[panel].id;
    return this.ads.find((a) => a.panelId === id && a.slot === slot) ?? null;
  }

  /** Qual espaço o painel está mostrando agora. */
  private t = 0;
  showing(panel: number) { return slotShowing(panel, this.t); }

  view(ad: Ad | null, panel: number, slot: number): AdView {
    let logo: CanvasImageSource | null = null;
    if (ad?.logoAssetId) {
      if (this.logos.has(ad.logoAssetId)) logo = this.logos.get(ad.logoAssetId)!;
      else {
        const key = ad.logoAssetId;
        this.logos.set(key, null);
        this.logoFor(ad).then((img) => { this.logos.set(key, img); for (const s of this.screens) s.key = ''; }).catch(() => undefined);
      }
    }
    return { ad, slot, panelName: AD_PANELS[panel].name, lotLabel: ad ? this.lotLabel(ad.lotId) : undefined, logo };
  }

  update(t: number) {
    this.t = t;
    // LED correndo nas faixas e nos brises.
    this.ledTex.offset.x = (t * 0.04) % 1;
    for (let i = 0; i < this.finAngles.length; i++) {
      this.col.setHSL((((this.finAngles[i] / (Math.PI * 2) + t * 0.08) % 1) + 1) % 1 * 0.35 + 0.5, 1, 0.55);
      this.fins.setColorAt(i, this.col);
    }
    this.fins.instanceColor!.needsUpdate = true;
    this.ribMat.color.setHSL(0.5 + 0.08 * Math.sin(t * 0.7), 1, 0.5 + 0.1 * Math.sin(t * 1.3));
    // Troca de anúncio em cada painel.
    for (const s of this.screens) {
      const slot = slotShowing(s.panel, t);
      const ad = this.adAt(s.panel, slot);
      const key = `${slot}|${ad?.id ?? '-'}|${ad ? `${ad.title}|${ad.slogan}|${ad.color}|${ad.logoAssetId ?? ''}|${this.logos.get(ad.logoAssetId ?? '') ? 1 : 0}` : ''}`;
      if (key === s.key) continue;
      s.key = key;
      drawAd(s.canvas.getContext('2d')!, this.view(ad, s.panel, slot));
      s.tex.needsUpdate = true;
    }
  }
}
