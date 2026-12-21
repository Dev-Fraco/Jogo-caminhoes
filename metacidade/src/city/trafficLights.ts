import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY } from '../config';
import { ARM_VEC, armAxis, type Arm, type Axis, type CityLayout } from './layout';
import { lightFor, type Light } from './signals';
import type { Pillar } from './buildCity';

const ON = { red: new THREE.Color(0xff3020).multiplyScalar(1.6), yellow: new THREE.Color(0xffb300).multiplyScalar(1.6), green: new THREE.Color(0x30ffa0).multiplyScalar(1.6) };
const OFF = { red: new THREE.Color(0x2a0806), yellow: new THREE.Color(0x2a2104), green: new THREE.Color(0x06210f) };
const CORNER = 8.6;

interface Approach { k: number; l: number; axis: Axis; bulbs: number[]; ped: [number, number]; state: string }

/**
 * Semáforos em todos os cruzamentos: um poste por canto (um para cada mão que chega),
 * com grupo focal suspenso sobre as faixas, outro no poste e um semáforo de pedestres.
 */
export class TrafficLights {
  group = new THREE.Group();
  pillars: Pillar[] = [];
  private bulbs: THREE.InstancedMesh;
  private approaches: Approach[] = [];

  constructor(layout: CityLayout) {
    // Coluna e braço de aço galvanizado; caixas focais de policarbonato preto com viseiras e placa de contraste.
    const steel = mergeGeometries([
      new THREE.CylinderGeometry(0.11, 0.15, 6.2, 16).translate(0, 3.1, 0),
      new THREE.CylinderGeometry(0.2, 0.22, 0.25, 16).translate(0, 0.12, 0), // base
      new THREE.CylinderGeometry(0.06, 0.1, 5.4, 10).rotateZ(Math.PI / 2).translate(-2.7, 5.95, 0),
      new THREE.CylinderGeometry(0.02, 0.02, 2.4, 6).rotateZ(Math.atan2(0.75, 2.3)).translate(-1.2, 5.6, 0), // tirante
      new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6).translate(-5, 6.0 - 0.2, 0),
    ])!;
    const head = (x: number, y: number, z: number) => {
      const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(0.42, 1.22, 0.3).translate(x, y, z)];
      parts.push(new THREE.BoxGeometry(0.62, 1.42, 0.02).translate(x, y, z - 0.16)); // placa de contraste
      for (const dy of [0.38, 0, -0.38]) {
        // viseira: meio cilindro aberto por baixo
        parts.push(new THREE.CylinderGeometry(0.17, 0.17, 0.22, 14, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(x, y + dy, z + 0.26));
      }
      return parts;
    };
    const black = mergeGeometries([
      ...head(-5, 5.3, 0), ...head(0, 3.3, 0.26),
      new THREE.BoxGeometry(0.3, 0.62, 0.3).translate(-0.3, 2.4, 0),
    ].map((g) => g.index ? g.toNonIndexed() : g))!;
    const list = layout.intersections.flatMap((it) => (['n', 's', 'e', 'w'] as Arm[]).filter((a) => it.arms[a]).map((a) => ({ it, a })));
    const poles = new THREE.InstancedMesh(steel, new THREE.MeshStandardMaterial({ color: 0x9aa1a6, metalness: 0.85, roughness: 0.38 }), list.length);
    const housings = new THREE.InstancedMesh(black, new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.1, roughness: 0.45, side: THREE.DoubleSide }), list.length);
    poles.castShadow = housings.castShadow = true;
    const disc = new THREE.CircleGeometry(0.145, 20);
    this.bulbs = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ toneMapped: false }), list.length * 8);
    const local: { pos: [number, number, number]; yaw: number }[] = [];
    for (const [hx, hy, hz] of [[-5, 5.3, 0.16], [0, 3.3, 0.42]]) for (const dy of [0.38, 0, -0.38]) local.push({ pos: [hx, hy + dy, hz], yaw: 0 });
    local.push({ pos: [-0.455, 2.55, 0], yaw: -Math.PI / 2 }, { pos: [-0.455, 2.25, 0], yaw: -Math.PI / 2 });
    const m = new THREE.Matrix4(), lm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    let b = 0;
    list.forEach(({ it, a }, n) => {
      const av = ARM_VEC[a], r = { x: av.z, z: -av.x };
      const x = it.x + (av.x + r.x) * CORNER, z = it.z + (av.z + r.z) * CORNER;
      const yaw = Math.atan2(av.x, av.z);
      m.compose(new THREE.Vector3(x, CITY.CURB, z), q.setFromEuler(e.set(0, yaw, 0)), one);
      poles.setMatrixAt(n, m); housings.setMatrixAt(n, m);
      this.pillars.push({ x, z, r: 0.25 });
      const idx: number[] = [];
      for (const L of local) {
        lm.compose(new THREE.Vector3(...L.pos), q.setFromEuler(e.set(0, L.yaw, 0)), one);
        this.bulbs.setMatrixAt(b, m.clone().multiply(lm));
        this.bulbs.setColorAt(b, OFF.red);
        idx.push(b++);
      }
      this.approaches.push({ k: it.k, l: it.l, axis: armAxis(a), bulbs: idx.slice(0, 6), ped: [idx[6], idx[7]], state: '' });
    });
    this.bulbs.frustumCulled = poles.frustumCulled = housings.frustumCulled = false;
    this.group.add(poles, housings, this.bulbs);
  }

  update(t: number) {
    let dirty = false;
    for (const ap of this.approaches) {
      const car = lightFor(ap.axis, ap.k, ap.l, t);
      // Pedestre que atravessa esta rua só anda quando os carros dela estão no vermelho (e o ciclo não está para virar).
      const walk = car === 'red' && lightFor(ap.axis, ap.k, ap.l, t + 2) === 'red';
      const state = car + (walk ? '+w' : '');
      if (ap.state === state) continue;
      ap.state = state;
      dirty = true;
      const colors: Light[] = ['red', 'yellow', 'green'];
      for (let h = 0; h < 2; h++) colors.forEach((c, i) => this.bulbs.setColorAt(ap.bulbs[h * 3 + i], c === car ? ON[c] : OFF[c]));
      this.bulbs.setColorAt(ap.ped[0], walk ? OFF.red : ON.red);
      this.bulbs.setColorAt(ap.ped[1], walk ? ON.green : OFF.green);
    }
    if (dirty && this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
  }
}
