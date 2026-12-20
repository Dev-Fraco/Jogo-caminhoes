// Vegetação e pedras do mundo aberto: milhares de árvores, mas só as próximas e à sua frente são desenhadas.
import { THREE, world, renderer, camera, rnd, srand, hash2, V, Q, ANISO, addWind, smooth, wind } from './core.js';
import { heightAt, slopeAt, WATER_Y, POI, HALF, trailAt, polyDist, STREAM } from './terrain.js';
import { Tree, TreePreset } from '../lib/ez-tree.js';
import { SimplifyModifier } from '../lib/addons/modifiers/SimplifyModifier.js';

/** Pedras normalizadas + versão leve (~20% dos triângulos) para ver de longe. */
export async function prepareRocks(models) {
  const rocks = ['rock1', 'rock2', 'rock3'].map((n) => normalizedRock(models[n]));
  const sm = new SimplifyModifier();
  for (const r of rocks) { try { r.lo = await sm.modify(r.geo, Math.floor(r.geo.attributes.position.count * 0.8)); r.lo.computeVertexNormals(); } catch { r.lo = null; } }
  return rocks;
}

// ---------------------------------------------------------------- camada com instâncias, grade espacial e recorte por visão
const CELL = 32;
const frustum = new THREE.Frustum(), projView = new THREE.Matrix4(), sphere = new THREE.Sphere(), head = V();
export class Layer {
  constructor(variants) { this.variants = variants; this.items = []; this.cells = new Map(); this.all = false; }
  add(item) {
    const i = this.items.length; this.items.push(item);
    const key = `${Math.floor(item.x / CELL)},${Math.floor(item.z / CELL)}`;
    if (!this.cells.has(key)) this.cells.set(key, []);
    this.cells.get(key).push(i);
  }
  finish() { // capacidade das instâncias
    const cnt = this.variants.map(() => 0); for (const it of this.items) cnt[it.v]++;
    this.variants.forEach((v, i) => {
      const cap = Math.max(1, cnt[i]);
      v.hi = v.hiGeo.map(([g, m]) => mkInst(g, m, cap));
      v.lo = v.loGeo ? v.loGeo.map(([g, m]) => mkInst(g, m, cap)) : null;
    });
  }
  update(hiDist, far, all = false) {
    const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
    camera.getWorldPosition(head);
    projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projView);
    for (const v of this.variants) { v.nh = 0; v.nl = 0; }
    const cx = Math.floor(head.x / CELL), cz = Math.floor(head.z / CELL), rc = Math.ceil(far / CELL) + 1;
    for (let gx = cx - rc; gx <= cx + rc; gx++) for (let gz = cz - rc; gz <= cz + rc; gz++) {
      const list = this.cells.get(`${gx},${gz}`); if (!list) continue;
      for (const i of list) {
        const t = this.items[i], v = this.variants[t.v];
        const d = Math.hypot(t.x - head.x, t.z - head.z);
        if (!all) {
          if (d > far) continue;
          sphere.center.set(t.x, t.y + t.h * 0.5, t.z); sphere.radius = t.h * 0.6 + 2;
          if (!frustum.intersectsSphere(sphere)) continue;
        }
        if (all || d < hiDist || !v.lo) { for (const m of v.hi) m.setMatrixAt(v.nh, t.m); v.nh++; }
        else { for (const m of v.lo) m.setMatrixAt(v.nl, t.m); v.nl++; }
      }
    }
    for (const v of this.variants) {
      for (const m of v.hi) { m.count = v.nh; m.instanceMatrix.needsUpdate = true; }
      if (v.lo) for (const m of v.lo) { m.count = v.nl; m.instanceMatrix.needsUpdate = true; }
    }
  }
}
function mkInst(geo, mat, cap) {
  const m = new THREE.InstancedMesh(geo, mat, cap); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
  world.add(m); return m;
}

