// Barco a remo e caiaque no lago. Física de verdade: o remo só empurra quando a pá está dentro d'água,
// remar de um lado só faz o barco girar, e o barco desliza, perde velocidade e bate na margem.
import { THREE, world, rig, camera, G, V, clamp, lerp, rand, headPos, readHead, settings } from './core.js';
import { heightAt, WATER_Y, POI } from './terrain.js';
import { hands, haptic, body, keyDown, comfortVignette, resetPlayer, pressed, byHand } from './player.js';
import { canvasTex, speckle, deckTex } from './textures.js';
import { A } from './audio.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';

const boats = [];
const tmp = V(), tmp2 = V(), tmp3 = V(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4();
let current = null, prevE = false, prevA = false, msg = '';

// ---------------------------------------------------------------- casco feito por seções (loft)
function hullGeo({ L, B, bottom, sheer, hb, keel = () => 1, transom = false }) {
  const N = 32, M = 8, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, z = -L / 2 + u * L, w = hb(u), sh = sheer(u), bt = lerp(sh - 0.02, bottom, keel(u));
    for (let k = -M; k <= M; k++) {
      const t = Math.abs(k) / M, s = Math.sign(k);
      const x = s * w * Math.sin(t * Math.PI / 2), y = bt + (sh - bt) * Math.pow(1 - Math.cos(t * Math.PI / 2), 0.85);
      pos.push(x, y, z); uv.push(u * L / 1.5, (k + M) / (2 * M));
    }
  }
  const R = 2 * M + 1;
  for (let i = 0; i < N; i++) for (let k = 0; k < R - 1; k++) { const a = i * R + k, b = a + 1, c = a + R, d = c + 1; idx.push(a, c, b, b, c, d); }
  if (transom) { // popa reta
    const base = pos.length / 3; pos.push(0, sheer(0) - 0.05, -L / 2); uv.push(0, 0.5);
    for (let k = 0; k < R - 1; k++) idx.push(base, k + 1, k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}
const paintTex = (base, plank) => canvasTex(512, 256, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.strokeStyle = plank; g.lineWidth = 2; for (let y = 0; y < h; y += h / 9) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  speckle(g, w, h, 6000, 0.35, ['#3b2a1a', '#e8e4d8', '#6a5a48']);
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(90,64,40,0.5)'; g.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 30, 2 + Math.random() * 5); } // tinta descascada
});

function box(list, x, y, z, sx, sy, sz) { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); list.push(g); }
function cyl(list, a, b, r, n = 8) {
  const dir = V().subVectors(b, a), len = dir.length(), g = new THREE.CylinderGeometry(r, r, len, n);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); list.push(g);
}

/** Remo: cabo no eixo +x a partir da empunhadura (0) até a pá. */
function oarMesh(len, blade = [0.5, 0.15], wood) {
  const parts = [];
  cyl(parts, V().set(0, 0, 0), V().set(len - blade[0] * 0.6, 0, 0), 0.022, 8);
  cyl(parts, V().set(-0.02, 0, 0), V().set(0.14, 0, 0), 0.028, 8); // empunhadura
  box(parts, len - blade[0] / 2, 0, 0, blade[0], 0.014, blade[1]);
  return new THREE.Mesh(mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; })), wood);
}
function paddleMesh(len, mat) {
  const parts = []; cyl(parts, V().set(-len / 2, 0, 0), V().set(len / 2, 0, 0), 0.016, 8);
  for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.45, 0.012, 0.17); g.rotateX(s * 0.35); g.translate(s * (len / 2 - 0.2), 0, 0); parts.push(g); }
  return new THREE.Mesh(mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; })), mat);
}

