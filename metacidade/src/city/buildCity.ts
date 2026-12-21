import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY, HALF } from '../config';
import { ARM_VEC, fmtBRL, type Arm, type CityLayout, type Lot } from './layout';
import { asphaltTexture, billboardTexture, forSaleSign, grassTexture, sidewalkTexture } from './textures';

/** Obstáculo vertical fino (poste, árvore, placa): o jogador colide com ele como um cilindro. */
export interface Pillar { x: number; z: number; r: number }

export interface CityMeshes {
  group: THREE.Group;
  lotMesh: THREE.InstancedMesh;
  lotIndex: Map<string, number>;
  signs: THREE.InstancedMesh[];
  signIndex: Map<string, number>;
  signMatrices: THREE.Matrix4[];
  pillars: Pillar[];
  megaSurface: THREE.Mesh;
  lotY: number;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const mat = (x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1) =>
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, yaw, 0)), _s.set(sx, sy, sz)).clone();

/** Faixas pintadas no asfalto: um único InstancedMesh por cor. */
class Paint {
  items: THREE.Matrix4[] = [];
  /** Retângulo centrado em (x, z), comprido `len` na direção `yaw` (0 = ao longo de z), largura `w`. */
  add(x: number, z: number, len: number, w: number, yaw: number) { this.items.push(mat(x, 0.012, z, yaw, w, 1, len)); }
  build(color: number) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const im = new THREE.InstancedMesh(g, m, this.items.length);
    this.items.forEach((x, i) => im.setMatrixAt(i, x));
    im.frustumCulled = false;
    return im;
  }
}

