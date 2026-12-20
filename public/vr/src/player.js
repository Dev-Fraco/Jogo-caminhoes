// Jogador: mãos e controles 3D, andar/correr, teletransporte, giro, vinheta (conforto), gravidade, nadar/mergulhar e passos.
import { THREE, renderer, scene, camera, rig, settings, G, V, UP, clamp, rand, headPos, headDir, readHead } from './core.js';
import { GLTFLoader } from '../lib/addons/loaders/GLTFLoader.js';
import { XRControllerModelFactory } from '../lib/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from '../lib/addons/webxr/XRHandModelFactory.js';
import { heightAt, surfaceAt, slopeAt, WATER_Y, HALF } from './terrain.js';
import { collide } from './flora.js';
import { A } from './audio.js';

const tmpA = V(), tmpB = V(), tmpC = V(), tmpQ = new THREE.Quaternion();

// ---------------------------------------------------------------- vibração diferente para cada ação
export const HAPTIC = {
  pegar: [0.2, 20], entregar: [0.12, 15], acender: [0.5, 120], queda: [0.55, 70], braçada: [0.15, 35],
  passo: [0.04, 12], trovao: [0.35, 250], ui: [0.25, 18], agua: [0.2, 60],
  motor: [0.06, 60], tranco: [0.7, 140], botao: [0.4, 25], rangido: [0.3, 220], coracao: [0.45, 55], impacto: [1, 300],
};
export function haptic(h, kind) {
  const [v, ms] = HAPTIC[kind] || [0.2, 20];
  const act = h?.source?.gamepad?.hapticActuators?.[0];
  try { act?.pulse?.(v, ms); } catch { /* sem vibração */ }
}
export function hapticAll(kind) { for (const h of hands) if (h.active) haptic(h, kind); }

// ---------------------------------------------------------------- mãos e controles
const ctrlFactory = new XRControllerModelFactory(new GLTFLoader()); ctrlFactory.setPath('./assets/profiles');
const handFactory = new XRHandModelFactory(new GLTFLoader()); handFactory.setPath('./assets/profiles/generic-hand/');
export const handLights = [0, 1].map(() => { const l = new THREE.PointLight(0xd6ff7a, 0, 5, 2); scene.add(l); return l; });
export const hands = [0, 1].map((i) => {
  const grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i), ray = renderer.xr.getController(i);
  grip.add(ctrlFactory.createControllerModel(grip));
  hand.add(handFactory.createHandModel(hand, 'mesh'));
  rig.add(grip, hand, ray);
  const h = {
    i, grip, hand, ray, light: handLights[i], source: null, isHand: false, handed: '', active: false,
    pos: V(), quat: new THREE.Quaternion(), local: V(), lastLocal: V(), vel: V(), carried: 0, pinch: false, cool: 0,
    btn: [], prev: [], axes: [0, 0],
  };
  const onConn = (e) => { h.source = e.data; h.isHand = !!e.data.hand; h.handed = e.data.handedness; };
  const onDisc = () => { h.source = null; h.active = false; };
  for (const o of [grip, hand]) { o.addEventListener('connected', onConn); o.addEventListener('disconnected', onDisc); }
  return h;
});
export const byHand = (side) => hands.find((h) => h.active && h.handed === side);
export const pressed = (h, b) => !!h && h.btn[b] && !h.prev[b]; // acabou de apertar

// ---------------------------------------------------------------- estruturas (torre, píer, pontes): chão e paredes extras
// Cada estrutura: { ground(x, z, pésY) → { y, mat } | null, blocks(x0, z0, x1, z1, pésY) → true se uma parede impede }
export const structures = [];
const gHit = { y: 0, mat: 'terra', s: null };
/** Chão mais alto sob (x,z) que ainda dá para pisar a partir da altura dos pés. */
export function groundAt(x, z, feetY = 1e9) {
  gHit.y = heightAt(x, z); gHit.mat = null; gHit.s = null;
  for (const st of structures) {
    const r = st.ground(x, z, feetY);
    if (r && r.y <= feetY + 0.45 && r.y > gHit.y) { gHit.y = r.y; gHit.mat = r.mat; gHit.s = st; }
  }
  return gHit;
}
// escurecer a visão (queda, desmaio, troca de lugar)
const fadeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 8), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false }));
fadeMesh.renderOrder = 1000; camera.add(fadeMesh);
export const fade = { v: 0, target: 0, speed: 2.5, onBlack: null };
export function fadeTo(target, speed = 2.5, onBlack = null) { fade.target = target; fade.speed = speed; if (onBlack) fade.onBlack = onBlack; }
export const fall = { air: 0, from: 0, wind: null, respawn: null };

