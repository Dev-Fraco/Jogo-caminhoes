import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { Lot } from '../city/layout';
import type { Physics } from '../physics';
import { pbrMaterial, type Assets, type Model, type ModelName } from '../assets';
import type { LotState, Piece, PieceType, ProductShape } from './types';

export interface PieceSpec { type: PieceType; label: string; size: [number, number, number]; solid: boolean }

/** Peças do kit de construção (medidas em metros: largura, altura, profundidade). */
export const PIECES: PieceSpec[] = [
  { type: 'piso', label: 'Piso', size: [2, 0.1, 2], solid: true },
  { type: 'parede', label: 'Parede', size: [2, 3, 0.2], solid: true },
  { type: 'vidro', label: 'Vitrine', size: [2, 3, 0.06], solid: true },
  { type: 'laje', label: 'Laje/Teto', size: [2, 0.15, 2], solid: true },
  { type: 'prateleira', label: 'Prateleira', size: [1, 2.08, 0.3], solid: true },
  { type: 'balcao', label: 'Balcão', size: [2, 1, 0.7], solid: true },
  { type: 'luminaria', label: 'Luminária', size: [0.6, 0.06, 0.6], solid: false },
  { type: 'produto', label: 'Produto', size: [0.4, 0.4, 0.4], solid: false },
];
export const specOf = (t: PieceType) => PIECES.find((p) => p.type === t)!;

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
  mats.luminaria = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 2.2 });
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

/** Objeto 3D de uma peça (caixa com textura PBR ou modelo real). */
export function pieceObject(p: Piece): THREE.Object3D {
  if (!A) throw new Error('setBuilderAssets não foi chamado');
  let obj: THREE.Object3D;
  if (p.type === 'prateleira') {
    const m = A.models.Shelf_01;
    obj = modelGroup(m, 1 / m.size.x);
  } else if (p.type === 'produto') {
    const pm = PRODUCT_MODEL[p.product?.shape ?? 'caixa'], m = A.models[pm.model];
    obj = modelGroup(m, pm.size / Math.max(m.size.x, m.size.y, m.size.z));
  } else {
    const mesh = new THREE.Mesh(box(p.type), mats[p.type]);
    mesh.castShadow = p.type !== 'vidro' && p.type !== 'luminaria';
    mesh.receiveShadow = true;
    obj = mesh;
  }
  const root = new THREE.Group();
  root.add(obj);
  root.position.set(p.x, p.y, p.z);
  root.rotation.y = (p.rot % 4) * (Math.PI / 2);
  return root;
}

/** Peça cabe inteira dentro do terreno? */
export function fitsInLot(p: Pick<Piece, 'type' | 'x' | 'y' | 'z' | 'rot'>, lot: Lot): boolean {
  const [w, h, d] = specOf(p.type).size;
  const swap = p.rot % 2 === 1;
  const hx = (swap ? d : w) / 2, hz = (swap ? w : d) / 2;
  return p.x - hx >= lot.x0 - 1e-6 && p.x + hx <= lot.x1 + 1e-6 && p.z - hz >= lot.z0 - 1e-6 && p.z + hz <= lot.z1 + 1e-6 && p.y >= 0 && p.y + h <= 40;
}

/** Desenha as construções de todos os terrenos vendidos e cria os corpos físicos das peças sólidas. */
export class Buildings {
  group = new THREE.Group();
  private perLot = new Map<string, { group: THREE.Group; bodies: CANNON.Body[] }>();

  constructor(private physics: Physics) {}

  render(state: LotState) {
    this.clear(state.lotId);
    const group = new THREE.Group();
    const bodies: CANNON.Body[] = [];
    for (const p of state.pieces) {
      const o = pieceObject(p);
      o.userData = { lotId: state.lotId, pieceId: p.id };
      group.add(o);
      const spec = specOf(p.type);
      if (spec.solid) {
        const [w, h, d] = spec.size;
        bodies.push(this.physics.addStaticBox(p.x, p.y + h / 2, p.z, w / 2, h / 2, d / 2, (p.rot % 4) * (Math.PI / 2)));
      }
    }
    this.group.add(group);
    this.perLot.set(state.lotId, { group, bodies });
  }

  clear(lotId: string) {
    const cur = this.perLot.get(lotId);
    if (!cur) return;
    this.group.remove(cur.group);
    for (const b of cur.bodies) this.physics.world.removeBody(b);
    this.perLot.delete(lotId);
  }

  /** Peças que o raio de apontar pode acertar (só perto do jogador, para ser rápido). */
  pickables(near: THREE.Vector3, radius = 60): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const { group } of this.perLot.values()) for (const c of group.children) if (c.position.distanceToSquared(near) < radius * radius) out.push(c);
    return out;
  }
}