export function buildCity(layout: CityLayout): CityMeshes {
  const group = new THREE.Group();
  const pillars: Pillar[] = [];
  const extent = HALF + CITY.ROAD / 2;

  // Chão de fora da cidade (grama) e asfalto por baixo de toda a malha urbana.
  // Grama só em volta da cidade (moldura), nunca por baixo do asfalto: superfícies sobrepostas "brigam" no buffer de profundidade do óculos.
  const far = 2000, grassMat = new THREE.MeshLambertMaterial({ map: grassTexture(1), color: 0xb8c8a8 });
  grassMat.map!.repeat.set(1 / 10, 1 / 10);
  const ring = [
    [-far, -far, far, -extent], [-far, extent, far, far], [-far, -extent, -extent, extent], [extent, -extent, far, extent],
  ].map(([x0, z0, x1, z1]) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    // UV em metros para a textura repetir igual nas quatro partes.
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i));
    return g;
  });
  group.add(new THREE.Mesh(mergeGeometries(ring)!, grassMat));
  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(extent * 2, extent * 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: asphaltTexture((extent * 2) / 6) }));
  group.add(asphalt);

  // Quarteirões: blocos de concreto na altura do meio-fio (a calçada).
  const sidewalkMat = new THREE.MeshLambertMaterial({ map: sidewalkTexture() });
  sidewalkMat.map!.repeat.set(CITY.BLOCK / 4, CITY.BLOCK / 4);
  const normal = layout.blocks.filter((b) => !b.mega);
  const blockMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), sidewalkMat, normal.length);
  normal.forEach((b, n) => blockMesh.setMatrixAt(n, mat((b.x0 + b.x1) / 2, CITY.CURB / 2, (b.z0 + b.z1) / 2, 0, b.x1 - b.x0, CITY.CURB, b.z1 - b.z0)));
  group.add(blockMesh);
  const m = layout.mega, ms = CITY.SIDEWALK;
  const megaMat = sidewalkMat.clone();
  megaMat.map = sidewalkMat.map!.clone();
  megaMat.map.repeat.set((m.w + 2 * ms) / 4, (m.d + 2 * ms) / 4);
  megaMat.map.needsUpdate = true;
  const megaBlock = new THREE.Mesh(new THREE.BoxGeometry(m.w + 2 * ms, CITY.CURB, m.d + 2 * ms), megaMat);
  megaBlock.position.set(m.cx, CITY.CURB / 2, m.cz);
  group.add(megaBlock);

  // Terrenos (grama). A cor da instância indica a situação: à venda, vendido, meu.
  const lotY = CITY.CURB + 0.012;
  const small = layout.lots.filter((l) => !l.mega);
  const lotMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: grassTexture(4), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), small.length);
  const lotIndex = new Map<string, number>();
  small.forEach((l, n) => {
    lotMesh.setMatrixAt(n, mat(l.cx, lotY, l.cz, 0, l.w, 1, l.d));
    lotMesh.setColorAt(n, new THREE.Color(0xffffff));
    lotIndex.set(l.id, n);
  });
  group.add(lotMesh);
  const megaSurface = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.d).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: grassTexture(m.w / 14), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  megaSurface.position.set(m.cx, lotY, m.cz);
  group.add(megaSurface);

  // Estacas de divisa nos cantos de cada terreno.
  const stakes: THREE.Matrix4[] = [];
  for (const l of layout.lots) for (const [x, z] of [[l.x0, l.z0], [l.x1, l.z0], [l.x0, l.z1], [l.x1, l.z1]]) stakes.push(mat(x, CITY.CURB + 0.3, z, 0, 0.12, 0.6, 0.12));
  const stakeMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xff7043 }), stakes.length);
  stakes.forEach((x, i) => stakeMesh.setMatrixAt(i, x));
  group.add(stakeMesh);

  // Placas "À VENDA": voltadas para a rua mais próxima (norte ou sul do terreno).
  const signMatrices: THREE.Matrix4[] = [];
  const signIndex = new Map<string, number>();
  small.forEach((l, n) => {
    const a = facesNorth(l) ? -1 : 1;
    const z = a < 0 ? l.z0 + 1.2 : l.z1 - 1.2;
    signMatrices.push(mat(l.cx, CITY.CURB, z, a < 0 ? Math.PI : 0));
    signIndex.set(l.id, n);
    pillars.push({ x: l.cx, z, r: 0.25 });
  });
  const postGeo = new THREE.BoxGeometry(0.1, 1.6, 0.1).translate(0, 0.8, 0);
  const boardGeo = new THREE.PlaneGeometry(1.6, 1).translate(0, 1.9, 0.06);
  const signPost = new THREE.InstancedMesh(postGeo, new THREE.MeshLambertMaterial({ color: 0x5d4037 }), signMatrices.length);
  const signBoard = new THREE.InstancedMesh(boardGeo, new THREE.MeshBasicMaterial({ map: forSaleSign(), side: THREE.DoubleSide }), signMatrices.length);
  signMatrices.forEach((x, i) => { signPost.setMatrixAt(i, x); signBoard.setMatrixAt(i, x); });
  group.add(signPost, signBoard);

  // Outdoor do Lote Central.
  const bb = new THREE.Group();
  const bbBoard = new THREE.Mesh(new THREE.PlaneGeometry(24, 9), new THREE.MeshBasicMaterial({ map: billboardTexture('LOTE CENTRAL', `${Math.round(m.w)} x ${Math.round(m.d)} m · ${fmtBRL(m.price)}`), side: THREE.DoubleSide }));
  bbBoard.position.y = 10;
  const legGeo = new THREE.BoxGeometry(0.5, 6, 0.5).translate(0, 3, 0);
  const legMat = new THREE.MeshLambertMaterial({ color: 0x424242 });
  for (const lx of [-9, 9]) { const leg = new THREE.Mesh(legGeo, legMat); leg.position.x = lx; bb.add(leg); }
  bb.add(bbBoard);
  bb.position.set(m.cx, CITY.CURB, m.z1 - 6);
  group.add(bb);
  pillars.push({ x: m.cx - 9, z: m.z1 - 6, r: 0.4 }, { x: m.cx + 9, z: m.z1 - 6, r: 0.4 });

  // Postes de iluminação e árvores nas calçadas.
  const lampGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.09, 0.12, 7, 6).translate(0, 3.5, 0),
    new THREE.BoxGeometry(0.08, 0.08, 1.8).translate(0, 7, -0.85),
    new THREE.BoxGeometry(0.35, 0.12, 0.6).translate(0, 6.95, -1.7),
  ])!;
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 2.2, 5).translate(0, 1.1, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.6, 0).translate(0, 3.2, 0);
  const lamps: THREE.Matrix4[] = [], trees: THREE.Matrix4[] = [], crowns: THREE.Matrix4[] = [];
  const perimeter = (x0: number, z0: number, x1: number, z1: number, inset: number, ts: number[], cb: (x: number, z: number, yaw: number) => void) => {
    for (const t of ts) {
      cb(x0 + (x1 - x0) * t, z0 + inset, Math.PI);       // lado norte, braço do poste para a rua (-z)
      cb(x0 + (x1 - x0) * t, z1 - inset, 0);             // lado sul
      cb(x0 + inset, z0 + (z1 - z0) * t, -Math.PI / 2); // lado oeste
      cb(x1 - inset, z0 + (z1 - z0) * t, Math.PI / 2);  // lado leste
    }
  };
  const rects = [...normal.map((b) => ({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, ts: [1 / 3, 2 / 3], tt: [1 / 6, 1 / 2, 5 / 6] })),
    { x0: m.x0 - ms, z0: m.z0 - ms, x1: m.x1 + ms, z1: m.z1 + ms, ts: [1 / 6, 2 / 6, 4 / 6, 5 / 6], tt: [1 / 12, 3 / 12, 5 / 12, 7 / 12, 9 / 12, 11 / 12] }];
  for (const r of rects) {
    perimeter(r.x0, r.z0, r.x1, r.z1, 0.6, r.ts, (x, z, yaw) => { lamps.push(mat(x, CITY.CURB, z, yaw + Math.PI)); pillars.push({ x, z, r: 0.2 }); });
    perimeter(r.x0, r.z0, r.x1, r.z1, 1.6, r.tt, (x, z) => {
      const sc = 0.8 + Math.random() * 0.5;
      trees.push(mat(x, CITY.CURB, z, Math.random() * 6, sc, sc, sc));
      crowns.push(mat(x, CITY.CURB, z, Math.random() * 6, sc, sc * (0.9 + Math.random() * 0.3), sc));
      pillars.push({ x, z, r: 0.3 });
    });
  }
  const lampMesh = new THREE.InstancedMesh(lampGeo, new THREE.MeshLambertMaterial({ color: 0x607d8b }), lamps.length);
  lamps.forEach((x, i) => lampMesh.setMatrixAt(i, x));
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6d4c41 }), trees.length);
  trees.forEach((x, i) => trunkMesh.setMatrixAt(i, x));
  const crownMesh = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: 0x43a047, flatShading: true }), crowns.length);
  crowns.forEach((x, i) => crownMesh.setMatrixAt(i, x));
  group.add(lampMesh, trunkMesh, crownMesh);

  // Sinalização horizontal: faixa dupla amarela, tracejado branco entre faixas, linha de retenção e faixa de pedestres.
  const white = new Paint(), yellow = new Paint();
  const from = CITY.STOP_LINE + 0.3;
  for (const it of layout.intersections) {
    for (const arm of ['s', 'e'] as Arm[]) {
      if (!it.arms[arm]) continue;
      const v = ARM_VEC[arm], yaw = arm === 's' ? 0 : Math.PI / 2;
      const px = { x: v.z, z: v.x }; // perpendicular
      const len = CITY.BLOCK + CITY.ROAD - 2 * from;
      const cx = it.x + v.x * (CITY.BLOCK + CITY.ROAD) / 2, cz = it.z + v.z * (CITY.BLOCK + CITY.ROAD) / 2;
      for (const o of [-0.15, 0.15]) yellow.add(cx + px.x * o, cz + px.z * o, len, 0.12, yaw);
      for (const o of [-3.5, 3.5]) {
        for (let d = -len / 2 + 1.5; d < len / 2 - 1.5; d += 6) {
          white.add(cx + px.x * o + v.x * (d + 1.5), cz + px.z * o + v.z * (d + 1.5), 3, 0.12, yaw);
        }
      }
    }
    for (const arm of ['n', 's', 'e', 'w'] as Arm[]) {
      if (!it.arms[arm]) continue;
      const a = ARM_VEC[arm];
      const r = { x: a.z, z: -a.x }; // lado direito de quem chega por este braço
      const yaw = arm === 'n' || arm === 's' ? 0 : Math.PI / 2;
      // Linha de retenção (só na mão de quem chega).
      white.add(it.x + a.x * CITY.STOP_LINE + r.x * 3.5, it.z + a.z * CITY.STOP_LINE + r.z * 3.5, 0.45, 6.8, yaw);
      // Zebra: listras paralelas à rua, atravessando toda a largura.
      const mid = (CITY.CROSSWALK_FROM + CITY.CROSSWALK_TO) / 2, depth = CITY.CROSSWALK_TO - CITY.CROSSWALK_FROM;
      for (let o = -6.25; o <= 6.25; o += 1.25) white.add(it.x + a.x * mid + r.x * o, it.z + a.z * mid + r.z * o, depth, 0.6, yaw);
    }
  }
  group.add(white.build(0xf5f5f5), yellow.build(0xfdd835));

  return {
    group, lotMesh, lotIndex, signs: [signPost, signBoard], signIndex, signMatrices, pillars, megaSurface, lotY,
  };
}

/** Terrenos da metade norte do quarteirão olham para a rua do norte; os da metade sul, para a do sul. */
function facesNorth(l: Lot) {
  const n = CITY.LOTS_PER_SIDE;
  const no = Number(l.id.split('-')[3]) - 1;
  return Math.floor(no / n) < n / 2;
}