// ---------------------------------------------------------------- barcos
function makeRowboat() {
  const L = 3.7, B = 1.36, g = new THREE.Group();
  const hull = hullGeo({
    L, B, bottom: -0.26,
    hb: (u) => B / 2 * (u < 0.45 ? lerp(0.74, 1, Math.sin(u / 0.45 * Math.PI / 2)) : Math.pow(Math.cos((u - 0.45) / 0.55 * Math.PI / 2), 0.75)),
    sheer: (u) => 0.3 + 0.16 * Math.pow(u, 3), keel: (u) => (u > 0.85 ? 1 - (u - 0.85) / 0.15 * 0.6 : 1), transom: true,
  });
  const paint = new THREE.MeshPhongMaterial({ map: paintTex('#3f5f50', '#22352c'), side: THREE.DoubleSide, shininess: 20 });
  g.add(new THREE.Mesh(hull, paint));
  const dt = deckTex(), wood = new THREE.MeshPhongMaterial({ map: dt, color: 0xc0a080, shininess: 8 });
  const parts = [];
  box(parts, 0, -0.17, 0, 0.9, 0.03, 2.6);                 // assoalho
  box(parts, 0, 0.08, 0.15, B - 0.12, 0.04, 0.3);           // banco do remador
  box(parts, 0, 0.08, -1.25, B * 0.68, 0.04, 0.35);         // banco da popa
  box(parts, 0, 0.12, 1.15, B * 0.6, 0.04, 0.28);           // banco da proa
  g.add(new THREE.Mesh(mergeGeometries(parts), wood));
  // borda (falca) e toleteiras
  const rim = []; const N = 24;
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N, z0 = -L / 2 + u0 * L, z1 = -L / 2 + u1 * L;
    const hb = (u) => B / 2 * (u < 0.45 ? lerp(0.74, 1, Math.sin(u / 0.45 * Math.PI / 2)) : Math.pow(Math.cos((u - 0.45) / 0.55 * Math.PI / 2), 0.75));
    cyl(rim, V().set(s * hb(u0), 0.3 + 0.16 * u0 ** 3, z0), V().set(s * hb(u1), 0.3 + 0.16 * u1 ** 3, z1), 0.03, 6);
  }
  const lockZ = -0.15, lockX = B / 2 - 0.02;
  for (const s of [-1, 1]) cyl(rim, V().set(s * lockX, 0.3, lockZ), V().set(s * lockX, 0.4, lockZ), 0.018, 6);
  g.add(new THREE.Mesh(mergeGeometries(rim.map((x) => { x.deleteAttribute('uv'); return x; })), new THREE.MeshPhongMaterial({ color: 0x5a4632, shininess: 10 })));
  const oarMat = new THREE.MeshPhongMaterial({ color: 0xb89a70, shininess: 15 });
  const oars = [-1, 1].map((s) => {
    const m = oarMesh(2.3, [0.5, 0.15], oarMat); world.add(m);
    return { side: s, mesh: m, pivot: V().set(s * lockX, 0.4, lockZ), hand: null, grip: V().set(s * 0.3, 0.45, -0.3), blade: V(), prevBlade: V(), inWater: false, len: 2.3, inboard: 0.72, wasIn: false };
  });
  return {
    kind: 'barco', g, L, B, mass: 220, inertia: 260, oars, seat: V().set(0, 0.08, 0.15), eyeY: 0.95, faceBow: false, draft: 0.26,
    sideDrag: 9, foreDrag: 0.35, angDrag: 2.8, name: 'barco a remo',
  };
}
function makeKayak() {
  const L = 4.3, B = 0.64, g = new THREE.Group();
  const hb = (u) => B / 2 * Math.pow(Math.sin(u * Math.PI), 0.62);
  const hull = hullGeo({ L, B, bottom: -0.14, hb, sheer: (u) => 0.1 + 0.08 * Math.pow(Math.abs(u - 0.5) * 2, 3) });
  const plastic = new THREE.MeshPhongMaterial({ color: 0xd8571c, shininess: 90, specular: 0x555555, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(hull, plastic));
  // convés fechado com a abertura do cockpit
  const deckG = hullGeo({ L: L * 0.995, B: B * 0.98, bottom: 0.16, hb: (u) => hb(u) * 0.99, sheer: (u) => 0.1 + 0.08 * Math.pow(Math.abs(u - 0.5) * 2, 3), keel: () => 1 });
  const dp = deckG.attributes.position; for (let i = 0; i < dp.count; i++) { const x = dp.getX(i), z = dp.getZ(i); if ((x / 0.3) ** 2 + ((z + 0.1) / 0.55) ** 2 < 1) dp.setY(i, 0.05); }
  deckG.computeVertexNormals();
  g.add(new THREE.Mesh(deckG, plastic));
  const coam = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 32).rotateX(Math.PI / 2).scale(0.3, 1, 0.55), new THREE.MeshPhongMaterial({ color: 0x1a1a1a, shininess: 40 }));
  coam.position.set(0, 0.16, -0.1); g.add(coam);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2).scale(0.29, 1, 0.54), new THREE.MeshBasicMaterial({ color: 0x0b0b0b }));
  hole.position.set(0, 0.06, -0.1); g.add(hole);
  const paddle = paddleMesh(2.2, new THREE.MeshPhongMaterial({ color: 0x2a2f33, shininess: 50 })); world.add(paddle);
  return {
    kind: "caiaque", g, L, B, mass: 110, inertia: 70, paddle, paddleState: { hands: [], blades: [V(), V()], prev: [V(), V()], wasIn: [false, false], axis: V(1, 0, 0), center: V() },
    seat: V().set(0, -0.04, -0.15), eyeY: 0.78, faceBow: true, draft: 0.14, sideDrag: 12, foreDrag: 0.18, angDrag: 2.2, name: 'caiaque',
  };
}

