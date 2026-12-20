// Pontos de interesse menores: riacho e ponte no planalto, mirante sobre a cachoeira, píer, cabana com fogueira, ruínas.
import { THREE, world, V, rnd, srand, GLOW, rand } from './core.js';
import { heightAt, WATER_Y, POI, STREAM } from './terrain.js';
import { addCollider } from './flora.js';
import { structures } from './player.js';
import { deck, logBetween, segX } from './structs.js';
import { logTex, stoneTex, deckTex, canvasTex } from './textures.js';
import { waterUniforms } from './water.js';
import { A } from './audio.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';

const sounds = [];
let fire = null, streamMat = null;

/** Paredes simples (segmentos) que bloqueiam andar com o analógico. */
function wallSet(list, yMin, yMax) {
  structures.push({
    ground: () => null,
    blocks(x0, z0, x1, z1, feet) {
      if (feet < yMin - 0.5 || feet > yMax) return false;
      const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, ex = x1 + dx / l * 0.22, ez = z1 + dz / l * 0.22;
      for (const w of list) if (segX(x0, z0, ex, ez, w[0], w[1], w[2], w[3])) return true;
      return false;
    },
  });
}

// ---------------------------------------------------------------- riacho do planalto
function buildStream(T) {
  const W = POI.cachoeira, pts = [];
  for (let i = 0; i < STREAM.length - 1; i++) {
    const [ax, az] = STREAM[i], [bx, bz] = STREAM[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; if (z > W.z - 0.6) break; pts.push([x, z]); }
  }
  const pos = [], uv = [], idx = []; let dist = 0;
  pts.forEach(([x, z], i) => {
    const [nx2, nz2] = pts[Math.min(i + 1, pts.length - 1)], [px, pz] = pts[Math.max(i - 1, 0)];
    let tx = nx2 - px, tz = nz2 - pz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    if (i) dist += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    const y = heightAt(x, z) + 0.42, hw = 2.2;
    pos.push(x - tz * hw, y, z + tx * hw, x + tz * hw, y, z - tx * hw); uv.push(0, dist, 1, dist);
    if (i) { const b = (i - 1) * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  streamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `varying vec2 vUv; varying vec3 vWP;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 wp = modelMatrix*vec4(position,1.0); vWP = wp.xyz; vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uNormal; uniform float uTime; uniform vec3 uMoon; varying vec2 vUv; varying vec3 vWP;
      #include <fog_pars_fragment>
      void main(){
        vec2 f = vec2(vUv.x*0.6, vUv.y*0.25 - uTime*0.9);
        vec3 n = texture2D(uNormal, f).rgb*2.0-1.0 + texture2D(uNormal, f*2.3 + vec2(0.3, -uTime*0.4)).rgb*2.0-1.0;
        n = normalize(vec3(n.x*0.6, 2.0, n.y*0.6));
        vec3 Vd = normalize(cameraPosition - vWP), R = reflect(-Vd, n);
        float fres = 0.04 + 0.96*pow(1.0 - max(dot(n, Vd), 0.0), 4.0);
        float md = max(dot(R, uMoon), 0.0);
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float foam = smoothstep(0.55, 0.95, n.x*0.5+0.5) * 0.35 + (1.0 - edge) * 0.25;
        vec3 col = mix(vec3(0.06,0.09,0.09), vec3(0.09,0.13,0.2), fres) + vec3(0.9,0.95,1.0)*(pow(md, 80.0)*1.5 + pow(md, 10.0)*0.12) + foam*vec3(0.5,0.55,0.6);
        gl_FragColor = vec4(col, (0.55 + fres*0.4) * edge + foam*0.4);
        #include <fog_fragment>
      }`,
  });
  streamMat.uniforms.uNormal = waterUniforms.uNormal; streamMat.uniforms.uTime = waterUniforms.uTime; streamMat.uniforms.uMoon = waterUniforms.uMoon;
  const m = new THREE.Mesh(g, streamMat); m.renderOrder = 2; world.add(m);
  // barulho de água correndo ao longo do riacho
  for (const k of [0.15, 0.5, 0.85]) { const [x, z] = pts[Math.floor(k * (pts.length - 1))]; sounds.push(['riacho', V().set(x, heightAt(x, z) + 0.5, z), 0.7]); }
  // ponte de madeira sobre o riacho
  const mi = Math.floor(pts.length * 0.45), [bx, bz] = pts[mi], [cx, cz] = pts[mi + 1];
  const ang = Math.atan2(cx - bx, cz - bz) + Math.PI / 2;
  const bank = Math.max(heightAt(bx + Math.sin(ang) * 4, bz + Math.cos(ang) * 4), heightAt(bx - Math.sin(ang) * 4, bz - Math.cos(ang) * 4));
  deck({ x: bx, z: bz, y: bank + 0.12, w: 1.7, l: 8.5, rot: ang, rails: { e: true, w: true } });
}

// ---------------------------------------------------------------- mirante sobre a cachoeira
function buildMirante() {
  const M = POI.mirante;
  deck({ x: M.x, z: M.z + 0.6, y: M.y, w: 4.5, l: 5, rot: 0, rails: { e: true, w: true, s: true } });
  // binóculo de moedas no parapeito
  const steel = new THREE.MeshPhongMaterial({ color: 0x3f5a4a, shininess: 60 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.05, 10), steel); post.position.set(M.x + 1.2, M.y + 0.52, M.z + 2.4); world.add(post);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 4, 10).rotateX(Math.PI / 2), steel); body.position.set(M.x + 1.2, M.y + 1.15, M.z + 2.4); world.add(body);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10).rotateX(Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x111111 })); e.position.set(M.x + 1.2 + s * 0.06, M.y + 1.18, M.z + 2.17); world.add(e); }
  // banco de tora
  const parts = []; logBetween(parts, V().set(M.x - 1.6, M.y + 0.45, M.z - 0.6), V().set(M.x - 0.2, M.y + 0.45, M.z - 0.6), 0.17);
  for (const dx of [-1.4, -0.4]) logBetween(parts, V().set(M.x + dx, M.y, M.z - 0.6), V().set(M.x + dx, M.y + 0.35, M.z - 0.6), 0.08);
  world.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshPhongMaterial({ map: logTex(), color: 0xb8a890 })));
}

