// Desafio dos Vaga-lumes: recolha vaga-lumes com as mãos e acenda os cinco marcos de pedra da clareira.
import { THREE, scene, rnd, srand, rand, smooth, V, G, headPos, headDir, readHead } from './core.js';
import { heightAt, WATER_Y } from './terrain.js';
import { CAIRN_SPOTS, motherTree } from './flora.js';
import { hands, haptic, hapticAll } from './player.js';
import { textPanel } from './ui.js';
import { aurora, skyUniforms } from './sky.js';
import { A } from './audio.js';

const tmpA = V();
const GLOW = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

export const cairns = CAIRN_SPOTS.map((spot, idx) => ({
  g: new THREE.Group(), world: V(), fill: 0, shown: 0, lit: false, active: true, idx, chimes: null, topY: 1.4,
  glow: new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xdfff8a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })),
}));
const cairnLight = new THREE.PointLight(0xe8ff9a, 0, 12, 2); scene.add(cairnLight);
export const FF = { need: 12, lit: 0, finaleT: -1, done: false };

export function buildCairns(rocks) {
  const stack = [[1.05, 0.5, 0.95], [0.8, 0.42, 0.75], [0.62, 0.36, 0.58], [0.46, 0.3, 0.44], [0.32, 0.18, 0.3]];
  for (const c of cairns) {
    let y = 0;
    stack.forEach(([sx, sy, sz], k) => {
      const r = rocks[(k + c.idx) % 3], m = new THREE.Mesh(r.geo, r.mat);
      m.position.set(srand(-0.04, 0.04), y, srand(-0.04, 0.04)); m.rotation.set(srand(-0.08, 0.08), rnd() * 6.28, srand(-0.08, 0.08));
      m.scale.set(sx, sy, sz); c.g.add(m); y += sy * 0.8;
    });
    c.topY = y + 0.08; c.glow.position.y = c.topY + 0.15; c.glow.scale.setScalar(0.6);
    c.g.add(c.glow); scene.add(c.g);
  }
}

// ---------------------------------------------------------------- vaga-lumes
const N = 700;
const ff = {
  pos: new Float32Array(N * 3), vel: new Float32Array(N * 3), home: new Float32Array(N * 3), orbit: new Float32Array(N * 3),
  phase: new Float32Array(N), bright: new Float32Array(N), sync: new Float32Array(N), state: new Uint8Array(N), owner: new Int8Array(N),
  timer: new Float32Array(N), target: new Int8Array(N), active: N,
};
for (let i = 0; i < N; i++) ff.phase[i] = Math.random();
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(ff.pos, 3).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('aPhase', new THREE.BufferAttribute(ff.phase, 1));
geo.setAttribute('aBright', new THREE.BufferAttribute(ff.bright, 1).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('aSync', new THREE.BufferAttribute(ff.sync, 1).setUsage(THREE.DynamicDrawUsage));
export const ffMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  uniforms: { uTime: { value: 0 }, uHalfH: { value: 500 }, uSize: { value: 0.045 }, uColor: { value: new THREE.Color(0xc4ff4a) }, uFade: { value: 0.03 }, uSync: { value: 0 } },
  vertexShader: `attribute float aPhase, aBright, aSync; uniform float uTime, uHalfH, uSize, uFade, uSync; varying float vA;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0);
      float period = 2.0 + fract(aPhase*7.31)*3.0;
      float ph = fract(uTime/period + aPhase*13.0);
      float flash = smoothstep(0.0,0.05,ph) * (1.0 - smoothstep(0.07,0.25,ph));
      float own = 0.05 + 0.95*flash;
      float held = 0.5 + 0.5*(0.5+0.5*sin(uTime*(2.5+aPhase*4.0)+aPhase*30.0));
      float b = mix(own, held, aBright);
      b = mix(b, 0.06 + 0.94*uSync, aSync);
      float d = -mv.z;
      vA = b * exp(-d*uFade);
      gl_PointSize = clamp(uSize*(0.45+0.9*b)*projectionMatrix[1][1]*uHalfH/max(d,0.05), 1.0, 160.0);
      gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uColor; varying float vA;
    void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); a = a*a*a;
      float core = smoothstep(0.09,0.0,d);
      gl_FragColor = vec4((uColor*a*1.4 + vec3(0.9,1.0,0.7)*core)*vA, 1.0); }`,
});
const points = new THREE.Points(geo, ffMat); points.frustumCulled = false; points.renderOrder = 5; scene.add(points);

