import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY, HALF } from '../config';
import { ARM_VEC, fmtBRL, type Arm, type CityLayout, type Lot } from './layout';
import { billboardTexture, forSaleSign } from './textures';
import { InstancedModel, pbrMaterial, type Assets, type Model } from '../assets';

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
  /** Objetos com nível de detalhe por distância (atualizar com a posição do jogador). */
  lods: InstancedModel[];
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const mat = (x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1) =>
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, yaw, 0)), _s.set(sx, sy, sz)).clone();

/** Faixas pintadas no asfalto: um único InstancedMesh por cor. */
class Paint {
  items: THREE.Matrix4[] = [];
  add(x: number, z: number, len: number, w: number, yaw: number) { this.items.push(mat(x, 0.012, z, yaw, w, 1, len)); }
  build(color: number) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, transparent: true, opacity: 0.92 });
    const im = new THREE.InstancedMesh(g, m, this.items.length);
    this.items.forEach((x, i) => im.setMatrixAt(i, x));
    im.frustumCulled = false;
    im.receiveShadow = true;
    return im;
  }
}

/** Poste de LED de avenida (aço galvanizado, braço curvo e luminária plana), em dois níveis de detalhe. */
function ledLamp(detail: 'hi' | 'lo'): Model {
  const hi = detail === 'hi', H = 8.5;
  const steel = new THREE.MeshStandardMaterial({ color: 0xa7adb2, metalness: 0.9, roughness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.5, roughness: 0.4 });
  const led = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 0.6, roughness: 0.2 });
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, H - 0.6, 0), new THREE.Vector3(0, H + 0.25, 0), new THREE.Vector3(0, H + 0.3, -2.2));
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.065, 0.13, H - 0.6, hi ? 14 : 6).translate(0, (H - 0.6) / 2, 0),
    ...(hi ? [new THREE.CylinderGeometry(0.2, 0.22, 0.12, 14).translate(0, 0.06, 0), new THREE.TubeGeometry(curve, 10, 0.055, 8)] : [new THREE.TubeGeometry(curve, 3, 0.06, 4)]),
  ].map((g) => (g.index ? g.toNonIndexed() : g)))!;
  const head = new THREE.BoxGeometry(0.34, 0.09, 0.75).translate(0, H + 0.27, -2.45);
  const lens = new THREE.PlaneGeometry(0.26, 0.62).rotateX(Math.PI / 2).translate(0, H + 0.222, -2.45);
  const parts = [{ geometry: pole, material: steel, name: 'pole' }, { geometry: head, material: dark, name: 'head' }, { geometry: lens, material: led, name: 'led' }];
  for (const p of parts) p.geometry.computeBoundingSphere();
  return { parts, size: new THREE.Vector3(0.4, H + 0.4, 3), min: new THREE.Vector3(-0.2, 0, -2.8) };
}

/**
 * Árvore "impostor" sempre de frente para quem olha (gira só no eixo vertical), com a foto do
 * jacarandá real. Cada árvore usa uma das duas fotos (frente/lado) para variar.
 */
