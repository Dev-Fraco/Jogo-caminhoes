/** Materiais PBR da nave, com microtextura gerada (sem arquivos externos). */
import * as THREE from 'three';

/** Mapa de rugosidade: grão fino e riscos leves, para o metal não parecer plástico. */
function grain(size, seed, streak) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < size; y++) {
    const row = rnd() * streak;
    for (let x = 0; x < size; x++) {
      const v = 150 + row + rnd() * 60, k = (y * size + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.anisotropy = 4;
  return t;
}
export function makeMaterials() {
  const fine = grain(256, 7, 10), brushed = grain(256, 91, 70);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    shell: std({ color: 0x33373b, roughness: 0.85, metalness: 0.15, roughnessMap: fine, bumpMap: fine, bumpScale: 0.25, side: THREE.DoubleSide }),
    lining: std({ color: 0x8d9092, roughness: 0.95, metalness: 0.0, roughnessMap: fine, bumpMap: fine, bumpScale: 0.35, side: THREE.DoubleSide }),
    frame: std({ color: 0x5b6064, roughness: 0.6, metalness: 0.75, roughnessMap: brushed }),
    dark: std({ color: 0x15171a, roughness: 0.75, metalness: 0.2, roughnessMap: fine }),
    rubber: std({ color: 0x0c0d0e, roughness: 0.95, metalness: 0 }),
    hull: std({ color: 0xb9bcbe, roughness: 0.55, metalness: 0.45, roughnessMap: brushed }),
    tiles: std({ color: 0x1b1d20, roughness: 0.9, metalness: 0.1, roughnessMap: fine, bumpMap: fine, bumpScale: 0.4 }),
    accent: std({ color: 0xc9a25a, roughness: 0.5, metalness: 0.6 }),
    glass: new THREE.MeshBasicMaterial({ color: 0x1a2429, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false }),
  };
}