// ---------------------------------------------------------------- píer do lago
function buildPier() {
  const P = POI.pier;
  P.y = WATER_Y + 0.55;
  P.deck = deck({ x: P.x, z: P.z, y: P.y, w: 2.2, l: 17, rot: P.rot, rails: {} });
  // estacas de amarrar e uma lanterna na ponta
  const [ex, ez] = P.deck.toWorld(0.95, 8.2);
  const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffc070, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  lamp.position.set(ex, P.y + 1.2, ez); lamp.scale.setScalar(1.2); world.add(lamp);
  const parts = []; logBetween(parts, V().set(ex, P.y - 1, ez), V().set(ex, P.y + 1.1, ez), 0.07);
  world.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshPhongMaterial({ map: logTex() })));
  const pool = new THREE.Mesh(new THREE.CircleGeometry(4, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
  pool.position.set(ex, WATER_Y + 0.06, ez); pool.renderOrder = 4; world.add(pool);
}
let _pool = null;
function poolTexture() {
  return _pool ||= canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,190,110,0.8)'); gr.addColorStop(0.5, 'rgba(255,150,70,0.25)'); gr.addColorStop(1, 'rgba(255,150,70,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
}

// ---------------------------------------------------------------- cabana de toras com fogueira
function buildCabin() {
  const C = POI.cabana, y = heightAt(C.x, C.z) + 0.25, W2 = 2.8, D2 = 2.2, H = 2.4;
  const g = new THREE.Group(); g.position.set(C.x, y, C.z); world.add(g);
  const logs = [];
  // paredes: toras deitadas que se cruzam nos cantos; porta na frente (+z), janelas nas laterais
  for (let k = 0, yy = 0.15; yy < H; k++, yy += 0.27) {
    const r = 0.14 + (k % 2) * 0.005;
    logBetween(logs, V().set(-W2 - 0.25, yy, -D2), V().set(W2 + 0.25, yy, -D2), r);              // fundos
    if (yy < 0.2 || yy > 2.0) logBetween(logs, V().set(-W2 - 0.25, yy, D2), V().set(W2 + 0.25, yy, D2), r);
    else { logBetween(logs, V().set(-W2 - 0.25, yy, D2), V().set(-0.55, yy, D2), r); logBetween(logs, V().set(0.55, yy, D2), V().set(W2 + 0.25, yy, D2), r); }
    for (const sx of [-1, 1]) {
      if (yy > 0.9 && yy < 1.7) { logBetween(logs, V().set(sx * W2, yy, -D2 - 0.25), V().set(sx * W2, yy, -0.6), r); logBetween(logs, V().set(sx * W2, yy, 0.6), V().set(sx * W2, yy, D2 + 0.25), r); }
      else logBetween(logs, V().set(sx * W2, yy, -D2 - 0.25), V().set(sx * W2, yy, D2 + 0.25), r);
    }
  }
  // empena e cumeeira
  for (let yy = H, k = 0; yy < H + 1.4; yy += 0.27, k++) { const w = W2 * (1 - (yy - H) / 1.5); for (const sz of [-1, 1]) logBetween(logs, V().set(-w, yy, sz * D2), V().set(w, yy, sz * D2), 0.13); }
  logBetween(logs, V().set(0, H + 1.45, -D2 - 0.6), V().set(0, H + 1.45, D2 + 1.6), 0.15);
  g.add(new THREE.Mesh(mergeGeometries(logs), new THREE.MeshPhongMaterial({ map: logTex(), bumpMap: logTex(), bumpScale: 3, color: 0xa89474, shininess: 4 })));
  // telhado de tábuas escuras
  const roofT = deckTex(); roofT.repeat.set(3, 2);
  const roofMat = new THREE.MeshPhongMaterial({ map: roofT, color: 0x5b5048, side: THREE.DoubleSide, shininess: 3 });
  for (const sx of [-1, 1]) {
    const len = Math.hypot(W2 + 0.6, 1.6), r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 2 * D2 + 2.4), roofMat);
    r.position.set(sx * (W2 + 0.6) / 2, H + 0.72, 0.5); r.rotation.z = -sx * Math.atan2(1.6, W2 + 0.6); g.add(r);
  }
  // chaminé de pedra
  const st = stoneTex(); st.repeat.set(1, 3);
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.8, H + 2.6, 0.8), new THREE.MeshPhongMaterial({ map: st, shininess: 2 })); chim.position.set(-W2 - 0.3, (H + 2.6) / 2, -0.8); g.add(chim);
  // janelas com luz quente lá dentro (alguém esteve aqui…)
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.85, toneMapped: false });
  for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.75), winMat); w.position.set(sx * (W2 - 0.02), 1.3, 0); w.rotation.y = sx * Math.PI / 2; g.add(w); }
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2), new THREE.MeshBasicMaterial({ color: 0x24160a })); inner.position.set(0, 1.0, D2 - 0.3); g.add(inner);
  // varanda
  deck({ x: C.x, z: C.z + D2 + 1.3, y: y + 0.05, w: 2 * W2 + 0.6, l: 2.3, rails: { e: true, w: true, s: [0.38, 0.62] } });
  // paredes: entra só pela porta (na verdade a porta tem um vulto escuro… é decorativa por enquanto)
  const X = C.x, Z = C.z;
  wallSet([[X - W2, Z - D2, X + W2, Z - D2], [X - W2, Z + D2, X + W2, Z + D2], [X - W2, Z - D2, X - W2, Z + D2], [X + W2, Z - D2, X + W2, Z + D2], [X - W2 - 0.7, Z - 1.2, X - W2 - 0.7, Z - 0.4]], y - 0.5, y + 3);
  addCollider(X, Z, 0.5);
  // fogueira em frente à cabana
  const fx = C.x + 4.2, fz = C.z + 6.5, fy = heightAt(fx, fz);
  const stones = [];
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283; const s = new THREE.DodecahedronGeometry(0.16 + rnd() * 0.06, 0); s.scale(1.2, 0.7, 1); s.translate(fx + Math.cos(a) * 0.62, fy + 0.06, fz + Math.sin(a) * 0.62); stones.push(s); }
  const rock = new THREE.Mesh(mergeGeometries(stones.map((s) => s.toNonIndexed())), new THREE.MeshPhongMaterial({ map: stoneTex(), color: 0x8a857a, flatShading: true })); world.add(rock);
  const wood = []; for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; logBetween(wood, V().set(fx + Math.cos(a) * 0.45, fy + 0.05, fz + Math.sin(a) * 0.45), V().set(fx, fy + 0.38, fz), 0.05); }
  world.add(new THREE.Mesh(mergeGeometries(wood), new THREE.MeshPhongMaterial({ map: logTex(), color: 0x3a2a1c, emissive: 0x401000, emissiveIntensity: 0.6 })));
  const flames = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: i < 3 ? 0xffd27a : 0xff7a20, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    s.userData = { ph: rnd() * 6.28, sp: srand(2, 4), r: srand(0, 0.18), a: rnd() * 6.28 }; world.add(s); flames.push(s);
  }
  const embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(40 * 3), 3)), new THREE.PointsMaterial({ color: 0xffa040, size: 0.04, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  embers.frustumCulled = false; world.add(embers);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(7, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 }));
  pool.position.set(fx, fy + 0.04, fz); world.add(pool);
  addCollider(fx, fz, 0.8);
  // tocos para sentar
  for (const a of [0.6, 2.4, 4.2]) { const l = []; const x = fx + Math.cos(a) * 1.8, z = fz + Math.sin(a) * 1.8, h = heightAt(x, z); logBetween(l, V().set(x, h, z), V().set(x, h + 0.42, z), 0.22); world.add(new THREE.Mesh(l[0], new THREE.MeshPhongMaterial({ map: logTex() }))); }
  fire = { x: fx, y: fy, z: fz, flames, embers, pool, t: 0 };
  sounds.push(['fogo', V().set(fx, fy + 0.3, fz), 0]);
}

