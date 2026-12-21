import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { carWorld, spawnCars, stepCars, type Car } from './trafficSim';
import type { Physics } from '../physics';

/** Carros que respeitam os semáforos, param atrás do carro da frente e para o jogador na faixa. */
export class Traffic {
  group = new THREE.Group();
  cars: Car[];
  private bodies: THREE.InstancedMesh;
  private dark: THREE.InstancedMesh;
  private brake: THREE.InstancedMesh;
  private phys: CANNON.Body[] = [];
  private lastV: number[];

  constructor(count: number, private physics: Physics) {
    this.cars = spawnCars(count);
    const bodyGeo = mergeGeometries([
      new THREE.BoxGeometry(1.8, 0.7, 4.4).translate(0, 0.6, 0),
      new THREE.BoxGeometry(1.6, 0.55, 2.2).translate(0, 1.2, -0.25),
    ])!;
    const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.25, 10).rotateZ(Math.PI / 2);
    const darkGeo = mergeGeometries([
      new THREE.BoxGeometry(1.62, 0.42, 2.0).translate(0, 1.22, -0.25), // vidros
      ...[[-0.85, 1.4], [0.85, 1.4], [-0.85, -1.4], [0.85, -1.4]].map(([x, z]) => wheel.clone().translate(x, 0.33, z)),
    ])!;
    const brakeGeo = mergeGeometries([-0.65, 0.65].map((x) => new THREE.BoxGeometry(0.35, 0.15, 0.05).translate(x, 0.75, -2.21)))!;
    const n = this.cars.length;
    this.bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshLambertMaterial(), n);
    this.dark = new THREE.InstancedMesh(darkGeo, new THREE.MeshLambertMaterial({ color: 0x1b2430 }), n);
    this.brake = new THREE.InstancedMesh(brakeGeo, new THREE.MeshBasicMaterial(), n);
    this.cars.forEach((c, i) => {
      this.bodies.setColorAt(i, new THREE.Color(c.color));
      this.brake.setColorAt(i, new THREE.Color(0x550000));
      const b = new CANNON.Body({ type: CANNON.Body.KINEMATIC, mass: 0, shape: new CANNON.Box(new CANNON.Vec3(0.9, 0.7, 2.2)) });
      physics.world.addBody(b);
      this.phys.push(b);
    });
    this.lastV = this.cars.map((c) => c.v);
    for (const m of [this.bodies, this.dark, this.brake]) { m.frustumCulled = false; this.group.add(m); }
    this.sync(0);
  }

  update(dt: number, t: number, player: { x: number; z: number }) {
    stepCars(this.cars, dt, t, [player]);
    this.sync(dt);
  }

  private sync(dt: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    const red = new THREE.Color(0xff1a1a), dim = new THREE.Color(0x550000);
    this.cars.forEach((c, i) => {
      const w = carWorld(c);
      m.compose(new THREE.Vector3(w.x, 0, w.z), q.setFromEuler(e.set(0, w.yaw, 0)), one);
      this.bodies.setMatrixAt(i, m); this.dark.setMatrixAt(i, m); this.brake.setMatrixAt(i, m);
      const braking = c.v < this.lastV[i] - 0.01 || c.v < 0.3;
      this.brake.setColorAt(i, braking ? red : dim);
      this.lastV[i] = c.v;
      const b = this.phys[i];
      const vx = w.x - b.position.x, vz = w.z - b.position.z;
      // Teletransporte no fim da rua: não transmite velocidade absurda para quem estiver por perto.
      const jump = Math.abs(vx) + Math.abs(vz) > 20;
      b.velocity.set(jump || dt === 0 ? 0 : vx / dt, 0, jump || dt === 0 ? 0 : vz / dt);
      b.position.set(w.x, 0.75, w.z);
      b.quaternion.setFromEuler(0, w.yaw, 0);
    });
    this.bodies.instanceMatrix.needsUpdate = this.dark.instanceMatrix.needsUpdate = this.brake.instanceMatrix.needsUpdate = true;
    if (this.brake.instanceColor) this.brake.instanceColor.needsUpdate = true;
  }
}
