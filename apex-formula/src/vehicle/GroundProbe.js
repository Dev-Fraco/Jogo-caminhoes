import { LAYER, collisionGroups } from '../config/physics.js';
import { TYRE_SURFACES } from '../config/car.js';

const FLOOR = collisionGroups(0xffff, LAYER.TRACK);
const REACH = 1.7;

/**
 * Mede o chão sob um pneu com dois raios, um de cada lado da banda (um só, no meio, nos adversários). O plano resultante vale por um passo inteiro.
 * Dois raios também evitam que a borda fina de uma zebra apareça como um degrau instantâneo.
 */
export class GroundProbe {
  constructor(physics, surfaceAt = null, rays = 2) {
    this.spots = rays === 1 ? [0] : [-0.5, 0.5];
    this.physics = physics;
    this.surfaceAt = surfaceAt;
    this.ray = new physics.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.side = [{}, {}];
  }

  /**
   * @param {object} out recebe hit, distance, nx, ny, nz, grip, rolling, surface
   * @param {number[]} o origem do raio; `a` eixo lateral e `u` eixo para cima do carro
   */
  read(out, ox, oy, oz, ax, ay, az, ux, uy, uz, halfWidth) {
    let count = 0;
    out.distance = 0;
    out.nx = out.ny = out.nz = out.grip = out.rolling = 0;
    for (const s of this.spots) {
      const k = s * halfWidth * 2 * 0.7;
      const hit = this.#cast(ox + ax * k, oy + ay * k, oz + az * k, ux, uy, uz)
        // Um raio exatamente sobre a emenda entre triângulos pode escapar: tenta de novo 1 cm ao lado.
        ?? this.#cast(ox + ax * k + 0.013, oy + ay * k, oz + az * k + 0.017, ux, uy, uz);
      if (!hit) continue;
      count += 1;
      out.distance += hit.timeOfImpact;
      out.nx += hit.normal.x;
      out.ny += hit.normal.y;
      out.nz += hit.normal.z;
      const id = this.#surface(hit, ox + ax * k, oz + az * k);
      out.surface = id;
      out.grip += TYRE_SURFACES[id].grip;
      out.rolling += TYRE_SURFACES[id].rolling;
    }
    out.hit = count > 0;
    if (!count) return out;
    out.distance /= count;
    out.grip /= count;
    out.rolling /= count;
    const inv = 1 / Math.hypot(out.nx, out.ny, out.nz);
    out.nx *= inv;
    out.ny *= inv;
    out.nz *= inv;
    return out;
  }

  #cast(x, y, z, ux, uy, uz) {
    const { ray } = this;
    ray.origin.x = x;
    ray.origin.y = y;
    ray.origin.z = z;
    ray.dir.x = -ux;
    ray.dir.y = -uy;
    ray.dir.z = -uz;
    return this.physics.world.castRayAndGetNormal(ray, REACH, true, undefined, FLOOR);
  }

  /** Pista e terreno são malhas grandes que misturam pisos: em cada ponto vale o mapa de superfícies do circuito. */
  #surface(hit, x, z) {
    const id = this.physics.infoOf(hit.collider.handle)?.surface ?? 'asphalt';
    const refined = id !== 'kerb' && this.surfaceAt ? this.surfaceAt(x, z) : id;
    return refined in TYRE_SURFACES ? refined : 'asphalt';
  }
}