let nests = [];
function setHome(i, nest) {
  const [nx, nz, r] = nest, a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r;
  const x = nx + Math.cos(a) * d, z = nz + Math.sin(a) * d;
  const base = G.mode === 'ar' ? 0 : Math.max(heightAt(x, z), WATER_Y);
  ff.home.set([x, base + rand(0.3, G.mode === 'ar' ? 2.0 : 2.6), z], i * 3);
}

// ---------------------------------------------------------------- painéis
const intro = textPanel(1.6, 0.8);
intro.draw('LUME', ['Desafio dos Vaga-lumes: recolha-os com as mãos', 'e leve-os aos cinco marcos de pedra.', 'Escute os sinos: cada marco tem os seus.', 'Mão esquerda erguida: mapa · Botão Y: opções', 'O mundo é aberto: explore o lago, a cachoeira e a montanha.'], { size: 34 });
scene.add(intro.mesh);
const finale = textPanel(2.2, 0.8);
finale.draw('A floresta despertou', ['Os vaga-lumes piscam juntos agora.', 'Desafio dos Vaga-lumes concluído.'], { size: 44 });
finale.mesh.visible = false; scene.add(finale.mesh);
const hud = textPanel(0.2, 0.06, 512); scene.add(hud.mesh); hud.mesh.visible = false;
let introT = 0;

export function setupFireflies(mode) {
  const ar = mode === 'ar';
  FF.need = ar ? 8 : 12; FF.lit = 0; FF.finaleT = -1; aurora.visible = false; finale.mesh.visible = false;
  if (motherTree) motherTree.material.opacity = 0;
  cairns.forEach((c, i) => {
    c.fill = 0; c.shown = 0; c.lit = false; c.active = !ar || i < 3; c.g.visible = c.active;
    if (ar) { const a = -Math.PI / 2 + (i - 1) * 0.95; c.g.position.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7); c.g.scale.setScalar(0.75); }
    else { const [x, z] = CAIRN_SPOTS[i]; c.g.position.set(x, heightAt(x, z) - 0.08, z); c.g.scale.setScalar(1); }
    c.g.updateMatrixWorld(true); c.world.set(0, c.topY, 0).applyMatrix4(c.g.matrixWorld);
    if (A.ctx) {
      if (!c.chimes) c.chimes = A.loop('sinos', c.world, { vol: 0, ref: 2.5, roll: 1.1 });
      if (c.chimes) { c.chimes.setPos(c.world); c.chimes.g.gain.setTargetAtTime(c.active && mode !== 'menu' ? 0.35 : 0, A.ctx.currentTime, 0.5); c.chimes.s.playbackRate.value = 1; }
    }
  });
  if (ar) nests = [[0, -1.2, 1.2], [1.3, 0.2, 1], [-1.3, 0.2, 1], [0, 1.4, 1]];
  else {
    nests = [[0, -3.5], [2.5, 3], [-4, 1]];
    CAIRN_SPOTS.forEach(([x, z]) => nests.push([x * 0.5 + rand(-2, 2), z * 0.5 + rand(-2, 2)], [x + rand(-4, 4), z + rand(-4, 4)], [x * 1.4 + rand(-3, 3), z * 1.4 + rand(-3, 3)]));
    for (let i = 0; i < 18; i++) { const a = Math.random() * 6.28, d = rand(20, 120); nests.push([Math.cos(a) * d, Math.sin(a) * d]); } // vaga-lumes pela mata toda
    nests = nests.map(([x, z]) => [x, z, 3]);
  }
  ff.active = ar ? 180 : N; geo.setDrawRange(0, ff.active);
  for (let i = 0; i < N; i++) {
    ff.sync[i] = 0; ff.bright[i] = 0; ff.owner[i] = -1;
    if (i >= ff.active) { ff.state[i] = 4; ff.pos.set([0, -999, 0], i * 3); continue; }
    setHome(i, nests[i % nests.length]);
    ff.pos.set([ff.home[i * 3] + rand(-0.5, 0.5), ff.home[i * 3 + 1], ff.home[i * 3 + 2] + rand(-0.5, 0.5)], i * 3);
    ff.vel.fill(0, i * 3, i * 3 + 3); ff.state[i] = 0;
  }
  ffMat.uniforms.uFade.value = ar ? 0.15 : 0.03;
  intro.mesh.visible = mode !== 'menu'; introT = 0;
  intro.mesh.position.set(0, (ar ? 0 : heightAt(0, 0)) + 1.55, ar ? -1.4 : -0.6); intro.mesh.rotation.set(0, 0, 0); intro.mesh.scale.setScalar(ar ? 0.7 : 1);
}

