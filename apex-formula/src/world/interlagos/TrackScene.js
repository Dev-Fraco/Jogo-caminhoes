import { BufferAttribute, BufferGeometry, Color, Fog, Group, Mesh, MeshStandardMaterial, RingGeometry, Sphere, Vector3 } from 'three';
import { makeGroundMaterials } from '../../render/groundMaterial.js';
import { TerrainMesh } from '../../render/TerrainMesh.js';
import { buildForest } from '../../render/vegetation.js';
import { TrackPhysics } from '../../track/TrackPhysics.js';
import { buildWhitePaint } from '../../track/geometry.js';
import { buildPitPaint } from '../../track/pitGeometry.js';
import { loadTextures, loadTrack } from '../../track/loadTrack.js';
import { brakeBoardsOf } from '../../track/brakeBoards.js';
import { buildBoards } from './boardsView.js';
import { StructuresView } from './StructuresView.js';
import { TrackInspector } from './TrackInspector.js';

const METERS_PER_TILE = 1.6;
const KERB_COLORS = [0xe0b416, 0xe4e2d8, 0x2c8a57, 0xe4e2d8];

function toGeometry({ positions, indices }, { flat = false, uv = false } = {}) {
  let g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  if (uv) {
    const map = new Float32Array((positions.length / 3) * 2);
    for (let i = 0; i < map.length / 2; i += 1) map.set([positions[i * 3] / METERS_PER_TILE, positions[i * 3 + 2] / METERS_PER_TILE], i * 2);
    g.setAttribute('uv', new BufferAttribute(map, 2));
  }
  g.setIndex(new BufferAttribute(indices, 1));
  if (flat) g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/** Divide a pista em gomos para a câmera descartar o que está fora do quadro. As normais vêm da malha inteira, sem emenda. */
function splitRoad(geometry, { road, shoulder }, pieces) {
  const group = new Group();
  const index = geometry.getIndex();
  const positions = geometry.getAttribute('position');
  const quads = index.count / 6;
  const columns = 14; // quadriláteros por seção: 9 pontos medidos + 3 de acostamento de cada lado
  const rows = quads / columns;
  for (let p = 0; p < pieces; p += 1) {
    const a = Math.floor((p * rows) / pieces) * columns * 6;
    const b = Math.floor(((p + 1) * rows) / pieces) * columns * 6;
    const g = new BufferGeometry();
    // Atributos compartilhados na memória; só os índices mudam.
    for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
    g.boundingSphere = new Sphere().setFromPoints(gather(positions, index.array, a, b));
    // Dentro de cada gomo, primeiro os quadriláteros do asfalto e depois os do acostamento.
    const [inside, outside] = [[], []];
    for (let i = a; i < b; i += 6) {
      const column = (i / 6) % columns;
      (column >= 3 && column < 11 ? inside : outside).push(...index.array.subarray(i, i + 6));
    }
    g.setIndex(new BufferAttribute(new Uint32Array([...inside, ...outside]), 1));
    g.addGroup(0, inside.length, 0);
    g.addGroup(inside.length, outside.length, 1);
    const mesh = new Mesh(g, [road, shoulder]);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

function gather(positions, indices, a, b) {
  return Array.from({ length: b - a }, (_, i) => new Vector3().fromBufferAttribute(positions, indices[a + i]));
}

/** Cenário de um circuito: carrega os dados, monta colisão e desenho e oferece a volta de inspeção. */
export class TrackScene {
  name = 'track';
  cameraSetting = 'trackCamera';

  constructor({ physics, graphics, base }) {
    this.physics = physics;
    this.graphics = graphics;
    this.base = base;
    this.root = new Group();
  }

  async init() {
    const [{ data, photo, surface }, textures] = await Promise.all([loadTrack(this.base), loadTextures()]);
    this.track = data;
    this.inspector = new TrackInspector(data);
    const solid = new TrackPhysics(this.physics, data);
    solid.build();

    this.materials = makeGroundMaterials({ photo, surface, sizeX: data.sizeX, sizeZ: data.sizeZ, quality: this.graphics.quality, textures });
    this.#markBorder();
    this.terrain = new TerrainMesh({
      heights: solid.carved, columns: data.columns, rows: data.rows, step: data.terrainStep,
      sizeX: data.sizeX, sizeZ: data.sizeZ, material: this.materials.terrain, metersPerTile: METERS_PER_TILE,
    });
    const paint = new Mesh(
      toGeometry(buildWhitePaint(data)),
      new MeshStandardMaterial({ color: 0xd6d6d0, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }),
    );
    paint.receiveShadow = true;
    const structures = new StructuresView({ walls: solid.walls, structures: solid.structures, quality: this.graphics.quality });
    const { corners, boards } = brakeBoardsOf(data, solid.walls);
    this.corners = corners;
    this.root.add(buildBoards(boards));
    this.root.add(...this.#pitLane(solid.pit, paint.material), structures.object);
    this.root.add(this.terrain.object, this.road = splitRoad(toGeometry(solid.road, { uv: true }).setAttribute('border', this.border), this.materials, 24), paint, this.#kerbs(solid.kerbs), this.#trees(textures.trees), this.#horizon());
    this.graphics.scene.add(this.root);
    this.graphics.scene.fog = new Fog(0xb4c4d2, 600, 5200);
  }

  /** Marca no asfalto o trilho por onde os carros passam: mais escuro de borracha e o primeiro a secar. */
  markGroove(line) {
    const { track } = this;
    const columns = 15;
    const values = new Float32Array(track.count * columns);
    for (let i = 0; i < track.count; i += 1) {
      const offset = line.sample(line.offset, i * track.step);
      for (let j = 0; j < 9; j += 1) {
        const u = (j - 4) / 4; // 1 = borda direita
        const lateral = u <= 0 ? -u * track.left[i] : -u * track.right[i];
        values[i * columns + 3 + j] = Math.min(1, Math.max(0, 1 - (Math.abs(lateral - offset) - 1.2) / 2.3));
      }
    }
    const attribute = new BufferAttribute(values, 1);
    for (const mesh of this.road.children) mesh.geometry.setAttribute('groove', attribute);
  }

  /** Distância (m) de cada ponto do asfalto até a borda: o desenho do piso traça a faixa branca com ela. */
  #markBorder() {
    const { track } = this;
    const columns = 15;
    const values = new Float32Array(track.count * columns);
    for (let i = 0; i < track.count; i += 1) {
      const [l, r] = [track.left[i], track.right[i]];
      for (let j = 0; j < 9; j += 1) values[i * columns + 3 + j] = j === 4 ? Math.min(l, r) : j < 4 ? (l * j) / 4 : (r * (8 - j)) / 4;
    }
    this.border = new BufferAttribute(values, 1);
  }

  #pitLane(pit, white) {
    const g = toGeometry(pit, { uv: true });
    g.setAttribute('border', new BufferAttribute(new Float32Array(pit.positions.length / 3).fill(99), 1)); // sem faixa na borda
    g.addGroup(0, pit.pavedCount, 0);
    g.addGroup(pit.pavedCount, pit.indices.length - pit.pavedCount, 1);
    const paint = buildPitPaint(this.track);
    const concrete = new MeshStandardMaterial({ color: 0x8f8e89, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const meshes = [new Mesh(g, [this.materials.road, this.materials.shoulder]), new Mesh(toGeometry(paint.concrete), concrete), new Mesh(toGeometry(paint.white), white)];
    for (const mesh of meshes) mesh.receiveShadow = true;
    return meshes;
  }

  #kerbs(kerbs) {
    const g = toGeometry(kerbs, { flat: true });
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    const palette = KERB_COLORS.map((c) => new Color(c));
    kerbs.stripes.forEach((stripe, t) => { for (let k = 0; k < 3; k += 1) palette[stripe].toArray(colors, (t * 3 + k) * 3); });
    g.setAttribute('color', new BufferAttribute(colors, 3));
    const mesh = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -5 }));
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Posição e altura de cada árvore vêm do levantamento a laser. */
  #trees(image) {
    const { trees } = this.track;
    const list = [];
    for (let i = 0; i < trees.length; i += 4) list.push({ x: trees[i] / 10, z: trees[i + 1] / 10, y: trees[i + 2] / 10, height: trees[i + 3] / 10 });
    return buildForest(list, { image, anisotropy: this.graphics.quality.anisotropy });
  }

  /** Fora da área medida não há dados: um chão neutro que some na névoa, só para não aparecer o vazio. */
  #horizon() {
    const g = new RingGeometry(560, 5200, 64, 1).rotateX(-Math.PI / 2);
    const mesh = new Mesh(g, new MeshStandardMaterial({ color: 0x5c6650, roughness: 1 }));
    const heights = this.track.terrain;
    let low = Infinity;
    for (const h of heights) low = Math.min(low, h);
    mesh.position.y = low - 0.5;
    return mesh;
  }

  fixedUpdate(dt) {
    this.inspector.step(dt);
  }

  update(_dt, alpha) {
    this.inspector.interpolate(alpha);
    this.terrain.update(this.graphics.camera.position, this.graphics.level === 'low' ? 0.6 : 1);
  }

  dispose() {
    this.graphics.scene.remove(this.root);
    this.root.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); } });
    this.materials?.dispose();
  }
}
