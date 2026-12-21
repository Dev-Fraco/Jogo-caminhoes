import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { Lot } from '../city/layout';
import type { Physics } from '../physics';
import { pbrMaterial, type Assets, type Model, type ModelName } from '../assets';
import type { LotState, Piece, PieceType, ProductShape, UploadedAsset } from './types';
import type { UserAssets } from './userAssets';

export interface PieceSpec { type: PieceType; label: string; size: [number, number, number]; solid: boolean; premium?: boolean }

/** Peças do kit de construção (medidas em metros: largura, altura, profundidade). */
export const PIECES: PieceSpec[] = [
  { type: 'piso', label: 'Piso', size: [2, 0.1, 2], solid: true },
  { type: 'parede', label: 'Parede', size: [2, 3, 0.2], solid: true },
  { type: 'vidro', label: 'Vitrine', size: [2, 3, 0.06], solid: true },
  { type: 'laje', label: 'Laje/Teto', size: [2, 0.15, 2], solid: true },
  { type: 'prateleira', label: 'Prateleira', size: [1, 2.08, 0.3], solid: true },
  { type: 'balcao', label: 'Balcão', size: [2, 1, 0.7], solid: true },
  { type: 'produto', label: 'Produto', size: [0.4, 0.4, 0.4], solid: false },
  { type: 'modelo', label: 'Modelo 3D', size: [1, 1, 1], solid: false },
  { type: 'logo', label: 'Logo', size: [1.5, 1.5, 0.02], solid: false },
  { type: 'lampada', label: 'Lâmpada', size: [0.3, 0.75, 0.3], solid: false, premium: true },
  { type: 'led', label: 'Fita LED', size: [2, 0.04, 0.04], solid: false, premium: true },
  { type: 'neon', label: 'Neon', size: [2, 0.6, 0.04], solid: false, premium: true },
];
export const specOf = (t: PieceType) => PIECES.find((p) => p.type === t)!;
/** Peças que aceitam textura enviada pelo dono. */
export const SKINNABLE: PieceType[] = ['piso', 'parede', 'laje', 'balcao'];

/** Cores das luzes (lâmpada, LED, neon). */
export const LIGHT_COLORS: { name: string; hex: number }[] = [
  { name: 'Branco quente', hex: 0xffd9a0 }, { name: 'Branco frio', hex: 0xe8f4ff }, { name: 'Vermelho', hex: 0xff2040 },
  { name: 'Rosa', hex: 0xff3fb4 }, { name: 'Roxo', hex: 0xa040ff }, { name: 'Azul', hex: 0x3070ff },
  { name: 'Ciano', hex: 0x20f0ff }, { name: 'Verde', hex: 0x30ff70 }, { name: 'Amarelo', hex: 0xffe030 }, { name: 'Laranja', hex: 0xff8020 },
];
export const isLight = (t: PieceType) => t === 'lampada' || t === 'led' || t === 'neon';

/** Modelo real de cada tipo de produto e o tamanho (maior medida) com que aparece na loja. */
const PRODUCT_MODEL: Record<ProductShape, { model: ModelName; size: number }> = {
  caixa: { model: 'cardboard_box_01', size: 0.45 },
  garrafa: { model: 'bleach_bottle', size: 0.29 },
  bola: { model: 'american_football', size: 0.3 },
  tela: { model: 'Television_01', size: 0.6 },
};

let A: Assets | null = null;
const mats: Partial<Record<PieceType, THREE.Material>> = {};
/** Precisa ser chamado uma vez, depois de carregar os assets. */
export function setBuilderAssets(assets: Assets) {
  A = assets;
  mats.piso = pbrMaterial(assets.tex.floor, 1);
  mats.parede = pbrMaterial(assets.tex.wall, 1, { color: 0xf3efe8 });
  mats.vidro = new THREE.MeshStandardMaterial({ color: 0xbfd9e6, metalness: 0.1, roughness: 0.03, transparent: true, opacity: 0.22, envMapIntensity: 2, depthWrite: false });
  mats.laje = pbrMaterial(assets.tex.slab, 1);
  mats.balcao = pbrMaterial(assets.tex.wood, 1);
}

const boxGeo = new Map<PieceType, THREE.BufferGeometry>();
function box(type: PieceType) {
  let g = boxGeo.get(type);
  if (!g) { const [w, h, d] = specOf(type).size; g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0); boxGeo.set(type, g); }
  return g;
}

function modelGroup(m: Model, scale: number): THREE.Group {
  const g = new THREE.Group();
  for (const p of m.parts) { const mesh = new THREE.Mesh(p.geometry, p.material); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); }
  g.scale.setScalar(scale);
  return g;
}

const glowMats = new Map<number, THREE.Material>();
function glow(color: number) {
  let m = glowMats.get(color);
  if (!m) { m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.8), toneMapped: false }); glowMats.set(color, m); }
  return m;
}

