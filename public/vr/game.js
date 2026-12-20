// LUME — A Floresta dos Vaga-lumes. Experiência imersiva em WebXR (Meta Quest: VR e realidade mista).
import * as THREE from 'three';

// ---------------------------------------------------------------- utilidades
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const V = () => new THREE.Vector3();
const tmpA = V(), tmpB = V(), tmpC = V();
const tmpQ = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const h = 0.7 * Math.sin(x * 0.13) * Math.cos(z * 0.11) + 0.35 * Math.sin(x * 0.31 + z * 0.27) + 0.18 * Math.sin(x * 0.7 - z * 0.53);
  return h * smooth(5, 14, r) + smooth(40, 90, r) * 3;
}

function glowTexture(stops = [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const GLOW = glowTexture();
const SOFT = glowTexture([[0, 'rgba(255,255,255,.8)'], [0.5, 'rgba(255,255,255,.25)'], [1, 'rgba(255,255,255,0)']]);

// ---------------------------------------------------------------- renderizador e cena
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const FOG = new THREE.Color(0x070c1e);
scene.background = FOG.clone();
scene.fog = new THREE.FogExp2(FOG.getHex(), 0.045);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 500);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);
camera.position.set(0, 1.6, 0);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const forest = new THREE.Group(); // tudo o que some na realidade mista
scene.add(forest);

const hemi = new THREE.HemisphereLight(0x5a7bc0, 0x0b0d10, 0.9);
const moonLight = new THREE.DirectionalLight(0xaec4ff, 1.1);
moonLight.position.set(-30, 60, -40);
scene.add(hemi, moonLight);

// ---------------------------------------------------------------- céu, lua, estrelas, aurora
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uWake: { value: 0 } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `varying vec3 vP; uniform float uWake;
    void main(){ float h = clamp(vP.y,0.0,1.0);
      vec3 low = mix(vec3(0.03,0.05,0.12), vec3(0.06,0.10,0.18), uWake);
      vec3 high = mix(vec3(0.005,0.008,0.03), vec3(0.02,0.03,0.08), uWake);
      gl_FragColor = vec4(mix(low, high, pow(h,0.6)), 1.0); }`,
}));
sky.renderOrder = -1;
forest.add(sky);

const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xdfe8ff, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
moon.position.set(-90, 160, -150); moon.scale.setScalar(70);
const moonCore = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 12), new THREE.MeshBasicMaterial({ color: 0xf2f5ff, fog: false }));
moonCore.position.copy(moon.position);
forest.add(moon, moonCore);

{
  const n = 1800, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const th = Math.random() * Math.PI * 2, y = rand(0.08, 1);
    const r = Math.sqrt(1 - y * y);
    p.set([Math.cos(th) * r * 260, y * 260, Math.sin(th) * r * 260], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  forest.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
}

const aurora = new THREE.Mesh(new THREE.CylinderGeometry(180, 180, 70, 96, 1, true), new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `varying vec2 vUv; uniform float uTime, uAlpha;
    void main(){ float x = vUv.x*40.0;
      float w = sin(x*0.7+uTime*0.2)*0.5 + sin(x*1.3-uTime*0.13)*0.3;
      float band = smoothstep(0.0,0.35,vUv.y+w*0.08)*smoothstep(1.0,0.45,vUv.y);
      float curtain = pow(0.5+0.5*sin(x*3.0+w*4.0+uTime*0.4),3.0)*0.6+0.4;
      vec3 col = mix(vec3(0.15,1.0,0.6), vec3(0.6,0.3,1.0), clamp(vUv.y+0.3*w,0.0,1.0));
      gl_FragColor = vec4(col*band*curtain*uAlpha*0.55, 1.0); }`,
}));
aurora.position.y = 75;
aurora.visible = false;
forest.add(aurora);

// ---------------------------------------------------------------- terreno, árvores, grama, cogumelos
{
  const geo = new THREE.PlaneGeometry(240, 240, 120, 120); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const c1 = new THREE.Color(0x14241c), c2 = new THREE.Color(0x0c1512), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, groundHeight(x, z));
    c.copy(c1).lerp(c2, 0.5 + 0.5 * Math.sin(x * 0.4) * Math.cos(z * 0.37)); col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  forest.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
}

// lanternas de pedra (posições x,z) e a Árvore Mãe
const SHRINE_SPOTS = [[4.5, -3], [-8, -11], [13, 6], [-15, 8], [3, 21]];
const MOTHER = new THREE.Vector3(-3, 0, -13);
const blocked = (x, z, pad) => Math.hypot(x, z) < 7 + pad || Math.hypot(x - MOTHER.x, z - MOTHER.z) < 5 + pad
  || SHRINE_SPOTS.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 3.2 + pad);

{
  const N = 420, dummy = new THREE.Object3D();
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.28, 4, 6).translate(0, 2, 0), new THREE.MeshLambertMaterial({ color: 0x2b1f18 }), N);
  const c1g = new THREE.ConeGeometry(1.7, 4.2, 7).translate(0, 4.4, 0);
  const c2g = new THREE.ConeGeometry(1.25, 3.4, 7).translate(0, 6.3, 0);
  const leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const cone1 = new THREE.InstancedMesh(c1g, leafMat, N), cone2 = new THREE.InstancedMesh(c2g, leafMat, N);
  const col = new THREE.Color();
  let i = 0, guard = 0;
  while (i < N && guard++ < 20000) {
    const r = 8 + Math.pow(Math.random(), 0.8) * 85, a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (blocked(x, z, 0.5)) continue;
    dummy.position.set(x, groundHeight(x, z) - 0.1, z);
    dummy.rotation.set(rand(-0.04, 0.04), Math.random() * 6.28, rand(-0.04, 0.04));
    dummy.scale.setScalar(rand(0.7, 1.7)); dummy.scale.y *= rand(0.9, 1.3);
    dummy.updateMatrix();
    trunk.setMatrixAt(i, dummy.matrix); cone1.setMatrixAt(i, dummy.matrix); cone2.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.38, 0.46), rand(0.35, 0.55), rand(0.07, 0.12));
    cone1.setColorAt(i, col); cone2.setColorAt(i, col);
    i++;
  }
  for (const m of [trunk, cone1, cone2]) { m.count = i; forest.add(m); }
}

const grassMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
const grassUniforms = { uTime: { value: 0 } };
grassMat.onBeforeCompile = (sh) => {
  sh.uniforms.uTime = grassUniforms.uTime;
  sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float ph = instanceMatrix[3].x*0.35 + instanceMatrix[3].z*0.27;
    float sway = sin(uTime*1.3 + ph) * 0.6 + sin(uTime*2.7 + ph*1.7) * 0.25;
    transformed.x += sway * 0.12 * position.y * position.y;
    transformed.z += sway * 0.06 * position.y;`);
};
{
  const N = 9000, dummy = new THREE.Object3D(), col = new THREE.Color();
  const geo = new THREE.PlaneGeometry(0.07, 0.55, 1, 3).translate(0, 0.275, 0);
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - p.getY(i) / 0.6));
  const grass = new THREE.InstancedMesh(geo, grassMat, N);
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(Math.random()) * 34, a = Math.random() * 6.28;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    dummy.position.set(x, groundHeight(x, z) - 0.02, z);
    dummy.rotation.set(rand(-0.25, 0.25), Math.random() * 6.28, rand(-0.25, 0.25));
    dummy.scale.set(1, rand(0.5, 1.4), 1);
    dummy.updateMatrix(); grass.setMatrixAt(i, dummy.matrix);
    col.setHSL(rand(0.26, 0.36), 0.45, rand(0.09, 0.17)); grass.setColorAt(i, col);
  }
  forest.add(grass);
}

{ // cogumelos bioluminescentes
  const N = 160, dummy = new THREE.Object3D(), col = new THREE.Color();
  const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.09, 0), new THREE.MeshBasicMaterial(), N);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.02, 0.09, 5).translate(0, 0.045, 0), new THREE.MeshBasicMaterial({ color: 0x9fb8b0 }), N);
  let i = 0;
  while (i < N) {
    const cx = rand(-30, 30), cz = rand(-30, 30); // pequenos grupos
    const k = Math.floor(rand(3, 8));
    for (let j = 0; j < k && i < N; j++, i++) {
      const x = cx + rand(-0.6, 0.6), z = cz + rand(-0.6, 0.6);
      dummy.position.set(x, groundHeight(x, z) - 0.01, z); dummy.rotation.set(rand(-0.2, 0.2), 0, rand(-0.2, 0.2));
      dummy.scale.setScalar(rand(0.6, 1.8)); dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix); stems.setMatrixAt(i, dummy.matrix);
      col.setHSL(rand(0.47, 0.55), 0.9, rand(0.35, 0.55)); caps.setColorAt(i, col);
    }
  }
  forest.add(caps, stems);
}

// ---------------------------------------------------------------- Árvore Mãe
const motherCanopy = (() => {
  const g = new THREE.Group(); g.position.set(MOTHER.x, groundHeight(MOTHER.x, MOTHER.z) - 0.2, MOTHER.z);
  const bark = new THREE.MeshLambertMaterial({ color: 0x3a2c22 });
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 9, 10).translate(0, 4.5, 0), bark));
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.4, 5, 6).translate(0, 2.5, 0), bark);
    b.position.y = 6 + i * 0.4; b.rotation.set(0.9, i * 1.05, 0); g.add(b);
  }
  for (let i = 0; i < 5; i++) { // raízes
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.35, 3.2, 5).translate(0, 1.6, 0), bark);
    r.position.y = 0.3; r.rotation.set(1.25, i * 1.26 + 0.3, 0); g.add(r);
  }
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x163126 });
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(2.2, 3.4), 1), leafMat);
    const a = i * 0.7, r = i === 0 ? 0 : rand(2.5, 4.5);
    m.position.set(Math.cos(a) * r, rand(9.5, 12.5), Math.sin(a) * r); g.add(m);
  }
  // luzes do dossel (acendem no final)
  const n = 1400, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 7.5;
    p.set([Math.cos(a) * r, rand(8, 14) - r * 0.25, Math.sin(a) * r], i * 3);
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: GLOW, color: 0xbfffd8, size: 0.35, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  g.add(pts);
  forest.add(g);
  return pts;
})();

// ---------------------------------------------------------------- painéis de texto (no mundo)
function textPanel(w, h, px = 1024) {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * h / w);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
  mesh.renderOrder = 10;
  const draw = (title, lines, opts = {}) => {
    const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
    if (opts.bg !== false) {
      g.fillStyle = 'rgba(4,8,22,0.62)'; const r = c.height * 0.12;
      g.beginPath(); g.roundRect(4, 4, c.width - 8, c.height - 8, r); g.fill();
      g.strokeStyle = 'rgba(230,255,154,0.35)'; g.lineWidth = 3; g.stroke();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = c.width / 1024;
    let y = title ? c.height * 0.2 : c.height * 0.5 - (lines.length - 1) * 26 * s;
    if (title) { g.fillStyle = '#f2ffc4'; g.font = `${Math.round(78 * s)}px Georgia, serif`; g.fillText(title, c.width / 2, y); y += 95 * s; }
    g.fillStyle = '#dfe8ff'; g.font = `${Math.round((opts.size || 40) * s)}px Georgia, serif`;
    for (const l of lines) { g.fillText(l, c.width / 2, y); y += (opts.size || 40) * 1.35 * s; }
    tex.needsUpdate = true;
  };
  return { mesh, draw };
}

const intro = textPanel(1.6, 0.8);
intro.draw('LUME', ['Recolha os vaga-lumes com as mãos.', 'Leve-os às cinco lanternas de pedra.', 'Escute: as lanternas cantam baixinho.', 'Analógico esquerdo: andar · direito: virar', 'Mãos livres: pinça com a mão esquerda para andar'], { size: 36 });
scene.add(intro.mesh);
let introTimer = 0;

const hud = textPanel(0.2, 0.07, 512);
scene.add(hud.mesh); hud.mesh.visible = false;

const finale = textPanel(2.2, 0.8);
finale.draw('A floresta despertou', ['Obrigado por ouvir o silêncio.', 'Fique o quanto quiser.'], { size: 44 });
finale.mesh.visible = false; scene.add(finale.mesh);

// ---------------------------------------------------------------- lanternas de pedra
const stoneMat = new THREE.MeshLambertMaterial({ color: 0x4a505c });
const SHRINE_COLORS = [0x9dffcb, 0xffd27a, 0x9fc8ff, 0xff9fd8, 0xd6ff8a];
const NOTES = [220, 246.94, 277.18, 329.63, 369.99]; // lá maior pentatônica
const shrines = SHRINE_COLORS.map((color, idx) => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 0.25, 8).translate(0, 0.12, 0), stoneMat));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.25, 0.95, 6).translate(0, 0.7, 0), stoneMat));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.14, 0.16, 8).translate(0, 1.24, 0), stoneMat));
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), new THREE.MeshBasicMaterial({ color: 0x223040 }));
  crystal.position.y = 1.46; g.add(crystal);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  glow.position.y = 1.46; glow.scale.setScalar(0.9); g.add(glow);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: SOFT, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.04; g.add(pool);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.008, 6, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 1.0; g.add(ring);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x6f8fcf, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.25, 70, 8, 1, true).translate(0, 36.5, 0), beamMat);
  g.add(beam);
  scene.add(g);
  return { g, crystal, glow, pool, ring, beam, color: new THREE.Color(color), note: NOTES[idx], fill: 0, shown: 0, lit: false, hum: null, active: true, world: V() };
});
let need = 12;

// ---------------------------------------------------------------- vaga-lumes
const FF = 640;
const ff = {
  pos: new Float32Array(FF * 3), vel: new Float32Array(FF * 3), home: new Float32Array(FF * 3),
  phase: new Float32Array(FF), bright: new Float32Array(FF), state: new Uint8Array(FF), owner: new Int8Array(FF),
  timer: new Float32Array(FF), target: new Int8Array(FF), active: FF,
};
for (let i = 0; i < FF; i++) ff.phase[i] = Math.random();
const ffGeo = new THREE.BufferGeometry();
ffGeo.setAttribute('position', new THREE.BufferAttribute(ff.pos, 3).setUsage(THREE.DynamicDrawUsage));
ffGeo.setAttribute('aPhase', new THREE.BufferAttribute(ff.phase, 1));
ffGeo.setAttribute('aBright', new THREE.BufferAttribute(ff.bright, 1).setUsage(THREE.DynamicDrawUsage));
const ffMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uHalfH: { value: 500 }, uSize: { value: 0.045 }, uColor: { value: new THREE.Color(0xd4ff6e) }, uFade: { value: 0.035 } },
  vertexShader: `attribute float aPhase; attribute float aBright; uniform float uTime, uHalfH, uSize, uFade; varying float vA;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0);
      float sp = 0.9 + fract(aPhase*7.31)*1.4;
      float blink = 0.15 + 0.85*pow(0.5+0.5*sin(uTime*sp + aPhase*40.0), 4.0);
      float b = mix(blink, 1.0, aBright);
      float d = -mv.z;
      vA = b * exp(-d*uFade);
      gl_PointSize = clamp(uSize*(0.55+0.7*b)*projectionMatrix[1][1]*uHalfH/max(d,0.05), 1.0, 220.0);
      gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uColor; varying float vA;
    void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); a *= a;
      float core = smoothstep(0.1,0.0,d);
      gl_FragColor = vec4((uColor*a + vec3(core))*vA, 1.0); }`,
});
const fireflies = new THREE.Points(ffGeo, ffMat);
fireflies.frustumCulled = false;
scene.add(fireflies);

let nests = [];
function buildNestsVR() {
  nests = [[0, -3], [2, 3], [-4, 1]];
  SHRINE_SPOTS.forEach(([x, z], i) => { // ninhos espalhados no caminho até cada lanterna e além
    nests.push([x * 0.5 + rand(-2, 2), z * 0.5 + rand(-2, 2)], [x + rand(-4, 4), z + rand(-4, 4)], [x * 1.4 + rand(-3, 3), z * 1.4 + rand(-3, 3)]);
    if (i % 2) nests.push([rand(-25, 25), rand(-25, 25)]);
  });
  nests = nests.map(([x, z]) => [x, z, 2.6]);
}
function setHome(i, nest) {
  const [nx, nz, r] = nest;
  const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r;
  const x = nx + Math.cos(a) * d, z = nz + Math.sin(a) * d;
  const base = mode === 'ar' ? 0 : groundHeight(x, z);
  ff.home.set([x, base + rand(0.35, mode === 'ar' ? 2.0 : 2.4), z], i * 3);
}
function spawnAll() {
  for (let i = 0; i < FF; i++) {
    if (i >= ff.active) { ff.state[i] = 4; ff.pos.set([0, -999, 0], i * 3); continue; }
    setHome(i, nests[i % nests.length]);
    ff.pos.set([ff.home[i * 3] + rand(-.5, .5), ff.home[i * 3 + 1], ff.home[i * 3 + 2] + rand(-.5, .5)], i * 3);
    ff.vel.fill(0, i * 3, i * 3 + 3); ff.state[i] = 0; ff.bright[i] = 0; ff.owner[i] = -1;
  }
}

// ---------------------------------------------------------------- áudio espacial procedural
const A = {
  ctx: null,
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); this.master.connect(comp); comp.connect(ctx.destination);
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(3.8, 2.6);
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0.55;
    this.verbIn.connect(this.verb); this.verb.connect(this.master);
    this.noise = this.brown(5);
    this.wind(); this.drone(); this.crickets = []; this.nextOwl = ctx.currentTime + rand(12, 25);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.28, r = rand(6, 28);
      this.addCricket(Math.cos(a) * r, 0.2, Math.sin(a) * r);
    }
    for (const s of shrines) s.hum = this.hum(s);
  },
  impulse(sec, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  },
  brown(sec) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    return b;
  },
  panner(x, y, z, ref = 1, roll = 1) {
    return new PannerNode(this.ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: ref, rolloffFactor: roll, maxDistance: 300, positionX: x, positionY: y, positionZ: z });
  },
  wind() {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06; const lg = ctx.createGain(); lg.gain.value = 300;
    lfo.connect(lg); lg.connect(f.frequency);
    const g = this.windGain = ctx.createGain(); g.gain.value = 0.0; g.gain.setTargetAtTime(0.16, ctx.currentTime, 3);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(); lfo.start();
  },
  drone() {
    const ctx = this.ctx;
    this.droneGain = ctx.createGain(); this.droneGain.gain.value = 0; this.droneGain.gain.setTargetAtTime(0.03, ctx.currentTime, 4);
    this.droneLP = ctx.createBiquadFilter(); this.droneLP.type = 'lowpass'; this.droneLP.frequency.value = 600;
    this.droneLP.connect(this.droneGain); this.droneGain.connect(this.master); this.droneGain.connect(this.verbIn);
    for (const f of [110, 164.81, 220, 246.94]) for (const det of [1, 1.004]) {
      const o = ctx.createOscillator(); o.type = det === 1 ? 'sine' : 'triangle'; o.frequency.value = f * det;
      const g = ctx.createGain(); g.gain.value = det === 1 ? 0.5 : 0.18; o.connect(g); g.connect(this.droneLP); o.start();
    }
  },
  progress(p) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.droneGain.gain.setTargetAtTime(0.03 + p * 0.06, t, 3);
    this.droneLP.frequency.setTargetAtTime(600 + p * 2200, t, 3);
  },
  addCricket(x, y, z) {
    const ctx = this.ctx, o = ctx.createOscillator(); o.frequency.value = rand(4100, 5300);
    const g = ctx.createGain(); g.gain.value = 0; const p = this.panner(x, y, z, 1.2, 1.3);
    o.connect(g); g.connect(p); p.connect(this.master); o.start();
    this.crickets.push({ g, p, next: ctx.currentTime + rand(0, 3), vol: rand(0.012, 0.03) });
  },
  hum(s) {
    const ctx = this.ctx, p = this.panner(0, 0, 0, 1.6, 1.15);
    const g = ctx.createGain(); g.gain.value = 0.05;
    const o1 = ctx.createOscillator(); o1.frequency.value = s.note;
    const o2 = ctx.createOscillator(); o2.frequency.value = s.note * 1.5; const g2 = ctx.createGain(); g2.gain.value = 0.25;
    const trem = ctx.createOscillator(); trem.frequency.value = 0.35 + Math.random() * 0.3; const tg = ctx.createGain(); tg.gain.value = 0.025;
    trem.connect(tg); tg.connect(g.gain);
    const out = ctx.createGain(); out.gain.value = 0; // volume geral (o tremolo fica dentro)
    g.gain.value = 1; tg.gain.value = 0.5;
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(out); out.connect(p); p.connect(this.master); p.connect(this.verbIn);
    o1.start(); o2.start(); trem.start();
    return { p, g: out, o1, o2 };
  },
  ping(pos, freq, vol = 0.14, dur = 1.6) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime;
    const p = this.panner(pos.x, pos.y, pos.z, 0.8), g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [m, v] of [[1, 1], [2.01, 0.3], [3.02, 0.12]]) {
      const o = ctx.createOscillator(); o.frequency.value = freq * m; const og = ctx.createGain(); og.gain.value = v;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 0.05);
    }
    g.connect(p); p.connect(this.master); p.connect(this.verbIn);
  },
  owl() {
    const ctx = this.ctx, t = ctx.currentTime, a = Math.random() * 6.28;
    const p = this.panner(Math.cos(a) * 30 + listenerPos.x, 9, Math.sin(a) * 30 + listenerPos.z, 6, 1);
    p.connect(this.master); p.connect(this.verbIn);
    for (const [dt, len] of [[0, 0.32], [0.55, 0.22], [0.85, 0.5]]) {
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(400, t + dt); o.frequency.linearRampToValueAtTime(355, t + dt + len);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(0.07, t + dt + 0.05); g.gain.linearRampToValueAtTime(0, t + dt + len);
      o.connect(g); g.connect(p); o.start(t + dt); o.stop(t + dt + len + 0.05);
    }
  },
  update(camObj) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime, L = ctx.listener;
    camObj.getWorldPosition(listenerPos); camObj.getWorldQuaternion(tmpQ);
    const f = tmpA.set(0, 0, -1).applyQuaternion(tmpQ), u = tmpB.set(0, 1, 0).applyQuaternion(tmpQ);
    if (L.positionX) {
      L.positionX.value = listenerPos.x; L.positionY.value = listenerPos.y; L.positionZ.value = listenerPos.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z;
    } else { L.setPosition(listenerPos.x, listenerPos.y, listenerPos.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    for (const c of this.crickets) if (t > c.next) {
      const n = Math.random() < 0.3 ? 2 : 3;
      for (let k = 0; k < n; k++) {
        const t0 = c.next + k * 0.075; c.g.gain.setValueAtTime(0, t0); c.g.gain.linearRampToValueAtTime(c.vol, t0 + 0.012); c.g.gain.linearRampToValueAtTime(0, t0 + 0.05);
      }
      c.next = t + (Math.random() < 0.15 ? rand(3, 7) : rand(0.5, 1.6));
    }
    if (t > this.nextOwl && mode !== 'ar') { this.owl(); this.nextOwl = t + rand(25, 55); }
    for (const s of shrines) if (s.hum) { s.hum.p.positionX.value = s.world.x; s.hum.p.positionY.value = s.world.y; s.hum.p.positionZ.value = s.world.z; }
  },
};
const listenerPos = V();

// ---------------------------------------------------------------- entrada: controles, mãos, desktop
const hands = [0, 1].map((i) => {
  const grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
  rig.add(grip, hand);
  const orb = new THREE.Group();
  orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), new THREE.MeshBasicMaterial({ color: 0xe9ffd0 })));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xd4ff6e, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(0.18); orb.add(halo);
  scene.add(orb); orb.visible = false;
  const h = { i, grip, hand, orb, halo, source: null, isHand: false, handed: '', active: false, pos: V(), carried: 0, pinch: false, cool: 0, jointMeshes: false };
  const onConn = (e) => { h.source = e.data; h.isHand = !!e.data.hand; h.handed = e.data.handedness; };
  const onDisc = () => { h.source = null; h.active = false; };
  grip.addEventListener('connected', onConn); grip.addEventListener('disconnected', onDisc);
  hand.addEventListener('connected', onConn); hand.addEventListener('disconnected', onDisc);
  return h;
});
const jointGeo = new THREE.SphereGeometry(1, 8, 6);
const jointMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });

function haptic(h, v, ms) {
  const act = h.source?.gamepad?.hapticActuators?.[0];
  try { act?.pulse?.(v, ms); } catch { /* sem vibração */ }
}

const keys = {};
addEventListener('keydown', (e) => { keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });
let yaw = 0, pitch = 0, dragging = false;
renderer.domElement.addEventListener('pointerdown', (e) => { dragging = true; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging || mode !== 'desktop') return;
  yaw -= e.movementX * 0.004; pitch = clamp(pitch - e.movementY * 0.004, -1.3, 1.3);
});

// ---------------------------------------------------------------- modos (desktop / VR / realidade mista)
let mode = 'menu', started = false, litCount = 0, finaleT = -1, time = 0;

function setupMode(m) {
  mode = m;
  const ar = m === 'ar';
  forest.visible = !ar;
  scene.background = ar ? null : FOG.clone();
  scene.fog = ar ? null : new THREE.FogExp2(FOG.getHex(), 0.045);
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
  if (m === 'desktop') { camera.position.set(0, 1.6, 0); yaw = 0; pitch = 0; }
  ffMat.uniforms.uFade.value = ar ? 0.15 : 0.035;
  need = ar ? 8 : 12;
  litCount = 0; finaleT = -1; aurora.visible = false; finale.mesh.visible = false;
  motherCanopy.material.opacity = 0;
  shrines.forEach((s, i) => {
    s.fill = 0; s.shown = 0; s.lit = false;
    s.active = !ar || i < 3;
    s.g.visible = s.active;
    if (ar) {
      const a = -Math.PI / 2 + (i - 1) * 0.95; // à sua frente, em arco
      s.g.position.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7); s.g.scale.setScalar(0.8);
    } else {
      const [x, z] = SHRINE_SPOTS[i]; s.g.position.set(x, groundHeight(x, z) - 0.05, z); s.g.scale.setScalar(1);
    }
    s.beam.visible = !ar; s.pool.visible = !ar;
    s.g.updateMatrixWorld(true); s.crystal.getWorldPosition(s.world);
    if (s.hum && A.ctx) { // volta o canto de cada lanterna ao estado apagado (e cala as que não existem neste modo)
      const t = A.ctx.currentTime;
      s.hum.o1.frequency.setTargetAtTime(s.note, t, 0.1); s.hum.o2.frequency.setTargetAtTime(s.note * 1.5, t, 0.1);
      s.hum.g.gain.setTargetAtTime(s.active && m !== 'menu' ? 0.05 : 0, t, 0.3);
    }
  });
  if (ar) nests = [[0, -1.2, 1.2], [1.3, 0.2, 1], [-1.3, 0.2, 1], [0, 1.4, 1]];
  else buildNestsVR();
  ff.active = ar ? 180 : FF;
  ffGeo.setDrawRange(0, ff.active);
  spawnAll();
  intro.mesh.visible = true; introTimer = 0;
  intro.mesh.position.set(0, 1.55, ar ? -1.4 : -2.4); intro.mesh.rotation.set(0, 0, 0); intro.mesh.scale.setScalar(ar ? 0.7 : 1);
  sky.material.uniforms.uWake.value = 0;
  A.progress(0);
}

const menu = document.getElementById('menu'), note = document.getElementById('note'), hudEl = document.getElementById('hud');
const btnVR = document.getElementById('btnVR'), btnAR = document.getElementById('btnAR'), btnDesk = document.getElementById('btnDesk');

async function checkXR() {
  if (!navigator.xr) { note.textContent = 'WebXR não encontrado: abra esta página no navegador do Meta Quest (precisa ser https).'; return; }
  const [vr, ar] = await Promise.all([navigator.xr.isSessionSupported('immersive-vr').catch(() => false), navigator.xr.isSessionSupported('immersive-ar').catch(() => false)]);
  btnVR.disabled = !vr; btnAR.disabled = !ar;
  note.textContent = vr ? 'Use fones ou o áudio do Quest: o som espacial é metade da experiência.' : 'Este navegador não tem VR. Abra no navegador do Meta Quest.';
}
checkXR();

async function enterXR(kind) {
  A.init();
  try {
    const session = await navigator.xr.requestSession(kind, { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'bounded-floor'] });
    setupMode(kind === 'immersive-ar' ? 'ar' : 'vr');
    renderer.setClearColor(0x000000, kind === 'immersive-ar' ? 0 : 1);
    await renderer.xr.setSession(session);
    menu.style.display = 'none'; hudEl.style.display = 'none';
    session.addEventListener('end', () => { menu.style.display = 'flex'; setupMode('menu'); renderer.setClearColor(0x000000, 1); });
  } catch (err) {
    note.textContent = 'Não foi possível iniciar: ' + (err?.message || err);
  }
}
btnVR.onclick = () => enterXR('immersive-vr');
btnAR.onclick = () => enterXR('immersive-ar');
btnDesk.onclick = () => { A.init(); setupMode('desktop'); menu.style.display = 'none'; hudEl.style.display = 'block'; };
addEventListener('keydown', (e) => { if (e.code === 'Escape' && mode === 'desktop') { menu.style.display = 'flex'; hudEl.style.display = 'none'; mode = 'menu'; } });

setupMode('menu');

// ---------------------------------------------------------------- lógica por quadro
const headPos = V(), headDir = V();
const desktopOrb = hands[0].orb;

function snapTurn(angle) {
  camera.getWorldPosition(headPos);
  rig.position.sub(headPos).applyAxisAngle(UP, angle).add(headPos);
  rig.rotation.y += angle;
}

function moveRig(dx, dz) {
  const nx = rig.position.x + dx, nz = rig.position.z + dz;
  camera.getWorldPosition(headPos);
  const hx = headPos.x + dx, hz = headPos.z + dz;
  if (Math.hypot(hx, hz) > 70) return;
  rig.position.x = nx; rig.position.z = nz;
  rig.position.y = groundHeight(hx, hz);
}

function updateInput(dt) {
  camera.getWorldPosition(headPos);
  camera.getWorldDirection(headDir); headDir.y = 0; headDir.normalize();
  if (mode === 'desktop') {
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    const sp = 2.2 * dt, right = tmpC.set(-headDir.z, 0, headDir.x);
    let mx = 0, mz = 0;
    if (keys.KeyW || keys.ArrowUp) { mx += headDir.x; mz += headDir.z; }
    if (keys.KeyS || keys.ArrowDown) { mx -= headDir.x; mz -= headDir.z; }
    if (keys.KeyD || keys.ArrowRight) { mx += right.x; mz += right.z; }
    if (keys.KeyA || keys.ArrowLeft) { mx -= right.x; mz -= right.z; }
    if (mx || mz) moveRig(mx * sp, mz * sp);
    const h = hands[0];
    h.active = true;
    tmpA.set(0.12, -0.28, -0.6).applyQuaternion(camera.getWorldQuaternion(tmpQ));
    h.pos.copy(headPos).add(tmpA);
    desktopOrb.position.copy(h.pos); desktopOrb.visible = true;
    hands[1].active = false; hands[1].orb.visible = false;
    return;
  }
  if (mode !== 'vr' && mode !== 'ar') { for (const h of hands) { h.active = false; h.orb.visible = false; } return; }
  for (const h of hands) {
    h.active = false;
    if (!h.source) { h.orb.visible = false; continue; }
    if (h.isHand) {
      const j = h.hand.joints;
      // esferas suaves nas articulações: "mãos de espírito"
      for (const name in j) {
        const joint = j[name];
        if (!joint.userData.m) { const m = new THREE.Mesh(jointGeo, jointMat); joint.add(m); joint.userData.m = m; }
        joint.userData.m.scale.setScalar((joint.jointRadius || 0.008) * 0.9);
      }
      const palm = j['middle-finger-phalanx-proximal'] || j['wrist'];
      if (palm && palm.visible) { palm.getWorldPosition(h.pos); h.active = true; }
      const tt = j['thumb-tip'], it = j['index-finger-tip'];
      h.pinch = !!(tt && it && tt.visible && it.visible && tt.position.distanceTo(it.position) < 0.025);
      if (h.pinch && h.handed === 'left' && mode === 'vr') moveRig(headDir.x * 1.3 * dt, headDir.z * 1.3 * dt);
    } else if (h.grip.visible) {
      h.grip.getWorldPosition(h.pos); h.active = true;
      const ax = h.source.gamepad?.axes || [];
      const sx = ax[2] || 0, sy = ax[3] || 0;
      if (mode === 'vr') {
        if (h.handed === 'left' && Math.hypot(sx, sy) > 0.15) {
          const right = tmpC.set(-headDir.z, 0, headDir.x), sp = 1.8 * dt;
          moveRig((headDir.x * -sy + right.x * sx) * sp, (headDir.z * -sy + right.z * sx) * sp);
        }
        if (h.handed === 'right') {
          h.cool -= dt;
          if (Math.abs(sx) > 0.7 && h.cool <= 0) { snapTurn(-Math.sign(sx) * Math.PI / 6); h.cool = 0.35; }
          if (Math.abs(sx) < 0.3) h.cool = 0;
        }
      }
    }
    h.orb.visible = h.active && !h.isHand;
    if (h.active) h.orb.position.copy(h.pos);
    h.halo.material.opacity = 0.18 + Math.min(h.carried, 30) * 0.02;
  }
}

function updateFireflies(dt) {
  const catchR = mode === 'desktop' ? 0.55 : 0.2, deliverR = mode === 'desktop' ? 1.3 : 0.75, maxCarry = 30;
  for (const h of hands) h.carried = 0;
  for (let i = 0; i < ff.active; i++) if (ff.state[i] === 1) hands[ff.owner[i]].carried++;
  for (let i = 0; i < ff.active; i++) {
    const k = i * 3, st = ff.state[i];
    let px = ff.pos[k], py = ff.pos[k + 1], pz = ff.pos[k + 2];
    if (st === 0) { // vagando
      const ph = ff.phase[i] * 50, t = time * 0.5;
      let ax = Math.sin(t * 1.3 + ph) * 0.9 + (ff.home[k] - px) * 0.12;
      let ay = Math.cos(t * 1.7 + ph * 1.3) * 0.4 + (ff.home[k + 1] - py) * 0.25;
      let az = Math.sin(t * 1.1 + ph * 0.7) * 0.9 + (ff.home[k + 2] - pz) * 0.12;
      for (const h of hands) {
        if (!h.active) continue;
        const dx = h.pos.x - px, dy = h.pos.y - py, dz = h.pos.z - pz, d = Math.hypot(dx, dy, dz);
        if (d < catchR && h.carried < maxCarry) {
          ff.state[i] = 1; ff.owner[i] = h.i; h.carried++;
          A.ping(h.pos, 880 * Math.pow(2, [0, 2, 4, 7, 9][Math.floor(Math.random() * 5)] / 12), 0.07, 1.2);
          haptic(h, 0.25, 25);
          if (introTimer < 30) introTimer = Math.max(introTimer, 22); // some o painel inicial logo depois da primeira captura
          break;
        }
        if (d < 1.4) { const pull = (1.4 - d) * 1.6; ax += dx / d * pull; ay += dy / d * pull; az += dz / d * pull; }
      }
      const damp = Math.pow(0.4, dt);
      let vx = ff.vel[k] * damp + ax * dt, vy = ff.vel[k + 1] * damp + ay * dt, vz = ff.vel[k + 2] * damp + az * dt;
      const sp = Math.hypot(vx, vy, vz); if (sp > 0.9) { vx *= 0.9 / sp; vy *= 0.9 / sp; vz *= 0.9 / sp; }
      ff.vel[k] = vx; ff.vel[k + 1] = vy; ff.vel[k + 2] = vz;
      px += vx * dt; py += vy * dt; pz += vz * dt;
      ff.bright[i] = Math.max(0, ff.bright[i] - dt);
    } else if (st === 1) { // na mão
      const h = hands[ff.owner[i]];
      if (!h.active) { ff.state[i] = 0; continue; }
      const ph = ff.phase[i] * 6.28, sp = 1.5 + ff.phase[i] * 2, r = 0.06 + ff.phase[i] * 0.09;
      const tx = h.pos.x + Math.cos(time * sp + ph) * r, ty = h.pos.y + Math.sin(time * sp * 1.3 + ph * 2) * r * 0.7 + 0.03, tz = h.pos.z + Math.sin(time * sp + ph) * r;
      const f = 1 - Math.exp(-7 * dt);
      px += (tx - px) * f; py += (ty - py) * f; pz += (tz - pz) * f;
      ff.bright[i] = Math.min(1, ff.bright[i] + dt * 3);
      for (let s = 0; s < shrines.length; s++) {
        const sh = shrines[s];
        if (!sh.active || sh.lit || sh.fill + pendingFor(s) >= need) continue;
        if (h.pos.distanceTo(sh.world) < deliverR) { pending[s]++; ff.state[i] = 2; ff.target[i] = s; ff.timer[i] = rand(0, 0.6); break; }
      }
    } else if (st === 2) { // voando até a lanterna
      ff.timer[i] -= dt;
      if (ff.timer[i] < 0) {
        const sh = shrines[ff.target[i]], f = 1 - Math.exp(-4 * dt);
        px += (sh.world.x - px) * f; py += (sh.world.y - py) * f + Math.sin(time * 6 + i) * 0.004; pz += (sh.world.z - pz) * f;
        if (Math.hypot(sh.world.x - px, sh.world.y - py, sh.world.z - pz) < 0.06) {
          ff.state[i] = 3; ff.timer[i] = rand(8, 16); py = -999;
          feedShrine(ff.target[i]);
        }
      }
    } else if (st === 3) { // renasce longe do jogador
      ff.timer[i] -= dt;
      if (ff.timer[i] < 0) {
        let nest, tries = 0;
        do { nest = nests[Math.floor(Math.random() * nests.length)]; } while (mode !== 'ar' && tries++ < 10 && Math.hypot(nest[0] - headPos.x, nest[1] - headPos.z) < 5);
        setHome(i, nest);
        px = ff.home[k]; py = ff.home[k + 1]; pz = ff.home[k + 2]; ff.state[i] = 0; ff.vel.fill(0, k, k + 3);
      }
    }
    ff.pos[k] = px; ff.pos[k + 1] = py; ff.pos[k + 2] = pz;
  }
  ffGeo.attributes.position.needsUpdate = true;
  ffGeo.attributes.aBright.needsUpdate = true;
}
const pending = new Int16Array(5);
function pendingFor(s) { return pending[s]; }
function countPending() { pending.fill(0); for (let i = 0; i < ff.active; i++) if (ff.state[i] === 2) pending[ff.target[i]]++; }

function feedShrine(s) {
  const sh = shrines[s];
  if (sh.lit) return;
  sh.fill++;
  A.ping(sh.world, sh.note * 2 * Math.pow(2, [0, 2, 4, 7, 9, 12][sh.fill % 6] / 12), 0.09, 2);
  for (const h of hands) if (h.active && h.pos.distanceTo(sh.world) < 1.5) haptic(h, 0.15, 15);
  if (sh.fill >= need) lightShrine(s);
}

function lightShrine(s) {
  const sh = shrines[s];
  sh.lit = true; litCount++;
  const ctx = A.ctx;
  if (ctx) {
    for (const [m, d] of [[1, 0], [1.25, 0.12], [1.5, 0.24], [2, 0.36], [3, 0.5]]) setTimeout(() => A.ping(sh.world, sh.note * 2 * m, 0.12, 4), d * 1000);
    sh.hum.o1.frequency.setTargetAtTime(sh.note * 2, ctx.currentTime, 0.8);
    sh.hum.o2.frequency.setTargetAtTime(sh.note * 3, ctx.currentTime, 0.8);
    sh.hum.g.gain.setTargetAtTime(0.03, ctx.currentTime, 1);
  }
  for (const h of hands) if (h.active) haptic(h, 0.6, 120);
  const total = shrines.filter((x) => x.active).length;
  A.progress(litCount / total);
  if (litCount >= total) startFinale();
}

function startFinale() {
  finaleT = 0;
  aurora.visible = mode !== 'ar';
  camera.getWorldPosition(headPos); camera.getWorldDirection(headDir); headDir.y = 0; headDir.normalize();
  finale.mesh.position.copy(headPos).addScaledVector(headDir, mode === 'ar' ? 1.6 : 3).add(tmpA.set(0, 0.6, 0));
  finale.mesh.lookAt(headPos.x, finale.mesh.position.y, headPos.z);
  finale.mesh.scale.setScalar(mode === 'ar' ? 0.6 : 1);
  finale.mesh.visible = true; finale.mesh.material.opacity = 0;
  const base = [220, 277.18, 329.63, 440, 554.37, 659.25];
  base.forEach((f, i) => setTimeout(() => A.ping(headPos.clone().add(tmpB.set(Math.cos(i) * 3, 2, Math.sin(i) * 3)), f, 0.1, 6), i * 260));
  for (let i = 0; i < ff.active; i++) if (ff.state[i] === 0) { ff.home[i * 3 + 1] += mode === 'ar' ? 0.4 : 1.5; }
}

function updateVisuals(dt) {
  grassUniforms.uTime.value = time;
  ffMat.uniforms.uTime.value = time;
  const xrCam = renderer.xr.isPresenting ? renderer.xr.getCamera() : null;
  ffMat.uniforms.uHalfH.value = xrCam && xrCam.cameras.length ? xrCam.cameras[0].viewport.w / 2 : renderer.domElement.height / 2;
  const wake = shrines.filter((s) => s.lit).length / 5;
  if (scene.fog) {
    scene.fog.density += ((0.045 - wake * 0.022) - scene.fog.density) * dt * 0.5;
    sky.material.uniforms.uWake.value += (wake - sky.material.uniforms.uWake.value) * dt * 0.5;
  }
  for (const sh of shrines) {
    if (!sh.active) continue;
    sh.shown += (sh.fill - sh.shown) * Math.min(1, dt * 4);
    const k = sh.lit ? 1 : sh.shown / need;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2 + sh.note);
    sh.crystal.material.color.setRGB(0.13, 0.19, 0.25).lerp(sh.color, Math.max(k, sh.lit ? 1 : 0.06 * pulse));
    sh.crystal.rotation.y += dt * (0.4 + k * 2);
    sh.crystal.scale.setScalar(1 + k * 0.4 + (sh.lit ? 0.08 * pulse : 0));
    sh.glow.material.opacity = 0.08 + k * 0.7 + (sh.lit ? 0.1 * pulse : 0.05 * pulse);
    sh.glow.scale.setScalar(0.8 + k * 1.6);
    sh.pool.material.opacity += ((sh.lit ? 0.5 : k * 0.15) - sh.pool.material.opacity) * dt;
    sh.ring.material.opacity += ((sh.lit ? 0.8 : 0) - sh.ring.material.opacity) * dt;
    sh.ring.rotation.z += dt * 0.6; sh.ring.position.y = 1.0 + Math.sin(time * 0.8 + sh.note) * 0.15;
    sh.beam.material.color.lerp(sh.lit ? sh.color : tmpA.set(0.43, 0.56, 0.81), dt);
    sh.beam.material.opacity = sh.lit ? 0.12 : 0.035 + 0.02 * pulse;
    sh.g.updateMatrixWorld(); sh.crystal.getWorldPosition(sh.world);
  }
  // painel inicial
  if (intro.mesh.visible) {
    introTimer += dt;
    intro.mesh.material.opacity = smooth(0, 1.5, introTimer) * (1 - smooth(26, 30, introTimer));
    if (introTimer > 30) intro.mesh.visible = false;
  }
  // HUD de pulso (perto da mão esquerda, olhando para você)
  const left = hands.find((h) => h.active && h.handed === 'left') || hands.find((h) => h.active);
  const hudText = `Lanternas ${litCount}/${shrines.filter((s) => s.active).length}  ·  na mão ${hands.reduce((a, h) => a + h.carried, 0)}`;
  if (hudText !== hud.last) { hud.draw(null, [hudText], { size: 34 }); hud.last = hudText; hudEl.textContent = hudText + '  —  arraste para olhar · WASD para andar · Esc: menu'; }
  if (left && mode !== 'desktop' && mode !== 'menu') {
    hud.mesh.visible = true;
    hud.mesh.position.copy(left.pos).add(tmpA.set(0, 0.13, 0));
    camera.getWorldPosition(headPos); hud.mesh.lookAt(headPos);
  } else hud.mesh.visible = false;
  // final
  if (finaleT >= 0) {
    finaleT += dt;
    aurora.material.uniforms.uTime.value = time;
    aurora.material.uniforms.uAlpha.value = smooth(0, 10, finaleT);
    motherCanopy.material.opacity = smooth(1, 8, finaleT) * (0.75 + 0.25 * Math.sin(time * 1.5));
    finale.mesh.material.opacity = smooth(3, 6, finaleT) * (1 - smooth(20, 24, finaleT));
    if (finaleT > 24) finale.mesh.visible = false;
  }
}

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05); last = now;
  time += dt;
  updateInput(dt);
  countPending();
  if (mode !== 'menu') updateFireflies(dt);
  else for (const h of hands) h.carried = 0;
  updateVisuals(dt);
  if (mode === 'menu') { // câmera passeando devagar atrás do menu
    camera.position.set(0, 1.7, 0); camera.rotation.set(0.05, Math.sin(time * 0.05) * 0.6, 0, 'YXZ');
  }
  A.update(camera);
  renderer.render(scene, camera);
});

window.lume = { shrines, feedShrine, hands, ff, get mode() { return mode; } }; // ajuda para testes no navegador
