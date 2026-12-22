import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { UploadedAsset } from './types';

/** Onde ficam os arquivos enviados. No protótipo: IndexedDB do navegador. Na versão real: armazenamento na nuvem (CDN). */
export interface BlobStore {
  put(id: string, blob: Blob): Promise<void>;
  get(id: string): Promise<Blob | null>;
  delete(id: string): Promise<void>;
}

export class IdbBlobStore implements BlobStore {
  private db: Promise<IDBDatabase | null>;
  /** Se o navegador bloquear o IndexedDB, os arquivos ficam só na memória (somem ao recarregar). */
  private fallback = new MemoryBlobStore();
  constructor(name = 'metacidade-arquivos') {
    this.db = new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('blobs');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }).catch(() => null);
  }
  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.db;
    return new Promise((res, rej) => {
      const req = fn(db!.transaction('blobs', mode).objectStore('blobs'));
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
  }
  async put(id: string, blob: Blob) { if (!(await this.db)) return this.fallback.put(id, blob); await this.tx('readwrite', (s) => s.put(blob, id)); }
  async get(id: string) { if (!(await this.db)) return this.fallback.get(id); return (await this.tx<Blob | undefined>('readonly', (s) => s.get(id))) ?? null; }
  async delete(id: string) { if (!(await this.db)) return this.fallback.delete(id); await this.tx('readwrite', (s) => s.delete(id)); }
}

export class MemoryBlobStore implements BlobStore {
  private m = new Map<string, Blob>();
  async put(id: string, blob: Blob) { this.m.set(id, blob); }
  async get(id: string) { return this.m.get(id) ?? null; }
  async delete(id: string) { this.m.delete(id); }
}

export const MODEL_EXTS = ['glb', 'gltf', 'fbx', 'obj', '3ds'];
export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp'];
export const extOf = (name: string) => (name.split('.').pop() ?? '').toLowerCase();

let gltf: GLTFLoader | null = null;
function gltfLoader() {
  if (!gltf) {
    const draco = new DRACOLoader().setDecoderPath('./draco/');
    gltf = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  }
  return gltf;
}

/** Lê o arquivo de modelo 3D em qualquer formato aceito. */
async function parseModel(buf: ArrayBuffer, ext: string): Promise<THREE.Object3D> {
  switch (ext) {
    case 'glb': case 'gltf':
      try { return (await gltfLoader().parseAsync(buf, '')).scene; }
      catch (e) { throw new Error(ext === 'gltf' ? 'Não deu para ler o GLTF. Envie em .glb (arquivo único) ou com texturas embutidas.' : `Não deu para ler o GLB: ${(e as Error).message}`); }
    case 'fbx': return new FBXLoader().parse(buf, '');
    case 'obj': {
      const obj = new OBJLoader().parse(new TextDecoder().decode(buf));
      // OBJ sem .mtl vem branco "chapado": usa um material neutro com reflexo.
      obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ color: 0xb0b0b0, roughness: 0.6 }); });
      return obj;
    }
    case '3ds': return new TDSLoader().parse(buf, '');
    default: throw new Error('Formato não aceito. Use GLB, GLTF, FBX, OBJ ou 3DS.');
  }
}

export interface ModelInfo { object: THREE.Object3D; triangles: number; size: [number, number, number]; unitNote: string }

/**
 * Prepara o modelo: conta triângulos, corrige a unidade (muitos arquivos FBX/3DS vêm em centímetros
 * ou milímetros), centraliza e apoia no chão. Medidas finais em metros.
 */
export function normalizeModel(object: THREE.Object3D): ModelInfo {
  let triangles = 0;
  object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
    m.castShadow = m.receiveShadow = true;
  });
  const wrap = new THREE.Group();
  wrap.add(object);
  let box = new THREE.Box3().setFromObject(wrap);
  let size = box.getSize(new THREE.Vector3());
  let max = Math.max(size.x, size.y, size.z);
  if (!isFinite(max) || max <= 0) throw new Error('O modelo está vazio.');
  let unitNote = '';
  let k = 1;
  if (max > 60) { k = max > 6000 ? 0.001 : 0.01; unitNote = k === 0.01 ? 'medidas em centímetros convertidas para metros' : 'medidas em milímetros convertidas para metros'; }
  else if (max < 0.02) { k = 1 / max; unitNote = 'modelo muito pequeno: ajustado para 1 m'; }
  object.scale.multiplyScalar(k);
  wrap.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(wrap);
  const c = box.getCenter(new THREE.Vector3());
  object.position.x -= c.x; object.position.z -= c.z; object.position.y -= box.min.y;
  size = box.getSize(new THREE.Vector3());
  max = Math.max(size.x, size.y, size.z);
  return { object: wrap, triangles: Math.round(triangles), size: [size.x, size.y, size.z], unitNote };
}

export async function inspectModelFile(file: Blob, ext: string): Promise<ModelInfo> {
  return normalizeModel(await parseModel(await file.arrayBuffer(), ext));
}

export async function inspectImageFile(file: Blob): Promise<{ aspect: number }> {
  const bmp = await createImageBitmap(file);
  const aspect = bmp.width / bmp.height;
  bmp.close();
  return { aspect };
}

/** Carrega (uma vez) os arquivos enviados e devolve cópias prontas para pôr na cena. */
export class UserAssets {
  private models = new Map<string, Promise<THREE.Object3D>>();
  private textures = new Map<string, Promise<THREE.Texture>>();
  constructor(public store: BlobStore) {}

  async model(a: UploadedAsset): Promise<THREE.Object3D> {
    let p = this.models.get(a.id);
    if (!p) {
      p = this.store.get(a.id).then(async (blob) => {
        if (!blob) throw new Error(`Arquivo ${a.name} não encontrado neste aparelho.`);
        return (await inspectModelFile(blob, a.ext)).object;
      });
      this.models.set(a.id, p);
    }
    return (await p).clone();
  }

  texture(a: UploadedAsset): Promise<THREE.Texture> {
    let p = this.textures.get(a.id);
    if (!p) {
      p = this.store.get(a.id).then(async (blob) => {
        if (!blob) throw new Error(`Imagem ${a.name} não encontrada neste aparelho.`);
        const url = URL.createObjectURL(blob);
        try {
          const t = await new THREE.TextureLoader().loadAsync(url);
          t.colorSpace = THREE.SRGBColorSpace;
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 4;
          return t;
        } finally { URL.revokeObjectURL(url); }
      });
      this.textures.set(a.id, p);
    }
    return p;
  }

  forget(id: string) { this.models.delete(id); this.textures.delete(id); }
}