/** Letreiro neon: texto com brilho desenhado num canvas. */
const neonCache = new Map<string, { tex: THREE.Texture; aspect: number }>();
export function neonTexture(text: string, color: number) {
  const key = `${text}|${color}`;
  let n = neonCache.get(key);
  if (n) return n;
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = 'bold 120px "Trebuchet MS", "Segoe Script", sans-serif';
  g.font = font;
  const w = Math.min(2048, Math.ceil(g.measureText(text).width) + 120);
  c.width = w; c.height = 220;
  const col = `#${color.toString(16).padStart(6, '0')}`;
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = col;
  for (const blur of [60, 30, 12]) { g.shadowBlur = blur; g.fillStyle = col; g.fillText(text, w / 2, 110); }
  g.shadowBlur = 4; g.fillStyle = '#ffffff'; g.globalAlpha = 0.85; g.fillText(text, w / 2, 110);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  n = { tex, aspect: w / 220 };
  neonCache.set(key, n);
  return n;
}

export interface PieceContext { uploads: UploadedAsset[]; user: UserAssets | null; storeName?: string }

/** Medidas reais da peça (para caber no terreno e para a colisão). */
export function pieceSize(p: Pick<Piece, 'type' | 'assetId' | 'scale' | 'text' | 'color'>, uploads: UploadedAsset[], storeName = ''): [number, number, number] {
  const s = p.scale ?? 1;
  if (p.type === 'modelo') {
    const sz = uploads.find((u) => u.id === p.assetId)?.size ?? [1, 1, 1];
    return [sz[0] * s, sz[1] * s, sz[2] * s];
  }
  if (p.type === 'logo') {
    const aspect = uploads.find((u) => u.id === p.assetId)?.aspect ?? 1;
    const w = 1.5 * s;
    return [w, w / aspect, 0.02];
  }
  if (p.type === 'neon') {
    const h = 0.6 * s;
    const aspect = typeof document === 'undefined' ? 4 : neonTexture(p.text || storeName || 'NEON', p.color ?? LIGHT_COLORS[3].hex).aspect;
    return [h * aspect, h, 0.04];
  }
  return specOf(p.type).size;
}

/** Objeto 3D de uma peça. Modelos e texturas enviados aparecem assim que terminam de carregar. */
export function pieceObject(p: Piece, ctx: PieceContext): THREE.Object3D {
  if (!A) throw new Error('setBuilderAssets não foi chamado');
  const root = new THREE.Group();
  const upload = (id?: string) => ctx.uploads.find((u) => u.id === id);
  const color = p.color ?? LIGHT_COLORS[0].hex;
  if (p.type === 'prateleira') {
    const m = A.models.Shelf_01;
    root.add(modelGroup(m, 1 / m.size.x));
  } else if (p.type === 'produto') {
    const pm = PRODUCT_MODEL[p.product?.shape ?? 'caixa'], m = A.models[pm.model];
    root.add(modelGroup(m, pm.size / Math.max(m.size.x, m.size.y, m.size.z)));
  } else if (p.type === 'modelo') {
    const [w, h, d] = pieceSize(p, ctx.uploads);
    // Caixa provisória (do tamanho certo) enquanto o arquivo carrega.
    const ph = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color: 0x80d8ff, wireframe: true }));
    root.add(ph);
    const up = upload(p.assetId);
    if (up && ctx.user) ctx.user.model(up).then((o) => { o.scale.setScalar(p.scale ?? 1); root.remove(ph); root.add(o); }).catch((e) => console.warn(e));
  } else if (p.type === 'logo') {
    const [w, h] = pieceSize(p, ctx.uploads);
    const mat = new THREE.MeshStandardMaterial({ transparent: true, alphaTest: 0.05, roughness: 0.5, color: 0xffffff });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0.012), mat);
    root.add(mesh);
    const up = upload(p.assetId);
    if (up && ctx.user) ctx.user.texture(up).then((t) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.ClampToEdgeWrapping; c.needsUpdate = true; mat.map = c; mat.needsUpdate = true; }).catch((e) => console.warn(e));
  } else if (p.type === 'lampada') {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.6, 6).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.07, 12).translate(0, 0.17, 0), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.3 }));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12).translate(0, 0.08, 0), glow(color));
    root.add(cord, socket, bulb);
  } else if (p.type === 'led') {
    const [w, h, d] = specOf('led').size;
    root.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), glow(color)));
  } else if (p.type === 'neon') {
    const n = neonTexture(p.text || ctx.storeName || 'NEON', color);
    const h = 0.6 * (p.scale ?? 1), w = h * n.aspect;
    const mat = new THREE.MeshBasicMaterial({ map: n.tex, transparent: true, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending });
    root.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0.03), mat));
  } else {
    const skin = upload(p.skin);
    let mat = mats[p.type]!;
    const mesh = new THREE.Mesh(box(p.type), mat);
    mesh.castShadow = p.type !== 'vidro';
    mesh.receiveShadow = true;
    root.add(mesh);
    if (skin && ctx.user) ctx.user.texture(skin).then((t) => { mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }); mesh.material = mat; }).catch((e) => console.warn(e));
  }
  root.position.set(p.x, p.y, p.z);
  root.rotation.y = (p.rot % 4) * (Math.PI / 2);
  return root;
}

