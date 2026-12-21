import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { carWorld, spawnCars, stepCars, type Car } from './trafficSim';
import type { Physics } from '../physics';
import type { Model } from '../assets';

const NEAR = 70;

interface Level { meshes: THREE.InstancedMesh[]; body: THREE.InstancedMesh | null; tail: THREE.InstancedMesh | null; idx: number[] }

/** Carros reais (modelo 3D com dois níveis de detalhe) que respeitam semáforo, fila e pedestres. */
export class Traffic {
  group = new THREE.Group();
  cars: Car[];
  private hi: Level;
  private lo: Level;
  private phys: CANNON.Body[] = [];
  private lastV: number[];
  /** O modelo aponta para -z; o jogo considera a frente em +z. */
  private flip: number;

  constructor(count: number, physics: Physics, hiModel: Model, loModel: Model, frontIsPlusZ = false) {
    this.cars = spawnCars(count);
    this.flip = frontIsPlusZ ? 0 : Math.PI;
    this.hi = this.level(hiModel, true);
    this.lo = this.level(loModel, false);
    for (const c of this.cars) {
      void c;
      const b = new CANNON.Body({ type: CANNON.Body.KINEMATIC, mass: 0, shape: new CANNON.Box(new CANNON.Vec3(1.0, 0.62, 2.25)) });
      physics.world.addBody(b);
      this.phys.push(b);
    }
    this.lastV = this.cars.map((c) => c.v);
    this.sync(0, new THREE.Vector3());
  }

  private level(model: Model, shadows: boolean): Level {
    const n = this.cars.length;
    let body: THREE.InstancedMesh | null = null, tail: THREE.InstancedMesh | null = null;
    const meshes = model.parts.map((p) => {
      let material = p.material;
      const isBody = /Body_Color/i.test(p.name), isTail = /Taillight/i.test(p.name);
      if (isBody) material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
      if (isTail) material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const im = new THREE.InstancedMesh(p.geometry, material, n);
      im.frustumCulled = false;
      im.castShadow = shadows; im.receiveShadow = shadows;
      im.count = 0;
      if (isBody) { body = im; this.cars.forEach((c, i) => im.setColorAt(i, new THREE.Color(c.color))); }
      if (isTail) { tail = im; for (let i = 0; i < n; i++) im.setColorAt(i, new THREE.Color(0x400000)); }
      this.group.add(im);
      return im;
    });
    return { meshes, body, tail, idx: [] };
  }

  update(dt: number, t: number, player: THREE.Vector3) {
    stepCars(this.cars, dt, t, [{ x: player.x, z: player.z }]);
    this.sync(dt, player);
  }

  private sync(dt: number, player: THREE.Vector3) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    const red = new THREE.Color(0xff1010).multiplyScalar(2), dim = new THREE.Color(0x500000);
    let h = 0, l = 0;
    this.cars.forEach((c, i) => {
      const w = carWorld(c);
      m.compose(new THREE.Vector3(w.x, 0, w.z), q.setFromEuler(e.set(0, w.yaw + this.flip, 0)), one);
      const near = (w.x - player.x) ** 2 + (w.z - player.z) ** 2 < NEAR * NEAR;
      const L = near ? this.hi : this.lo, slot = near ? h++ : l++;
      for (const im of L.meshes) im.setMatrixAt(slot, m);
      // As cores por instância seguem o "slot", então são regravadas a cada quadro.
      L.body?.setColorAt(slot, new THREE.Color(c.color));
      const braking = c.v < this.lastV[i] - 0.01 || c.v < 0.3;
      L.tail?.setColorAt(slot, braking ? red : dim);
      this.lastV[i] = c.v;
      const b = this.phys[i];
      const vx = w.x - b.position.x, vz = w.z - b.position.z;
      const jump = Math.abs(vx) + Math.abs(vz) > 20; // fim da rua: reaparece do outro lado sem "empurrar" ninguém
      b.velocity.set(jump || dt === 0 ? 0 : vx / dt, 0, jump || dt === 0 ? 0 : vz / dt);
      b.position.set(w.x, 0.62, w.z);
      b.quaternion.setFromEuler(0, w.yaw, 0);
    });
    for (const [L, n] of [[this.hi, h], [this.lo, l]] as const) {
      for (const im of L.meshes) { im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    }
  }
}
