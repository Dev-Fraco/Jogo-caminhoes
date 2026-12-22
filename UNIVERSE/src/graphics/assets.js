/** Texturas: URLs resolvidas pelo empacotador e carga assíncrona com decodificação fora da thread principal. */
import * as THREE from 'three';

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
  tex.wrapS = THREE.RepeatWrapping;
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
/** Bytes de vídeo com mipmaps, para o orçamento do streaming. */
export const textureBytes = (width, kind) => width * (width / 2) * (kind === 'mask' ? 1 : 4) * 1.34;

export function solidTexture(r, g, b, srgb = false) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