// ---------------------------------------------------------------- vinheta de conforto (escurece as bordas em movimento)
const vignette = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.5, 48, 1), new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, uniforms: { uA: { value: 0 } },
  vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'uniform float uA; varying vec2 vP; void main(){ float r = length(vP); gl_FragColor = vec4(0.0,0.0,0.0, uA*smoothstep(0.11, 0.2, r)); }',
}));
vignette.position.z = -0.12; vignette.renderOrder = 999; camera.add(vignette);
let vigTarget = 0;
export function comfortVignette(v) { vigTarget = Math.max(vigTarget, v); }

// ---------------------------------------------------------------- teletransporte (arco de parábola)
const ARC_N = 32;
const arc = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3)),
  new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.8 }));
arc.frustumCulled = false; arc.visible = false; scene.add(arc);
const marker = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.32, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.8 }));
marker.visible = false; scene.add(marker);
let tpValid = false; const tpPoint = V();
function updateArc(h) {
  h.ray.getWorldPosition(tmpA); tmpB.set(0, 0, -1).applyQuaternion(h.ray.getWorldQuaternion(tmpQ)).multiplyScalar(9);
  const p = arc.geometry.attributes.position; let hit = false;
  for (let i = 0; i < ARC_N; i++) {
    const t = i * 0.06; const x = tmpA.x + tmpB.x * t, y = tmpA.y + tmpB.y * t - 4.9 * t * t, z = tmpA.z + tmpB.z * t;
    p.setXYZ(i, x, y, z);
    if (!hit && y <= heightAt(x, z)) { hit = true; tpPoint.set(x, heightAt(x, z), z); for (let k = i + 1; k < ARC_N; k++) p.setXYZ(k, x, y, z); break; }
  }
  p.needsUpdate = true;
  tpValid = hit && tpPoint.y > WATER_Y + 0.1 && slopeAt(tpPoint.x, tpPoint.z) < 0.7;
  arc.material.color.set(tpValid ? 0x9fe8ff : 0xff7a7a); arc.visible = true;
  marker.visible = tpValid; marker.position.copy(tpPoint).y += 0.03;
}
function teleport() {
  readHead();
  const dx = tpPoint.x - headPos.x, dz = tpPoint.z - headPos.z;
  rig.position.x += dx; rig.position.z += dz; rig.position.y = tpPoint.y; vy = 0;
  vigTarget = 1; A.play('passo_terra', tpPoint, { vol: 0.5 });
}

// ---------------------------------------------------------------- movimento, gravidade, água
let vy = 0, stepAcc = 0, lastX = 0, lastZ = 0, underTime = 0, strokeCool = 0, swimVel = V(), diveY = 0;
export const body = { moving: 0, running: false, speed: 0, ground: null, onStructure: null, seated: null };

export function snapTurn(angle) {
  readHead();
  rig.position.sub(headPos).applyAxisAngle(UP, angle).add(headPos);
  rig.rotation.y += angle;
  vigTarget = Math.max(vigTarget, 0.6);
}
/** Move a cabeça (dx,dz) respeitando troncos, pedras e a borda do mundo. */
export function moveRig(dx, dz) {
  readHead();
  let hx = headPos.x + dx, hz = headPos.z + dz;
  if (Math.hypot(hx, hz) > HALF - 30) return;
  const feet = rig.position.y;
  if (feet - heightAt(hx, hz) < 2.5) [hx, hz] = collide(hx, hz); // troncos e pedras só valem no chão
  for (const st of structures) if (st.blocks(headPos.x, headPos.z, hx, hz, feet)) return;
  // não sobe paredão sem escalar
  if (!G.swimming && groundAt(hx, hz, feet).y - feet > 0.5) return;
  rig.position.x += hx - headPos.x; rig.position.z += hz - headPos.z;
}