const pending = new Int16Array(5);
function feed(s) {
  const c = cairns[s]; if (c.lit) return;
  c.fill++;
  A.chime(c.world, 0.5, 1 + c.fill * 0.04);
  for (const h of hands) if (h.active && h.pos.distanceTo(c.world) < 1.5) haptic(h, 'entregar');
  if (c.fill >= FF.need) light(s);
}
function light(s) {
  const c = cairns[s]; c.lit = true; FF.lit++;
  A.play('conquista', c.world, { vol: 0.8, ref: 3, env: 0.3 });
  if (c.chimes) { c.chimes.g.gain.setTargetAtTime(0.6, A.ctx.currentTime, 1); c.chimes.s.playbackRate.setTargetAtTime(1.25, A.ctx.currentTime, 1); }
  hapticAll('acender');
  const total = cairns.filter((x) => x.active).length;
  if (FF.lit >= total) startFinale();
}
function startFinale() {
  FF.finaleT = 0; FF.done = true;
  aurora.visible = G.mode !== 'ar';
  readHead();
  finale.mesh.position.copy(headPos).addScaledVector(headDir, G.mode === 'ar' ? 1.6 : 3).add(tmpA.set(0, 0.5, 0));
  finale.mesh.lookAt(headPos.x, finale.mesh.position.y, headPos.z);
  finale.mesh.scale.setScalar(G.mode === 'ar' ? 0.6 : 1); finale.mesh.visible = true; finale.mesh.material.opacity = 0;
  A.play('vitoria', null, { vol: 0.8, env: 0.3, bus: A.music });
}
export const debug = { feed };

const syncFlash = (t) => { const ph = (t / 2.6) % 1; return smooth(0, 0.05, ph) * (1 - smooth(0.07, 0.3, ph)); };

