import { makeMesh, primitive, roadMesh, type MeshData } from './geometry';
import { M4, Vec3 } from './math';
import type { Component, GameObjectData } from './scene';
import { newId } from './scene';

export interface AssetData { id: string; name: string; kind: 'texture' | 'model' | 'prefab'; /** data: URL, ou o objeto no caso de prefab */ data: any }
export type TextureSource = { width: number; height: number; pixels: Uint8Array } | ImageBitmap;

export const BUILTIN_TEXTURES = ['Asfalto', 'Grama', 'Terra', 'Concreto', 'Madeira', 'Chapa', 'Xadrez', 'Faixa de estrada'];

/** Ruído de valor que se repete sem emenda. */
function tileNoise(size: number, seed: number) {
  const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  return (u: number, v: number, freq: number, octaves: number) => {
    let sum = 0, amp = 0.5, tot = 0;
    for (let o = 0; o < octaves; o++) {
      const x = (u / size) * freq, y = (v / size) * freq, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), h = (a: number, b: number) => hash((a % freq) + o * 57, b % freq);
      sum += amp * ((h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy);
      tot += amp; amp *= 0.5; freq *= 2;
    }
    return sum / tot;
  };
}

/** Texturas procedurais: RGB multiplica a cor do material; A guarda a altura (vira relevo no shader). */
export function builtinTexture(name: string): TextureSource {
  const n = 256, px = new Uint8Array(n * n * 4), noise = tileNoise(n, name.length * 3.7 + name.charCodeAt(0));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let r = 1, g = 1, b = 1, h = 0.5;
    const fine = noise(x, y, 64, 2), mid = noise(x, y, 8, 4);
    if (name === 'Asfalto') { h = fine; r = g = b = 0.62 + fine * 0.3 + mid * 0.12; }
    else if (name === 'Grama') { const blade = noise(x, y, 96, 1); h = blade; const k = 0.42 + blade * 0.32 + mid * 0.3; r = k * (0.9 + mid * 0.2); g = k; b = k * 0.85; }
    else if (name === 'Terra') { h = mid; r = 0.5 + mid * 0.5; g = r * 0.97; b = r * 0.92; }
    else if (name === 'Concreto') { const joint = x < 3 || y < 3; h = joint ? 0 : 0.7 + fine * 0.15; r = g = b = joint ? 0.5 : 0.78 + mid * 0.16 + fine * 0.06; }
    else if (name === 'Madeira') {
      const plank = Math.floor(y / 64), edge = y % 64 < 2 || (x + plank * 97) % 256 < 2, grain = noise((x + plank * 60) % n, (y * 8) % n, 8, 4);
      h = edge ? 0 : 0.6 + grain * 0.25; const k = edge ? 0.35 : 0.62 + grain * 0.3 + ((plank * 7) % 4) * 0.04; r = k; g = k * 0.95; b = k * 0.88;
    } else if (name === 'Chapa') { const w = Math.sin((x / n) * Math.PI * 2 * 8); h = 0.5 + w * 0.5; r = g = b = 0.86 + w * 0.06 + fine * 0.05; }
    else if (name === 'Xadrez') { r = g = b = (x < n / 2) !== (y < n / 2) ? 1 : 0.55; }
    else if (name === 'Faixa de estrada') { // padrão brasileiro: amarelo no centro, branco nas bordas
      const u = x / n, k = 0.09 + fine * 0.05 + mid * 0.03, wear = 0.8 + fine * 0.2;
      r = g = b = k; h = fine;
      if (Math.abs(u - 0.06) < 0.011 || Math.abs(u - 0.94) < 0.011) r = g = b = 0.85 * wear;
      else if (Math.abs(u - 0.5) < 0.011 && y < n * 0.5) { r = 0.9 * wear; g = 0.62 * wear; b = 0.05; }
    }
    const i = (y * n + x) * 4;
    // cores já em linear -> guarda em sRGB
    const s = (c: number) => 255 * Math.min(1, c) ** (name === 'Faixa de estrada' ? 1 / 2.2 : 1);
    px[i] = s(r); px[i + 1] = s(g); px[i + 2] = s(b); px[i + 3] = h * 255;
  }
  return { width: n, height: n, pixels: px };
}