function place(b, lx, lz) {
  const P = POI.pier;
  const [x, z] = P.deck.toWorld(lx, lz);
  b.pos = V().set(x, WATER_Y, z); b.yaw = P.rot; b.vel = V(); b.angVel = 0; b.roll = 0; b.pitch = 0; b.bob = Math.random() * 6;
  b.home = b.pos.clone(); world.add(b.g); boats.push(b);
}
export function buildBoats() {
  place(makeRowboat(), 2.1, 3);
  place(makeKayak(), -1.75, 5.5);
}

// ---------------------------------------------------------------- entrar e sair
function boardBoat(b) {
  readHead();
  current = b; body.seated = b;
  // calibra a altura: seus olhos ficam na altura de quem está sentado no banco, esteja você sentado ou em pé
  const eye = G.mode === 'desktop' ? 1.6 : camera.position.y;
  b.rigYaw = b.faceBow ? Math.PI : 0;
  const cl = V().set(camera.position.x, 0, camera.position.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, b.rigYaw);
  b.rigLocal = V().set(b.seat.x - cl.x, b.seat.y + b.eyeY - eye, b.seat.z - cl.z);
  A.play('passo_madeira', b.pos, { vol: 0.8, rate: 0.8 }); A.splash(b.pos, 0.5, 1.5);
  b.roll += 0.06; for (const h of hands) if (h.active) haptic(h, 'pegar');
  if (!b.lap) b.lap = A.loop('marola', b.pos.clone(), { vol: 0, ref: 1, roll: 1.5 });
}
function leaveBoat() {
  const b = current; if (!b) return;
  // píer perto?
  const P = POI.pier, [lx, lz] = P.deck.toLocal(b.pos.x, b.pos.z);
  if (Math.abs(lx) < 4.2 && Math.abs(lz) < 9.5) {
    const [x, z] = P.deck.toWorld(clamp(lx, -0.7, 0.7), clamp(lz, -8, 8));
    exit(x, z); return true;
  }
  // margem perto?
  for (let r = 1; r <= 4.5; r += 0.5) for (let a = 0; a < 6.28; a += 0.4) {
    const x = b.pos.x + Math.cos(a) * r, z = b.pos.z + Math.sin(a) * r;
    if (heightAt(x, z) > WATER_Y + 0.15) { exit(x, z); return true; }
  }
  msg = 'Chegue perto da margem ou do píer para sair'; return false;
}
function exit(x, z) {
  const b = current; current = null; body.seated = null;
  resetPlayer(x, z);
  rig.rotation.y = b.yaw + (b.faceBow ? Math.PI : 0);
  A.play('passo_madeira', tmp.set(x, heightAt(x, z), z), { vol: 0.8 });
  for (const o of b.oars || []) o.hand = null;
  if (b.paddleState) b.paddleState.hands = [];
}

