import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { solo } from './terreno.js';
const m = new T.Matrix4(), p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3();
export class Fisica {
  static async criar(cena, tijolo, mat) { await R.init(); return new Fisica(cena, tijolo, mat); }
  constructor(cena, geo, mat) {
    this.w = new R.World({ x: 0, y: -9.81, z: 0 }); this.w.timestep = 1 / 60; this.ac = 0; this.b = []; this.som = null;
    this.im = new T.InstancedMesh(geo, mat, 260); this.im.count = 0; this.im.frustumCulled = false; this.im.castShadow = this.im.receiveShadow = true; cena.add(this.im);
    this.jog = this.w.createCollider(R.ColliderDesc.capsule(.55, .3), this.jb = this.w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()));
    this.carro = this.w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0)); this.w.createCollider(R.ColliderDesc.cuboid(.85, .6, 2), this.carro);
  }
  chao(x, z) { if (this.cx !== undefined && Math.abs(x - this.cx) < 14 && Math.abs(z - this.cz) < 14) return; this.cx = x; this.cz = z; const N = 40, P = 1.25, v = new Float32Array((N + 1) ** 2 * 3), t = new Uint32Array(N * N * 6); let k = 0; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const a = x + (i - N / 2) * P, b = z + (j - N / 2) * P; v[k++] = a; v[k++] = solo(a, b); v[k++] = b; } k = 0; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j; t[k++] = a; t[k++] = a + 1; t[k++] = a + N + 1; t[k++] = a + 1; t[k++] = a + N + 2; t[k++] = a + N + 1; } if (this.ch) this.w.removeCollider(this.ch, true); this.ch = this.w.createCollider(R.ColliderDesc.trimesh(v, t).setFriction(.9)); }
  fixo(pos, quat, hx, hy, hz) { return this.w.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(pos.x, pos.y, pos.z).setRotation(quat).setFriction(.8)); }
  tira(c) { this.w.removeCollider(c, true); }
  tijolo(pos, quat, vel, giro, esc = 1) { if (this.b.length > 250) this.apaga(0); const d = R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(quat).setLinvel(vel.x, vel.y, vel.z).setCcdEnabled(true).setAngularDamping(.4); if (giro) d.setAngvel(giro); const b = this.w.createRigidBody(d); this.w.createCollider(R.ColliderDesc.cuboid(.143 * esc, .093, .043).setDensity(850).setFriction(.75).setRestitution(.06), b); this.b.push({ b, esc, v: Math.hypot(vel.x, vel.y, vel.z), idade: 0 }); }
  apaga(i) { this.w.removeRigidBody(this.b[i].b); this.b.splice(i, 1); }
  passo(dt, pj, carro) {
    this.jb.setNextKinematicTranslation({ x: pj.x, y: pj.y + .87, z: pj.z }); if (carro) { this.carro.setNextKinematicTranslation({ x: carro.x, y: carro.y + .8, z: carro.z }); this.carro.setNextKinematicRotation(q.setFromAxisAngle(s.set(0, 1, 0), carro.r)); } else this.carro.setNextKinematicTranslation({ x: 0, y: -500, z: 0 });
    if (!this.b.length) { this.im.count = 0; return; } this.chao(this.b.at(-1).b.translation().x, this.b.at(-1).b.translation().z);
    this.ac = Math.min(this.ac + dt, .05); while (this.ac >= 1 / 60) { this.ac -= 1 / 60; this.w.step(); for (let i = this.b.length - 1; i >= 0; i--) { const o = this.b[i], v = o.b.linvel(), n = Math.hypot(v.x, v.y, v.z), d = o.v - n; o.v = n; o.idade += 1 / 60; if (d > 1.2) this.som?.(d, o.b.translation()); if (d > 5.8 && o.esc === 1) { const t = o.b.translation(), r = { ...o.b.rotation() }; p.set(.075, 0, 0).applyQuaternion(q.set(r.x, r.y, r.z, r.w)); const a = { x: t.x + p.x, y: t.y + p.y + .01, z: t.z + p.z }, b = { x: t.x - p.x, y: t.y - p.y + .01, z: t.z - p.z }; this.apaga(i); for (const k of [a, b]) this.tijolo(k, r, { x: v.x + (Math.random() - .5), y: v.y + .4, z: v.z + (Math.random() - .5) }, { x: Math.random() * 4 - 2, y: Math.random() * 4 - 2, z: Math.random() * 4 - 2 }, .48); } } }
    let n = 0; for (const o of this.b) { const t = o.b.translation(), r = o.b.rotation(); this.im.setMatrixAt(n++, m.compose(p.set(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), s.set(o.esc, 1, 1))); } this.im.count = n; this.im.instanceMatrix.needsUpdate = true;
  }
  perto(x, y, z, r) { let m = null, d = r; this.b.forEach((o, i) => { const t = o.b.translation(), k = Math.hypot(t.x - x, t.y - y, t.z - z); if (k < d) { d = k; m = i; } }); return m; }
}
// usada só se o navegador não deixar carregar o motor de física: o resto do jogo continua
export class SemFisica { constructor() { this.b = []; } chao() { } fixo() { return null; } tira() { } tijolo() { } apaga() { } passo() { } }
