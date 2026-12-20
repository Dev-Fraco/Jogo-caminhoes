// Mais vida: garças voando em bando, patos no lago, peixes que pulam, morcegos caçando perto das luzes,
// e os sons da noite (coruja, grilos que calam quando você chega perto, sapos na beira d'água).
import { THREE, world, V, rand, rnd, srand, clamp, headPos, G } from './core.js';
import { heightAt, WATER_Y, POI, regionAt } from './terrain.js';
import { A } from './audio.js';
import { boatDebug } from './boats.js';
import { TOWER } from './tower.js';

const birds = [], ducks = [], bats = [], fish = { mesh: null, t: -1, p0: V(), dir: V(), ring: null, ringT: 9 };
const tmp = V();
let owlT = 8, cricketT = 0, frogT = 3, fishT = 6;

// ---------------------------------------------------------------- garças em bando (modelo com bater de asas de verdade)
function buildBirds(gltf) {
  if (!gltf) return;
  const src = gltf.scene, clip = gltf.animations[0];
  const bb = new THREE.Box3().setFromObject(src), span = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
  const flocks = [
    { c: V().set(POI.lago.x, 55, POI.lago.z), r: 70, sp: 0.06, n: 6 },
    { c: V().set(-60, 70, -60), r: 110, sp: -0.045, n: 5 },
  ];
  for (const f of flocks) for (let i = 0; i < f.n; i++) {
    const o = src.clone(true); o.scale.setScalar(1.9 / span);
    o.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.color?.multiplyScalar(0.55); } });
    const mixer = new THREE.AnimationMixer(o); const act = mixer.clipAction(clip); act.time = rnd() * clip.duration; act.timeScale = srand(0.8, 1.1); act.play();
    world.add(o);
    birds.push({ o, mixer, f, off: V().set(srand(-8, 8), srand(-4, 4), srand(-8, 8)), ph: i * 0.09 + rnd() * 0.04 });
  }
}

// ---------------------------------------------------------------- patos (feitos à mão: corpo, pescoço verde, bico amarelo)
function duckMesh(male) {
  const g = new THREE.Group();
  const bodyM = new THREE.MeshPhongMaterial({ color: male ? 0x6f6a62 : 0x6b5034, shininess: 25 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8).scale(0.85, 0.62, 1.35), bodyM); body.position.y = 0.05; g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 8).rotateX(-Math.PI / 2 - 0.5), new THREE.MeshPhongMaterial({ color: male ? 0x2a2a28 : 0x5a4028 })); tail.position.set(0, 0.11, -0.24); g.add(tail);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.16, 8), new THREE.MeshPhongMaterial({ color: male ? 0x1d4a2a : 0x6b5034, shininess: male ? 80 : 20 })); neck.position.set(0, 0.17, 0.15); neck.rotation.x = 0.35; g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8).scale(0.9, 0.9, 1.15), neck.material); head.position.set(0, 0.26, 0.2); g.add(head);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 5, 14).rotateX(Math.PI / 2 - 0.35), new THREE.MeshPhongMaterial({ color: 0xdedad0 })); ring.position.set(0, 0.11, 0.13); if (male) g.add(ring);
  const beak = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6).scale(0.8, 0.35, 1.6), new THREE.MeshPhongMaterial({ color: 0xc9a020 })); beak.position.set(0, 0.245, 0.28); g.add(beak);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), new THREE.MeshBasicMaterial({ color: 0x050505 })); e.position.set(s * 0.045, 0.275, 0.23); g.add(e); }
  return g;
}
function buildDucks() {
  const L = POI.lago;
  for (let i = 0; i < 6; i++) {
    const d = duckMesh(i % 2 === 0); world.add(d);
    const a = srand(2.4, 3.6), r = L.r * srand(0.45, 0.7);
    ducks.push({ o: d, x: L.x + Math.cos(a) * r, z: L.z + Math.sin(a) * r, h: rnd() * 6.28, sp: 0.25, target: null, wait: 0, quackT: rand(5, 20), wake: null });
  }
}

