import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderChunk,
  Shape,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildKerb } from '../../geometry/kerb.js';
import { breakTiling, makeAsphalt, makeConcrete, makeDrawing, makeGrass, seededRandom } from '../../render/textures.js';
import { LAYOUT } from './layout.js';

/** Todas as funções devolvem objetos prontos para a cena; nenhuma toca na física. */

export function buildMaterials(quality) {
  const opts = { size: quality.textureSize, anisotropy: quality.anisotropy };
  return {
    asphalt: breakTiling(new MeshStandardMaterial({ ...makeAsphalt(opts), metalness: 0 })),
    grass: breakTiling(new MeshStandardMaterial({ ...makeGrass(opts), roughness: 0.95 }), { scale: 0.043, strength: 0.9 }),
    concrete: new MeshStandardMaterial({ ...makeConcrete(opts), roughness: 0.88 }),
    paint: new MeshStandardMaterial({ color: 0xdadad4, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    kerb: new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }),
    roadTyre: new MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.88 }),
    steel: new MeshStandardMaterial({ color: 0x8d949c, roughness: 0.34, metalness: 0.92 }),
    darkSteel: new MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.5, metalness: 0.7 }),
    orange: new MeshStandardMaterial({ color: 0xe8500f, roughness: 0.42, metalness: 0.1 }),
    foliage: makeFoliageMaterial(),
  };
}

/** Plano horizontal com UV em metros, para a textura ter escala real. */
function groundPlane(width, length, metersPerTile) {
  const g = new PlaneGeometry(width, length).rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (uv.getX(i) * width) / metersPerTile, (uv.getY(i) * length) / metersPerTile);
  return g;
}

