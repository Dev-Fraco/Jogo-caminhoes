import RAPIER from '@dimforge/rapier3d-compat';
import { LAYER, collisionGroups } from '../config/physics.js';
import { buildKerbs, buildRoad, carveTerrain } from './geometry.js';

/** Colisores fixos do circuito: asfalto e zebras em malha exata, terreno em campo de alturas. */
export class TrackPhysics {
  constructor(physics, track) {
    this.physics = physics;
    this.track = track;
    this.road = buildRoad(track);
    this.kerbs = buildKerbs(track);
    this.carved = carveTerrain(track);
  }

  build() {
    const { physics, track } = this;
    const groups = collisionGroups(LAYER.TRACK, 0xffff);
    const add = (desc, surface) => physics.createStatic(physics.withSurface(desc, surface).setCollisionGroups(groups), { surface });
    add(RAPIER.ColliderDesc.trimesh(this.road.positions, this.road.indices), 'asphalt');
    add(RAPIER.ColliderDesc.trimesh(this.kerbs.positions, this.kerbs.indices), 'kerb');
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
