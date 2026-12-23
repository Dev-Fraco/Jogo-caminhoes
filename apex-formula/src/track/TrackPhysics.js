import RAPIER from '@dimforge/rapier3d-compat';
import { LAYER, collisionGroups } from '../config/physics.js';
import { buildKerbs, buildRoad, carveTerrain } from './geometry.js';
import { buildPitLane } from './pitGeometry.js';
import { buildStructures } from './structures.js';
import { layoutWalls, wallBlocks } from './walls.js';

/** Colisores fixos do circuito: piso em malha exata, terreno em campo de alturas, muros em blocos e construções em malha. */
export class TrackPhysics {
  constructor(physics, track) {
    this.physics = physics;
    this.track = track;
    this.road = buildRoad(track);
    this.kerbs = buildKerbs(track);
    this.carved = carveTerrain(track);
    this.pit = buildPitLane(track);
    this.walls = layoutWalls(track);
    this.structures = buildStructures(track);
  }

  build() {
    const { physics, track } = this;
    const add = (desc, surface, layer = LAYER.TRACK) => (
      physics.createStatic(physics.withSurface(desc, surface).setCollisionGroups(collisionGroups(layer, 0xffff)), { surface })
    );
    // Sem isto, corpos deslizando "tropeçam" nas arestas internas entre triângulos vizinhos, mesmo em piso liso.
    const smooth = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES;
    add(RAPIER.ColliderDesc.trimesh(this.road.positions, this.road.indices, smooth), 'asphalt');
    add(RAPIER.ColliderDesc.trimesh(this.kerbs.positions, this.kerbs.indices, smooth), 'kerb');
    // Piso e acostamento da faixa de boxes são colisores separados, porque a aderência é diferente.
    add(RAPIER.ColliderDesc.trimesh(this.pit.positions, this.pit.indices.slice(0, this.pit.pavedCount), smooth), 'asphalt');
    add(RAPIER.ColliderDesc.trimesh(this.pit.positions, this.pit.indices.slice(this.pit.pavedCount), smooth), 'grass');
    for (const { x, y, z, yaw, half, surface } of wallBlocks(this.walls)) {
      add(RAPIER.ColliderDesc.cuboid(...half).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }), surface, LAYER.BARRIER);
    }
    for (const part of Object.values(this.structures)) {
      if (part.solid) add(RAPIER.ColliderDesc.trimesh(part.positions, part.indices), 'concrete', LAYER.BARRIER);
    }
    // O Rapier espera colunas (eixo X) em sequência, cada uma percorrendo Z.
    const heights = new Float32Array(this.carved.length);
    for (let c = 0; c < track.columns; c += 1) {
      for (let r = 0; r < track.rows; r += 1) heights[c * track.rows + r] = this.carved[r * track.columns + c];
    }
    const size = { x: (track.columns - 1) * track.terrainStep, y: 1, z: (track.rows - 1) * track.terrainStep };
    add(
      RAPIER.ColliderDesc.heightfield(track.rows - 1, track.columns - 1, heights, size)
        .setTranslation((size.x - track.sizeX) / 2, 0, (size.z - track.sizeZ) / 2),
      'grass',
    );
  }
}