export function buildGround(m) {
  const group = new Group();
  const { asphalt, grass } = LAYOUT;
  const road = new Mesh(groundPlane(asphalt.width, asphalt.length, 1.6), m.asphalt);
  road.position.z = asphalt.centerZ;
  const field = new Mesh(groundPlane(grass.size, grass.size, 3.2), m.grass);
  field.position.y = -grass.drop;
  for (const mesh of [road, field]) {
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Linhas pintadas a cada 10 m com a distância até a barreira: régua visual da escala 1 unidade = 1 metro. */
export function buildMarkings(m) {
  const { asphalt, tyreWall, sled } = LAYOUT;
  const group = new Group();
  const stripes = [];
  const stripe = (w, l, x, z) => stripes.push(new PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(x, 0.004, z));
  const face = tyreWall.z + tyreWall.radius * 3;
  const edge = asphalt.width / 2 - 0.5;
  const near = asphalt.centerZ + asphalt.length / 2;
  const far = asphalt.centerZ - asphalt.length / 2;
  for (const x of [-edge, edge]) stripe(0.15, asphalt.length - 1, x, asphalt.centerZ);
  for (const x of [-2.2, 2.2]) stripe(0.12, sled.startZ + 3 - face, x, (sled.startZ + 3 + face) / 2);
  const labels = [];
  for (let d = 10; face + d < near - 4; d += 10) {
    stripe(3.2, 0.12, 5, face + d);
    labels.push(d);
  }
  for (let x = -edge; x < edge; x += 2) stripe(1, 0.1, x + 0.5, far + 3);
  const lines = new Mesh(mergeGeometries(stripes), m.paint);
  lines.receiveShadow = true;
  group.add(lines);

  // Um único atlas com todos os números: uma textura e uma chamada de desenho.
  const cell = 64;
  const atlas = makeDrawing(256, cell * labels.length, (g) => {
    g.fillStyle = '#dadad4';
    g.font = '700 54px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    labels.forEach((d, i) => g.fillText(`${d} m`, 128, cell * (i + 0.54)));
  }, { anisotropy: 8 });
  const quads = labels.map((d, i) => {
    const q = new PlaneGeometry(2.8, 0.7).rotateX(-Math.PI / 2).translate(5, 0.005, face + d - 0.6);
    const uv = q.getAttribute('uv');
    for (let k = 0; k < uv.count; k += 1) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / labels.length);
    return q;
  });
  const numbers = new Mesh(
    mergeGeometries(quads),
    new MeshStandardMaterial({ map: atlas, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 }),
  );
  numbers.receiveShadow = true;
  group.add(numbers);
  return group;
}

export function buildKerbMesh(m) {
  const { kerb } = LAYOUT;
  const { positions, indices } = buildKerb(kerb);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setIndex(new BufferAttribute(indices, 1));
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  const pos = flat.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const [red, white] = [new Color(0xb01818), new Color(0xd9d7d0)];
  for (let i = 0; i < pos.count; i += 3) {
    const mid = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const c = Math.floor(mid / kerb.stripe) % 2 === 0 ? red : white;
    for (let k = 0; k < 3; k += 1) c.toArray(colors, (i + k) * 3);
  }
  flat.setAttribute('color', new BufferAttribute(colors, 3));
  const mesh = new Mesh(flat, m.kerb);
  mesh.position.set(kerb.x, 0, kerb.z);
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

export function buildRamp(m) {
  const { ramp } = LAYOUT;
  const run = ramp.length * Math.cos(ramp.angle);
  const rise = ramp.length * Math.sin(ramp.angle);
  const shape = new Shape([new Vector2(0, 0), new Vector2(run, 0), new Vector2(run, rise)]);
  const wedge = new ExtrudeGeometry(shape, { depth: ramp.width, bevelEnabled: false });
  // O perfil está em XY e a extrusão em +Z; gira para o perfil correr em +Z e a largura em X.
  wedge.rotateY(-Math.PI / 2);
  const uv = wedge.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
  const body = new Mesh(wedge, m.concrete);
  body.position.set(ramp.x + ramp.width / 2, 0, ramp.bottomZ);
  body.castShadow = body.receiveShadow = true;

  // Linhas de metro em metro e guias laterais na superfície inclinada.
  const marks = [];
  for (let s = 2; s < ramp.length - 1; s += 2) {
    marks.push(new PlaneGeometry(ramp.width - 0.5, s % 10 === 0 ? 0.12 : 0.04).rotateX(-Math.PI / 2).translate(0, 0.006, s));
  }
  for (const side of [-1, 1]) {
    marks.push(new PlaneGeometry(0.1, ramp.length - 0.4).rotateX(-Math.PI / 2).translate(side * (ramp.width / 2 - 0.2), 0.006, ramp.length / 2));
  }
  const lines = new Mesh(mergeGeometries(marks).rotateX(-ramp.angle), m.paint);
  lines.position.set(ramp.x, 0, ramp.bottomZ);
  lines.receiveShadow = true;
  const group = new Group();
  group.add(body, lines);
  return group;
}

/** Muro pré-moldado em blocos, com as juntas visíveis e uma faixa de publicidade fictícia. */
export function buildWall(m) {
  const { wall } = LAYOUT;
  const [b, t, h] = [wall.baseThickness / 2, wall.topThickness / 2, wall.height];
  const shape = new Shape([
    new Vector2(-b, 0), new Vector2(b, 0), new Vector2(b, 0.09), new Vector2(t + 0.07, 0.36),
    new Vector2(t, h), new Vector2(-t, h), new Vector2(-t - 0.07, 0.36), new Vector2(-b, 0.09),
  ]);
  const block = new ExtrudeGeometry(shape, { depth: wall.blockLength - 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  block.rotateY(Math.PI / 2);
  const uv = block.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) / 2, uv.getY(i) / 2);
  const mesh = new InstancedMesh(block, m.concrete, wall.blocks);
  const matrix = new Matrix4();
  for (let i = 0; i < wall.blocks; i += 1) {
    mesh.setMatrixAt(i, matrix.makeTranslation((i - wall.blocks / 2) * wall.blockLength + 0.025, 0, wall.z));
  }
  mesh.castShadow = mesh.receiveShadow = true;

  const width = wall.blocks * wall.blockLength;
  const banner = makeDrawing(2048, 64, (g, w, hpx) => {
    const brands = [['ÁPICE PNEUS', '#ffd200', '#111'], ['VOLTRA ENERGIA', '#0b5d4e', '#fff'], ['SERRA AZUL', '#1b3f94', '#fff'], ['NORTE LOG', '#e8500f', '#fff']];
    const n = 8;
    for (let i = 0; i < n; i += 1) {
      const [name, bg, fg] = brands[i % brands.length];
      g.fillStyle = bg;
      g.fillRect((i * w) / n, 0, w / n, hpx);
      g.fillStyle = fg;
      g.font = 'italic 900 27px "Arial Black", Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(name, ((i + 0.5) * w) / n, hpx * 0.54, (w / n) * 0.88);
    }
  }, { anisotropy: 8 });
  const board = new Mesh(new BoxGeometry(width, 0.9, 0.04), [m.darkSteel, m.darkSteel, m.darkSteel, m.darkSteel, new MeshStandardMaterial({ map: banner, roughness: 0.5 }), m.darkSteel]);
  board.position.set(0, h + 0.75, wall.z);
  board.castShadow = true;
  const posts = [];
  for (let i = 0; i <= wall.blocks; i += 1) {
    posts.push(new CylinderGeometry(0.035, 0.035, 1.25, 8).translate((i - wall.blocks / 2) * (wall.blockLength - 0.02), h + 0.6, wall.z - 0.06));
  }
  const group = new Group();
  group.add(mesh, board, new Mesh(mergeGeometries(posts), m.steel));
  return group;
}

/** Pneu de rua com sulcos, instanciado para a barreira. */
export function buildRoadTyres(m, count) {
  const { radius: R, width } = LAYOUT.tyreWall;
  const h = width / 2;
  const points = [[0.19, -h + 0.03], [0.2, -h + 0.008], [0.25, -h], [R - 0.03, -h + 0.006], [R - 0.004, -h + 0.028]];
  const grooves = 3;
  for (let i = 0; i < grooves; i += 1) {
    const y = -h + 0.05 + (i * (width - 0.1)) / (grooves - 1);
    points.push([R, y - 0.007], [R - 0.009, y - 0.005], [R - 0.009, y + 0.005], [R, y + 0.007]);
  }
  points.push([R - 0.004, h - 0.028], [R - 0.03, h - 0.006], [0.25, h], [0.2, h - 0.008], [0.19, h - 0.03]);
  const geometry = new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 28);
  const material = m.roadTyre.clone();
  material.side = 2; // o miolo oco aparece por cima da pilha
  const mesh = new InstancedMesh(geometry, material, count);
  // As fileiras da frente têm algumas colunas pintadas, como nas barreiras reais.
  const color = new Color();
  const { layers } = LAYOUT.tyreWall;
  for (let i = 0; i < count; i += 1) {
    const column = Math.floor(i / layers);
    mesh.setColorAt(i, color.set(column % 3 === 0 ? 0xffffff : 0x9a9a9a).multiplyScalar(column % 3 === 0 ? 9 : 1));
  }
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // as instâncias se espalham além do volume original
  return mesh;
}

/** Trenó de ensaio: esquis, estrutura tubular, lastro e bico de aço. Origem no centro do colisor. */
export function buildSledMesh(m) {
  const [W, H, L] = LAYOUT.sled.size;
  const tube = (r, len) => new CylinderGeometry(r, r, len, 14);
  const frame = [];
  for (const side of [-1, 1]) {
    const x = side * (W / 2 - 0.06);
    for (const y of [-H / 2 + 0.12, H / 2 - 0.04]) frame.push(tube(0.035, L - 0.3).rotateX(Math.PI / 2).translate(x, y, 0.05));
    for (let i = 0; i <= 5; i += 1) frame.push(tube(0.025, H - 0.16).translate(x, 0.04, -L / 2 + 0.25 + (i * (L - 0.45)) / 5));
    for (let i = 0; i < 5; i += 1) {
      const step = (L - 0.45) / 5;
      const a = Math.atan2(step, H - 0.16);
      frame.push(tube(0.016, Math.hypot(step, H - 0.16)).rotateX(i % 2 ? a : -a).translate(x, 0.04, -L / 2 + 0.25 + (i + 0.5) * step));
    }
  }
  for (let i = 0; i <= 5; i += 1) {
    frame.push(tube(0.028, W - 0.12).rotateZ(Math.PI / 2).translate(0, H / 2 - 0.04, -L / 2 + 0.25 + (i * (L - 0.45)) / 5));
  }
  const dark = [];
  for (const side of [-1, 1]) dark.push(new BoxGeometry(0.16, 0.09, L - 0.1).translate(side * (W / 2 - 0.1), -H / 2 + 0.045, 0));
  for (let i = 0; i < 4; i += 1) dark.push(new BoxGeometry(W - 0.5, 0.26, 0.46).translate(0, -0.03, -0.95 + i * 0.52));

  const noseShape = new Shape([
    new Vector2(-W / 2, -H / 2 + 0.02), new Vector2(W / 2, -H / 2 + 0.02), new Vector2(W / 2, H / 2 - 0.12),
    new Vector2(W / 2 - 0.12, H / 2), new Vector2(-W / 2 + 0.12, H / 2), new Vector2(-W / 2, H / 2 - 0.12),
  ]);
  const nose = new ExtrudeGeometry(noseShape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }).translate(0, 0, -L / 2 + 0.015);

  const rockets = [];
  const bells = [];
  for (const x of [-0.36, 0, 0.36]) {
    rockets.push(new CapsuleGeometry(0.13, 0.85, 6, 20).rotateX(Math.PI / 2).translate(x, 0.02, L / 2 - 0.62));
    bells.push(new CylinderGeometry(0.06, 0.12, 0.2, 20, 1, true).rotateX(-Math.PI / 2).translate(x, 0.02, L / 2 - 0.02));
  }
  const group = new Group();
  const bellMaterial = m.darkSteel.clone();
  bellMaterial.side = 2;
  for (const [parts, material] of [[frame, m.steel], [dark, m.darkSteel], [[nose], m.orange], [rockets, m.orange], [bells, bellMaterial]]) {
    const mesh = new Mesh(parts.length > 1 ? mergeGeometries(parts) : parts[0], material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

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

/** Mata em volta da área, para dar horizonte e noção de distância. Cada árvore são 3 planos cruzados. */
export function buildTrees(m) {
  const random = seededRandom(9);
  const group = new Group();
  const matrix = new Matrix4();
  const color = new Color();
  for (let kind = 0; kind < 3; kind += 1) {
    const planes = [0, 1, 2].map((i) => new PlaneGeometry(8.5, 8.5).translate(0, 4.1, 0).rotateY((i * Math.PI) / 3));
    const tree = mergeGeometries(planes);
    const uv = tree.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, (uv.getX(i) + kind) / 3);
    // Normais para cima e para fora: a copa recebe luz como volume, não como cartão.
    const pos = tree.getAttribute('position');
    const normal = tree.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 1) {
      const [x, y, z] = [pos.getX(i) * 0.5, 3 + pos.getY(i) * 0.3, pos.getZ(i) * 0.5];
      const inv = 1 / Math.hypot(x, y, z);
      normal.setXYZ(i, x * inv, y * inv, z * inv);
    }
    const count = 230;
    const mesh = new InstancedMesh(tree, m.foliage, count);
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const dist = 115 + random() ** 1.4 * 130;
      const s = 0.85 + random() * 1.1;
      matrix.makeRotationY(random() * 6).scale({ x: s * (0.9 + random() * 0.4), y: s, z: s });
      matrix.setPosition(Math.cos(angle) * dist, -0.2, -20 + Math.sin(angle) * dist);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setScalar(0.75 + random() * 0.4));
    }
    group.add(mesh);
  }
  return group;
}
