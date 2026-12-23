import { CanvasTexture, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';

/** Gerador pseudoaleatório com semente: as texturas saem iguais em toda execução. */
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ruído de valor que emenda nas bordas. Devolve Float32Array size×size em 0..1. */
function tileNoise(size, cellCount, random) {
  const cells = Math.round(cellCount); // precisa ser inteiro para emendar nas bordas
  const grid = Float32Array.from({ length: cells * cells }, random);
  const out = new Float32Array(size * size);
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y += 1) {
    const gy = (y / size) * cells;
    const y0 = Math.floor(gy);
    const ty = smooth(gy - y0);
    const rowA = (y0 % cells) * cells;
    const rowB = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < size; x += 1) {
      const gx = (x / size) * cells;
      const x0 = Math.floor(gx);
      const tx = smooth(gx - x0);
      const a = x0 % cells;
      const b = (x0 + 1) % cells;
      const top = grid[rowA + a] * (1 - tx) + grid[rowA + b] * tx;
      const bottom = grid[rowB + a] * (1 - tx) + grid[rowB + b] * tx;
      out[y * size + x] = top * (1 - ty) + bottom * ty;
    }
  }
  return out;
}

function canvasOf(width, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function pixelsToTexture(size, write, { color, anisotropy }) {
  const canvas = canvasOf(size);
  const g = canvas.getContext('2d');
  const image = g.createImageData(size, size);
  for (let i = 0; i < size * size; i += 1) {
    write(i, image.data, i * 4);
    image.data[i * 4 + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = anisotropy;
  if (color) texture.colorSpace = SRGBColorSpace;
  return texture;
}

function normalFromHeight(height, size, strength, anisotropy) {
  return pixelsToTexture(
    size,
    (i, data, o) => {
      const x = i % size;
      const y = (i / size) | 0;
      const at = (px, py) => height[((py + size) % size) * size + ((px + size) % size)];
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const inv = 127.5 / Math.hypot(dx, dy, 1);
      data[o] = dx * inv + 127.5;
      data[o + 1] = -dy * inv + 127.5;
      data[o + 2] = inv + 127.5;
    },
    { anisotropy },
  );
}

/** Asfalto: agregado mineral claro sobre ligante escuro. Devolve { map, normalMap, roughnessMap }. */
export function makeAsphalt({ size, anisotropy }) {
  const random = seededRandom(11);
  const stones = tileNoise(size, size / 4, random);
  const grain = tileNoise(size, size / 2, random);
  const patches = tileNoise(size, 6, random);
  const height = new Float32Array(size * size);
  for (let i = 0; i < height.length; i += 1) height[i] = stones[i] * 0.65 + grain[i] * 0.35;
  return {
    map: pixelsToTexture(size, (i, d, o) => {
      const sparkle = height[i] > 0.72 ? (height[i] - 0.72) * 150 : 0;
      const v = 44 + height[i] * 30 + (patches[i] - 0.5) * 10 + sparkle;
      d[o] = v;
      d[o + 1] = v;
      d[o + 2] = v * 1.02;
    }, { color: true, anisotropy }),
    normalMap: normalFromHeight(height, size, 0.8, anisotropy),
    roughnessMap: pixelsToTexture(size, (i, d, o) => {
      d[o] = 0;
      d[o + 1] = 205 + height[i] * 50; // canal G = rugosidade
      d[o + 2] = 0;
    }, { anisotropy }),
  };
}

export function makeGrass({ size, anisotropy }) {
  const random = seededRandom(23);
  const blades = tileNoise(size, size / 3, random);
  const clumps = tileNoise(size, 24, random);
  const dry = tileNoise(size, 7, random);
  return {
    map: pixelsToTexture(size, (i, d, o) => {
      const light = 0.55 + blades[i] * 0.5 + (clumps[i] - 0.5) * 0.35;
      d[o] = (62 + dry[i] * 42) * light;
      d[o + 1] = (92 + dry[i] * 14) * light;
      d[o + 2] = (34 + dry[i] * 10) * light;
    }, { color: true, anisotropy }),
    normalMap: normalFromHeight(blades, size, 3, anisotropy),
  };
}

export function makeConcrete({ size, anisotropy }) {
  const random = seededRandom(37);
  const fine = tileNoise(size, size / 3, random);
  const stains = tileNoise(size, 9, random);
  return {
    map: pixelsToTexture(size, (i, d, o) => {
      const v = 118 + fine[i] * 24 + (stains[i] - 0.5) * 34;
      d[o] = v;
      d[o + 1] = v * 0.985;
      d[o + 2] = v * 0.95;
    }, { color: true, anisotropy }),
    normalMap: normalFromHeight(fine, size, 0.8, anisotropy),
  };
}

/** Textura desenhada com a API de canvas (letreiros, laterais de pneu, marcações). */
export function makeDrawing(width, height, draw, { anisotropy = 4 } = {}) {
  const canvas = canvasOf(width, height);
  draw(canvas.getContext('2d'), width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/**
 * Quebra a repetição visível de uma textura em áreas grandes, misturando a mesma imagem em duas escalas.
 * O custo é de uma leitura de textura a mais.
 */
export function breakTiling(material, { scale = 0.071, strength = 0.35 } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
        vec3 macroSample = texture2D( map, vMapUv * ${scale.toFixed(4)} ).rgb;
        float macroLight = dot( macroSample, vec3( 0.333 ) ) / max( 0.001, dot( textureLod( map, vec2( 0.5 ), 12.0 ).rgb, vec3( 0.333 ) ) );
        diffuseColor.rgb *= mix( 1.0, macroLight, ${strength.toFixed(3)} );
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `breakTiling:${scale}:${strength}`;
  return material;
}