function treeMaterial(map: THREE.Texture) {
  // Sem iluminação em tempo real: a luz e a sombra já estão na foto do modelo (fica igual de todos os ângulos).
  const m = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xe4e4e4 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_MAP
        vMapUv.x = vMapUv.x * 0.5 + float(gl_InstanceID % 2) * 0.5;
      #endif`)
      .replace('#include <project_vertex>', `
        vec3 iCenter = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float iScale = length(instanceMatrix[0].xyz);
        vec3 toCam = cameraPosition - iCenter; toCam.y = 0.0;
        vec3 fwd = normalize(toCam + vec3(1e-4, 0.0, 0.0));
        vec3 right = vec3(fwd.z, 0.0, -fwd.x);
        vec3 worldPos = iCenter + right * transformed.x * iScale + vec3(0.0, transformed.y * iScale, 0.0);
        vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}

export function buildCity(layout: CityLayout, assets: Assets): CityMeshes {
  const group = new THREE.Group();
  const pillars: Pillar[] = [];
  const lods: InstancedModel[] = [];
  const extent = HALF + CITY.ROAD / 2;

  // Grama só em volta da cidade (moldura), nunca por baixo do asfalto: superfícies sobrepostas "brigam" no buffer de profundidade do óculos.
  const far = 2000;
  const grassFar = pbrMaterial(assets.tex.grass, 1, { color: 0xc8d4b8 });
  const ring = [[-far, -far, far, -extent], [-far, extent, far, far], [-far, -extent, -extent, extent], [extent, -extent, far, extent]].map(([x0, z0, x1, z1]) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4); // textura a cada 4 m
    return g;
  });
  const outer = new THREE.Mesh(mergeGeometries(ring)!, grassFar);
  outer.receiveShadow = true;
  group.add(outer);
  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(extent * 2, extent * 2).rotateX(-Math.PI / 2), pbrMaterial(assets.tex.asphalt, (extent * 2) / 7));
  asphalt.receiveShadow = true;
  group.add(asphalt);

  // Quarteirões: calçada de concreto na altura do meio-fio.
  const sidewalkMat = pbrMaterial(assets.tex.sidewalk, CITY.BLOCK / 2.5);
  const normal = layout.blocks.filter((b) => !b.mega);
  const blockMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), sidewalkMat, normal.length);
  normal.forEach((b, n) => blockMesh.setMatrixAt(n, mat((b.x0 + b.x1) / 2, CITY.CURB / 2, (b.z0 + b.z1) / 2, 0, b.x1 - b.x0, CITY.CURB, b.z1 - b.z0)));
  blockMesh.receiveShadow = true;
  group.add(blockMesh);
  const m = layout.mega, ms = CITY.SIDEWALK;
  const megaBlock = new THREE.Mesh(new THREE.BoxGeometry(m.w + 2 * ms, CITY.CURB, m.d + 2 * ms), pbrMaterial(assets.tex.sidewalk, (m.w + 2 * ms) / 2.5));
  megaBlock.position.set(m.cx, CITY.CURB / 2, m.cz);
  megaBlock.receiveShadow = true;
  group.add(megaBlock);

  // Meio-fio de granito/concreto (faixa mais clara na borda da calçada).
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.85 });
  const curbs: THREE.Matrix4[] = [];
  const rim = (x0: number, z0: number, x1: number, z1: number) => {
    const w = x1 - x0, d = z1 - z0, t = 0.25, h = CITY.CURB + 0.004;
    curbs.push(mat((x0 + x1) / 2, h / 2, z0 + t / 2, 0, w, h, t), mat((x0 + x1) / 2, h / 2, z1 - t / 2, 0, w, h, t),
      mat(x0 + t / 2, h / 2, (z0 + z1) / 2, 0, t, h, d - 2 * t), mat(x1 - t / 2, h / 2, (z0 + z1) / 2, 0, t, h, d - 2 * t));
  };
  for (const b of normal) rim(b.x0, b.z0, b.x1, b.z1);
  rim(m.x0 - ms, m.z0 - ms, m.x1 + ms, m.z1 + ms);
  const curbMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), curbMat, curbs.length);
  curbs.forEach((x, i) => curbMesh.setMatrixAt(i, x));
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  // Terrenos (grama). A cor da instância indica a situação: à venda, vendido, meu.
  const lotY = CITY.CURB + 0.012;
  const small = layout.lots.filter((l) => !l.mega);
  const lotMat = pbrMaterial(assets.tex.grass, 7, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const lotMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), lotMat, small.length);
  const lotIndex = new Map<string, number>();
  small.forEach((l, n) => {
    lotMesh.setMatrixAt(n, mat(l.cx, lotY, l.cz, 0, l.w, 1, l.d));
    lotMesh.setColorAt(n, new THREE.Color(0xffffff));
    lotIndex.set(l.id, n);
  });
  lotMesh.receiveShadow = true;
  group.add(lotMesh);
  const megaSurface = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.d).rotateX(-Math.PI / 2), pbrMaterial(assets.tex.grass, m.w / 4, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  megaSurface.position.set(m.cx, lotY, m.cz);
  megaSurface.receiveShadow = true;
  group.add(megaSurface);

  // Estacas de madeira nos cantos de cada terreno.
  const stakes: THREE.Matrix4[] = [];
  for (const l of layout.lots) for (const [x, z] of [[l.x0, l.z0], [l.x1, l.z0], [l.x0, l.z1], [l.x1, l.z1]]) stakes.push(mat(x, CITY.CURB + 0.3, z, 0.4, 0.07, 0.6, 0.07));
  const stakeMat = pbrMaterial(assets.tex.wood, 0.2, { color: 0xc9a27a });
  const stakeMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), stakeMat, stakes.length);
  stakes.forEach((x, i) => stakeMesh.setMatrixAt(i, x));
  group.add(stakeMesh);

  // Placas "À VENDA" (madeira pintada sobre dois pés).
  const signMatrices: THREE.Matrix4[] = [];
  const signIndex = new Map<string, number>();
  small.forEach((l, n) => {
    const north = facesNorth(l);
    const z = north ? l.z0 + 1.2 : l.z1 - 1.2;
    signMatrices.push(mat(l.cx, CITY.CURB, z, north ? Math.PI : 0));
    signIndex.set(l.id, n);
    pillars.push({ x: l.cx, z, r: 0.9 });
  });
  const postGeo = mergeGeometries([-0.7, 0.7].map((x) => new THREE.BoxGeometry(0.08, 2.4, 0.08).translate(x, 1.2, 0)))!;
  const boardGeo = mergeGeometries([
    new THREE.PlaneGeometry(1.8, 1.1).translate(0, 1.75, 0.05),
    new THREE.PlaneGeometry(1.8, 1.1).rotateY(Math.PI).translate(0, 1.75, 0.03),
  ])!;
  const signPost = new THREE.InstancedMesh(postGeo, stakeMat, signMatrices.length);
  const signBoard = new THREE.InstancedMesh(boardGeo, new THREE.MeshStandardMaterial({ map: forSaleSign(), roughness: 0.7 }), signMatrices.length);
  signMatrices.forEach((x, i) => { signPost.setMatrixAt(i, x); signBoard.setMatrixAt(i, x); });
  signPost.castShadow = signBoard.castShadow = true;
  group.add(signPost, signBoard);

  // Outdoor do Lote Central.
  const bb = new THREE.Group();
  const bbBoard = new THREE.Mesh(new THREE.PlaneGeometry(24, 9), new THREE.MeshBasicMaterial({ map: billboardTexture('LOTE CENTRAL', `${Math.round(m.w)} x ${Math.round(m.d)} m · ${fmtBRL(m.price)}`), toneMapped: false }));
  bbBoard.position.y = 10;
  const back = new THREE.Mesh(new THREE.BoxGeometry(24.4, 9.4, 0.3), new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.6, roughness: 0.5 }));
  back.position.set(0, 10, -0.17);
  bb.add(back, bbBoard);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x6b7178, metalness: 0.8, roughness: 0.4 });
  for (const lx of [-8, 8]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 6, 16).translate(0, 3, -0.3), legMat); leg.position.x = lx; bb.add(leg); }
  bb.traverse((o) => { o.castShadow = true; });
  bb.position.set(m.cx, CITY.CURB, m.z1 - 6);
  group.add(bb);
  pillars.push({ x: m.cx - 8, z: m.z1 - 6.3, r: 0.5 }, { x: m.cx + 8, z: m.z1 - 6.3, r: 0.5 });

  // Mobiliário urbano real: postes, árvores, hidrantes, lixeiras e bancos.
  const lamps: THREE.Matrix4[] = [], trees: THREE.Matrix4[] = [], hydrants: THREE.Matrix4[] = [], bins: THREE.Matrix4[] = [], benches: THREE.Matrix4[] = [];
  const perimeter = (x0: number, z0: number, x1: number, z1: number, inset: number, ts: number[], cb: (x: number, z: number, yaw: number, side: number) => void) => {
    for (const t of ts) {
      cb(x0 + (x1 - x0) * t, z0 + inset, Math.PI, 0);
      cb(x0 + (x1 - x0) * t, z1 - inset, 0, 1);
      cb(x0 + inset, z0 + (z1 - z0) * t, -Math.PI / 2, 2);
      cb(x1 - inset, z0 + (z1 - z0) * t, Math.PI / 2, 3);
    }
  };
  const rects = [...normal.map((b) => ({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, ts: [1 / 3, 2 / 3], tt: [1 / 6, 1 / 2, 5 / 6] })),
    { x0: m.x0 - ms, z0: m.z0 - ms, x1: m.x1 + ms, z1: m.z1 + ms, ts: [1 / 6, 2 / 6, 4 / 6, 5 / 6], tt: [1 / 12, 3 / 12, 5 / 12, 7 / 12, 9 / 12, 11 / 12] }];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  rects.forEach((r, ri) => {
    perimeter(r.x0, r.z0, r.x1, r.z1, 0.55, r.ts, (x, z, yaw) => { lamps.push(mat(x, CITY.CURB, z, yaw + Math.PI)); pillars.push({ x, z, r: 0.25 }); });
    perimeter(r.x0, r.z0, r.x1, r.z1, 1.5, r.tt, (x, z) => {
      const sc = (7.5 + rnd() * 3) / 19.5; // árvores de 7,5 a 10,5 m
      trees.push(mat(x, CITY.CURB, z, rnd() * Math.PI, sc, sc, sc));
      pillars.push({ x, z, r: 0.45 });
    });
    // Um hidrante por quarteirão e lixeiras/bancos em lados alternados.
    perimeter(r.x0, r.z0, r.x1, r.z1, 0.6, [0.08], (x, z, yaw, side) => {
      if (side === ri % 4) { hydrants.push(mat(x, CITY.CURB, z, yaw)); pillars.push({ x, z, r: 0.3 }); }
    });
    perimeter(r.x0, r.z0, r.x1, r.z1, 0.6, [0.5], (x, z, yaw, side) => {
      if (side === (ri + 1) % 4) { bins.push(mat(x, CITY.CURB, z, yaw)); pillars.push({ x, z, r: 0.4 }); }
    });
    perimeter(r.x0, r.z0, r.x1, r.z1, 3.3, [0.5], (x, z, yaw, side) => {
      if (side === (ri + 2) % 4) {
        benches.push(mat(x, CITY.CURB, z, yaw + Math.PI));
        const along = side < 2;
        for (const o of [-1.6, 0, 1.6]) pillars.push({ x: along ? x + o : x, z: along ? z : z + o, r: 0.45 });
      }
    });
  });
  const A = assets.models;
  lods.push(new InstancedModel(ledLamp('hi'), ledLamp('lo'), lamps, 80, { castShadow: true }));
  lods.push(new InstancedModel(A.fire_hydrant, null, hydrants, 60, { castShadow: true }));
  lods.push(new InstancedModel(A.metal_trash_can, null, bins, 60, { castShadow: true }));
  lods.push(new InstancedModel(A.modular_street_seating, null, benches, 70, { castShadow: true }));
  for (const l of lods) group.add(l.group);

  const tw = assets.tree.width;
  const treeGeo = new THREE.PlaneGeometry(tw, tw).translate(0, tw / 2 - assets.tree.groundV * tw, 0);
  const treeMesh = new THREE.InstancedMesh(treeGeo, treeMaterial(assets.tree.texture), trees.length);
  // Sombra: a foto em cruz (não acompanha a câmera), com recorte das folhas.
  const half = assets.tree.texture.clone();
  half.repeat.set(0.5, 1); half.needsUpdate = true; // só a primeira foto do atlas
  treeMesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: half, alphaTest: 0.5 });
  trees.forEach((x, i) => treeMesh.setMatrixAt(i, x));
  treeMesh.castShadow = true;
  treeMesh.frustumCulled = false;
  group.add(treeMesh);

  // Sinalização horizontal: faixa dupla amarela, tracejado branco, linha de retenção e faixa de pedestres.
  const white = new Paint(), yellow = new Paint();
  const from = CITY.STOP_LINE + 0.3;
  for (const it of layout.intersections) {
    for (const arm of ['s', 'e'] as Arm[]) {
      if (!it.arms[arm]) continue;
      const v = ARM_VEC[arm], yaw = arm === 's' ? 0 : Math.PI / 2;
      const px = { x: v.z, z: v.x };
      const len = CITY.BLOCK + CITY.ROAD - 2 * from;
      const cx = it.x + v.x * (CITY.BLOCK + CITY.ROAD) / 2, cz = it.z + v.z * (CITY.BLOCK + CITY.ROAD) / 2;
      for (const o of [-0.15, 0.15]) yellow.add(cx + px.x * o, cz + px.z * o, len, 0.12, yaw);
      for (const o of [-3.5, 3.5]) for (let d = -len / 2 + 1.5; d < len / 2 - 1.5; d += 6) white.add(cx + px.x * o + v.x * (d + 1.5), cz + px.z * o + v.z * (d + 1.5), 3, 0.12, yaw);
    }
    for (const arm of ['n', 's', 'e', 'w'] as Arm[]) {
      if (!it.arms[arm]) continue;
      const a = ARM_VEC[arm], r = { x: a.z, z: -a.x };
      const yaw = arm === 'n' || arm === 's' ? 0 : Math.PI / 2;
      white.add(it.x + a.x * CITY.STOP_LINE + r.x * 3.5, it.z + a.z * CITY.STOP_LINE + r.z * 3.5, 0.45, 6.8, yaw);
      const mid = (CITY.CROSSWALK_FROM + CITY.CROSSWALK_TO) / 2, depth = CITY.CROSSWALK_TO - CITY.CROSSWALK_FROM;
      for (let o = -6.25; o <= 6.25; o += 1.25) white.add(it.x + a.x * mid + r.x * o, it.z + a.z * mid + r.z * o, depth, 0.6, yaw);
    }
  }
  group.add(white.build(0xf2f2ee), yellow.build(0xf2c230));

  return { group, lotMesh, lotIndex, signs: [signPost, signBoard], signIndex, signMatrices, pillars, megaSurface, lotY, lods };
}

/** Terrenos da metade norte do quarteirão olham para a rua do norte; os da metade sul, para a do sul. */
function facesNorth(l: Lot) {
  const n = CITY.LOTS_PER_SIDE;
  const no = Number(l.id.split('-')[3]) - 1;
  return Math.floor(no / n) < n / 2;
}
