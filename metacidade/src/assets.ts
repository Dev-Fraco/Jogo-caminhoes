import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Peça de um modelo já "achatada": geometria em coordenadas do modelo + material. */
export interface ModelPart { geometry: THREE.BufferGeometry; material: THREE.Material; name: string }
export interface Model { parts: ModelPart[]; size: THREE.Vector3; min: THREE.Vector3 }

export const MODEL_NAMES = [
  'fire_hydrant', 'metal_trash_can', 'modular_street_seating', 'concrete_road_barrier',
  'car_hi', 'car_lo', 'Shelf_01', 'cardboard_box_01', 'Television_01', 'bleach_bottle', 'american_football',
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

export interface PbrSet { map: THREE.Texture; normalMap: THREE.Texture; aoRoughMetal: THREE.Texture }
export const TEXTURE_NAMES = ['asphalt', 'sidewalk', 'grass', 'wall', 'floor', 'wood', 'slab'] as const;
export type TexName = (typeof TEXTURE_NAMES)[number];

export interface Assets {
  models: Record<ModelName, Model>;
  tex: Record<TexName, PbrSet>;
  tree: { texture: THREE.Texture; width: number; groundV: number };
  sky: THREE.Texture;
  env: THREE.Texture;
}

const BASE = './assets/';

/** Variantes "envelhecidas"/duplicadas que vêm lado a lado em alguns modelos do Poly Haven. */
const SKIP_PART = /aged|rust/i;

function flattenModel(root: THREE.Object3D): Model {
  root.updateMatrixWorld(true);
  const parts: ModelPart[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    if (SKIP_PART.test(mat.name) || SKIP_PART.test(m.name)) return;
    const g = m.geometry.clone();
    // Modelos comprimidos (meshopt) guardam posições/normais como inteiros normalizados: converte para float
    // antes de aplicar a transformação, senão valores fora de [-1, 1] são cortados e o modelo "amassa".
    for (const name of Object.keys(g.attributes)) {
      const a = g.getAttribute(name) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
      if (!('isInterleavedBufferAttribute' in a && a.isInterleavedBufferAttribute) && (a as THREE.BufferAttribute).array instanceof Float32Array) continue;
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
      g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
    }
    g.applyMatrix4(m.matrixWorld);
    // Sem normais no arquivo (carro): calcula com "vinco" — quinas acima de 35° ficam duras, curvas ficam lisas.
    const geo = g.attributes.normal ? g : toCreasedNormals(g, THREE.MathUtils.degToRad(35));
    parts.push({ geometry: geo, material: mat, name: mat.name || m.name });
  });
  // Centraliza em x/z e apoia no chão (y = 0): todo modelo passa a ter a mesma origem.
  const box = new THREE.Box3();
  for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!); }
  const c = box.getCenter(new THREE.Vector3());
  for (const p of parts) { p.geometry.translate(-c.x, -box.min.y, -c.z); p.geometry.computeBoundingBox(); p.geometry.computeBoundingSphere(); }
  const size = box.getSize(new THREE.Vector3());
  return { parts, size, min: new THREE.Vector3(-size.x / 2, 0, -size.z / 2) };
}