/** Peça cabe inteira dentro do terreno? */
export function fitsInLot(p: Pick<Piece, 'type' | 'x' | 'y' | 'z' | 'rot' | 'assetId' | 'scale' | 'text' | 'color'>, lot: Lot, uploads: UploadedAsset[] = [], storeName = ''): boolean {
  const [w, h, d] = pieceSize(p, uploads, storeName);
  const swap = p.rot % 2 === 1;
  const hx = (swap ? d : w) / 2, hz = (swap ? w : d) / 2;
  return p.x - hx >= lot.x0 - 1e-6 && p.x + hx <= lot.x1 + 1e-6 && p.z - hz >= lot.z0 - 1e-6 && p.z + hz <= lot.z1 + 1e-6 && p.y >= 0 && p.y + h <= 40;
}

interface Emitter { pos: THREE.Vector3; color: number; power: number }

/** Desenha as construções de todos os terrenos vendidos e cria os corpos físicos das peças sólidas. */
export class Buildings {
  group = new THREE.Group();
  private perLot = new Map<string, { group: THREE.Group; bodies: CANNON.Body[]; emitters: Emitter[] }>();
  /** Luzes de verdade (poucas e fixas, para não pesar): vão para as lâmpadas/neons mais perto do jogador. */
  private pool: THREE.PointLight[] = [];
  private poolTimer = 0;

  constructor(private physics: Physics, private user: UserAssets | null = null, poolSize = 4) {
    for (let i = 0; i < poolSize; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 12, 2);
      this.pool.push(l);
      this.group.add(l);
    }
  }

  render(state: LotState) {
    this.clear(state.lotId);
    const group = new THREE.Group();
    const bodies: CANNON.Body[] = [];
    const emitters: Emitter[] = [];
    const ctx: PieceContext = { uploads: state.uploads, user: this.user, storeName: state.storeName };
    for (const p of state.pieces) {
      const o = pieceObject(p, ctx);
      o.userData = { lotId: state.lotId, pieceId: p.id };
      group.add(o);
      const spec = specOf(p.type);
      const [w, h, d] = pieceSize(p, state.uploads, state.storeName);
      const solid = spec.solid || (p.type === 'modelo' && h > 1 && w > 0.4 && d > 0.4);
      if (solid) bodies.push(this.physics.addStaticBox(p.x, p.y + h / 2, p.z, w / 2, h / 2, d / 2, (p.rot % 4) * (Math.PI / 2)));
      if (isLight(p.type)) emitters.push({ pos: new THREE.Vector3(p.x, p.y + (p.type === 'lampada' ? 0.08 : h / 2), p.z), color: p.color ?? LIGHT_COLORS[0].hex, power: p.type === 'lampada' ? 18 : p.type === 'neon' ? 10 : 7 });
    }
    this.group.add(group);
    this.perLot.set(state.lotId, { group, bodies, emitters });
    this.poolTimer = 0;
  }

  clear(lotId: string) {
    const cur = this.perLot.get(lotId);
    if (!cur) return;
    this.group.remove(cur.group);
    for (const b of cur.bodies) this.physics.world.removeBody(b);
    this.perLot.delete(lotId);
  }

  /** Fontes de luz fixas do cenário (ex.: Shopping), que também recebem as luzes do "pool". */
  setStaticEmitters(key: string, emitters: Emitter[]) {
    this.clear(key);
    this.perLot.set(key, { group: new THREE.Group(), bodies: [], emitters });
  }

  /** Coloca as luzes do "pool" nas fontes de luz mais próximas. */
  updateLights(player: THREE.Vector3, dt: number) {
    this.poolTimer -= dt;
    if (this.poolTimer > 0) return;
    this.poolTimer = 0.3;
    const all: { e: Emitter; d: number }[] = [];
    for (const { emitters } of this.perLot.values()) for (const e of emitters) { const d = e.pos.distanceToSquared(player); if (d < 35 * 35) all.push({ e, d }); }
    all.sort((a, b) => a.d - b.d);
    this.pool.forEach((l, i) => {
      const x = all[i]?.e;
      if (!x) { l.intensity = 0; return; }
      l.position.copy(x.pos); l.color.set(x.color); l.intensity = x.power;
    });
  }

  /** Peças que o raio de apontar pode acertar (só perto do jogador, para ser rápido). */
  pickables(near: THREE.Vector3, radius = 60): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const { group } of this.perLot.values()) for (const c of group.children) if (c.position.distanceToSquared(near) < radius * radius) out.push(c);
    return out;
  }
}
