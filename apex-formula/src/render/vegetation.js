import { Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, ShaderChunk } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeDrawing, seededRandom } from './textures.js';

function makeFoliageMaterial() {
  const material = new MeshStandardMaterial({ map: makeTreeAtlas(), color: 0xb4b4a8, alphaTest: 0.45, side: 2, roughness: 1 });
  // O padrão inverte a normal no verso do plano, o que deixaria metade de cada copa escura.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, 'float faceDirection = 1.0;'),
    );
  };
  return material;
}

/** Três silhuetas de árvore pintadas folha a folha, do escuro (interior) ao claro (copa voltada para o sol). */
function makeTreeAtlas() {
  const random = seededRandom(5);
  return makeDrawing(1536, 512, (g, w, h) => {
    const cell = w / 3;
    for (let t = 0; t < 3; t += 1) {
      const cx = cell * (t + 0.5);
      g.strokeStyle = '#3b3026';
      g.lineWidth = 13;
      g.beginPath();
      g.moveTo(cx, h);
      g.lineTo(cx + 6, h * 0.55);
      g.stroke();
      const lumps = Array.from({ length: 15 }, () => {
        const a = random() * Math.PI * 2;
        const d = Math.sqrt(random());
        return { x: cx + Math.cos(a) * d * cell * 0.29, y: h * 0.42 + Math.sin(a) * d * h * 0.24, r: cell * (0.09 + random() * 0.08) };
      });
      for (let layer = 0; layer < 3; layer += 1) {
        for (const lump of lumps) {
          for (let i = 0; i < 230; i += 1) {
            const a = random() * Math.PI * 2;
            const d = Math.sqrt(random()) * lump.r * (1.12 - layer * 0.2);
            const x = lump.x + Math.cos(a) * d;
            const y = lump.y + Math.sin(a) * d - layer * lump.r * 0.22;
            const shade = 15 + layer * 8 + (1 - y / h) * 9 + random() * 7;
            g.fillStyle = `hsl(${84 + random() * 22} ${30 + random() * 14}% ${shade}%)`;
            g.beginPath();
            g.ellipse(x, y, 3 + random() * 4, 1.8 + random() * 2, random() * 3, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
    }
  });
}

/**
 * Árvores instanciadas: cada uma são 3 planos cruzados, com uma de três silhuetas.
 * @param {{ x: number, y: number, z: number, height: number }[]} trees
 */
export function buildForest(trees) {
  const material = makeFoliageMaterial();
  const random = seededRandom(9);
  const group = new Group();
  const matrix = new Matrix4();
  const color = new Color();
  for (let kind = 0; kind < 3; kind += 1) {
    const planes = [0, 1, 2].map((i) => new PlaneGeometry(1, 1).translate(0, 0.48, 0).rotateY((i * Math.PI) / 3));
    const tree = mergeGeometries(planes);
    const uv = tree.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, (uv.getX(i) + kind) / 3);
    // Normais para cima e para fora: a copa recebe luz como volume, não como cartão.
    const pos = tree.getAttribute('position');
    const normal = tree.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 1) {
      const [x, y, z] = [pos.getX(i) * 4, 3 + pos.getY(i) * 2.5, pos.getZ(i) * 4];
      const inv = 1 / Math.hypot(x, y, z);
      normal.setXYZ(i, x * inv, y * inv, z * inv);
    }
    const own = trees.filter((_, i) => i % 3 === kind);
    const mesh = new InstancedMesh(tree, material, own.length);
    own.forEach((t, i) => {
      // As silhuetas ocupam ~85% da altura da imagem.
      const h = t.height / 0.85;
      const w = h * (0.9 + random() * 0.35);
      matrix.makeRotationY(random() * 6).scale({ x: w, y: h, z: w }).setPosition(t.x, t.y - 0.2, t.z);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setScalar(0.75 + random() * 0.4));
    });
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}