/** Lê um .glb: malhas e imagens ficam em memória; a hierarquia vira objetos da cena. Só modelos estáticos, sem compressão. */
export async function parseGLB(buf: ArrayBuffer, assetId: string) {
  const dv = new DataView(buf);
  if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('O arquivo não é um .glb válido.');
  let json: any = null, bin: ArrayBuffer | null = null;
  for (let at = 12; at < buf.byteLength;) {
    const len = dv.getUint32(at, true), type = dv.getUint32(at + 4, true), chunk = buf.slice(at + 8, at + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk)); else if (type === 0x004e4942) bin = chunk;
    at += 8 + len;
  }
  const bad = (json.extensionsRequired ?? []).find((e: string) => /draco|meshopt|basisu/i.test(e));
  if (bad) throw new Error(`Este .glb usa compressão (${bad}), que o motor ainda não lê. Exporte sem compressão.`);
  const COMP: Record<number, [number, (d: DataView, o: number) => number, number]> = {
    5120: [1, (d, o) => d.getInt8(o), 127], 5121: [1, (d, o) => d.getUint8(o), 255], 5122: [2, (d, o) => d.getInt16(o, true), 32767],
    5123: [2, (d, o) => d.getUint16(o, true), 65535], 5125: [4, (d, o) => d.getUint32(o, true), 1], 5126: [4, (d, o) => d.getFloat32(o, true), 1],
  };
  const read = (i: number) => {
    const a = json.accessors[i], k = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as any)[a.type], [size, get, norm] = COMP[a.componentType], out = new Float64Array(a.count * k);
    if (a.bufferView === undefined) return out;
    const bv = json.bufferViews[a.bufferView], d = new DataView(bin!), start = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = bv.byteStride || size * k;
    for (let e = 0; e < a.count; e++) for (let c = 0; c < k; c++) out[e * k + c] = get(d, start + e * stride + c * size) / (a.normalized ? norm : 1);
    return out;
  };
  const meshes = new Map<string, MeshData>(), textures = new Map<string, ImageBitmap>();
  (json.meshes ?? []).forEach((m: any, mi: number) => m.primitives.forEach((p: any, pi: number) => {
    if ((p.mode ?? 4) !== 4) return;
    const pos = read(p.attributes.POSITION), n = pos.length / 3, idx = p.indices !== undefined ? read(p.indices) : Float64Array.from({ length: n }, (_, i) => i);
    const uv = p.attributes.TEXCOORD_0 !== undefined ? read(p.attributes.TEXCOORD_0) : null;
    let nor = p.attributes.NORMAL !== undefined ? read(p.attributes.NORMAL) : null;
    if (!nor) {
      nor = new Float64Array(n * 3);
      for (let i = 0; i < idx.length; i += 3) {
        const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]].map((k) => new Vec3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2])), f = b.sub(a).cross(c.sub(a));
        for (const k of [idx[i], idx[i + 1], idx[i + 2]]) { nor[k * 3] += f.x; nor[k * 3 + 1] += f.y; nor[k * 3 + 2] += f.z; }
      }
    }
    const v = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) v.set([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv ? uv[i * 2] : 0, uv ? uv[i * 2 + 1] : 0], i * 8);
    meshes.set(`glb:${assetId}:${mi}:${pi}`, makeMesh(v, idx));
  }));
  await Promise.all((json.images ?? []).map(async (img: any, i: number) => {
    if (img.bufferView === undefined) return;
    const bv = json.bufferViews[img.bufferView];
    const blob = new Blob([new Uint8Array(bin!, bv.byteOffset ?? 0, bv.byteLength)], { type: img.mimeType });
    textures.set(`glb:${assetId}:img${i}`, await createImageBitmap(blob, { premultiplyAlpha: 'none' }));
  }));
  const hex = (c: number[]) => '#' + c.slice(0, 3).map((v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('');
  const renderer = (mi: number, pi: number) => {
    const m = json.materials?.[json.meshes[mi].primitives[pi].material] ?? {}, pbr = m.pbrMetallicRoughness ?? {}, base = pbr.baseColorFactor ?? [1, 1, 1, 1];
    const tex = pbr.baseColorTexture && json.textures[pbr.baseColorTexture.index], t = tex?.extensions?.EXT_texture_webp?.source ?? tex?.source, key = t !== undefined ? `glb:${assetId}:img${t}` : '';
    return { type: 'MeshRenderer', enabled: true, props: {
      mesh: `glb:${assetId}:${mi}:${pi}`, color: hex(base), texture: textures.has(key) ? key : '', uvMode: 'UV', bump: 0, ...(m.alphaMode === 'MASK' ? { cutout: true } : {}),
      // Sem textura de metal/aspereza, o padrão do glTF (metal = 1) ficaria preto: usa valores neutros.
      metallic: pbr.metallicRoughnessTexture ? 0 : pbr.metallicFactor ?? 0, roughness: pbr.metallicRoughnessTexture ? 0.7 : pbr.roughnessFactor ?? 0.7,
      opacity: m.alphaMode === 'BLEND' ? base[3] : 1, emission: hex(m.emissiveFactor ?? [0, 0, 0]) } };
  };
  const blank = (name: string): GameObjectData => ({ id: newId(), name, active: true, pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], components: [], children: [] });
  const node = (i: number): GameObjectData => {
    const n = json.nodes[i], g = blank(n.name || `Parte ${i}`);
    if (n.matrix) { const m = new Float32Array(n.matrix); g.pos = M4.position(m).toArray(); g.rot = M4.rotationOf(m).toArray(); g.scl = M4.scaleOf(m).toArray(); }
    else { g.pos = n.translation ?? g.pos; g.rot = n.rotation ?? g.rot; g.scl = n.scale ?? g.scl; }
    if (n.mesh !== undefined) {
      const count = json.meshes[n.mesh].primitives.length;
      if (count === 1) g.components.push(renderer(n.mesh, 0));
      else for (let p = 0; p < count; p++) { const c = blank(`${g.name} (${p + 1})`); c.components.push(renderer(n.mesh, p)); g.children.push(c); }
    }
    for (const c of n.children ?? []) g.children.push(node(c));
    return g;
  };
  const root = blank('Modelo'), sc = json.scenes?.[json.scene ?? 0];
  root.children = (sc?.nodes ?? (json.nodes ?? []).map((_: any, i: number) => i)).map(node);
  return { meshes, textures, root };
}

