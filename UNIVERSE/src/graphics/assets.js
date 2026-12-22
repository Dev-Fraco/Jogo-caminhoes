/** Texturas: URLs resolvidas pelo empacotador e carga assíncrona com decodificação fora da thread principal. */
import * as THREE from 'three';
import { readTile } from './tileSource.js';

const urls = import.meta.glob('../../assets/planets/*.webp', { eager: true, query: '?url', import: 'default' });
export const planetTextureUrl = (name) => {
  const u = urls[`../../assets/planets/${name}.webp`];
  if (!u) throw new Error(`Textura ausente: ${name}`);
  return u;
};
const loader = new THREE.ImageBitmapLoader();
loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

/** @param {'srgb'|'mask'|'rgb'} kind 'mask' usa um canal só (¼ da memória de vídeo) */
export async function loadTexture(renderer, name, kind) {
  const image = await loader.loadAsync(planetTextureUrl(name));
  const tex = new THREE.Texture(image);
  tex.flipY = false;                                   // já invertida na decodificação
  tex.wrapS = THREE.RepeatWrapping; if (kind === 'rgb') tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (kind === 'srgb') tex.colorSpace = THREE.SRGBColorSpace;
  if (kind === 'mask') { tex.format = THREE.RedFormat; tex.unpackAlignment = 1; }
  tex.needsUpdate = true;
  renderer.initTexture(tex);                           // envia já, não no primeiro desenho
  image.close?.();
  return tex;
}
/** Blocos de terreno: arquivos em public/, endereçados por nome (public/terrain/index.json lista os que existem). */
const publicUrl = (path) => new URL(path, document.baseURI).href;
let packs = null;                                      // só existe em builds empacotados (tools/pack-terrain.mjs)
export function terrainSource(body, kind, key) {
  const p = packs?.[body]?.[kind]?.[key];
  if (p) return { url: publicUrl(`terrain/${body}-${kind}-${p[0]}.bin`), offset: p[1], length: p[2] };
  return { url: publicUrl(`terrain/${body}/${kind}/${key}.${kind === 'h' ? 'bin' : 'webp'}`) };
}
export const TILE_BYTES = 512 * 512 * 4 * 1.34;
export async function loadTerrainIndex() {
  const r = await fetch(publicUrl('terrain/index.json'));
  if (!r.ok) throw new Error(`Índice do terreno indisponível (${r.status})`);
  const { packs: table, ...index } = await r.json();
  packs = table ?? null;
  return index;
}
export async function loadTileTexture(renderer, source) {
  const image = await createImageBitmap(new Blob([await readTile(source)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), tex = new THREE.Texture(image);
  tex.flipY = false;                                   // linha 0 = v mínimo do bloco
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  renderer.initTexture(tex);
  image.close?.();
  return tex;
}
export function reliefTexture(renderer, data) {
  const tex = new THREE.DataTexture(data, 512, 512);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  renderer.initTexture(tex);
  return tex;
}

/** Bytes de vídeo com mipmaps, para o orçamento do streaming. */
export const textureBytes = (width, kind) => width * (width / 2) * (kind === 'mask' ? 1 : 4) * 1.34;

export function solidTexture(r, g, b, srgb = false) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
