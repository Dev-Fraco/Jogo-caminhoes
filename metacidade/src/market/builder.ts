import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Lot } from '../city/layout';
import type { Physics } from '../physics';
import type { LotState, Piece, PieceType, ProductShape } from './types';

export interface PieceSpec { type: PieceType; label: string; size: [number, number, number]; solid: boolean }

/** Peças do kit de construção (medidas em metros: largura, altura, profundidade). */
export const PIECES: PieceSpec[] = [
  { type: 'piso', label: 'Piso', size: [2, 0.1, 2], solid: true },
  { type: 'parede', label: 'Parede', size: [2, 3, 0.2], solid: true },
  { type: 'vidro', label: 'Vitrine', size: [2, 3, 0.08], solid: true },
  { type: 'laje', label: 'Laje/Teto', size: [2, 0.15, 2], solid: true },
  { type: 'prateleira', label: 'Prateleira', size: [2, 2, 0.5], solid: true },
  { type: 'balcao', label: 'Balcão', size: [2, 1, 0.7], solid: true },
  { type: 'luminaria', label: 'Luminária', size: [0.6, 0.1, 0.6], solid: false },
  { type: 'produto', label: 'Produto', size: [0.35, 0.35, 0.35], solid: false },
];
export const specOf = (t: PieceType) => PIECES.find((p) => p.type === t)!;
export const SHELF_LEVELS = [0.08, 0.68, 1.28, 1.88];

const geoCache = new Map<string, THREE.BufferGeometry>();
export function geometryFor(p: Piece): THREE.BufferGeometry {
  const key = p.type === 'produto' ? `produto:${p.product?.shape}` : p.type;
  const hit = geoCache.get(key);
  if (hit) return hit;
  const [w, h, d] = specOf(p.type).size;
  let g: THREE.BufferGeometry;
  if (p.type === 'prateleira') {
    const parts = [-0.97, 0.97].map((x) => new THREE.BoxGeometry(0.06, h, d).translate(x, h / 2, 0));
    for (const y of SHELF_LEVELS) parts.push(new THREE.BoxGeometry(w, 0.04, d).translate(0, y, 0));
    parts.push(new THREE.BoxGeometry(w, h, 0.03).translate(0, h / 2, -d / 2 + 0.015));
    g = mergeGeometries(parts)!;
  } else if (p.type === 'produto') {
    const shape: ProductShape = p.product?.shape ?? 'caixa';
    g = shape === 'garrafa' ? new THREE.CylinderGeometry(0.08, 0.1, 0.34, 12).translate(0, 0.17, 0)
      : shape === 'bola' ? new THREE.SphereGeometry(0.15, 14, 10).translate(0, 0.15, 0)
      : shape === 'tela' ? new THREE.BoxGeometry(0.55, 0.36, 0.05).translate(0, 0.18, 0)
      : new THREE.BoxGeometry(0.3, 0.3, 0.3).translate(0, 0.15, 0);
  } else {
    g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
  }
  geoCache.set(key, g);
  return g;
}

const COLORS: Record<PieceType, number> = {
  piso: 0xd7ccc8, parede: 0xeceff1, vidro: 0x81d4fa, laje: 0xbdbdbd, prateleira: 0x8d6e63, balcao: 0x5d4037, luminaria: 0xfffde7, produto: 0xe53935,
};
const matCache = new Map<string, THREE.Material>();
function materialFor(p: Piece): THREE.Material {
  const color = p.product?.color ?? p.color ?? COLORS[p.type];
  const key = `${p.type}:${color}`;
  let m = matCache.get(key);
  if (!m) {
    m = p.type === 'vidro' ? new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.35 })
      : p.type === 'luminaria' ? new THREE.MeshBasicMaterial({ color })
      : new THREE.MeshLambertMaterial({ color });
    matCache.set(key, m);
  }
  return m;
}

export function pieceMesh(p: Piece): THREE.Mesh {
  const mesh = new THREE.Mesh(geometryFor(p), materialFor(p));
  mesh.position.set(p.x, p.y, p.z);
  mesh.rotation.y = (p.rot % 4) * (Math.PI / 2);
  return mesh;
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
      const m = pieceMesh(p);
      m.userData = { lotId: state.lotId, pieceId: p.id };
      group.add(m);
      const spec = specOf(p.type);
      if (spec.solid) {
        const [w, h, d] = spec.size;
        // Prateleira: só o "volume" de trás ocupa espaço, para o jogador chegar perto dos produtos.
        bodies.push(this.physics.addStaticBox(p.x, p.y + h / 2, p.z, w / 2, h / 2, p.type === 'prateleira' ? 0.1 : d / 2, (p.rot % 4) * (Math.PI / 2)));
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

  /** Malhas que o raio de apontar pode acertar (só as dos terrenos perto do jogador, para ser rápido). */
  pickables(near: THREE.Vector3, radius = 60): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const { group } of this.perLot.values()) for (const c of group.children) if (c.position.distanceToSquared(near) < radius * radius) out.push(c);
    return out;
  }
}
