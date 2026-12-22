/**
 * Planta da nave e caminhada. Lógica pura: a geometria (Quarters.js) e a colisão usam os mesmos números.
 * Eixos da nave em metros: −Z à frente, +X à direita, piso em FLOOR.
 */
import { clamp } from '../core/vec3.js';

export const FLOOR = -0.35, EYE = 1.66, BODY = 0.2;
/** Contorno interno (x, y), do piso ao teto, lado direito; o esquerdo é espelhado. */
export const PROFILE = Object.freeze([[1.95, FLOOR], [2.12, 0.42], [1.74, 1.34], [0.98, 1.76], [0, 1.88]]);

/** Cômodos: área livre de paredes [x0, x1] × [z0, z1]. */
export const ROOMS = Object.freeze([
  { id: 'cabine', name: 'Cabine', x: [-1.02, 1.02], z: [-5.75, -3.94], lamp: [0, 1.8, -5.2] },
  { id: 'sala', name: 'Sala comum', x: [-1.75, 1.75], z: [-3.82, 0.12], lamp: [0, 1.62, -1.8] },
  { id: 'dormitorio', name: 'Dormitório', x: [-1.75, 1.75], z: [0.28, 3.92], lamp: [0, 1.62, 2.1] },
  { id: 'laboratorio', name: 'Laboratório e reator', x: [-1.75, 1.75], z: [4.08, 6.6], lamp: [0, 1.62, 5.1] },
]);
/** Portas de correr nos anteparos: abrem sozinhas quando alguém se aproxima. */
export const DOOR_HALF = 0.45, DOOR_TOP = 1.55;
export const DOORS = Object.freeze([-3.88, 0.2, 4.0].map((z) => ({ z })));
const DOORWAYS = DOORS.map(({ z }) => ({ x: [-DOOR_HALF, DOOR_HALF], z: [z - 0.5, z + 0.5] }));

/** Móveis: [tipo, x0, x1, y0, y1, z0, z1]. */
export const FURNITURE = Object.freeze([
  ['mesa', 0.92, 1.9, 0.30, 0.36, -2.55, -1.35], ['banco', 0.92, 1.9, FLOOR, 0.10, -3.15, -2.72], ['banco', 0.92, 1.9, FLOOR, 0.10, -1.18, -0.75],
  ['bancada', -1.98, -1.25, FLOOR, 0.52, -3.3, -0.7],
  ['beliche', -1.98, -1.05, FLOOR, 1.05, 0.7, 2.75], ['cama', 1.05, 1.98, FLOOR, 0.10, 0.7, 2.75],
  ['armario', -1.74, -1.2, FLOOR, 1.25, 3.0, 3.86], ['armario', 1.2, 1.74, FLOOR, 1.25, 3.0, 3.86],
  ['estacao', -1.98, -1.2, FLOOR, 0.42, 4.35, 6.1], ['racks', 1.3, 1.74, FLOOR, 1.25, 4.35, 5.7], ['reator', -0.55, 0.55, FLOOR, 1.7, 5.9, 6.6],
]);
/** Janelas laterais: [lado, z0, z1], no trecho inclinado da parede. */
export const WINDOWS = Object.freeze([[1, -2.75, -1.15], [1, 1.0, 2.5], [-1, 4.7, 5.8]]);
export const SEAT = Object.freeze([0, -6.35]);
const SEAT_REACH = 1.6;

const inside = (r, x, z, m) => x >= r.x[0] + m && x <= r.x[1] - m && z >= r.z[0] + m && z <= r.z[1] - m;
/** Pode haver uma pessoa em (x, z)? */
export function free(x, z) {
  // Nas passagens só as laterais prendem; à frente e atrás a área continua no cômodo vizinho.
  const open = ROOMS.some((r) => inside(r, x, z, BODY)) || DOORWAYS.some((d) => x >= d.x[0] + BODY && x <= d.x[1] - BODY && z >= d.z[0] && z <= d.z[1]);
  return open && !FURNITURE.some(([, x0, x1, , , z0, z1]) => x > x0 - BODY && x < x1 + BODY && z > z0 - BODY && z < z1 + BODY);
}
export const roomAt = (z) => ROOMS.find((r) => z < r.z[1] + 0.08) ?? ROOMS.at(-1);

export class Walker {
  constructor() { this.active = false; this.doors = DOORS.map(() => 0); this.reset(); }
  reset() { this.x = 0; this.z = -5.3; this.vx = this.vz = 0; this.yaw = Math.PI; this.pitch = 0; this.stride = 0; }
  stand() { this.reset(); this.active = true; }
  sit() { this.active = false; }
  get canSit() { return this.active && Math.hypot(this.x - SEAT[0], this.z - SEAT[1]) < SEAT_REACH; }
  get room() { return this.active ? roomAt(this.z) : ROOMS[0]; }
  /**
   * @param {{x:number, z:number, run:boolean, yaw:number, pitch:number}} c lado (+ direita), frente (+), giro acumulado da vista
   * @returns {boolean} true no quadro em que um pé toca o piso
   */
  update(dt, c) {
    for (let i = 0; i < DOORS.length; i++) {
      const near = this.active && Math.abs(this.z - DOORS[i].z) < 1.25 && Math.abs(this.x) < 1.3;
      this.doors[i] = clamp(this.doors[i] + (near ? 1 : -1) * dt * 2.6, 0, 1);
    }
    if (!this.active) return false;
    this.yaw += c.yaw; this.pitch = clamp(this.pitch + c.pitch, -1.35, 1.35);
    const l = Math.max(1, Math.hypot(c.x, c.z)), speed = c.run ? 2.6 : 1.45, s = Math.sin(this.yaw), k = Math.cos(this.yaw);
    const wx = ((c.x * k - c.z * s) / l) * speed, wz = ((-c.x * s - c.z * k) / l) * speed, r = 1 - Math.exp(-dt * 10);
    this.vx += (wx - this.vx) * r; this.vz += (wz - this.vz) * r;
    // Passos curtos por eixo: desliza na parede e nunca atravessa um móvel, mesmo com quadro longo.
    const n = Math.max(1, Math.ceil((Math.max(Math.abs(this.vx), Math.abs(this.vz)) * dt) / 0.05));
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const dx = (this.vx * dt) / n, dz = (this.vz * dt) / n;
      if (free(this.x + dx, this.z)) { this.x += dx; moved += Math.abs(dx); } else this.vx = 0;
      if (this.#passes(this.z + dz) && free(this.x, this.z + dz)) { this.z += dz; moved += Math.abs(dz); } else this.vz = 0;
    }
    const before = Math.floor(this.stride / 0.72); this.stride += moved;
    return Math.floor(this.stride / 0.72) !== before;
  }
  /** Porta ainda fechada segura quem chega. */
  #passes(z) {
    return !DOORS.some((d, i) => this.doors[i] < 0.7 && Math.abs(z - d.z) < BODY + 0.05 && Math.abs(z - d.z) < Math.abs(this.z - d.z));
  }
  /** Olhos, com o leve balanço do passo. */
  eye(bob = 1) {
    const p = (this.stride / 0.72) * Math.PI, v = Math.min(1, Math.hypot(this.vx, this.vz) / 1.4) * bob;
    return [this.x + Math.cos(p) * 0.008 * v, FLOOR + EYE - Math.abs(Math.sin(p)) * 0.022 * v, this.z];
  }
}