export async function loadAssets(renderer: THREE.WebGLRenderer, onProgress: (f: number) => void): Promise<Assets> {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_u, loaded, total) => onProgress(loaded / total);
  const gltf = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const texLoader = new THREE.TextureLoader(manager);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const loadTex = (url: string, srgb: boolean) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });

  const modelsP = Promise.all(MODEL_NAMES.map(async (n) => [n, flattenModel((await gltf.loadAsync(`${BASE}models/${n}.glb`)).scene)] as const));
  const texP = Promise.all(TEXTURE_NAMES.map(async (n) => {
    const [map, normalMap, aoRoughMetal] = await Promise.all([
      loadTex(`${BASE}tex/${n}_diff.jpg`, true), loadTex(`${BASE}tex/${n}_nor.jpg`, false), loadTex(`${BASE}tex/${n}_arm.jpg`, false),
    ]);
    return [n, { map, normalMap, aoRoughMetal }] as const;
  }));
  const treeP = Promise.all([
    loadTex(`${BASE}tex/tree_impostor.webp`, true),
    fetch(`${BASE}tex/tree_impostor.json`).then((r) => r.json() as Promise<{ width: number; groundV: number }>),
  ]);
  const skyP = loadTex(`${BASE}sky/sky.jpg`, true).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; t.wrapS = THREE.ClampToEdgeWrapping; return t; });
  const envP = new RGBELoader(manager).loadAsync(`${BASE}sky/sky_1k.hdr`).then((hdr) => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose(); pmrem.dispose();
    return env;
  });

  const [models, tex, [treeTex, treeMeta], sky, env] = await Promise.all([modelsP, texP, treeP, skyP, envP]);
  treeTex.wrapS = treeTex.wrapT = THREE.ClampToEdgeWrapping;
  return {
    models: Object.fromEntries(models) as Record<ModelName, Model>,
    tex: Object.fromEntries(tex) as Record<TexName, PbrSet>,
    tree: { texture: treeTex, width: treeMeta.width, groundV: treeMeta.groundV },
    sky, env,
  };
}

/** Material PBR com as texturas repetidas `repeat` vezes (cada material tem suas próprias cópias de repetição). */
export function pbrMaterial(set: PbrSet, repeat: number, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const c = (t: THREE.Texture) => { const x = t.clone(); x.repeat.set(repeat, repeat); x.needsUpdate = true; return x; };
  const arm = c(set.aoRoughMetal);
  return new THREE.MeshStandardMaterial({
    map: c(set.map), normalMap: c(set.normalMap), roughnessMap: arm, metalnessMap: arm, aoMap: arm,
    roughness: 1, metalness: 1, ...extra,
  });
}

/**
 * Muitas cópias de um modelo, com dois níveis de detalhe: o modelo completo perto do jogador
 * e uma versão leve (ou nada) longe. Cada parte do modelo vira um InstancedMesh.
 */
export class InstancedModel {
  group = new THREE.Group();
  private hi: THREE.InstancedMesh[];
  private lo: THREE.InstancedMesh[];
  private lastUpdate = -1;
  private lastPos = new THREE.Vector3(1e9, 0, 0);

  constructor(hiModel: Model, loModel: Model | null, public matrices: THREE.Matrix4[], private near: number, opts: { castShadow?: boolean; materialFor?: (p: ModelPart) => THREE.Material } = {}) {
    const make = (m: Model, shadow: boolean) => m.parts.map((p) => {
      const im = new THREE.InstancedMesh(p.geometry, opts.materialFor?.(p) ?? p.material, Math.max(1, matrices.length));
      im.count = 0;
      im.castShadow = shadow; im.receiveShadow = true;
      im.frustumCulled = false;
      im.name = p.name;
      this.group.add(im);
      return im;
    });
    this.hi = make(hiModel, !!opts.castShadow);
    this.lo = loModel ? make(loModel, false) : [];
  }

  /** Redistribui as cópias entre perto/longe. Barato: só refaz quando o jogador anda alguns metros. */
  update(pos: THREE.Vector3, force = false) {
    if (!force && pos.distanceToSquared(this.lastPos) < 16) return;
    this.lastPos.copy(pos);
    const n2 = this.near * this.near;
    const p = new THREE.Vector3();
    let h = 0, l = 0;
    for (const m of this.matrices) {
      p.setFromMatrixPosition(m);
      const d2 = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
      if (d2 < n2) { for (const im of this.hi) im.setMatrixAt(h, m); h++; }
      else if (this.lo.length) { for (const im of this.lo) im.setMatrixAt(l, m); l++; }
    }
    for (const im of this.hi) { im.count = h; im.instanceMatrix.needsUpdate = true; }
    for (const im of this.lo) { im.count = l; im.instanceMatrix.needsUpdate = true; }
    this.lastUpdate = performance.now();
  }

  /** Acesso direto às partes (ex.: pintar a lataria dos carros). */
  parts(level: 'hi' | 'lo') { return level === 'hi' ? this.hi : this.lo; }
}
