import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY } from '../config';
import { ARM_VEC, armAxis, type Arm, type Axis, type CityLayout } from './layout';
import { lightFor, type Light } from './signals';
import type { Pillar } from './buildCity';

const ON = { red: new THREE.Color(0xff2a1a), yellow: new THREE.Color(0xffc400), green: new THREE.Color(0x26ff7a) };
const OFF = { red: new THREE.Color(0x3a0f0c), yellow: new THREE.Color(0x3a3000), green: new THREE.Color(0x0b3018) };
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
    const poleGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.11, 0.14, 6.2, 8).translate(0, 3.1, 0),
      new THREE.BoxGeometry(5.3, 0.14, 0.14).translate(-2.65, 5.95, 0),
      new THREE.BoxGeometry(0.5, 1.3, 0.36).translate(-5, 5.3, 0),   // grupo focal suspenso
      new THREE.BoxGeometry(0.5, 1.3, 0.36).translate(0, 3.3, 0.26),  // grupo focal no poste
      new THREE.BoxGeometry(0.34, 0.7, 0.34).translate(-0.3, 2.4, 0), // pedestres
    ])!;
    const list = layout.intersections.flatMap((it) => (['n', 's', 'e', 'w'] as Arm[]).filter((a) => it.arms[a]).map((a) => ({ it, a })));
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0x263238 }), list.length);
    const disc = new THREE.CircleGeometry(0.15, 12);
    this.bulbs = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial(), list.length * 8);
    const local: { pos: [number, number, number]; yaw: number }[] = [];
    for (const [hx, hy, hz] of [[-5, 5.3, 0.185], [0, 3.3, 0.445]]) for (const dy of [0.38, 0, -0.38]) local.push({ pos: [hx, hy + dy, hz], yaw: 0 });
    local.push({ pos: [-0.475, 2.57, 0], yaw: -Math.PI / 2 }, { pos: [-0.475, 2.23, 0], yaw: -Math.PI / 2 });
    const m = new THREE.Matrix4(), lm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    let b = 0;
    list.forEach(({ it, a }, n) => {
      const av = ARM_VEC[a], r = { x: av.z, z: -av.x };
      const x = it.x + (av.x + r.x) * CORNER, z = it.z + (av.z + r.z) * CORNER;
      const yaw = Math.atan2(av.x, av.z);
      m.compose(new THREE.Vector3(x, CITY.CURB, z), q.setFromEuler(e.set(0, yaw, 0)), one);
      poles.setMatrixAt(n, m);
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
    this.bulbs.frustumCulled = poles.frustumCulled = false;
    this.group.add(poles, this.bulbs);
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