// ---------------------------------------------------------------- colisão com troncos e pedras grandes
const colCells = new Map();
export function addCollider(x, z, r) {
  const key = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  if (!colCells.has(key)) colCells.set(key, []);
  colCells.get(key).push({ x, z, r });
}
/** Empurra o ponto (x,z) para fora de troncos/pedras. */
export function collide(x, z, pad = 0.25) {
  const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
  for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
    const list = colCells.get(`${gx},${gz}`); if (!list) continue;
    for (const c of list) {
      const ox = x - c.x, oz = z - c.z, d = Math.hypot(ox, oz), min = c.r + pad;
      if (d < min && d > 1e-4) { x = c.x + ox / d * min; z = c.z + oz / d * min; }
    }
  }
  return [x, z];
}

// ---------------------------------------------------------------- árvores
function treeVariant(T, preset, seedN, targetH, kind) {
  const make = (lo) => {
    const t = new Tree();
    t.options.copy(structuredClone(TreePreset[preset]));
    t.options.seed = seedN;
    if (lo) {
      const b = t.options.branch;
      for (const k of [0, 1, 2, 3]) {
        if (b.sections[k] != null) b.sections[k] = Math.max(3, Math.round(b.sections[k] * 0.35));
        if (b.segments[k] != null) b.segments[k] = Math.max(3, Math.round(b.segments[k] * 0.6));
      }
      t.options.leaves.count = Math.max(3, Math.round(t.options.leaves.count * 0.3));
      t.options.leaves.size *= 1.7;
    }
    t.generate(); return t;
  };
  const hi = make(false), lo = make(true);
  const scale = targetH / new THREE.Box3().setFromObject(hi).getSize(V()).y;
  const pine = kind === 'pine';
  const bark = new THREE.MeshPhongMaterial({ map: pine ? T.barkPine : T.barkOak, normalMap: pine ? T.barkPineN : T.barkOakN, aoMap: pine ? T.barkPineAO : T.barkOakAO, color: 0xb8b0a8, shininess: 4, specular: 0x0b0b0b });
  const leaf = new THREE.MeshPhongMaterial({ map: kind === 'pine' ? T.leafPine : kind === 'oak' ? T.leafOak : T.leafAsh, color: kind === 'pine' ? 0x9aa88f : 0x95a38a, side: THREE.DoubleSide, alphaTest: 0.45, shininess: 6, specular: 0x0d120d });
  addWind(leaf, 0.07 / scale, true);
  return {
    scale, kind, h: targetH, tree: hi,
    hiGeo: [[hi.branchesMesh.geometry, bark], [hi.leavesMesh.geometry, leaf]],
    loGeo: [[lo.branchesMesh.geometry, bark], [lo.leavesMesh.geometry, leaf]],
  };
}

export const treeLayer = new Layer([]), rockLayer = new Layer([]);
export let motherTree = null;
export const MOTHER = new THREE.Vector3(-3, 0, -14);
export const CAIRN_SPOTS = [[4.5, -3], [-8, -11], [13, 6], [-15, 8], [3, 21]];

/** Áreas sem árvores pedidas por outros módulos (píer, cabana, ruínas…): [x, z, raio]. */
export const extraReserved = [];
export function reserved(x, z) {
  if (Math.hypot(x - POI.clareira.x, z - POI.clareira.z) < 9) return true;
  if (Math.hypot(x - MOTHER.x, z - MOTHER.z) < 7) return true;
  if (CAIRN_SPOTS.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 3.5)) return true;
  if (Math.hypot(x - POI.parque.x, z - POI.parque.z) < POI.parque.r + 4) return true;
  const A = POI.campo; if (Math.abs(x - A.x) < A.w / 2 + 12 && Math.abs(z - A.z) < A.l / 2 + 12) return true;
  if (Math.hypot(x - POI.cachoeira.x, z - POI.cachoeira.z) < 12) return true;
  if (Math.hypot(x - POI.torre.x, z - POI.torre.z) < 17) return true;
  for (const r of extraReserved) if (Math.hypot(x - r[0], z - r[1]) < r[2]) return true;
  if (trailAt(x, z) > 0.05) return true;
  if (polyDist(x, z, STREAM) < 5) return true;
  if (Math.hypot(x - POI.mirante.x, z - POI.mirante.z) < 9) return true;
  if (Math.hypot(x - POI.pier.sx, z - POI.pier.sz) < 8) return true;
  return false;
}