export function resetPlayer(x = 0, z = 2) {
  rig.position.set(x, groundAt(x, z, heightAt(x, z) + 2).y, z); rig.rotation.set(0, 0, 0); vy = 0; diveY = 0; fall.air = 0;
  if (G.mode === 'desktop') camera.position.set(0, 1.6, 0);
  readHead(); lastX = headPos.x; lastZ = headPos.z;
}

const keys = {};
addEventListener('keydown', (e) => { keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });
export let yaw = 0, pitch = 0; let dragging = false;
renderer.domElement.addEventListener('pointerdown', (e) => { dragging = true; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging || G.mode !== 'desktop') return;
  yaw -= e.movementX * 0.004; pitch = clamp(pitch - e.movementY * 0.004, -1.3, 1.3);
});
export function resetLook() { yaw = 0; pitch = 0; }
export function setLook(y, p) { yaw = y; pitch = p; }
export const keyDown = (c) => !!keys[c];

function readHands() {
  for (const h of hands) {
    h.prev = h.btn.slice(); h.active = false;
    if (!h.source) continue;
    const gp = h.source.gamepad;
    h.btn = gp ? gp.buttons.map((b) => b.pressed) : [];
    h.axes = gp ? [gp.axes[2] || 0, gp.axes[3] || 0] : [0, 0];
    if (h.isHand) {
      const j = h.hand.joints, palm = j['middle-finger-phalanx-proximal'] || j['wrist'];
      if (palm && palm.visible) { palm.getWorldPosition(h.pos); palm.getWorldQuaternion(h.quat); h.active = true; }
      const tt = j['thumb-tip'], it = j['index-finger-tip'];
      h.pinch = !!(tt && it && tt.visible && it.visible && tt.position.distanceTo(it.position) < 0.025);
      h.btn[1] = h.pinch; // pinça vale como "apertar"
      if (palm && palm.visible) h.local.copy(palm.position);
    } else if (h.grip.visible) {
      h.grip.getWorldPosition(h.pos); h.grip.getWorldQuaternion(h.quat); h.active = true; h.local.copy(h.grip.position);
    }
  }
}

