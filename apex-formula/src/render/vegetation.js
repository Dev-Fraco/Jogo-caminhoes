import { Color, Group, InstancedMesh, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, ShaderChunk, Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seededRandom } from './textures.js';

const SPECIES = 2; // linhas do atlas
const VIEWS = 3; // colunas: a mesma árvore vista de três lados
/** Parte da célula que a árvore ocupa na vertical, por espécie. */
const FILL = [0.88, 0.82];

function makeFoliageMaterial(image, anisotropy) {
  const map = Object.assign(new Texture(image), { flipY: false, colorSpace: SRGBColorSpace, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy, needsUpdate: true });
  // alphaToCoverage usa o antisserrilhado da placa: a borda das folhas fica macia sem precisar ordenar as árvores.
  const material = new MeshStandardMaterial({ map, alphaTest: 0.4, alphaToCoverage: true, side: 2, roughness: 1, envMapIntensity: 0.5 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      // De longe a redução da imagem apaga folhas finas; devolver a opacidade mantém a copa cheia.
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 texel = vMapUv * vec2( textureSize( map, 0 ) );
        float level = 0.5 * log2( max( 1.0, max( dot( dFdx( texel ), dFdx( texel ) ), dot( dFdy( texel ), dFdy( texel ) ) ) ) );
        diffuseColor.a *= 1.0 + 0.3 * level;`)
      // O padrão inverte a normal no verso do plano, o que deixaria metade de cada copa escura.
      .replace('#include <normal_fragment_begin>', ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, 'float faceDirection = 1.0;'));
  };
  return material;
}

/**
 * Árvores instanciadas: 3 planos cruzados, cada um com a foto da mesma árvore vista daquele lado.
 * @param {{ x: number, y: number, z: number, height: number }[]} trees
 * @param {{ image: ImageBitmap, anisotropy: number }} options
 */
export function buildForest(trees, { image, anisotropy }) {
  const material = makeFoliageMaterial(image, anisotropy);
  const random = seededRandom(9);
  const group = new Group();
  const matrix = new Matrix4();
  const color = new Color();
  for (let kind = 0; kind < SPECIES; kind += 1) {
    const planes = Array.from({ length: VIEWS }, (_, i) => {
      const plane = new PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((i * Math.PI) / VIEWS);
      const uv = plane.getAttribute('uv');
      // Uma folga de 3 pixels: a redução da imagem não pode puxar a árvore vizinha.
      for (let k = 0; k < uv.count; k += 1) uv.setXY(k, (i + 0.006 + uv.getX(k) * 0.988) / VIEWS, (kind + 0.006 + (1 - uv.getY(k)) * 0.988) / SPECIES);
      return plane;
    });
    const tree = mergeGeometries(planes);
    // Normais para cima e para fora: a copa recebe luz como volume, não como cartão.
    const pos = tree.getAttribute('position');
    const normal = tree.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 1) {
      const [x, y, z] = [pos.getX(i) * 4, 3 + pos.getY(i) * 2.5, pos.getZ(i) * 4];
      const inv = 1 / Math.hypot(x, y, z);
      normal.setXYZ(i, x * inv, y * inv, z * inv);
    }
    const own = trees.filter((_, i) => (i % 5 < 3 ? 0 : 1) === kind);
    const mesh = new InstancedMesh(tree, material, own.length);
    own.forEach((t, i) => {
      const h = t.height / FILL[kind];
      const w = h * (0.9 + random() * 0.3);
      matrix.makeRotationY(random() * 6).scale({ x: w, y: h, z: w }).setPosition(t.x, t.y - 0.2, t.z);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setRGB(1.05, 1.4, 0.75).multiplyScalar(0.9 + random() * 0.45));
    });
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}
