import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CITY } from './config';
import type { Physics } from './physics';

interface Kind { mesh: THREE.InstancedMesh; bodies: CANNON.Body[] }

/** Objetos soltos com física de verdade: cones, bolas e caixas que o jogador e os carros empurram. */
export class Props {
  group = new THREE.Group();
  private kinds: Kind[] = [];

  constructor(private physics: Physics, spots: { cones: THREE.Vector3[]; balls: THREE.Vector3[]; crates: THREE.Vector3[] }) {
    const coneGeo = new THREE.ConeGeometry(0.22, 0.7, 10).translate(0, 0, 0);
    const coneMat = new THREE.MeshLambertMaterial({ color: 0xff6d00 });
    this.add(coneGeo, coneMat, spots.cones, () => new CANNON.Cylinder(0.05, 0.22, 0.7, 8), 3);
    this.add(new THREE.SphereGeometry(0.4, 14, 10), new THREE.MeshLambertMaterial({ color: 0xfafafa }), spots.balls, () => new CANNON.Sphere(0.4), 1);
    this.add(new THREE.BoxGeometry(0.8, 0.8, 0.8), new THREE.MeshLambertMaterial({ color: 0xa1887f }), spots.crates, () => new CANNON.Box(new CANNON.Vec3(0.4, 0.4, 0.4)), 12);
  }

  private add(geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Vector3[], shape: () => CANNON.Shape, mass: number) {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, at.length));
    mesh.count = at.length;
    mesh.frustumCulled = false;
    const bodies = at.map((p) => {
      const b = new CANNON.Body({ mass, material: this.physics.propMat, shape: shape(), linearDamping: 0.15, angularDamping: 0.3 });
      b.position.set(p.x, p.y, p.z);
      b.sleepSpeedLimit = 0.15;
      this.physics.world.addBody(b);
      return b;
    });
    this.kinds.push({ mesh, bodies });
    this.group.add(mesh);
  }

  update() {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    for (const k of this.kinds) {
      k.bodies.forEach((b, i) => {
        if (b.position.y < -20) { b.position.set(b.position.x, CITY.CURB + 2, b.position.z); b.velocity.setZero(); }
        const ip = b.interpolatedPosition, iq = b.interpolatedQuaternion;
        m.compose(p.set(ip.x, ip.y, ip.z), q.set(iq.x, iq.y, iq.z, iq.w), s);
        k.mesh.setMatrixAt(i, m);
      });
      k.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