function screenFx(dt) {
  // escurecimento
  fade.v += clamp(fade.target - fade.v, -fade.speed * dt, fade.speed * dt);
  fadeMesh.material.opacity = fade.v; fadeMesh.visible = fade.v > 0.001;
  if (fade.v >= 0.999 && fade.onBlack) { const f = fade.onBlack; fade.onBlack = null; f(); }
  // vinheta
  if (settings.vignette && G.mode === 'vr') { vignette.visible = true; vignette.material.uniforms.uA.value += (vigTarget - vignette.material.uniforms.uA.value) * Math.min(1, dt * 8); }
  else vignette.visible = false;
  vigTarget = 0;
}
export function updatePlayer(dt) {
  readHands();
  readHead();
  if (body.seated) { // num barco: quem move você é o barco (boats.js)
    if (G.mode === 'desktop') camera.rotation.set(pitch, yaw, 0, 'YXZ');
    G.swimming = false; G.underwater = false; vy = 0; fall.air = 0; fall.wind?.set(0);
    for (const h of hands) { h.vel.copy(h.local).sub(h.lastLocal).divideScalar(Math.max(dt, 1e-3)); h.lastLocal.copy(h.local); }
    screenFx(dt); rig.userData.seatOffset = 0;
    return;
  }
  const xr = G.mode === 'vr' || G.mode === 'ar';
  let mx = 0, mz = 0, run = false, turn = 0;
  if (G.mode === 'desktop') {
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    const right = tmpC.set(-headDir.z, 0, headDir.x);
    if (keys.KeyW || keys.ArrowUp) { mx += headDir.x; mz += headDir.z; }
    if (keys.KeyS || keys.ArrowDown) { mx -= headDir.x; mz -= headDir.z; }
    if (keys.KeyD || keys.ArrowRight) { mx += right.x; mz += right.z; }
    if (keys.KeyA || keys.ArrowLeft) { mx -= right.x; mz -= right.z; }
    run = !!(keys.ShiftLeft || keys.ShiftRight);
    const h = hands[0]; h.active = true; h.handed = 'right';
    tmpA.set(0.12, -0.28, -0.6).applyQuaternion(camera.getWorldQuaternion(tmpQ));
    camera.getWorldPosition(h.pos).add(tmpA);
    hands[1].active = false;
  } else if (G.mode === 'vr') {
    const L = byHand('left'), R = byHand('right');
    if (L && !L.isHand) {
      const [sx, sy] = L.axes;
      if (Math.hypot(sx, sy) > 0.15 && settings.move === 'smooth') {
        const right = tmpC.set(-headDir.z, 0, headDir.x);
        mx = headDir.x * -sy + right.x * sx; mz = headDir.z * -sy + right.z * sx;
        run = !!L.btn[3]; // apertar o analógico = correr
      }
    }
    if (L && L.isHand && L.pinch) { mx = headDir.x; mz = headDir.z; } // só mãos: pinça esquerda anda
    if (R && !R.isHand) {
      const [sx, sy] = R.axes;
      if (settings.turn === 'snap') {
        R.cool -= dt;
        if (Math.abs(sx) > 0.7 && R.cool <= 0) { snapTurn(-Math.sign(sx) * Math.PI / 6); R.cool = 0.35; }
        if (Math.abs(sx) < 0.3) R.cool = 0;
      } else if (Math.abs(sx) > 0.2) turn = -sx * 1.6 * dt;
      // teletransporte: empurre o analógico direito para frente, mire e solte
      if (settings.move === 'teleport' || settings.move === 'both') {
        if (sy < -0.6) updateArc(R);
        else if (arc.visible) { arc.visible = false; marker.visible = false; if (tpValid) teleport(); }
      }
    }
  }
  if (turn) { rig.position.sub(headPos).applyAxisAngle(UP, turn).add(headPos); rig.rotation.y += turn; vigTarget = Math.max(vigTarget, 0.5); }

  // água: nadar e mergulhar
  const ground = heightAt(headPos.x, headPos.z);
  const eye = G.mode === 'desktop' ? 1.6 : clamp(camera.position.y, 0.6, 2.2);
  const deep = ground < WATER_Y - 1.15 && groundAt(headPos.x, headPos.z, rig.position.y).y < WATER_Y - 1.15 && !body.seated;
  if (deep && !G.swimming) { G.swimming = true; diveY = 0; A.play('braçada', headPos, { vol: 0.8 }); hapticAll('agua'); }
  if (!deep && G.swimming) { G.swimming = false; }
  let speed = run ? 4.2 : 1.8;
  if (G.swimming) speed = 1.1;
  if (mx || mz) {
    const l = Math.hypot(mx, mz); moveRig(mx / l * Math.min(1, l) * speed * dt, mz / l * Math.min(1, l) * speed * dt);
    vigTarget = Math.max(vigTarget, run ? 0.85 : 0.6);
  }
  if (G.swimming && xr) { // braçadas: segure o botão lateral (ou faça pinça) e puxe a água
    strokeCool -= dt;
    for (const h of hands) {
      if (!h.active) continue;
      h.vel.copy(h.local).sub(h.lastLocal).divideScalar(Math.max(dt, 1e-3));
      h.lastLocal.copy(h.local);
      if (h.btn[1] && h.vel.length() < 6) {
        tmpA.copy(h.vel).applyQuaternion(rig.quaternion).multiplyScalar(-0.9);
        swimVel.addScaledVector(tmpA, dt * 3);
        if (h.vel.length() > 1.2 && strokeCool < 0) { A.play('braçada', h.pos, { vol: 0.5 }); haptic(h, 'braçada'); strokeCool = 0.5; }
      }
    }
  }
  if (G.swimming) {
    swimVel.multiplyScalar(Math.pow(0.35, dt));
    if (swimVel.lengthSq() > 1e-4) moveRig(swimVel.x * dt, swimVel.z * dt);
    if (G.mode === 'desktop') { if (keys.KeyC) diveY -= dt * 1.2; if (keys.Space) diveY += dt * 1.5; }
    diveY += swimVel.y * dt; diveY = Math.min(0, Math.max(diveY + dt * 0.25, ground - WATER_Y + eye - 0.4)); // flutua de volta
    rig.position.y = WATER_Y - eye + 0.12 + diveY; vy = 0;
  } else {
    // gravidade e queda
    const gr = groundAt(headPos.x, headPos.z, rig.position.y), g = gr.y, mat = gr.mat;
    if (rig.position.y > g + 0.02) {
      if (fall.air === 0) fall.from = rig.position.y;
      fall.air += dt; vy = Math.max(vy - 9.8 * dt, -55); rig.position.y += vy * dt;
    }
    if (rig.position.y <= g) {
      const p = tmpA.set(headPos.x, g, headPos.z);
      if (vy < -11) { // queda feia: impacto, visão escurece e você volta ao ponto seguro
        A.play(mat === 'metal' ? 'queda_metal' : 'queda_terra', p, { vol: 1.6, rate: 0.6 }); A.play('baque_metal', p, { vol: 0.3, rate: 0.5 });
        hapticAll('impacto'); fade.v = 1; fadeTo(1, 9, () => { fall.respawn?.(); fadeTo(0, 0.8); });
      } else if (vy < -3.5) { A.play(mat === 'metal' ? 'queda_metal' : mat === 'madeira' ? 'passo_madeira' : surfaceAt(headPos.x, headPos.z) === 'grama' ? 'queda_grama' : 'queda_terra', p, { vol: 0.9 }); hapticAll('queda'); }
      rig.position.y = g; vy = 0; fall.air = 0;
    }
    // queda livre longa: vento rugindo e a visão escurece antes do chão
    const drop = fall.air > 0 ? fall.from - rig.position.y : 0;
    if (drop > 16 && fade.target < 1) fadeTo(1, 1.2, () => { fall.respawn?.(); vy = 0; fall.air = 0; fadeTo(0, 0.8); });
  }
  if (!fall.wind && A.ctx) fall.wind = A.windLoop();
  fall.wind?.set(G.swimming ? 0 : clamp(-vy / 30, 0, 1.4), Math.random());
  if (G.mode === 'desktop' && !G.swimming && rig.position.y - groundAt(headPos.x, headPos.z, rig.position.y).y < 0.05 && keys.Space && vy === 0) vy = 4;

  // embaixo d'água?
  readHead();
  const under = headPos.y < WATER_Y - 0.05 && G.swimming;
  if (under) underTime += dt;
  if (!under && G.underwater && underTime > 6) A.play('respiracao', headPos, { vol: 0.7, ref: 0.5 }); // volta pra superfície puxando o ar
  if (!under) underTime = 0;
  G.underwater = under;

  // passos (inclusive quando você anda de verdade pela sala)
  const moved = Math.hypot(headPos.x - lastX, headPos.z - lastZ); lastX = headPos.x; lastZ = headPos.z;
  body.speed = moved / Math.max(dt, 1e-3); body.running = run;
  const under2 = groundAt(headPos.x, headPos.z, rig.position.y);
  body.ground = under2.mat; body.onStructure = under2.s;
  if (!G.swimming && moved < 1 && rig.position.y - under2.y < 0.1) {
    stepAcc += moved;
    if (stepAcc > (run ? 1.1 : 0.72)) {
      stepAcc = 0;
      const s = under2.mat || surfaceAt(headPos.x, headPos.z);
      A.play(s === 'madeira' ? 'passo_madeira' : s === 'metal' ? 'passo_metal' : s === 'grama' ? 'passo_grama' : 'passo_terra', tmpA.set(headPos.x, headPos.y - eye + 0.05, headPos.z), { vol: run ? 0.75 : 0.5, rate: rand(0.94, 1.06), env: 0.1 });
    }
  }
  screenFx(dt);
  // altura sentado: sobe a câmera para a altura de quem está de pé
  rig.position.y += settings.seated && G.mode === 'vr' ? 0.45 : 0;
  rig.userData.seatOffset = settings.seated && G.mode === 'vr' ? 0.45 : 0;
}
/** Desfaz o ajuste de "sentado" antes da próxima física (chamado no começo do quadro). */
export function preUpdatePlayer() { rig.position.y -= rig.userData.seatOffset || 0; rig.userData.seatOffset = 0; }
