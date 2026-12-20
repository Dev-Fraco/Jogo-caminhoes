// Vida selvagem: raposas que passeiam pela mata e fogem quando você chega perto, bichos mexendo nos arbustos.
import { THREE, world, rand, V, headPos, G } from './core.js';
import { heightAt, slopeAt, WATER_Y, POI } from './terrain.js';
import { collide, treeLayer } from './flora.js';
import * as SkeletonUtils from '../lib/addons/utils/SkeletonUtils.js';
import { A } from './audio.js';

const foxes = [];
let nextRustle = 8;

function freeSpot(cx, cz, r) {
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * 6.28, d = Math.random() * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (heightAt(x, z) > WATER_Y + 0.8 && slopeAt(x, z) < 0.5 && Math.hypot(x - POI.parque.x, z - POI.parque.z) > POI.parque.r) return [x, z];
  }
  return [cx, cz];
}

export function buildWildlife(foxGltf) {
  const src = foxGltf.scene;
  const bb = new THREE.Box3().setFromObject(src), size = bb.getSize(V());
  const scale = 0.95 / Math.max(size.x, size.z);
  const clips = foxGltf.animations;
  const clip = (n) => clips.find((c) => c.name.toLowerCase().includes(n)) || clips[0];
  const homes = [[25, 30], [-40, -30], [60, -60], [-70, 40], [90, 60], [-20, 110], [110, 120], [-120, -90], [30, -110], [-90, 150]];
  for (const [hx, hz] of homes) {
    const o = SkeletonUtils.clone(src); o.scale.setScalar(scale);
    o.traverse((m) => { if (m.isMesh) { m.frustumCulled = false; if (m.material) { m.material = m.material.clone(); m.material.color?.multiplyScalar(0.8); } } });
    const mixer = new THREE.AnimationMixer(o);
    const acts = { walk: mixer.clipAction(clip('walk')), run: mixer.clipAction(clip('run')), look: mixer.clipAction(clip('survey')) };
    acts.look.play();
    const [x, z] = freeSpot(hx, hz, 10);
    o.position.set(x, heightAt(x, z), z);
    world.add(o);
    foxes.push({ o, mixer, acts, cur: 'look', home: [hx, hz], target: null, wait: rand(2, 8), speed: 0, heading: Math.random() * 6.28 });
  }
}

function setAct(f, name) {
  if (f.cur === name) return;
  const from = f.acts[f.cur], to = f.acts[name];
  to.reset().play(); from.crossFadeTo(to, 0.35, false); f.cur = name;
}

export function updateWildlife(dt) {
  for (const f of foxes) {
    const p = f.o.position, d = Math.hypot(p.x - headPos.x, p.z - headPos.z);
    f.o.visible = d < 90 && G.mode !== 'ar';
    if (d > 120) continue; // longe: nem calcula
    if (d < 7 && f.cur !== 'run') { // você chegou perto: foge
      const a = Math.atan2(p.z - headPos.z, p.x - headPos.x) + rand(-0.5, 0.5);
      f.target = [p.x + Math.cos(a) * 25, p.z + Math.sin(a) * 25]; setAct(f, 'run'); f.wait = 0;
      if (d < 5) A.play('arbusto', p, { vol: 0.6, ref: 2 });
    }
    if (!f.target) {
      if ((f.wait -= dt) < 0) { f.target = freeSpot(f.home[0], f.home[1], 30); setAct(f, 'walk'); }
    } else {
      const dx = f.target[0] - p.x, dz = f.target[1] - p.z, dist = Math.hypot(dx, dz);
      const sp = f.cur === 'run' ? 4.5 : 1.1;
      if (dist < 0.6) { f.target = null; f.wait = rand(3, 10); setAct(f, 'look'); }
      else {
        const want = Math.atan2(dx, dz);
        let diff = want - f.heading; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        f.heading += diff * Math.min(1, dt * 4);
        let nx = p.x + Math.sin(f.heading) * sp * dt, nz = p.z + Math.cos(f.heading) * sp * dt;
        [nx, nz] = collide(nx, nz, 0.2);
        if (heightAt(nx, nz) < WATER_Y + 0.4) { f.target = null; f.wait = 1; setAct(f, 'look'); }
        else { p.x = nx; p.z = nz; }
      }
    }
    p.y = heightAt(p.x, p.z);
    f.o.rotation.y = f.heading;
    f.mixer.update(dt);
  }
  // algum bicho mexendo num arbusto perto de você
  if ((nextRustle -= dt) < 0 && G.mode !== 'ar') {
    nextRustle = rand(10, 30);
    const near = treeLayer.items.filter((t) => t.bush && Math.hypot(t.x - headPos.x, t.z - headPos.z) < 18 && Math.hypot(t.x - headPos.x, t.z - headPos.z) > 4);
    if (near.length) { const b = near[Math.floor(Math.random() * near.length)]; A.play('arbusto', new THREE.Vector3(b.x, b.y + 0.4, b.z), { vol: 0.5, ref: 2 }); }
  }
}