// ---------------------------------------------------------------- física
const fwd = V(), right = V();
function applyBlade(b, bladePos, prevPos, dt, depthIn, force, torque) {
  // a pá empurra a água: a reação empurra o barco no sentido contrário
  tmp.subVectors(bladePos, prevPos).divideScalar(Math.max(dt, 1e-3)); tmp.y = 0;
  const k = 34 * depthIn;
  const fx = -tmp.x * k, fz = -tmp.z * k;
  force.x += fx; force.z += fz;
  const rx = bladePos.x - b.pos.x, rz = bladePos.z - b.pos.z;
  torque.v += (rz * fx - rx * fz) * 0.55; // torque no eixo y
  return Math.hypot(tmp.x, tmp.z);
}
function boatToWorld(b, local, out) { return out.copy(local).applyAxisAngle(THREE.Object3D.DEFAULT_UP, b.yaw).add(b.pos); }

function updateBoat(b, dt, t) {
  fwd.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)); right.set(fwd.z, 0, -fwd.x);
  const force = V(), torque = { v: 0 };
  const mine = current === b;
  // ---- remos (barco a remo)
  if (b.oars) {
    for (const o of b.oars) {
      const piv = boatToWorld(b, o.pivot, tmp2);
      let handle;
      if (mine && o.hand && o.hand.active && o.hand.btn[1]) handle = tmp3.copy(o.hand.pos);
      else {
        o.hand = null;
        if (mine && G.mode === 'desktop') { // no navegador: W/S remam os dois, A/D um de cada lado
          const fw = keyDown('KeyW') ? 1 : keyDown('KeyS') ? -1 : 0, turn = keyDown('KeyA') ? -1 : keyDown('KeyD') ? 1 : 0;
          const pw = clamp(fw + turn * o.side * -1, -1, 1); o.ph = (o.ph || 0) + dt * 3.0 * (pw !== 0);
          const sweep = Math.sin(o.ph) * 0.38, power = Math.cos(o.ph) * Math.sign(pw);
          handle = boatToWorld(b, tmp.set(o.side * 0.3, pw ? 0.535 + 0.085 * Math.tanh(4 * power) : 0.45, -0.3 + (pw ? sweep : 0)), tmp3);
        } else handle = boatToWorld(b, o.grip, tmp3); // remo descansando
      }
      // o remo é uma alavanca: empunhadura → tolete → pá
      const dir = tmp.subVectors(piv, handle); const inb = dir.length(); dir.normalize();
      const out = o.len - Math.min(inb, o.len - 0.6);
      o.prevBlade.copy(o.blade);
      o.blade.copy(piv).addScaledVector(dir, out - 0.25);
      o.mesh.position.copy(handle); o.mesh.quaternion.setFromUnitVectors(tmp.set(1, 0, 0), dir);
      const depth = WATER_Y - o.blade.y;
      o.inWater = depth > -0.02;
      if (o.inWater && o.prevBlade.lengthSq() > 0) {
        const sp = applyBlade(b, o.blade, o.prevBlade, dt, clamp(depth / 0.15 + 0.3, 0, 1), force, torque);
        if (!o.wasIn && sp > 0.4) { A.play('braçada', o.blade, { vol: 0.35 + Math.min(0.6, sp * 0.2), rate: rand(0.9, 1.1) }); if (o.hand) haptic(o.hand, 'braçada'); }
        if (o.hand && sp > 0.6 && Math.random() < dt * 6) { const a = o.hand.source?.gamepad?.hapticActuators?.[0]; try { a?.pulse?.(Math.min(0.5, sp * 0.12), 40); } catch { /* */ } }
      }
      if (o.wasIn && !o.inWater) A.splash(o.blade, 0.25, 0.7);
      o.wasIn = o.inWater;
    }
    // pegar o remo: aperte o botão lateral perto da empunhadura
    if (mine) for (const h of hands) {
      if (!h.active || !pressed(h, 1)) continue;
      let best = null, bd = 0.45;
      for (const o of b.oars) { const d = o.mesh.position.distanceTo(h.pos); if (d < bd && !o.hand) { bd = d; best = o; } }
      if (best) { best.hand = h; haptic(h, 'pegar'); A.play('rangido', best.mesh.position, { vol: 0.2, rate: 1.6 }); }
    }
  }
  // ---- remo duplo (caiaque)
  if (b.paddle) {
    const P = b.paddleState;
    const held = mine ? hands.filter((h) => h.active && h.btn[1]) : [];
    if (mine && G.mode === 'desktop') {
      const fw = keyDown('KeyW') ? 1 : keyDown('KeyS') ? -1 : 0, turn = keyDown('KeyA') ? -1 : keyDown('KeyD') ? 1 : 0;
      const on = fw !== 0 || turn !== 0;
      P.ph = (P.ph || 0) + dt * 4.2 * on;
      const hp = (P.ph % Math.PI) / Math.PI, side = turn ? -turn : (Math.sin(P.ph) > 0 ? 1 : -1);
      const dip = on ? Math.sin(hp * Math.PI) : 0, sweep = on ? (1 - 2 * hp) * (fw || 1) : 0;
      boatToWorld(b, tmp.set(0, 0.36, 0.2 + sweep * 0.5), P.center);
      P.axis.set(1, -0.85 * side * dip, 0).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, b.yaw);
    } else if (held.length === 2) {
      P.center.addVectors(held[0].pos, held[1].pos).multiplyScalar(0.5);
      P.axis.subVectors(held[1].pos, held[0].pos).normalize();
    } else if (held.length === 1) {
      P.center.copy(held[0].pos).addScaledVector(P.axis, held[0].handed === 'left' ? 0.3 : -0.3);
    } else { boatToWorld(b, tmp.set(0, 0.22, 0.35), P.center); P.axis.set(1, 0, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, b.yaw); }
    b.paddle.position.copy(P.center); b.paddle.quaternion.setFromUnitVectors(tmp.set(1, 0, 0), P.axis);
    for (let i = 0; i < 2; i++) {
      P.prev[i].copy(P.blades[i]);
      P.blades[i].copy(P.center).addScaledVector(P.axis, (i ? 1 : -1) * 0.95);
      const depth = WATER_Y - P.blades[i].y, inW = depth > -0.02;
      if (inW && P.prev[i].lengthSq() > 0) {
        const sp = applyBlade(b, P.blades[i], P.prev[i], dt, clamp(depth / 0.15 + 0.3, 0, 1), force, torque);
        if (!P.wasIn[i] && sp > 0.4) { A.play('braçada', P.blades[i], { vol: 0.3 + Math.min(0.5, sp * 0.2), rate: rand(1.05, 1.25) }); for (const h of held) haptic(h, 'braçada'); }
      }
      if (P.wasIn[i] && !inW) A.splash(P.blades[i], 0.2, 0.6);
      P.wasIn[i] = inW;
    }
  }
  // ---- motorzinho de conforto: analógico esquerdo (para quem não quer remar com os braços)
  if (mine && G.mode === 'vr') {
    const L = byHand('left');
    if (L && !L.isHand && Math.hypot(L.axes[0], L.axes[1]) > 0.2) {
      const dirF = b.faceBow ? 1 : -1;
      force.addScaledVector(fwd, -L.axes[1] * 160 * dirF); torque.v += -L.axes[0] * 70;
    }
  }
  // ---- água: arrasto forte de lado, fraco para a frente (o casco corta a água)
  const vf = b.vel.dot(fwd), vs = b.vel.dot(right);
  force.addScaledVector(fwd, -vf * Math.abs(vf) * b.foreDrag * 20 - vf * 4);
  force.addScaledVector(right, -vs * b.sideDrag * 25);
  torque.v += -b.angVel * b.angDrag * 60;
  // correnteza: a cachoeira empurra o barco para longe
  const W = POI.cachoeira, wd = Math.hypot(b.pos.x - W.x, b.pos.z - W.z);
  if (wd < 22) { force.x += (b.pos.x - W.x) / wd * (22 - wd) * 8; force.z += (b.pos.z - W.z) / wd * (22 - wd) * 8; }
  b.vel.addScaledVector(force, dt / b.mass); b.vel.y = 0;
  b.angVel += torque.v / b.inertia * dt;
  // ---- margem e píer: o barco encalha e bate
  const nx = b.pos.x + b.vel.x * dt, nz = b.pos.z + b.vel.z * dt;
  let hit = false;
  for (const s of [-0.45, 0, 0.45]) {
    const px = nx + fwd.x * s * b.L, pz = nz + fwd.z * s * b.L;
    if (heightAt(px, pz) > WATER_Y - b.draft - 0.05) hit = true;
  }
  const P = POI.pier, [lx, lz] = P.deck.toLocal(nx, nz);
  if (Math.abs(lx) < 1.1 + b.B * 0.5 && Math.abs(lz) < 8.6 + 0.3) hit = true;
  if (hit) {
    const sp = b.vel.length();
    if (sp > 0.5 && (!b.bumpT || t - b.bumpT > 0.6)) { b.bumpT = t; A.play('passo_madeira', b.pos, { vol: Math.min(1.2, sp * 0.6), rate: 0.55 }); if (mine) for (const h of hands) if (h.active) haptic(h, 'queda'); }
    b.vel.multiplyScalar(-0.25); b.angVel *= 0.5;
  } else { b.pos.x = nx; b.pos.z = nz; }
  b.yaw += b.angVel * dt;
  // ondinhas: balanço suave (quanto mais rápido, mais a proa sobe)
  b.bob += dt;
  const wave = 0.02 * Math.sin(b.bob * 1.3) + 0.012 * Math.sin(b.bob * 2.1 + 1);
  b.roll += (-(b.angVel * vf) * 0.03 + 0.015 * Math.sin(b.bob * 0.9) - b.roll) * Math.min(1, dt * 2);
  b.pitch += (-0.012 * clamp(vf, -2, 2) + 0.01 * Math.sin(b.bob * 1.1) - b.pitch) * Math.min(1, dt * 2);
  b.pos.y = WATER_Y + wave;
  b.g.position.copy(b.pos); b.g.rotation.set(b.pitch, b.yaw, b.roll, 'YXZ');
  // som da água no casco
  if (b.lap) { b.lap.setPos(b.pos); b.lap.g.gain.setTargetAtTime(Math.min(1.2, 0.08 + b.vel.length() * 0.5), A.ctx.currentTime, 0.3); }
}