// ---------------------------------------------------------------- peixe que pula
function buildFish() {
  const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(Math.sin(t * Math.PI) * 0.06 * (1 - 0.4 * t), (t - 0.5) * 0.42)); }
  const g = new THREE.LatheGeometry(pts, 10).rotateX(Math.PI / 2).scale(0.7, 1, 1);
  const tailG = new THREE.ConeGeometry(0.06, 0.1, 4).rotateX(-Math.PI / 2).scale(0.15, 1, 1).translate(0, 0, -0.24);
  const m = new THREE.Group();
  m.add(new THREE.Mesh(g, new THREE.MeshPhongMaterial({ color: 0x7d8a80, specular: 0xffffff, shininess: 90 })), new THREE.Mesh(tailG, new THREE.MeshPhongMaterial({ color: 0x5a645c, side: THREE.DoubleSide })));
  m.visible = false; world.add(m); fish.mesh = m;
  const rc = document.createElement('canvas'); rc.width = rc.height = 64; const c = rc.getContext('2d'); c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 3; c.beginPath(); c.arc(32, 32, 28, 0, 7); c.stroke();
  fish.ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(rc), transparent: true, depthWrite: false, opacity: 0 }));
  fish.ring.renderOrder = 4; world.add(fish.ring);
}

// ---------------------------------------------------------------- morcegos (asas batendo rápido, voo em zigue-zague)
function batMesh() {
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0x0c0b0a, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4).scale(1, 0.8, 1.8), mat); g.add(body);
  const wingShape = new THREE.Shape([new THREE.Vector2(0, 0.03), new THREE.Vector2(0.09, 0.05), new THREE.Vector2(0.2, 0.02), new THREE.Vector2(0.17, -0.03), new THREE.Vector2(0.12, -0.01), new THREE.Vector2(0.07, -0.05), new THREE.Vector2(0, -0.04)]);
  const wg = new THREE.ShapeGeometry(wingShape).rotateX(-Math.PI / 2);
  const wings = [-1, 1].map((s) => { const p = new THREE.Group(); const w = new THREE.Mesh(wg, mat); w.scale.x = s; p.add(w); g.add(p); return p; });
  g.userData.wings = wings; return g;
}
function buildBats() {
  const spots = [[TOWER.x, TOWER.pad + 6, TOWER.z], [POI.lago.x - 40, 4, POI.lago.z], [POI.cabana.x + 4, 5, POI.cabana.z + 6], [POI.pier.x, 3.5, POI.pier.z]];
  for (let i = 0; i < 12; i++) {
    const s = spots[i % spots.length], o = batMesh(); world.add(o);
    bats.push({ o, c: V().set(s[0], s[1], s[2]), a: rnd() * 10, b: rnd() * 10, sp: srand(0.8, 1.4), r: srand(4, 9) });
  }
}

export function buildFauna(storkGltf) { buildBirds(storkGltf); buildDucks(); buildFish(); buildBats(); }