// ---------------------------------------------------------------- ruínas de pedra
function buildRuins() {
  const R = POI.ruinas, y = heightAt(R.x, R.z);
  const st = stoneTex(); st.repeat.set(2, 1);
  const mat = new THREE.MeshPhongMaterial({ map: st, bumpMap: st, bumpScale: 3, color: 0x9d998c, shininess: 2 });
  const boxes = [], walls = [];
  const wall = (x0, z0, x1, z1, h, th = 0.6) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 1.2));
    for (let i = 0; i < n; i++) { // topo irregular: pedaços de alturas diferentes
      const t0 = i / n, t1 = (i + 1) / n, hh = h * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7 + x0))) ;
      const g = new THREE.BoxGeometry(len / n + 0.02, hh, th); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len / n / 2, uv.getY(k) * hh / 2);
      g.rotateY(-Math.atan2(z1 - z0, x1 - x0)); g.translate(R.x + x0 + (x1 - x0) * (t0 + t1) / 2, y + hh / 2 - 0.1, R.z + z0 + (z1 - z0) * (t0 + t1) / 2); boxes.push(g);
    }
    walls.push([R.x + x0, R.z + z0, R.x + x1, R.z + z1]);
  };
  wall(-5, -3.5, 5, -3.5, 3.2); wall(-5, -3.5, -5, 3.5, 2.4); wall(5, -3.5, 5, 0.5, 2.8);
  wall(-5, 3.5, -1.2, 3.5, 1.6); wall(2.5, 3.5, 5, 3.5, 1.1);
  for (const sx of [-1, 1]) { const g = new THREE.BoxGeometry(0.7, 3.6, 0.7); g.translate(R.x + sx * 1.6, y + 1.7, R.z + 7); boxes.push(g); addCollider(R.x + sx * 1.6, R.z + 7, 0.5); } // pórtico
  const lin = new THREE.BoxGeometry(4.1, 0.55, 0.75); lin.translate(R.x, y + 3.75, R.z + 7); boxes.push(lin);
  for (let i = 0; i < 14; i++) { const s = srand(0.3, 0.7), g = new THREE.BoxGeometry(s * 1.4, s, s); g.rotateY(rnd() * 3); g.rotateZ(srand(-0.3, 0.3)); const a = rnd() * 6.28, r = srand(3, 9); g.translate(R.x + Math.cos(a) * r, y + s * 0.35, R.z + Math.sin(a) * r); boxes.push(g); }
  world.add(new THREE.Mesh(mergeGeometries(boxes), mat));
  wallSet(walls, y - 0.5, y + 3);
}