export function updateBoats(dt, t) {
  if (!boats.length) return;
  msg = msg && (t % 4 < 3.9) ? msg : '';
  readHead();
  // você entra pelo píer ou pela margem: chegue perto e aperte A (controle direito) ou E (teclado)
  const R = byHand('right'), aNow = !!(R && R.btn[4]), aPress = aNow && !prevA; prevA = aNow;
  const eNow = keyDown('KeyE'), ePress = eNow && !prevE; prevE = eNow;
  if (current) {
    if (aPress || ePress) leaveBoat();
  } else {
    let best = null, bd = 2.6;
    for (const b of boats) { const d = Math.hypot(headPos.x - b.pos.x, headPos.z - b.pos.z); if (d < bd) { bd = d; best = b; } }
    if (best) { G.hint = (G.mode === 'desktop' ? 'E' : 'A') + `: entrar no ${best.name}`; if (aPress || ePress) boardBoat(best); }
  }
  for (const b of boats) updateBoat(b, dt, t);
  if (current) {
    const b = current;
    // você vai junto com o barco (posição e giro)
    tmp.copy(b.rigLocal).applyAxisAngle(THREE.Object3D.DEFAULT_UP, b.yaw).add(b.pos);
    rig.position.copy(tmp); rig.rotation.set(0, b.yaw + b.rigYaw, 0);
    if (Math.abs(b.angVel) > 0.25 && settings.vignette) comfortVignette(0.35);
    G.hint = msg || ((G.mode === 'desktop' ? 'W/S: remar · A/D: virar · E' : 'Segure o botão lateral perto do remo e puxe · A') + ': sair');
  }
}
export const boatDebug = { step(n, dt) { for (let i = 0; i < n; i++) updateBoats(dt, i * dt); }, boats, get current() { return current; }, board: (i) => boardBoat(boats[i]), leave: leaveBoat };
