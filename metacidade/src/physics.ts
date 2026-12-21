import * as CANNON from 'cannon-es';
import { CITY } from './config';
import type { CityLayout } from './city/layout';
import type { Pillar } from './city/buildCity';

export const PLAYER_RADIUS = 0.35;

/** Física do mundo (cannon-es): chão, meio-fios, jogador, objetos soltos, carros e construções. */
export class Physics {
  world = new CANNON.World({ gravity: new CANNON.Vec3(0, -15, 0) });
  player: CANNON.Body;
  private grid = new Map<string, Pillar[]>();
  private readonly cell = 8;
  private playerMat = new CANNON.Material('player');
  private groundMat = new CANNON.Material('ground');
  propMat = new CANNON.Material('prop');

  constructor(layout: CityLayout, pillars: Pillar[]) {
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    (this.world.solver as CANNON.GSSolver).iterations = 8;
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.playerMat, this.groundMat, { friction: 0, restitution: 0 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.propMat, this.groundMat, { friction: 0.5, restitution: 0.25 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.playerMat, this.propMat, { friction: 0.1, restitution: 0.1 }));

    const ground = new CANNON.Body({ mass: 0, material: this.groundMat, shape: new CANNON.Plane() });
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(ground);

    // Quarteirões (calçadas elevadas): o jogador sobe o meio-fio, objetos batem nele.
    for (const b of layout.blocks) {
      if (b.mega) continue;
      this.addStaticBox((b.x0 + b.x1) / 2, CITY.CURB / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2, CITY.CURB / 2, (b.z1 - b.z0) / 2);
    }
    const m = layout.mega, s = CITY.SIDEWALK;
    this.addStaticBox(m.cx, CITY.CURB / 2, m.cz, m.w / 2 + s, CITY.CURB / 2, m.d / 2 + s);

    this.player = new CANNON.Body({
      mass: 70, material: this.playerMat, shape: new CANNON.Sphere(PLAYER_RADIUS), fixedRotation: true, linearDamping: 0, allowSleep: false,
    });
    this.world.addBody(this.player);

    for (const p of pillars) {
      const key = this.key(p.x, p.z);
      const arr = this.grid.get(key) ?? [];
      arr.push(p);
      this.grid.set(key, arr);
    }
  }

  addStaticBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0): CANNON.Body {
    const b = new CANNON.Body({ mass: 0, material: this.groundMat, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) });
    b.position.set(x, y, z);
    if (yaw) b.quaternion.setFromEuler(0, yaw, 0);
    this.world.addBody(b);
    return b;
  }

  private key(x: number, z: number) { return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`; }

  /** Está pisando em algo? (raio curto para baixo a partir do centro da esfera) */
  grounded(): boolean {
    const from = this.player.position;
    const res = new CANNON.RaycastResult();
    this.world.raycastClosest(from, new CANNON.Vec3(from.x, from.y - PLAYER_RADIUS - 0.12, from.z), { skipBackfaces: true }, res);
    return res.hasHit && res.body !== this.player;
  }

  /** Empurra o jogador para fora de postes, árvores e placas (colisão 2D barata, sem milhares de corpos na física). */
  resolvePillars() {
    const p = this.player.position;
    const cx = Math.floor(p.x / this.cell), cz = Math.floor(p.z / this.cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const pl of this.grid.get(`${cx + i},${cz + j}`) ?? []) {
        const dx = p.x - pl.x, dz = p.z - pl.z, min = pl.r + PLAYER_RADIUS;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), push = (min - d) / d;
        p.x += dx * push; p.z += dz * push;
        // Tira a parte da velocidade que vai contra o poste.
        const nx = dx / d, nz = dz / d, vn = this.player.velocity.x * nx + this.player.velocity.z * nz;
        if (vn < 0) { this.player.velocity.x -= vn * nx; this.player.velocity.z -= vn * nz; }
      }
    }
  }

  step(dt: number) {
    this.world.step(1 / 72, dt, 4);
    this.resolvePillars();
  }
}