/** Todos os recursos do projeto. O renderizador pergunta por chave; o que ainda não carregou volta indefinido. */
export class Assets {
  list: AssetData[] = [];
  private meshes = new Map<string, MeshData>();
  private textures = new Map<string, TextureSource>();
  private models = new Map<string, GameObjectData>();
  private roads = new WeakMap<Component, { key: string; mesh: MeshData }>();
  /** Aumenta quando uma textura muda, para o renderizador saber que precisa reenviar. */
  version = 0;

  async load(list: AssetData[]) {
    this.list = [];
    this.meshes.clear(); this.textures.clear(); this.models.clear(); this.version++;
    const errors: string[] = [];
    for (const a of list) try { await this.add(a); } catch (e) { errors.push(`${a.name}: ${(e as Error).message}`); }
    return errors;
  }
  async add(a: AssetData) {
    if (a.kind === 'texture') this.textures.set(`tex:${a.id}`, await createImageBitmap(dataUrlToBlob(a.data)));
    if (a.kind === 'model') {
      const m = await parseGLB(await dataUrlToBlob(a.data).arrayBuffer(), a.id);
      m.meshes.forEach((v, k) => this.meshes.set(k, v));
      m.textures.forEach((v, k) => this.textures.set(k, v));
      m.root.name = a.name.replace(/\.glb$/i, '');
      this.models.set(a.id, m.root);
    }
    this.list.push(a);
    this.version++;
  }
  remove(id: string) { this.list = this.list.filter((a) => a.id !== id); }
  model(id: string) { return this.models.get(id); }
  mesh(key: string) { return primitive(key) ?? this.meshes.get(key); }
  meshName(key: string) { return key.startsWith('glb:') ? (this.list.find((a) => a.id === key.split(':')[1])?.name ?? 'Modelo ausente') : key; }
  texture(key: string): TextureSource | undefined {
    if (!this.textures.has(key) && BUILTIN_TEXTURES.includes(key)) this.textures.set(key, builtinTexture(key));
    return this.textures.get(key);
  }
  road(c: Component): MeshData {
    const key = JSON.stringify([c.props.width, c.props.closed, c.props.detail, c.gameObject.children.map((p) => [p.active, p.position])]);
    let r = this.roads.get(c);
    if (r?.key !== key) this.roads.set(c, (r = { key, mesh: roadMesh(c.gameObject, c.props) }));
    return r!.mesh;
  }
}

export function dataUrlToBlob(url: string) {
  const [head, body] = url.split(','), raw = atob(body), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return new Blob([out], { type: head.slice(5).split(';')[0] });
}