export function updateFauna(dt, t) {
  // garças
  for (const b of birds) {
    const f = b.f, a = t * f.sp + b.ph * 6.28;
    const x = f.c.x + Math.cos(a) * f.r + b.off.x, z = f.c.z + Math.sin(a) * f.r + b.off.z, y = f.c.y + b.off.y + Math.sin(t * 0.3 + b.ph * 20) * 3;
    b.o.position.set(x, y, z);
    b.o.rotation.set(0, Math.atan2(-Math.sin(a) * Math.sign(f.sp), Math.cos(a) * Math.sign(f.sp)), -Math.sign(f.sp) * 0.25);
    b.mixer.update(dt);
  }
  // patos: nadam devagar, mudam de rumo, fogem de você e do barco, grasnam
  const boat = boatDebug.current, threat = boat ? boat.pos : headPos;
  for (const d of ducks) {
    const tx = threat.x - d.x, tz = threat.z - d.z, td = Math.hypot(tx, tz);
    d.wait -= dt;
    if (td < 9) { d.h = Math.atan2(-tx, -tz); d.sp = Math.min(1.4, d.sp + dt * 2); if (td < 6 && d.quackT > 1) d.quackT = 0.2; }
    else { d.sp += (0.25 - d.sp) * dt; if (d.wait < 0) { d.wait = rand(4, 12); d.h += srand(-1.2, 1.2); } }
    const nx = d.x + Math.sin(d.h) * d.sp * dt, nz = d.z + Math.cos(d.h) * d.sp * dt;
    if (heightAt(nx, nz) < WATER_Y - 0.4) { d.x = nx; d.z = nz; } else d.h += Math.PI * 0.6 * dt * 4; // não sai da água
    d.o.position.set(d.x, WATER_Y - 0.02 + Math.sin(t * 2 + d.h) * 0.012, d.z); d.o.rotation.set(0, d.h, Math.sin(t * 1.5 + d.x) * 0.04);
    d.quackT -= dt;
    if (d.quackT < 0) { d.quackT = rand(8, 25); if (Math.hypot(headPos.x - d.x, headPos.z - d.z) < 70) A.play('pato', tmp.set(d.x, WATER_Y + 0.25, d.z), { vol: 0.7, rate: rand(0.9, 1.1), ref: 2 }); }
  }
  // peixe: pula de vez em quando perto de você (se você estiver no lago ou na margem)
  const nearLake = Math.hypot(headPos.x - POI.lago.x, headPos.z - POI.lago.z) < POI.lago.r + 40;
  fishT -= dt;
  if (fish.t < 0 && fishT < 0 && nearLake) {
    fishT = rand(6, 16);
    for (let k = 0; k < 10; k++) {
      const a = rnd() * 6.28, r = srand(6, 25), x = headPos.x + Math.cos(a) * r, z = headPos.z + Math.sin(a) * r;
      if (heightAt(x, z) < WATER_Y - 1.2) { fish.t = 0; fish.p0.set(x, WATER_Y, z); fish.dir.set(Math.cos(a + 1.3), 0, Math.sin(a + 1.3)); fish.dur = srand(0.55, 0.8); A.splash(fish.p0, 0.35, 0.6); break; }
    }
  }
  if (fish.t >= 0) {
    fish.t += dt; const k = fish.t / fish.dur;
    if (k >= 1) { fish.t = -1; fish.mesh.visible = false; tmp.copy(fish.p0).addScaledVector(fish.dir, 0.9); A.splash(tmp, 0.6, 1); fish.ring.position.copy(tmp).y = WATER_Y + 0.04; fish.ringT = 0; }
    else {
      fish.mesh.visible = true; const h = 4 * k * (1 - k) * 0.55;
      fish.mesh.position.copy(fish.p0).addScaledVector(fish.dir, 0.9 * k).y = WATER_Y + h - 0.05;
      fish.mesh.rotation.set(-(1 - 2 * k) * 1.1, Math.atan2(fish.dir.x, fish.dir.z), Math.sin(t * 30) * 0.2, 'YXZ');
    }
  }
  if (fish.ringT < 3) { fish.ringT += dt; const s = 0.3 + fish.ringT * 1.6; fish.ring.scale.set(s, 1, s); fish.ring.material.opacity = 0.5 * (1 - fish.ringT / 3); }
  // morcegos
  for (const b of bats) {
    b.a += dt * b.sp; b.b += dt * b.sp * 1.37;
    const x = b.c.x + Math.sin(b.a) * b.r + Math.sin(b.b * 2.3) * 1.2, z = b.c.z + Math.cos(b.a * 0.8) * b.r + Math.cos(b.b * 1.9) * 1.2, y = b.c.y + Math.sin(b.b) * 1.5 + 1.5;
    const o = b.o; tmp.set(x, y, z); o.lookAt(tmp); o.position.copy(tmp);
    const flap = Math.sin(t * 28 + b.a * 10) * 0.9; o.userData.wings[0].rotation.z = flap; o.userData.wings[1].rotation.z = -flap;
  }
  // sons da noite
  if (!A.ctx || G.mode === 'menu') return;
  const reg = regionAt(headPos.x, headPos.z), alt = G.alt || 0;
  owlT -= dt;
  if (owlT < 0) { owlT = rand(18, 45); const a = rnd() * 6.28, r = srand(35, 80); A.owl(tmp.set(headPos.x + Math.cos(a) * r, heightAt(headPos.x + Math.cos(a) * r, headPos.z + Math.sin(a) * r) + 12, headPos.z + Math.sin(a) * r), 0.7); }
  cricketT -= dt;
  if (cricketT < 0 && alt < 6 && !G.underwater) {
    cricketT = rand(0.08, 0.35);
    const a = rnd() * 6.28, r = srand(3.5, 14), x = headPos.x + Math.cos(a) * r, z = headPos.z + Math.sin(a) * r, h = heightAt(x, z);
    if (h > WATER_Y + 0.3 && reg !== 'alto') A.cricket(tmp.set(x, h + 0.1, z), 0.12 * (1 - (G.wetness || 0))); // perto de você (menos de 3,5 m) eles se calam
  }
  frogT -= dt;
  const lakeD = Math.hypot(headPos.x - POI.lago.x, headPos.z - POI.lago.z) - POI.lago.r;
  if (frogT < 0 && lakeD < 40) {
    frogT = rand(0.6, 3);
    for (let k = 0; k < 8; k++) { const a = rnd() * 6.28, r = srand(8, 30), x = headPos.x + Math.cos(a) * r, z = headPos.z + Math.sin(a) * r, h = heightAt(x, z); if (h > WATER_Y - 0.3 && h < WATER_Y + 0.6) { A.frog(tmp.set(x, WATER_Y + 0.1, z), 0.4); break; } }
  }
}