export function buildFlora(T, models) {
  // variações das árvores
  const specs = [
    ['Pine Large', 11, 21, 'pine', 0.22], ['Pine Large', 47, 24, 'pine', 0.15], ['Pine Medium', 5, 15, 'pine', 0.2],
    ['Pine Medium', 91, 17, 'pine', 0.14], ['Pine Small', 3, 9, 'pine', 0.11], ['Oak Medium', 17, 15, 'oak', 0.09],
    ['Ash Small', 29, 11, 'ash', 0.09],
  ];
  const variants = specs.map(([p, s, h, k]) => treeVariant(T, p, s, h, k));
  const bush = treeVariant(T, 'Bush 2', 8, 1.6, 'oak'); bush.loGeo = null;
  variants.push(bush);
  treeLayer.variants = variants;
  const cum = []; specs.reduce((a, sp) => { cum.push(a + sp[4]); return a + sp[4]; }, 0);
  const dummy = new THREE.Object3D();
  // floresta: grade com sorteio, densidade por bosques, nada na água, nas paredes de pedra nem nas áreas reservadas
  const STEP = 6.2;
  for (let x = -HALF + 20; x < HALF - 20; x += STEP) for (let z = -HALF + 20; z < HALF - 20; z += STEP) {
    const px = x + srand(-2.4, 2.4), pz = z + srand(-2.4, 2.4);
    const grove = 0.5 + 0.5 * Math.sin(px * 0.013 + 1.3) * Math.cos(pz * 0.011 - 0.4) + 0.25 * Math.sin(px * 0.05) * Math.sin(pz * 0.043);
    const h = heightAt(px, pz);
    let dens = 0.35 + grove * 0.55;
    if (h > 60) dens *= 1 - smooth(60, 85, h); // limite das árvores na montanha
    if (rnd() > dens) continue;
    if (h < WATER_Y + 0.9 || slopeAt(px, pz) > 0.55 || reserved(px, pz)) continue;
    const P = POI.planalto; if (Math.hypot(px - P.x, (pz - P.z) * 0.82) < P.r - 4 && rnd() < 0.88) continue; // topo do planalto: campo aberto
    const u = rnd() * cum[cum.length - 1]; const vi = cum.findIndex((c) => u <= c);
    const tv = variants[vi], s = tv.scale * srand(0.85, 1.15) * (h > 45 ? 0.75 : 1);
    dummy.position.set(px, h - 0.15, pz); dummy.rotation.set(srand(-0.03, 0.03), rnd() * 6.28, srand(-0.03, 0.03));
    dummy.scale.setScalar(s); dummy.updateMatrix();
    treeLayer.add({ x: px, z: pz, y: h, h: tv.h * s / tv.scale, v: vi, m: dummy.matrix.clone() });
    addCollider(px, pz, (tv.kind === 'pine' ? 0.45 : 0.55) * s / tv.scale);
    if (rnd() < 0.18) { // arbustos ao redor
      const bx = px + srand(-3, 3), bz = pz + srand(-3, 3), bh = heightAt(bx, bz);
      if (bh > WATER_Y + 0.6 && !reserved(bx, bz)) {
        dummy.position.set(bx, bh - 0.05, bz); dummy.rotation.set(0, rnd() * 6.28, 0); dummy.scale.setScalar(bush.scale * srand(0.7, 1.5)); dummy.updateMatrix();
        treeLayer.add({ x: bx, z: bz, y: bh, h: 2.5, v: variants.length - 1, m: dummy.matrix.clone(), bush: true });
      }
    }
  }
  treeLayer.finish();
  buildCanopy();
  buildImpostors(variants.slice(0, -1));

  // pedras e matacões
  const rocks = models._rocks || ['rock1', 'rock2', 'rock3'].map((n) => normalizedRock(models[n]));
  for (const r of rocks) { if (r.mat.map) r.mat.map.anisotropy = ANISO; r.mat.metalness = 0; r.mat.roughness = 1; }
  rockLayer.variants = rocks.map((r) => ({ h: 2, hiGeo: [[r.geo, r.mat]], loGeo: r.lo ? [[r.lo, r.mat]] : null }));
  for (let i = 0; i < 1400; i++) {
    const x = srand(-HALF + 25, HALF - 25), z = srand(-HALF + 25, HALF - 25), h = heightAt(x, z), sl = slopeAt(x, z);
    if (reserved(x, z) || h < WATER_Y - 2) continue;
    const rocky = sl > 0.4 || h > 40;
    if (!rocky && rnd() > 0.25) continue;
    const s = Math.pow(rnd(), 2.2) * (rocky ? 4 : 1.8) + 0.3;
    dummy.position.set(x, h - s * 0.25, z);
    dummy.rotation.set(srand(-0.2, 0.2), rnd() * 6.28, srand(-0.2, 0.2));
    dummy.scale.set(s * srand(0.8, 1.4), s * srand(0.5, 0.9), s * srand(0.8, 1.4)); dummy.updateMatrix();
    rockLayer.add({ x, z, y: h, h: s, v: Math.floor(rnd() * 3), m: dummy.matrix.clone() });
    if (s > 0.9) addCollider(x, z, s * 0.5);
  }
  // paredão do planalto: rochas enormes encravadas na encosta (dão forma de pedra de verdade à parede)
  {
    const P = POI.planalto, W = POI.cachoeira, RP = POI.rampa;
    for (let a = 0; a < Math.PI * 2; a += 0.085) {
      for (const k of [0, 1]) {
        const r = P.r - 1.5 + k * 3 + srand(-1, 1), x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r / 0.82;
        if (Math.hypot(x - W.x, z - W.z) < 8) continue;                          // deixa a queda livre
        const t = ((x - RP.ax) * (RP.bx - RP.ax) + (z - RP.az) * (RP.bz - RP.az)) / ((RP.bx - RP.ax) ** 2 + (RP.bz - RP.az) ** 2);
        const px = RP.ax + (RP.bx - RP.ax) * Math.max(0, Math.min(1, t)), pz = RP.az + (RP.bz - RP.az) * Math.max(0, Math.min(1, t));
        if (Math.hypot(x - px, z - pz) < 7) continue;                             // e a rampa
        const h = heightAt(x, z); if (h < WATER_Y - 3) continue;
        const s = srand(4, 8) * (k ? 0.8 : 1);
        dummy.position.set(x, h - s * (k ? 0.45 : 0.25), z); dummy.rotation.set(srand(-0.4, 0.4), -a + srand(-0.5, 0.5), srand(-0.4, 0.4));
        dummy.scale.set(s * srand(0.8, 1.3), s * srand(0.9, 1.6), s * srand(0.6, 1)); dummy.updateMatrix();
        rockLayer.add({ x, z, y: h, h: s * 1.5, v: Math.floor(rnd() * 3), m: dummy.matrix.clone() });
      }
    }
  }
  // matacões grandes no campo do topo do planalto
  const P = POI.planalto;
  for (let i = 0; i < 400; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * (P.r - 8), x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r / 0.82;
    if (reserved(x, z) || polyDist(x, z, STREAM) < 6) continue;
    if (rnd() > 0.12) continue;
    const s = 1 + Math.pow(rnd(), 1.5) * 3.5, h = heightAt(x, z);
    dummy.position.set(x, h - s * 0.3, z); dummy.rotation.set(srand(-0.3, 0.3), rnd() * 6.28, srand(-0.3, 0.3));
    dummy.scale.set(s * srand(0.9, 1.6), s * srand(0.6, 1), s * srand(0.9, 1.5)); dummy.updateMatrix();
    rockLayer.add({ x, z, y: h, h: s, v: Math.floor(rnd() * 3), m: dummy.matrix.clone() });
    addCollider(x, z, s * 0.6);
  }
  rockLayer.finish();

  // Árvore Mãe (carvalho antigo da clareira)
  const mother = new Tree(); mother.options.copy(structuredClone(TreePreset['Oak Large'])); mother.options.seed = 777; mother.generate();
  const ms = 27 / new THREE.Box3().setFromObject(mother).getSize(V()).y;
  const mBark = new THREE.MeshPhongMaterial({ map: T.barkOak, normalMap: T.barkOakN, aoMap: T.barkOakAO, color: 0xa89f96, shininess: 4 });
  const mLeaf = new THREE.MeshPhongMaterial({ map: T.leafOak, color: 0x8c9a80, side: THREE.DoubleSide, alphaTest: 0.45, shininess: 6 });
  addWind(mLeaf, 0.3, true);
  const mg = new THREE.Group();
  for (const m of [new THREE.Mesh(mother.branchesMesh.geometry, mBark), new THREE.Mesh(mother.leavesMesh.geometry, mLeaf)]) { m.castShadow = true; m.receiveShadow = true; mg.add(m); }
  mg.scale.setScalar(ms); mg.position.set(MOTHER.x, heightAt(MOTHER.x, MOTHER.z) - 0.3, MOTHER.z);
  world.add(mg); addCollider(MOTHER.x, MOTHER.z, 1.6);
  const lp = mother.leavesMesh.geometry.attributes.position, n = 1600, pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = Math.floor(rnd() * lp.count); pts.set([lp.getX(k), lp.getY(k), lp.getZ(k)], i * 3); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  motherTree = new THREE.Points(pg, new THREE.PointsMaterial({ map: glowTex, color: 0xd8ff90, size: 0.22, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
  mg.add(motherTree);

  buildGrass();
  buildMist();
  return { rocks };
}

function normalizedRock(scene3d) {
  let mesh = null; scene3d.updateMatrixWorld(true); scene3d.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const g = mesh.geometry.clone(); g.applyMatrix4(mesh.matrixWorld);
  g.computeBoundingBox(); const bb = g.boundingBox, s = bb.getSize(V());
  g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  g.scale(1 / s.x, 1 / s.y, 1 / s.z); g.computeBoundingSphere();
  return { geo: g, mat: mesh.material };
}
export { normalizedRock };

// ---------------------------------------------------------------- grama que acompanha você (sem "pipocar": cada tufo nasce sempre no mesmo lugar)
let grass = null, grassJob = null, grassCenter = new THREE.Vector2(1e9, 1e9);
const GCELL = 0.55, GR = 30;
export const grassU = { uPlayer: { value: new THREE.Vector3(1e5, 0, 0) } };
/** Um tufo de capim: 5 folhas finas, curvadas, cor mais escura na base e clara na ponta (algumas secas). */
function grassClump() {
  const pos = [], col = [], nor = [], uv = [], idx = [];
  const B = 5;
  for (let b = 0; b < B; b++) {
    const a = rnd() * 6.283, r = rnd() * 0.09, bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = 0.28 + rnd() * 0.32, w = 0.011 + rnd() * 0.008, face = rnd() * 6.283, lean = 0.08 + rnd() * 0.2, ld = a + srand(-0.6, 0.6);
    const dry = rnd() < 0.18;
    const c0 = dry ? [0.12, 0.1, 0.05] : [0.03, 0.06, 0.02], c1 = dry ? [0.46, 0.4, 0.22] : [0.2 + rnd() * 0.12, 0.3 + rnd() * 0.12, 0.1 + rnd() * 0.05];
    const fx = Math.cos(face), fz = Math.sin(face), base = pos.length / 3;
    const rows = [0, 0.55, 1];
    rows.forEach((t, k) => {
      const ww = w * (1 - t * 0.75), off = lean * t * t;
      const cx = bx + Math.cos(ld) * off, cz = bz + Math.sin(ld) * off, y = h * t * (1 - lean * 0.3 * t);
      const cc = [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
      if (k < 2) { pos.push(cx - fx * ww, y, cz - fz * ww, cx + fx * ww, y, cz + fz * ww); col.push(...cc, ...cc); uv.push(0, t, 1, t); nor.push(-fz * 0.4, 1, fx * 0.4, -fz * 0.4, 1, fx * 0.4); }
      else { pos.push(cx, y, cz); col.push(...cc); uv.push(0.5, 1); nor.push(0, 1, 0); }
    });
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(uv.filter((_, i) => i % 2), 1));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}
function buildGrass() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.uTime; sh.uniforms.uWind = wind.uWind; sh.uniforms.uPlayer = grassU.uPlayer;
    sh.vertexShader = 'uniform float uTime, uWind; uniform vec3 uPlayer; attribute float aT;\n' + sh.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
        float ih = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        vColor.rgb *= mix(vec3(0.85, 0.95, 0.8), vec3(1.15, 1.05, 0.9), ih);   // cada tufo de um tom`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float k = aT * aT;
        vec3 ip = instanceMatrix[3].xyz;
        float ph = ip.x*0.21 + ip.z*0.17;
        float spd = 1.0 + uWind*1.6, gust = 0.4 + 0.6*(0.5 + 0.5*sin(uTime*0.6 + ph*0.15)) * (0.4 + uWind);
        vec2 sway = vec2(sin(uTime*1.7*spd + ph), cos(uTime*1.3*spd + ph*1.3)) * 0.05 + vec2(sin(uTime*4.1*spd + position.x*30.0), 0.0) * 0.012;
        transformed.xz += sway * k * gust * 2.0;
        // você passa e o capim se abre
        vec2 away = ip.xz - uPlayer.xz; float d = length(away);
        vec3 aw = transpose(mat3(instanceMatrix)) * vec3(away.x, 0.0, away.y); aw.y = 0.0; aw = normalize(aw + vec3(1e-4, 0.0, 0.0));
        transformed.xz += aw.xz * k * 0.35 * (1.0 - smoothstep(0.15, 0.75, d));
        transformed.y -= k * 0.12 * (1.0 - smoothstep(0.15, 0.75, d));`);
  };
  grass = new THREE.InstancedMesh(grassClump(), mat, 20000); grass.count = 0; grass.frustumCulled = false;
  grass.userData.stage = new Float32Array(20000 * 16);
  world.add(grass);
}
function* grassBuilder(cx, cz, max) {
  const st = grass.userData.stage, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = V(), sc = V();
  let n = 0, work = 0;
  const g0x = Math.floor((cx - GR) / GCELL), g1x = Math.ceil((cx + GR) / GCELL), g0z = Math.floor((cz - GR) / GCELL), g1z = Math.ceil((cz + GR) / GCELL);
  for (let gx = g0x; gx <= g1x && n < max; gx++) {
    for (let gz = g0z; gz <= g1z && n < max; gz++) {
      const x = (gx + hash2(gx, gz)) * GCELL, z = (gz + hash2(gz + 7.1, gx - 3.3)) * GCELL;
      const dx = x - cx, dz = z - cz; if (dx * dx + dz * dz > GR * GR) continue;
      const patch = Math.sin(x * 0.21) * Math.cos(z * 0.17) + 0.5 * Math.sin(x * 0.53 + z * 0.41);
      const keep = Math.hypot(x, z) < 16 ? 0.95 : patch < -0.1 ? 0.12 : 0.75;
      if (hash2(gx * 1.7, gz * 2.3) > keep) continue;
      const h = heightAt(x, z); if (h < WATER_Y + 0.35) continue;
      if (trailAt(x, z) > 0.35 + hash2(gx * 3.1, gz) * 0.5) continue; // trilha: só um capim ou outro na beira
      if (Math.abs(heightAt(x + 1, z) - h) > 0.7) continue; // parede de pedra
      const s = 0.8 + hash2(gx + 0.5, gz) * 0.5;
      p.set(x, h - 0.02, z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(gz, gx) * 6.28); sc.set(s, s * (0.7 + hash2(gx, gz + 9) * 0.9), s);
      m.compose(p, q, sc); m.toArray(st, n * 16); n++;
      if (++work % 1500 === 0) yield;
    }
  }
  return n;
}
/** Refaz o capim aos poucos (sem travar), por exemplo quando a qualidade muda. */
export function requestGrassRebuild() { grassCenter.set(1e9, 1e9); }
export function updateGrass(force = false) {
  if (!grass) return;
  camera.getWorldPosition(head); grassU.uPlayer.value.copy(head);
  if (!grassJob && (force || Math.hypot(head.x - grassCenter.x, head.z - grassCenter.y) > 7)) {
    grassCenter.set(head.x, head.z); grassJob = grassBuilder(head.x, head.z, Q().grass);
  }
  if (grassJob) {
    const steps = force ? 1e9 : 3; let r;
    for (let i = 0; i < steps; i++) { r = grassJob.next(); if (r.done) break; }
    if (r && r.done) {
      grass.instanceMatrix.array.set(grass.userData.stage.subarray(0, r.value * 16));
      grass.count = r.value; grass.instanceMatrix.needsUpdate = true; grassJob = null;
    }
  }
}

// ---------------------------------------------------------------- mapa de copas: escurece o chão debaixo das árvores (sombra suave da lua)
export const CANOPY_PX = 512;
export const canopyTex = new THREE.DataTexture(new Uint8Array(CANOPY_PX * CANOPY_PX), CANOPY_PX, CANOPY_PX, THREE.RedFormat);
function buildCanopy() {
  const px = CANOPY_PX, f = new Float32Array(px * px), size = HALF * 2, k = px / size;
  for (const t of treeLayer.items) {
    if (t.bush) continue;
    const r = Math.max(1.5, t.h * 0.17) * k, cx = (t.x + HALF) * k, cz = (t.z + HALF) * k;
    for (let j = Math.floor(cz - r); j <= cz + r; j++) for (let i = Math.floor(cx - r); i <= cx + r; i++) {
      if (i < 0 || j < 0 || i >= px || j >= px) continue;
      const d = Math.hypot(i - cx, j - cz) / r; if (d < 1) f[j * px + i] += (1 - d * d) * 0.6;
    }
  }
  const out = canopyTex.image.data;
  for (let i = 0; i < f.length; i++) out[i] = Math.min(255, f[i] * 255);
  canopyTex.magFilter = canopyTex.minFilter = THREE.LinearFilter; canopyTex.needsUpdate = true;
}

// ---------------------------------------------------------------- neblina rasteira
export const mists = [];
function buildMist() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  for (let i = 0; i < 60; i++) {
    const x = 128 + (Math.random() - 0.5) * 140, y = 128 + (Math.random() - 0.5) * 70, r = 20 + Math.random() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  }
  const mt = new THREE.CanvasTexture(c); mt.colorSpace = THREE.SRGBColorSpace;
  for (let i = 0; i < 160; i++) {
    const x = srand(-HALF + 40, HALF - 40), z = srand(-HALF + 40, HALF - 40), h = heightAt(x, z);
    if (h > 30 && rnd() < 0.8) continue;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: mt, color: 0x7d8cab, transparent: true, opacity: srand(0.18, 0.32), depthWrite: false }));
    s.position.set(x, Math.max(h, WATER_Y) + srand(0.4, 1.8), z); s.scale.set(srand(12, 22), srand(3, 6), 1);
    s.userData.v = srand(0.05, 0.15) * (rnd() < 0.5 ? -1 : 1); s.userData.base = s.position.clone();
    mists.push(s); world.add(s);
  }
}
export function updateFlora(t, alt = 0) {
  const k = 1 - smooth(6, 30, alt); // lá do alto a névoa rasteira vira faixas estranhas: some
  for (const m of mists) { m.position.x = m.userData.base.x + Math.sin(t * m.userData.v) * 3; m.material.opacity = (m.userData.op ??= m.material.opacity) * k; m.visible = k > 0.01; }
}

// ---------------------------------------------------------------- árvores distantes: uma "foto" de cada árvore, virada para você
// Do alto (torre, planalto, montanha) a floresta inteira aparece até o horizonte com 2 triângulos por árvore.
export const impostorU = { uNear: { value: 50 }, map: { value: null } };
let impostors = null;
function buildImpostors(variants) {
  const CW = 256, CH = 512, n = variants.length;
  const rt = new THREE.WebGLRenderTarget(CW * n, CH, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0x6680b8, 0x262a22, 2.3));
  const dl = new THREE.DirectionalLight(0xc0d2f4, 3.2); dl.position.set(0.3, 1, 1); sc.add(dl);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearAlpha(), prevColor = renderer.getClearColor(new THREE.Color()), prevXR = renderer.xr.enabled;
  renderer.xr.enabled = false;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x1b2418, 0); renderer.clear();
  const info = [];
  variants.forEach((v, i) => {
    const g = new THREE.Group();
    for (const [geo, mat] of v.hiGeo) g.add(new THREE.Mesh(geo, mat));
    sc.add(g);
    const bb = new THREE.Box3().setFromObject(g), size = bb.getSize(V()), c = bb.getCenter(V());
    let hh = size.y / 2 * 1.02, hw = Math.max(size.x, size.z) / 2 * 1.02;
    if (hw > hh * 0.5) hh = hw * 2; else hw = hh * 0.5;
    cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh; cam.updateProjectionMatrix();
    cam.position.set(c.x, c.y, c.z + 100); cam.lookAt(c.x, c.y, c.z);
    rt.viewport.set(i * CW, 0, CW, CH); rt.scissor.set(i * CW, 0, CW, CH); rt.scissorTest = true;
    renderer.setRenderTarget(rt); renderer.render(sc, cam);
    sc.remove(g);
    info.push({ w: hw * 2, h: hh * 2, bottom: c.y - hh });
  });
  rt.scissorTest = false; rt.viewport.set(0, 0, CW * n, CH);
  renderer.setRenderTarget(prevRT); renderer.setClearColor(prevColor, prevClear); renderer.xr.enabled = prevXR;
  // instâncias
  const list = treeLayer.items.filter((t) => !t.bush && t.v < n);
  const base = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const geo = new THREE.InstancedBufferGeometry(); geo.index = base.index;
  geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
  const aPos = new Float32Array(list.length * 3), aSize = new Float32Array(list.length * 4);
  list.forEach((t, k) => {
    const v = variants[t.v], s = t.h / v.h * v.scale, I = info[t.v];
    aPos.set([t.x, t.y - 0.15, t.z], k * 3);
    aSize.set([I.w * s * (hash2(t.x, t.z) < 0.5 ? -1 : 1), I.h * s, I.bottom * s, t.v], k * 4);
  });
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(aSize, 4));
  geo.instanceCount = list.length;
  impostorU.map.value = rt.texture;
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uN: { value: n } }]), fog: true,
    vertexShader: `attribute vec3 aPos; attribute vec4 aSize; uniform float uN; varying vec2 vUv; varying float vD;
      #include <fog_pars_vertex>
      void main(){
        vec3 toCam = cameraPosition - aPos; toCam.y = 0.0; vec3 r = normalize(vec3(toCam.z, 0.0, -toCam.x) + 1e-5);
        vec3 wp = aPos + r * position.x * aSize.x + vec3(0.0, aSize.z + position.y * aSize.y, 0.0);
        vD = length(cameraPosition.xz - aPos.xz);
        vUv = vec2((aSize.w + uv.x) / uN, uv.y);
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D map; uniform float uNear; varying vec2 vUv; varying float vD;
      #include <fog_pars_fragment>
      void main(){
        vec4 c = texture2D(map, vUv);
        float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        if (c.a < 0.4 || vD < uNear + h * 6.0) discard;
        gl_FragColor = vec4(c.rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.map = impostorU.map; mat.uniforms.uNear = impostorU.uNear;
  impostors = new THREE.Mesh(geo, mat); impostors.frustumCulled = false; world.add(impostors);
}