export function updateFireflies(dt, t, renderer) {
  ffMat.uniforms.uTime.value = t;
  const sf = syncFlash(t); ffMat.uniforms.uSync.value = sf;
  const xrCam = renderer.xr.isPresenting ? renderer.xr.getCamera() : null;
  ffMat.uniforms.uHalfH.value = xrCam && xrCam.cameras.length ? xrCam.cameras[0].viewport.w / 2 : renderer.domElement.height / 2;
  if (G.mode === 'menu') return;
  const catchR = G.mode === 'desktop' ? 0.55 : 0.2, deliverR = G.mode === 'desktop' ? 1.4 : 0.8, maxCarry = 30;
  for (const h of hands) h.carried = 0;
  pending.fill(0);
  for (let i = 0; i < ff.active; i++) { if (ff.state[i] === 1) hands[ff.owner[i]].carried++; if (ff.state[i] === 2) pending[ff.target[i]]++; }
  for (let i = 0; i < ff.active; i++) {
    const k = i * 3, st = ff.state[i];
    let px = ff.pos[k], py = ff.pos[k + 1], pz = ff.pos[k + 2];
    if (st === 0) {
      if (Math.abs(px - headPos.x) > 90 || Math.abs(pz - headPos.z) > 90) continue; // longe: parado (ninguém vê)
      const ph = ff.phase[i] * 50, tt = t * 0.45;
      let ax = Math.sin(tt * 1.3 + ph) * 0.7 + (ff.home[k] - px) * 0.1;
      let ay = Math.cos(tt * 1.7 + ph * 1.3) * 0.35 + (ff.home[k + 1] - py) * 0.25;
      let az = Math.sin(tt * 1.1 + ph * 0.7) * 0.7 + (ff.home[k + 2] - pz) * 0.1;
      for (const h of hands) {
        if (!h.active) continue;
        const dx = h.pos.x - px, dy = h.pos.y - py, dz = h.pos.z - pz, d = Math.hypot(dx, dy, dz);
        if (d < catchR && h.carried < maxCarry) {
          ff.state[i] = 1; ff.owner[i] = h.i; h.carried++;
          A.chime(h.pos, 0.25, 1.4 + Math.random() * 0.4); haptic(h, 'pegar');
          if (introT < 22) introT = 22;
          break;
        }
        if (d < 1.3) { const pull = (1.3 - d) * 1.4; ax += dx / d * pull; ay += dy / d * pull; az += dz / d * pull; }
      }
      const damp = Math.pow(0.4, dt);
      let vx = ff.vel[k] * damp + ax * dt, vy = ff.vel[k + 1] * damp + ay * dt, vz = ff.vel[k + 2] * damp + az * dt;
      const sp = Math.hypot(vx, vy, vz); if (sp > 0.7) { vx *= 0.7 / sp; vy *= 0.7 / sp; vz *= 0.7 / sp; }
      ff.vel[k] = vx; ff.vel[k + 1] = vy; ff.vel[k + 2] = vz;
      px += vx * dt; py += vy * dt; pz += vz * dt;
      if (G.mode !== 'ar') py = Math.max(py, Math.max(heightAt(px, pz), WATER_Y) + 0.12);
      ff.bright[i] = Math.max(0, ff.bright[i] - dt);
    } else if (st === 1) {
      const h = hands[ff.owner[i]];
      if (!h.active) { ff.state[i] = 0; continue; }
      const ph = ff.phase[i] * 6.28, sp = 1.2 + ff.phase[i] * 1.8, r = 0.05 + ff.phase[i] * 0.08;
      const tx = h.pos.x + Math.cos(t * sp + ph) * r, ty = h.pos.y + Math.sin(t * sp * 1.3 + ph * 2) * r * 0.7 + 0.04, tz = h.pos.z + Math.sin(t * sp + ph) * r;
      const f = 1 - Math.exp(-6 * dt);
      px += (tx - px) * f; py += (ty - py) * f; pz += (tz - pz) * f;
      ff.bright[i] = Math.min(1, ff.bright[i] + dt * 3);
      for (let s = 0; s < cairns.length; s++) {
        const c = cairns[s];
        if (!c.active || c.lit || c.fill + pending[s] >= FF.need) continue;
        if (h.pos.distanceTo(c.world) < deliverR) {
          pending[s]++; ff.state[i] = 2; ff.target[i] = s; ff.timer[i] = rand(0, 0.7);
          ff.orbit.set([Math.random() * 6.28, rand(0.15, 0.45), rand(-0.05, 0.35)], k);
          break;
        }
      }
    } else if (st === 2 || st === 5) {
      ff.timer[i] -= dt;
      if (ff.timer[i] < 0) {
        const c = cairns[ff.target[i]];
        const a = ff.orbit[k] + t * (0.3 + ff.phase[i] * 0.4) * (i % 2 ? 1 : -1), r = ff.orbit[k + 1] * c.g.scale.x;
        const tx = c.world.x + Math.cos(a) * r, ty = c.world.y + ff.orbit[k + 2] * c.g.scale.x + Math.sin(t * 0.9 + i) * 0.05, tz = c.world.z + Math.sin(a) * r;
        const f = 1 - Math.exp(-(st === 2 ? 3 : 2) * dt);
        px += (tx - px) * f; py += (ty - py) * f; pz += (tz - pz) * f;
        if (st === 2 && Math.hypot(tx - px, ty - py, tz - pz) < 0.08) { ff.state[i] = 5; feed(ff.target[i]); }
        ff.bright[i] = Math.max(st === 5 ? 0.6 : 0, ff.bright[i] - dt * 0.5);
        if (st === 5 && c.lit) ff.sync[i] = Math.min(1, ff.sync[i] + dt * 0.5);
      }
    }
    if (FF.finaleT >= 0 && ff.state[i] !== 4) ff.sync[i] = Math.min(1, ff.sync[i] + dt * (0.08 + ff.phase[i] * 0.1));
    ff.pos[k] = px; ff.pos[k + 1] = py; ff.pos[k + 2] = pz;
  }
  geo.attributes.position.needsUpdate = true; geo.attributes.aBright.needsUpdate = true; geo.attributes.aSync.needsUpdate = true;

  // luzes: vaga-lumes nas mãos e marco mais próximo
  for (const h of hands) {
    const k = Math.min(h.carried, 30) / 30;
    h.light.intensity = h.active ? (k > 0 ? 0.15 + k * 1.6 : 0) * (0.85 + 0.15 * Math.sin(t * 9 + h.i * 2)) : 0;
    h.light.position.copy(h.pos).y += 0.05;
  }
  let best = null, bd = 1e9;
  for (const c of cairns) {
    if (!c.active) continue;
    c.shown += (c.fill - c.shown) * Math.min(1, dt * 3);
    const k = c.lit ? 1 : c.shown / FF.need;
    c.glow.material.opacity = c.lit ? 0.25 + 0.5 * sf : k * 0.18; c.glow.scale.setScalar(0.5 + k * 0.9);
    const d = headPos.distanceTo(c.world); if (k > 0 && d < bd) { bd = d; best = c; }
  }
  if (best && bd < 40) { const k = best.lit ? 1 : best.shown / FF.need; cairnLight.position.copy(best.world).y += 0.25; cairnLight.intensity = best.lit ? 1.2 + 3.5 * sf : k * 0.9; }
  else cairnLight.intensity = 0;

  if (intro.mesh.visible) {
    introT += dt; intro.mesh.material.opacity = smooth(0, 1.5, introT) * (1 - smooth(26, 30, introT));
    if (introT > 30) intro.mesh.visible = false;
  }
  const total = cairns.filter((c) => c.active).length;
  const text = (G.hint ? G.hint + '  ·  ' : '') + `Marcos ${FF.lit}/${total}  ·  na mão ${hands.reduce((a, h) => a + h.carried, 0)}`;
  if (text !== hud.last) { hud.draw(null, [text], { size: 34 }); hud.last = text; const el = document.getElementById('hud'); if (el) el.textContent = text + '  —  arraste: olhar · WASD: andar · Shift: correr · Espaço: pular · M: opções · Esc: menu'; }
  const L = hands.find((h) => h.active && h.handed === 'left');
  const nearCairns = cairns.some((c) => c.active && headPos.distanceTo(c.world) < 25);
  if (L && G.mode !== 'desktop' && (hands.some((h) => h.carried > 0) || nearCairns)) {
    hud.mesh.visible = true; hud.mesh.position.copy(L.pos).add(tmpA.set(0, 0.2, 0)); hud.mesh.lookAt(headPos);
  } else hud.mesh.visible = false;
  if (FF.finaleT >= 0) {
    FF.finaleT += dt;
    aurora.material.uniforms.uTime.value = t; aurora.material.uniforms.uAlpha.value = smooth(0, 14, FF.finaleT);
    if (motherTree) motherTree.material.opacity = smooth(2, 10, FF.finaleT) * (0.35 + 0.65 * sf);
    finale.mesh.material.opacity = smooth(3, 6, FF.finaleT) * (1 - smooth(20, 24, FF.finaleT));
    if (FF.finaleT > 24) finale.mesh.visible = false;
    skyUniforms.uWake.value += (1 - skyUniforms.uWake.value) * dt * 0.2;
  }
}
