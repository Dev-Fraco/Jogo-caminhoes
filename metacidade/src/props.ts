import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY } from './config';
import type { Physics } from './physics';
import type { Model } from './assets';

interface Kind { meshes: THREE.InstancedMesh[]; bodies: CANNON.Body[]; offsetY: number }

/** Objetos soltos com física de verdade: cones, caixas de papelão e barreiras de concreto. */
export class Props {
  group = new THREE.Group();
  private kinds: Kind[] = [];

  constructor(private physics: Physics, spots: { cones: THREE.Vector3[]; boxes: THREE.Vector3[]; barriers: THREE.Vector3[] }, models: { box: Model; barrier: Model }) {
    // Cone de trânsito: corpo laranja + faixas refletivas brancas + base preta.
    const cone = mergeGeometries([
      new THREE.CylinderGeometry(0.035, 0.19, 0.66, 20, 1, true).translate(0, 0.37, 0),
    ])!;
    const bands = mergeGeometries([
      new THREE.CylinderGeometry(0.09, 0.115, 0.1, 20, 1, true).translate(0, 0.5, 0),
      new THREE.CylinderGeometry(0.135, 0.16, 0.1, 20, 1, true).translate(0, 0.3, 0),
    ])!.scale(1.02, 1, 1.02);
    const base = new THREE.BoxGeometry(0.42, 0.04, 0.42).translate(0, 0.02, 0);
    const coneParts = [
      { geometry: cone, material: new THREE.MeshPhysicalMaterial({ color: 0xff5a00, roughness: 0.45, clearcoat: 0.3, side: THREE.DoubleSide }) },
      { geometry: bands, material: new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.25, metalness: 0.2 }) },
      { geometry: base, material: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 }) },
    ];
    // O corpo físico fica centrado; a malha é desenhada a partir do chão, por isso o deslocamento.
    this.add(coneParts, spots.cones, () => new CANNON.Box(new CANNON.Vec3(0.2, 0.36, 0.2)), 3, 0.36);
    const bs = models.box.size;
    this.add(models.box.parts, spots.boxes, () => new CANNON.Box(new CANNON.Vec3(bs.x / 2, bs.y / 2, bs.z / 2)), 4, bs.y / 2);
    const rs = models.barrier.size;
    this.add(models.barrier.parts, spots.barriers, () => new CANNON.Box(new CANNON.Vec3(rs.x / 2, rs.y / 2, rs.z / 2 * 0.8)), 400, rs.y / 2);
  }

  private add(parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[], at: THREE.Vector3[], shape: () => CANNON.Shape, mass: number, offsetY: number) {
    const meshes = parts.map((p) => {
      const im = new THREE.InstancedMesh(p.geometry, p.material, Math.max(1, at.length));
      im.count = at.length;
      im.frustumCulled = false;
      im.castShadow = im.receiveShadow = true;
      this.group.add(im);
      return im;
    });
    const bodies = at.map((p) => {
      const b = new CANNON.Body({ mass, material: this.physics.propMat, shape: shape(), linearDamping: 0.15, angularDamping: 0.3 });
      b.position.set(p.x, p.y + offsetY, p.z);
      b.sleepSpeedLimit = 0.15;
      this.physics.world.addBody(b);
      return b;
    });
    this.kinds.push({ meshes, bodies, offsetY });
  }

  update() {
    const m = new THREE.Matrix4(), off = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    for (const k of this.kinds) {
      off.makeTranslation(0, -k.offsetY, 0);
      k.bodies.forEach((b, i) => {
        if (b.position.y < -20) { b.position.set(b.position.x, CITY.CURB + 2, b.position.z); b.velocity.setZero(); }
        const ip = b.interpolatedPosition, iq = b.interpolatedQuaternion;
        m.compose(p.set(ip.x, ip.y, ip.z), q.set(iq.x, iq.y, iq.z, iq.w), s).multiply(off);
        for (const im of k.meshes) im.setMatrixAt(i, m);
      });
      for (const im of k.meshes) im.instanceMatrix.needsUpdate = true;
    }
  }
}