export function buildPlaces(T) {
  buildStream(T); buildMirante(); buildPier(); buildCabin(); buildRuins();
}
export function startPlaceSounds() {
  for (const s of sounds) if (s[0] !== 'fogo') s.loop = A.loop(s[0], s[1], { vol: s[2], ref: 2.5, roll: 1.2 });
}
let crackT = 0;
export function updatePlaces(dt, t, headPos) {
  if (!fire) return;
  // chamas dançando
  for (const f of fire.flames) {
    const u = f.userData, k = (t * u.sp * 0.4 + u.ph) % 1;
    f.position.set(fire.x + Math.cos(u.a + t) * u.r * (1 - k), fire.y + 0.25 + k * 0.9, fire.z + Math.sin(u.a + t) * u.r * (1 - k));
    const s = (1 - k) * 0.9 + 0.2; f.scale.set(s * 0.7, s, 1); f.material.opacity = (1 - k) * 0.85;
  }
  const flick = 0.75 + 0.25 * Math.sin(t * 13) * Math.sin(t * 7.3 + 1);
  fire.pool.material.opacity = flick;
  const ep = fire.embers.geometry.attributes.position;
  for (let i = 0; i < ep.count; i++) { const k = (t * 0.35 + i * 0.137) % 1, a = i * 2.4 + t * 0.3; ep.setXYZ(i, fire.x + Math.cos(a) * 0.3 * k + Math.sin(t + i) * 0.1 * k, fire.y + 0.4 + k * 3, fire.z + Math.sin(a) * 0.3 * k); }
  ep.needsUpdate = true;
  // estalos da lenha (perto)
  const d = Math.hypot(headPos.x - fire.x, headPos.z - fire.z);
  crackT -= dt; if (d < 30 && crackT < 0) { crackT = rand(0.05, 0.4); A.crackle(V().set(fire.x, fire.y + 0.3, fire.z), rand(0.2, 0.6)); }
}
