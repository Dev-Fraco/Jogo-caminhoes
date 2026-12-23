import * as T from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { NU, NV, blocoU, blocoV, px, pz, solo } from './terreno.js';
import { angDif, clamp } from './util.js';
const BN = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'uarmL', 'farmL', 'handL', 'thighL', 'shinL', 'footL', 'clavR', 'uarmR', 'farmR', 'handR', 'thighR', 'shinR', 'footR'];
const PAI = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', clavL: 'chest', uarmL: 'clavL', farmL: 'uarmL', handL: 'farmL', thighL: 'hips', shinL: 'thighL', footL: 'shinL', clavR: 'chest', uarmR: 'clavR', farmR: 'uarmR', handR: 'farmR', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };
const q1 = new T.Quaternion(), q2 = new T.Quaternion(), v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), v4 = new T.Vector3(), EX = new T.Vector3(1, 0, 0), EZ = new T.Vector3(0, 0, 1), V = new T.Vector3();
export class Boneco {
  constructor(gltf) {
    this.o = clone(gltf.scene); this.b = {}; this.r = {}; this.gq = {}; this.gp = {}; this.o.traverse(m => { if (m.isSkinnedMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } }); for (const n of BN) { const b = this.o.getObjectByName(n); this.b[n] = b; this.r[n] = b.position.clone(); this.gq[n] = new T.Quaternion(); this.gp[n] = new T.Vector3(); } this.t = Math.random() * 6; this.fase = 0;
  }
  limpa() { for (const n of BN) this.b[n].quaternion.identity(); this.b.hips.position.copy(this.r.hips); }
  rx(n, a) { this.b[n].quaternion.multiply(q1.setFromAxisAngle(EX, a)); }
  rz(n, a) { this.b[n].quaternion.multiply(q1.setFromAxisAngle(EZ, a)); }
  fk(n) { const p = PAI[n]; if (!p) { this.gp[n].copy(this.b[n].position); this.gq[n].copy(this.b[n].quaternion); return; } this.fk(p); this.gp[n].copy(this.r[n]).applyQuaternion(this.gq[p]).add(this.gp[p]); this.gq[n].copy(this.gq[p]).multiply(this.b[n].quaternion); }
  // vira o osso para apontar o filho na direção d (espaço do boneco)
  mira(n, filho, d) { this.fk(PAI[n]); q2.setFromUnitVectors(v3.copy(this.r[filho]).normalize(), v4.copy(d).normalize()); this.b[n].quaternion.copy(q1.copy(this.gq[PAI[n]]).invert()).multiply(q2); }
  ik(l, x, y, z, px_, py, pz_) { const a = 'uarm' + l, b = 'farm' + l, h = 'hand' + l; this.fk(a); const A = this.gp[a].clone(), la = this.r[b].length(), lb = this.r[h].length(), d = v1.set(x, y, z).sub(A), L = Math.min(d.length(), (la + lb) * .995); d.normalize(); const m = (la * la - lb * lb + L * L) / (2 * L), k = Math.sqrt(Math.max(la * la - m * m, 0)), p = v2.set(px_, py, pz_); p.addScaledVector(d, -p.dot(d)).normalize(); const e = d.clone().multiplyScalar(m).addScaledVector(p, k), f = d.clone().multiplyScalar(L).sub(e); this.mira(a, b, e); this.mira(b, h, f); }
  bracosSoltos(s, ab = .16, dobra = .25) { for (const [l, g] of [['L', 1], ['R', -1]]) { const w = s * g; this.mira('uarm' + l, 'farm' + l, V.set(g * ab, -1, -w * .5)); this.mira('farm' + l, 'hand' + l, V.set(g * ab * .6, -1, -w * .5 + dobra + Math.max(0, -w) * .3)); } }
  andar(dt, v) { this.fase += dt * v * 2.35; const f = this.fase, k = clamp(v / 1.4, 0, 1.6); this.rx('thighL', -Math.sin(f) * .42 * k - .04); this.rx('thighR', Math.sin(f) * .42 * k - .04); this.rx('shinL', Math.max(0, Math.cos(f)) * .85 * k + .06); this.rx('shinR', Math.max(0, -Math.cos(f)) * .85 * k + .06); this.rx('footL', -Math.max(0, Math.cos(f)) * .3 * k); this.rx('footR', -Math.max(0, -Math.cos(f)) * .3 * k); this.b.hips.position.y = this.r.hips.y - .025 * k + Math.abs(Math.cos(f)) * -.03 * k; this.rz('hips', Math.sin(f) * .03 * k); this.b.chest.quaternion.multiply(q1.setFromAxisAngle(V.set(0, 1, 0), Math.sin(f) * .1 * k)); return Math.sin(f) * k; }
  parado(dt) { this.t += dt; this.rx('chest', Math.sin(this.t * 1.5) * .012); this.rx('head', Math.sin(this.t * .37) * .05); this.b.head.quaternion.multiply(q1.setFromAxisAngle(V.set(0, 1, 0), Math.sin(this.t * .43) * .35)); this.rx('shinL', .05); this.rx('shinR', .05); this.bracosSoltos(Math.sin(this.t) * .02); }
}
// moradores passeando em volta dos quarteirões
export class Moradores {
  constructor(cena, modelos, n) { this.cena = cena; this.l = []; for (let i = 0; i < n; i++) { const b = new Boneco(modelos[i % modelos.length]); b.o.scale.setScalar(.94 + Math.random() * .1); cena.add(b.o); this.l.push({ b, vivo: false, raio: .35, x: 0, z: 0 }); } }
  ponto(p, s) { const [a, b] = blocoU(p.i), [c, d] = blocoV(p.j), o = 1.05 + p.off, W = b - a + 2 * o, H = d - c + 2 * o, L = 2 * (W + H); s = ((s % L) + L) % L; if (s < W) return [a - o + s, c - o]; s -= W; if (s < H) return [b + o, c - o + s]; s -= H; if (s < W) return [b + o - s, d + o]; s -= W; return [a - o, d + o - s]; }
  passo(dt, pj, cam) {
    for (const p of this.l) {
      if (!p.vivo || Math.hypot(p.x - pj.x, p.z - pj.z) > 95) { p.vivo = false; for (let k = 0; k < 4; k++) { p.i = Math.floor(Math.random() * NU); p.j = Math.floor(Math.random() * NV); const [a, b] = blocoU(p.i), [c, d] = blocoV(p.j); const cx = px((a + b) / 2, (c + d) / 2), cz = pz((a + b) / 2, (c + d) / 2); if (Math.hypot(cx - pj.x, cz - pj.z) > 130) continue; p.off = Math.random() * .5; p.s = Math.random() * 320; p.dir = Math.random() < .5 ? 1 : -1; p.v = .95 + Math.random() * .6; const [u, v] = this.ponto(p, p.s), x = px(u, v), z = pz(u, v), q = Math.hypot(x - pj.x, z - pj.z); if (q > 90 || (this.ok && q < 28)) continue; p.x = x; p.z = z; p.vivo = true; p.pausa = 0; p.r = undefined; break; } p.b.o.visible = p.vivo; if (!p.vivo) continue; }
      p.pausa -= dt; if (p.pausa < -14 && Math.random() < dt * .04) p.pausa = 3 + Math.random() * 7; const pp = Math.hypot(p.x - pj.x, p.z - pj.z), para = p.pausa > 0 || (pp < 1.1);
      if (!para) p.s += p.v * dt * p.dir; const [u, v] = this.ponto(p, p.s), [u2, v2] = this.ponto(p, p.s + p.dir * .6); p.x = px(u, v); p.z = pz(u, v); const r = Math.atan2(px(u2, v2) - p.x, pz(u2, v2) - p.z); p.r = p.r === undefined ? r : p.r + angDif(p.r, r) * Math.min(1, dt * 5);
      const o = p.b.o; o.position.set(p.x, solo(p.x, p.z), p.z); o.rotation.y = p.r; const d = o.position.distanceTo(cam.position); o.visible = d < 90; p.pula = (p.pula || 0) + dt; if (d > 45 && p.pula < .06) continue; p.b.limpa(); para ? p.b.parado(p.pula) : p.b.bracosSoltos(p.b.andar(p.pula, p.v)); p.pula = 0;
    } this.ok = true;
  }
}
