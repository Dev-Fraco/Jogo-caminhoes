// LUME — A Floresta dos Vaga-lumes. Experiência imersiva e realista em WebXR (Meta Quest: VR e realidade mista).
import * as THREE from 'three';
import { GLTFLoader } from './lib/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from './lib/addons/loaders/DRACOLoader.js';
import { XRControllerModelFactory } from './lib/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from './lib/addons/webxr/XRHandModelFactory.js';
import { Tree, TreePreset } from './lib/ez-tree.js';

// ---------------------------------------------------------------- utilidades
let seed = 20261220;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; // mundo sempre igual
const rand = (a, b) => a + Math.random() * (b - a);
const srand = (a, b) => a + rnd() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const V = () => new THREE.Vector3();
const tmpA = V(), tmpB = V(), tmpC = V();
const tmpQ = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const IS_QUEST = /OculusBrowser|Quest/i.test(navigator.userAgent) || location.search.includes('quest');

function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const h = 0.7 * Math.sin(x * 0.13) * Math.cos(z * 0.11) + 0.35 * Math.sin(x * 0.31 + z * 0.27) + 0.12 * Math.sin(x * 0.9 - z * 0.71);
  return h * smooth(5, 14, r) + smooth(45, 80, r) * 4;
}

function glowTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const GLOW = glowTexture([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);

function mistTexture() { // nuvem de neblina suave, gerada com várias manchas
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  for (let i = 0; i < 60; i++) {
    const x = 128 + (Math.random() - 0.5) * 140, y = 128 + (Math.random() - 0.5) * 70, r = 20 + Math.random() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- renderizador e cena
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
renderer.shadowMap.enabled = !location.search.includes('noshadow');
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // a sombra da lua só é refeita quando você anda
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
document.body.prepend(renderer.domElement);
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const FOG = new THREE.Color(0x0a1220);
scene.background = FOG.clone();
scene.fog = new THREE.FogExp2(FOG.getHex(), 0.032);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.03, 600);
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

const MOON_DIR = new THREE.Vector3(-0.45, 0.62, -0.64).normalize();
const hemi = new THREE.HemisphereLight(0x5672a8, 0x1c1f1a, 1.5);
const moonLight = new THREE.DirectionalLight(0xb4c8ef, 2.4);
moonLight.castShadow = true;
// a floresta não se move: a sombra da lua é calculada uma vez só, cobrindo a área toda (custo zero depois)
moonLight.shadow.mapSize.setScalar(4096);
Object.assign(moonLight.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 10, far: 260 });
moonLight.shadow.intensity = 0.7; // luz da lua espalhada: sombra não é breu
moonLight.shadow.bias = -0.0004; moonLight.shadow.normalBias = 0.05;
moonLight.position.copy(MOON_DIR).multiplyScalar(140);
scene.add(hemi, moonLight, moonLight.target);
let shadowBake = false;
function bakeShadow() { shadowBake = true; renderer.shadowMap.needsUpdate = true; }

// luzes dinâmicas: vaga-lumes nas mãos e o marco de pedra aceso mais próximo (número fixo de luzes = sem travadas)
const handLights = [0, 1].map(() => { const l = new THREE.PointLight(0xd6ff7a, 0, 5, 2); scene.add(l); return l; });
const cairnLight = new THREE.PointLight(0xe8ff9a, 0, 12, 2); scene.add(cairnLight);

// ---------------------------------------------------------------- céu noturno (estrelas, Via Láctea), lua, aurora
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uTime: { value: 0 }, uWake: { value: 0 }, uMoon: { value: MOON_DIR } },
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `varying vec3 vD; uniform float uTime, uWake; uniform vec3 uMoon;
    float h31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
    vec3 starLayer(vec3 d, float scale, float density){
      vec3 p = d*scale; vec3 c = floor(p); float h = h31(c);
      if (h < 1.0-density) return vec3(0.0);
      vec3 sp = c + 0.5 + 0.4*(vec3(h31(c+1.7), h31(c+3.1), h31(c+5.3))-0.5);
      float dist = length(p - sp);
      float mag = pow(h31(c+9.1), 6.0);
      float tw = 0.75 + 0.25*sin(uTime*(2.0+h*6.0) + h*80.0);
      float core = smoothstep(0.16 + 0.18*mag, 0.0, dist);
      vec3 col = mix(vec3(0.75,0.82,1.0), vec3(1.0,0.86,0.7), h31(c+7.7));
      return col * core * (0.35 + 2.5*mag) * tw;
    }
    void main(){
      vec3 d = normalize(vD); float h = clamp(d.y, -0.2, 1.0);
      vec3 zen = mix(vec3(0.004,0.007,0.02), vec3(0.012,0.02,0.05), uWake);
      vec3 hor = mix(vec3(0.03,0.05,0.09), vec3(0.06,0.09,0.14), uWake);
      vec3 col = mix(hor, zen, pow(max(h,0.0), 0.45));
      float md = max(dot(d, uMoon), 0.0);
      col += vec3(0.10,0.13,0.20) * pow(md, 12.0) + vec3(0.05,0.06,0.09) * pow(md, 3.0); // brilho da lua no ar
      vec3 n = normalize(vec3(0.35, 0.45, 0.82));
      float band = exp(-pow(dot(d, n)/0.2, 2.0));
      float clouds = fbm(d*5.0); float lanes = smoothstep(0.45, 0.75, fbm(d*9.0+3.0));
      col += vec3(0.08,0.085,0.11) * band * clouds * (1.0 - 0.75*lanes);
      float above = smoothstep(0.0, 0.12, d.y) * (1.0 - smoothstep(0.85, 1.0, md));
      vec3 st = starLayer(d, 260.0, 0.06 + 0.10*band) + starLayer(d, 520.0, 0.05 + 0.12*band)*0.7;
      col += st * above;
      gl_FragColor = vec4(col, 1.0); }`,
}));
sky.renderOrder = -2;
forest.add(sky);

const moonGroup = new THREE.Group();
const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(6, 48, 24), new THREE.MeshBasicMaterial({ color: 0xe8ecf6, fog: false }));
const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x8898c0, transparent: true, opacity: 0.35, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
moonHalo.scale.setScalar(60);
moonGroup.add(moonHalo, moonMesh);
moonGroup.position.copy(MOON_DIR).multiplyScalar(330);
moonMesh.lookAt(0, 0, 0);
forest.add(moonGroup);

const aurora = new THREE.Mesh(new THREE.CylinderGeometry(260, 260, 110, 128, 1, true), new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `varying vec2 vUv; uniform float uTime, uAlpha;
    void main(){ float x = vUv.x*36.0;
      float w = sin(x*0.6+uTime*0.07)*0.5 + sin(x*1.37-uTime*0.05)*0.3 + sin(x*3.1+uTime*0.11)*0.12;
      float y = vUv.y + w*0.12;
      float base = smoothstep(0.05,0.2,y) * (1.0 - smoothstep(0.2,0.95,y));
      float rays = 0.55 + 0.45*pow(0.5+0.5*sin(x*9.0 + w*6.0 + uTime*0.25), 2.0);
      vec3 col = mix(vec3(0.15,1.0,0.45), vec3(0.55,0.25,0.9), smoothstep(0.35,1.0,y));
      gl_FragColor = vec4(col*base*rays*uAlpha*0.32, 1.0); }`,
}));
aurora.position.y = 95; aurora.visible = false;
forest.add(aurora);

// ---------------------------------------------------------------- carregamento dos recursos
const manager = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(manager);
const gltfLoader = new GLTFLoader(manager);
const draco = new DRACOLoader(); draco.setDecoderPath('./lib/draco/');
gltfLoader.setDRACOLoader(draco);
const tex = (name, srgb = true, rep = 1) => {
  const t = texLoader.load('./assets/textures/' + name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
};
const T = {
  grass: tex('grass.jpg', true, 40), dirt: tex('dirt_color.jpg', true, 40), dirtN: tex('dirt_normal.jpg', false, 40),
  barkPine: tex('bark_pine_color.jpg'), barkPineN: tex('bark_pine_normal.jpg', false), barkPineAO: tex('bark_pine_ao.jpg', false),
  barkOak: tex('bark_oak_color.jpg'), barkOakN: tex('bark_oak_normal.jpg', false), barkOakAO: tex('bark_oak_ao.jpg', false),
  leafPine: tex('leaves_pine.png'), leafOak: tex('leaves_oak.png'), leafAsh: tex('leaves_ash.png'),
  moon: tex('moon.jpg'),
};
moonMesh.material.map = T.moon;
const models = {};
for (const n of ['rock1', 'rock2', 'rock3', 'grass']) gltfLoader.load(`./assets/models/${n}.glb`, (g) => { models[n] = g.scene; });

// vento compartilhado (folhas e grama)
const wind = { uTime: { value: 0 } };
function addWind(mat, amp, useUvY) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wph = instanceMatrix[3].x*0.21 + instanceMatrix[3].z*0.17;
      #else
        float wph = 0.0;
      #endif
      float wk = ${useUvY ? 'uv.y' : 'clamp(position.y, 0.0, 2.0)'};
      float gust = 0.55 + 0.45*sin(uTime*0.23 + wph*0.3);
      vec3 sway = vec3(sin(uTime*1.2 + wph + position.y*0.08), 0.0, cos(uTime*0.93 + wph*1.3 + position.x*0.08));
      sway += 0.35*vec3(sin(uTime*3.1 + position.z*0.6), 0.0, sin(uTime*2.7 + position.x*0.6));
      transformed += sway * ${amp.toFixed(3)} * wk * gust;`);
  };
  mat.customProgramCacheKey = () => 'wind' + amp + useUvY;
}

// ---------------------------------------------------------------- terreno
const ground = (() => {
  const geo = new THREE.PlaneGeometry(170, 170, 170, 170); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, groundHeight(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const mat = new THREE.MeshPhongMaterial({ map: T.dirt, normalMap: T.dirtN, normalScale: new THREE.Vector2(1.2, 1.2), shininess: 3, specular: 0x111111 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrass = { value: T.grass };
    sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = (modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWP; uniform sampler2D uGrass;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 wp = vWP.xz;
      float n = sin(wp.x*0.21)*cos(wp.y*0.17) + 0.5*sin(wp.x*0.53+wp.y*0.41) + 0.25*sin(wp.x*1.3-wp.y*1.1);
      float clearing = 1.0 - smoothstep(9.0, 20.0, length(wp));
      float g = clamp(smoothstep(-0.2, 0.6, n) * 0.55 + clearing*0.6, 0.0, 1.0);
      vec3 grassC = texture2D(uGrass, vMapUv*1.3).rgb;
      vec3 dirtC = texture2D(map, vMapUv).rgb * vec3(0.85, 0.82, 0.78);
      diffuseColor.rgb *= mix(dirtC, grassC*0.8, g);`);
  };
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
  forest.add(m); return m;
})();

// ---------------------------------------------------------------- marcos de pedra, Árvore Mãe e floresta (montados depois de carregar)
const CAIRN_SPOTS = [[4.5, -3], [-8, -11], [13, 6], [-15, 8], [3, 21]];
const MOTHER = new THREE.Vector3(-3, 0, -14);
const trees = []; // {x, z, r, variant, matrix}
let treeVariants = [];
let rockGeos = [], rockMats = [];
let motherGlow = null;

function normalizedRock(scene3d) {
  let mesh = null; scene3d.updateMatrixWorld(true); scene3d.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const g = mesh.geometry.clone(); g.applyMatrix4(mesh.matrixWorld);
  g.computeBoundingBox(); const bb = g.boundingBox, s = bb.getSize(V());
  g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  g.scale(1 / s.x, 1 / s.y, 1 / s.z); // caixa unitária: escala = tamanho em metros
  g.computeBoundingSphere();
  return { geo: g, mat: mesh.material };
}

function buildTreeVariant(preset, seedN, targetH, kind, count) {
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
    t.generate();
    return t;
  };
  const hi = make(false), lo = make(true);
  const bb = new THREE.Box3().setFromObject(hi); const scale = targetH / bb.getSize(V()).y;
  const pine = kind === 'pine';
  const barkMat = new THREE.MeshPhongMaterial({ map: pine ? T.barkPine : T.barkOak, normalMap: pine ? T.barkPineN : T.barkOakN, aoMap: pine ? T.barkPineAO : T.barkOakAO, color: 0xb8b0a8, shininess: 4, specular: 0x0b0b0b });
  const leafTex = kind === 'pine' ? T.leafPine : kind === 'oak' ? T.leafOak : T.leafAsh;
  const leafMat = new THREE.MeshPhongMaterial({ map: leafTex, color: kind === 'pine' ? 0x9aa88f : 0x95a38a, side: THREE.DoubleSide, alphaTest: 0.45, shininess: 6, specular: 0x0d120d });
  addWind(leafMat, 0.07 / scale, true);
  const mk = (geo, mat) => {
    const m = new THREE.InstancedMesh(geo, mat, count); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; forest.add(m); return m;
  };
  return {
    scale, kind, h: targetH,
    hiB: mk(hi.branchesMesh.geometry, barkMat), hiL: mk(hi.leavesMesh.geometry, leafMat),
    loB: mk(lo.branchesMesh.geometry, barkMat), loL: mk(lo.leavesMesh.geometry, leafMat),
    hiTree: hi,
  };
}

function blocked(x, z, pad) {
  return Math.hypot(x, z) < 8 + pad || Math.hypot(x - MOTHER.x, z - MOTHER.z) < 7 + pad
    || CAIRN_SPOTS.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 3.5 + pad);
}

function buildWorld() {
  // rochas
  const rocks = ['rock1', 'rock2', 'rock3'].map((n) => normalizedRock(models[n]));
  rockGeos = rocks.map((r) => r.geo); rockMats = rocks.map((r) => r.mat);
  for (const r of rocks) { if (r.mat.map) r.mat.map.anisotropy = ANISO; r.mat.metalness = 0; r.mat.roughness = 1; }
  const dummy = new THREE.Object3D();
  rocks.forEach((r) => {
    const n = 28, im = new THREE.InstancedMesh(r.geo, r.mat, n); let c = 0;
    for (let i = 0; i < n * 4 && c < n; i++) {
      const a = rnd() * 6.28, d = srand(6, 60), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (CAIRN_SPOTS.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 2.5)) continue;
      const s = Math.pow(rnd(), 2.2) * 1.8 + 0.25;
      dummy.position.set(x, groundHeight(x, z) - s * 0.25, z);
      dummy.rotation.set(srand(-0.2, 0.2), rnd() * 6.28, srand(-0.2, 0.2));
      dummy.scale.set(s * srand(0.8, 1.4), s * srand(0.5, 0.9), s * srand(0.8, 1.4));
      dummy.updateMatrix(); im.setMatrixAt(c++, dummy.matrix);
    }
    im.count = c; im.castShadow = true; im.receiveShadow = true; forest.add(im);
  });

  // grama (tufos com textura) — mais densa na clareira e nos caminhos
  const grassSrc = (() => { let m = null; models.grass.traverse((o) => { if (o.isMesh && !m) m = o; }); return m; })();
  const grassMat = new THREE.MeshPhongMaterial({ map: grassSrc.material.map, side: THREE.DoubleSide, alphaTest: 0.5, color: 0x7d8a72, shininess: 2 });
  grassMat.map.anisotropy = ANISO;
  addWind(grassMat, 0.15, false);
  const GN = IS_QUEST ? 14000 : 22000;
  const grass = new THREE.InstancedMesh(grassSrc.geometry, grassMat, GN); let gc = 0;
  for (let i = 0; i < GN * 3 && gc < GN; i++) {
    const r = Math.pow(rnd(), 0.75) * 38, a = rnd() * 6.28, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const patch = Math.sin(x * 0.21) * Math.cos(z * 0.17) + 0.5 * Math.sin(x * 0.53 + z * 0.41);
    if (r > 12 && patch < -0.1 && rnd() > 0.15) continue;
    const s = srand(0.16, 0.3);
    dummy.position.set(x, groundHeight(x, z) - 0.02, z);
    dummy.rotation.set(0, rnd() * 6.28, 0); dummy.scale.set(s, s * srand(0.8, 1.6), s);
    dummy.updateMatrix(); grass.setMatrixAt(gc++, dummy.matrix);
  }
  grass.count = gc; grass.receiveShadow = true; forest.add(grass);

  // árvores: variações geradas proceduralmente, com versão leve para longe
  const specs = [
    ['Pine Large', 11, 21, 'pine', 0.24], ['Pine Large', 47, 24, 'pine', 0.16], ['Pine Medium', 5, 15, 'pine', 0.2],
    ['Pine Medium', 91, 17, 'pine', 0.14], ['Pine Small', 3, 9, 'pine', 0.1], ['Oak Medium', 17, 15, 'oak', 0.08],
    ['Ash Small', 29, 11, 'ash', 0.08],
  ];
  const TOTAL = 270;
  treeVariants = specs.map(([p, s, h, k, w]) => buildTreeVariant(p, s, h, k, Math.ceil(TOTAL * w) + 2));
  const bush = buildTreeVariant('Bush 2', 8, 1.6, 'oak', 70);
  treeVariants.push(bush);
  let placed = 0, guard = 0;
  const cum = []; specs.reduce((acc, sp) => { cum.push(acc + sp[4]); return acc + sp[4]; }, 0);
  while (placed < TOTAL && guard++ < 30000) {
    const r = 9 + Math.pow(rnd(), 0.85) * 62, a = rnd() * 6.28, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (blocked(x, z, 0.5) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.4)) continue;
    const u = rnd() * cum[cum.length - 1]; const vi = cum.findIndex((c) => u <= c);
    const tv = treeVariants[vi], s = tv.scale * srand(0.85, 1.15);
    dummy.position.set(x, groundHeight(x, z) - 0.15, z); dummy.rotation.set(srand(-0.03, 0.03), rnd() * 6.28, srand(-0.03, 0.03));
    dummy.scale.setScalar(s); dummy.updateMatrix();
    trees.push({ x, z, y: dummy.position.y, h: tv.h * s / tv.scale, r: tv.kind === 'pine' ? 0.45 : 0.55, v: vi, m: dummy.matrix.clone() });
    placed++;
  }
  guard = 0; let bushes = 0;
  while (bushes < 70 && guard++ < 5000) {
    const r = srand(8, 45), a = rnd() * 6.28, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (blocked(x, z, -1)) continue;
    dummy.position.set(x, groundHeight(x, z) - 0.05, z); dummy.rotation.set(0, rnd() * 6.28, 0);
    dummy.scale.setScalar(bush.scale * srand(0.7, 1.4)); dummy.updateMatrix();
    trees.push({ x, z, y: dummy.position.y, h: 2.5, r: 0, v: treeVariants.length - 1, m: dummy.matrix.clone() }); bushes++;
  }

  // Árvore Mãe: um carvalho antigo e enorme
  const mother = new Tree(); mother.options.copy(structuredClone(TreePreset['Oak Large'])); mother.options.seed = 777; mother.generate();
  const mbb = new THREE.Box3().setFromObject(mother); const ms = 27 / mbb.getSize(V()).y;
  const mBark = new THREE.MeshPhongMaterial({ map: T.barkOak, normalMap: T.barkOakN, aoMap: T.barkOakAO, color: 0xa89f96, shininess: 4 });
  const mLeaf = new THREE.MeshPhongMaterial({ map: T.leafOak, color: 0x8c9a80, side: THREE.DoubleSide, alphaTest: 0.45, shininess: 6 });
  addWind(mLeaf, 0.3, true);
  const mg = new THREE.Group();
  const mb = new THREE.Mesh(mother.branchesMesh.geometry, mBark), ml = new THREE.Mesh(mother.leavesMesh.geometry, mLeaf);
  for (const m of [mb, ml]) { m.castShadow = true; m.receiveShadow = true; mg.add(m); }
  mg.scale.setScalar(ms); mg.position.set(MOTHER.x, groundHeight(MOTHER.x, MOTHER.z) - 0.3, MOTHER.z);
  forest.add(mg);
  trees.push({ x: MOTHER.x, z: MOTHER.z, r: 1.6, v: -1, m: null });
  // luzes do dossel: nascem nas próprias folhas, acendem no final
  const lp = mother.leavesMesh.geometry.attributes.position, n = 1600, pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = Math.floor(rnd() * lp.count); pts.set([lp.getX(k), lp.getY(k), lp.getZ(k)], i * 3); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  motherGlow = new THREE.Points(pg, new THREE.PointsMaterial({ map: GLOW, color: 0xd8ff90, size: 0.22, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
  mg.add(motherGlow);

  // neblina rasteira
  const mt = mistTexture();
  for (let i = 0; i < 46; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: mt, color: 0x7d8cab, transparent: true, opacity: srand(0.18, 0.32), depthWrite: false }));
    const a = rnd() * 6.28, d = srand(6, 45), x = Math.cos(a) * d, z = Math.sin(a) * d;
    s.position.set(x, groundHeight(x, z) + srand(0.4, 1.6), z); s.scale.set(srand(10, 18), srand(3, 5), 1);
    s.userData.v = srand(0.05, 0.15) * (rnd() < 0.5 ? -1 : 1); s.userData.base = s.position.clone();
    mists.push(s); forest.add(s);
  }

  buildCairns();
}
const mists = [];

// a cada quadro: só as árvores dentro do campo de visão; perto = versão detalhada, longe = versão leve
const frustum = new THREE.Frustum(), projView = new THREE.Matrix4(), sphere = new THREE.Sphere();
function updateTrees() {
  if (!treeVariants.length) return;
  const all = shadowBake; // no quadro da sombra entram todas, detalhadas
  const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  camera.getWorldPosition(tmpA);
  projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projView);
  const HI = IS_QUEST ? 14 : 26, FAR = IS_QUEST ? 50 : 72;
  for (const v of treeVariants) { v.hiB.count = 0; v.loB.count = 0; }
  for (const t of trees) {
    if (t.v < 0) continue;
    const d = Math.hypot(t.x - tmpA.x, t.z - tmpA.z), v = treeVariants[t.v];
    if (!all) {
      if (d > FAR) continue;
      sphere.center.set(t.x, t.y + t.h * 0.5, t.z); sphere.radius = t.h * 0.6 + 2;
      if (!frustum.intersectsSphere(sphere)) continue;
    }
    if (all || d < HI) { v.hiB.setMatrixAt(v.hiB.count, t.m); v.hiL.setMatrixAt(v.hiB.count, t.m); v.hiB.count++; }
    else { v.loB.setMatrixAt(v.loB.count, t.m); v.loL.setMatrixAt(v.loB.count, t.m); v.loB.count++; }
  }
  for (const v of treeVariants) {
    v.hiL.count = v.hiB.count; v.loL.count = v.loB.count;
    for (const m of [v.hiB, v.hiL, v.loB, v.loL]) m.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- painéis de texto
function textPanel(w, h, px = 1024) {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * h / w);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = 10;
  const draw = (title, lines, opts = {}) => {
    const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = 'rgba(3,6,14,0.55)'; const r = c.height * 0.12;
    g.beginPath(); g.roundRect(4, 4, c.width - 8, c.height - 8, r); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = c.width / 1024, size = opts.size || 40;
    let y = title ? c.height * 0.2 : c.height * 0.5 - (lines.length - 1) * size * 0.65 * s;
    if (title) { g.fillStyle = '#f2f6e4'; g.font = `${Math.round(76 * s)}px Georgia, serif`; g.fillText(title, c.width / 2, y); y += 95 * s; }
    g.fillStyle = '#d8e0ee'; g.font = `${Math.round(size * s)}px Georgia, serif`;
    for (const l of lines) { g.fillText(l, c.width / 2, y); y += size * 1.35 * s; }
    tx.needsUpdate = true;
  };
  return { mesh, draw };
}
const intro = textPanel(1.6, 0.8);
intro.draw('LUME', ['Recolha os vaga-lumes com as mãos.', 'Leve-os aos cinco marcos de pedra.', 'Escute: cada marco canta baixinho.', 'Analógico esquerdo: andar · direito: virar', 'Só com as mãos: pinça com a esquerda para andar'], { size: 36 });
scene.add(intro.mesh);
let introTimer = 0;
const hud = textPanel(0.2, 0.06, 512); scene.add(hud.mesh); hud.mesh.visible = false;
const finale = textPanel(2.2, 0.8);
finale.draw('A floresta despertou', ['Os vaga-lumes piscam juntos agora.', 'Fique o quanto quiser.'], { size: 44 });
finale.mesh.visible = false; scene.add(finale.mesh);

// ---------------------------------------------------------------- marcos de pedra (montes de rochas empilhadas)
const NOTES = [220, 246.94, 277.18, 329.63, 369.99]; // lá maior pentatônica
const cairns = CAIRN_SPOTS.map((spot, idx) => ({
  g: new THREE.Group(), top: V(), world: V(), note: NOTES[idx], fill: 0, shown: 0, lit: false, hum: null, active: true, idx,
  glow: new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xdfff8a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })),
}));
cairns.forEach((c) => scene.add(c.g));
function buildCairns() {
  const stack = [[1.05, 0.5, 0.95], [0.8, 0.42, 0.75], [0.62, 0.36, 0.58], [0.46, 0.3, 0.44], [0.32, 0.18, 0.3]];
  for (const c of cairns) {
    let y = 0;
    stack.forEach(([sx, sy, sz], k) => {
      const ri = (k + c.idx) % 3, m = new THREE.Mesh(rockGeos[ri], rockMats[ri]);
      m.position.set(srand(-0.04, 0.04), y, srand(-0.04, 0.04));
      m.rotation.set(srand(-0.08, 0.08), rnd() * 6.28, srand(-0.08, 0.08));
      m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true;
      c.g.add(m); y += sy * 0.8;
    });
    c.topY = y + 0.08; // por cima da última pedra
    c.glow.position.y = c.topY + 0.15; c.glow.scale.setScalar(0.6);
    c.g.add(c.glow);
  }
}

// ---------------------------------------------------------------- vaga-lumes
const FF = 700;
const ff = {
  pos: new Float32Array(FF * 3), vel: new Float32Array(FF * 3), home: new Float32Array(FF * 3), orbit: new Float32Array(FF * 3),
  phase: new Float32Array(FF), bright: new Float32Array(FF), sync: new Float32Array(FF), state: new Uint8Array(FF), owner: new Int8Array(FF),
  timer: new Float32Array(FF), target: new Int8Array(FF), active: FF,
};
for (let i = 0; i < FF; i++) ff.phase[i] = Math.random();
const ffGeo = new THREE.BufferGeometry();
ffGeo.setAttribute('position', new THREE.BufferAttribute(ff.pos, 3).setUsage(THREE.DynamicDrawUsage));
ffGeo.setAttribute('aPhase', new THREE.BufferAttribute(ff.phase, 1));
ffGeo.setAttribute('aBright', new THREE.BufferAttribute(ff.bright, 1).setUsage(THREE.DynamicDrawUsage));
ffGeo.setAttribute('aSync', new THREE.BufferAttribute(ff.sync, 1).setUsage(THREE.DynamicDrawUsage));
const ffMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  uniforms: { uTime: { value: 0 }, uHalfH: { value: 500 }, uSize: { value: 0.045 }, uColor: { value: new THREE.Color(0xc4ff4a) }, uFade: { value: 0.03 }, uSync: { value: 0 } },
  vertexShader: `attribute float aPhase, aBright, aSync; uniform float uTime, uHalfH, uSize, uFade, uSync; varying float vA;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0);
      float period = 2.0 + fract(aPhase*7.31)*3.0;
      float ph = fract(uTime/period + aPhase*13.0);
      float flash = smoothstep(0.0,0.05,ph) * (1.0 - smoothstep(0.07,0.25,ph)); // lampejo de ~meio segundo, como os reais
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
const fireflies = new THREE.Points(ffGeo, ffMat);
fireflies.frustumCulled = false;
fireflies.renderOrder = 5;
scene.add(fireflies);

let nests = [];
function buildNestsVR() {
  nests = [[0, -3.5], [2.5, 3], [-4, 1]];
  CAIRN_SPOTS.forEach(([x, z], i) => {
    nests.push([x * 0.5 + rand(-2, 2), z * 0.5 + rand(-2, 2)], [x + rand(-4, 4), z + rand(-4, 4)], [x * 1.4 + rand(-3, 3), z * 1.4 + rand(-3, 3)]);
    if (i % 2) nests.push([rand(-25, 25), rand(-25, 25)]);
  });
  nests = nests.map(([x, z]) => [x, z, 3]);
}
function setHome(i, nest) {
  const [nx, nz, r] = nest;
  const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r;
  const x = nx + Math.cos(a) * d, z = nz + Math.sin(a) * d;
  const base = mode === 'ar' ? 0 : groundHeight(x, z);
  ff.home.set([x, base + rand(0.3, mode === 'ar' ? 2.0 : 2.6), z], i * 3);
}
function spawnAll() {
  for (let i = 0; i < FF; i++) {
    ff.sync[i] = 0; ff.bright[i] = 0; ff.owner[i] = -1;
    if (i >= ff.active) { ff.state[i] = 4; ff.pos.set([0, -999, 0], i * 3); continue; }
    setHome(i, nests[i % nests.length]);
    ff.pos.set([ff.home[i * 3] + rand(-.5, .5), ff.home[i * 3 + 1], ff.home[i * 3 + 2] + rand(-.5, .5)], i * 3);
    ff.vel.fill(0, i * 3, i * 3 + 3); ff.state[i] = 0;
  }
}

// ---------------------------------------------------------------- áudio espacial procedural
const listenerPos = V();
const A = {
  ctx: null,
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); this.master.connect(comp); comp.connect(ctx.destination);
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(3.2, 2.8);
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0.45;
    this.verbIn.connect(this.verb); this.verb.connect(this.master);
    this.noise = this.brown(6); this.white = this.whiteBuf(3);
    this.wind(); this.drone(); this.crickets = []; this.nextOwl = ctx.currentTime + rand(10, 20); this.nextCrack = ctx.currentTime + rand(6, 12);
    for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, r = rand(5, 30); this.addCricket(Math.cos(a) * r, 0.15, Math.sin(a) * r); }
    for (const c of cairns) c.hum = this.hum(c);
  },
  impulse(sec, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  },
  brown(sec) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; } }
    return b;
  },
  whiteBuf(sec) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; return b;
  },
  panner(x, y, z, ref = 1, roll = 1) {
    return new PannerNode(this.ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: ref, rolloffFactor: roll, maxDistance: 300, positionX: x, positionY: y, positionZ: z });
  },
  wind() { // vento grave + folhas farfalhando (agudos) com rajadas
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.14, ctx.currentTime, 3);
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    const leaves = ctx.createBufferSource(); leaves.buffer = this.white; leaves.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 3200; hp.Q.value = 0.6;
    const lg = ctx.createGain(); lg.gain.value = 0.0;
    const gust = ctx.createOscillator(); gust.frequency.value = 0.045; const gg = ctx.createGain(); gg.gain.value = 0.012;
    const gust2 = ctx.createOscillator(); gust2.frequency.value = 0.13; const gg2 = ctx.createGain(); gg2.gain.value = 0.006;
    gust.connect(gg); gg.connect(lg.gain); gust2.connect(gg2); gg2.connect(lg.gain);
    const off = new ConstantSourceNode(ctx, { offset: 0.016 }); off.connect(lg.gain);
    leaves.connect(hp); hp.connect(lg); lg.connect(this.master); lg.connect(this.verbIn);
    leaves.start(); gust.start(); gust2.start(); off.start();
  },
  drone() {
    const ctx = this.ctx;
    this.droneGain = ctx.createGain(); this.droneGain.gain.value = 0; this.droneGain.gain.setTargetAtTime(0.018, ctx.currentTime, 5);
    this.droneLP = ctx.createBiquadFilter(); this.droneLP.type = 'lowpass'; this.droneLP.frequency.value = 500;
    this.droneLP.connect(this.droneGain); this.droneGain.connect(this.master); this.droneGain.connect(this.verbIn);
    for (const f of [110, 164.81, 220, 246.94]) for (const det of [1, 1.004]) {
      const o = ctx.createOscillator(); o.type = det === 1 ? 'sine' : 'triangle'; o.frequency.value = f * det;
      const g = ctx.createGain(); g.gain.value = det === 1 ? 0.5 : 0.15; o.connect(g); g.connect(this.droneLP); o.start();
    }
  },
  progress(p) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.droneGain.gain.setTargetAtTime(0.018 + p * 0.05, t, 3);
    this.droneLP.frequency.setTargetAtTime(500 + p * 2000, t, 3);
  },
  addCricket(x, y, z) {
    const ctx = this.ctx, o = ctx.createOscillator(); o.frequency.value = rand(4100, 5200);
    const o2 = ctx.createOscillator(); o2.frequency.value = o.frequency.value * 2.02; const g2 = ctx.createGain(); g2.gain.value = 0.18;
    const g = ctx.createGain(); g.gain.value = 0; const p = this.panner(x, y, z, 1.0, 1.4);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(p); p.connect(this.master); o.start(); o2.start();
    this.crickets.push({ g, p, next: ctx.currentTime + rand(0, 3), vol: rand(0.01, 0.026), pulses: Math.floor(rand(2, 5)) });
  },
  hum(c) { // "pedra que canta": tom puro com batimento lento, como uma taça tibetana
    const ctx = this.ctx, p = this.panner(0, 0, 0, 1.6, 1.15);
    const g = ctx.createGain(); g.gain.value = 1;
    const o1 = ctx.createOscillator(); o1.frequency.value = c.note;
    const o1b = ctx.createOscillator(); o1b.frequency.value = c.note * 1.003;
    const o2 = ctx.createOscillator(); o2.frequency.value = c.note * 2.76; const g2 = ctx.createGain(); g2.gain.value = 0.12;
    const trem = ctx.createOscillator(); trem.frequency.value = 0.25 + Math.random() * 0.2; const tg = ctx.createGain(); tg.gain.value = 0.35;
    trem.connect(tg); tg.connect(g.gain);
    const out = ctx.createGain(); out.gain.value = 0;
    o1.connect(g); o1b.connect(g); o2.connect(g2); g2.connect(g); g.connect(out); out.connect(p); p.connect(this.master); p.connect(this.verbIn);
    o1.start(); o1b.start(); o2.start(); trem.start();
    return { p, g: out, o1, o1b, o2 };
  },
  ping(pos, freq, vol = 0.14, dur = 1.6) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime;
    const p = this.panner(pos.x, pos.y, pos.z, 0.8), g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [m, v] of [[1, 1], [2.76, 0.25], [5.4, 0.08]]) {
      const o = ctx.createOscillator(); o.frequency.value = freq * m; const og = ctx.createGain(); og.gain.value = v;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + 0.05);
    }
    g.connect(p); p.connect(this.master); p.connect(this.verbIn);
  },
  owl() {
    const ctx = this.ctx, t = ctx.currentTime, a = Math.random() * 6.28;
    const p = this.panner(Math.cos(a) * 28 + listenerPos.x, 10, Math.sin(a) * 28 + listenerPos.z, 6, 1);
    p.connect(this.master); p.connect(this.verbIn);
    for (const [dt, len] of [[0, 0.3], [0.5, 0.18], [0.75, 0.55]]) {
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(410, t + dt); o.frequency.linearRampToValueAtTime(360, t + dt + len);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(0.06, t + dt + 0.06); g.gain.linearRampToValueAtTime(0, t + dt + len);
      o.connect(lp); lp.connect(g); g.connect(p); o.start(t + dt); o.stop(t + dt + len + 0.05);
    }
  },
  crack() { // galho estalando em algum lugar da mata
    const ctx = this.ctx, t = ctx.currentTime, a = Math.random() * 6.28, r = rand(8, 20);
    const p = this.panner(Math.cos(a) * r + listenerPos.x, 0.3, Math.sin(a) * r + listenerPos.z, 2, 1);
    p.connect(this.master); p.connect(this.verbIn);
    const n = Math.floor(rand(1, 4));
    for (let k = 0; k < n; k++) {
      const s = ctx.createBufferSource(); s.buffer = this.white;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rand(900, 2500); bp.Q.value = 1.5;
      const g = ctx.createGain(); const t0 = t + k * rand(0.05, 0.2);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.25, t0 + 0.002); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
      s.connect(bp); bp.connect(g); g.connect(p); s.start(t0, Math.random() * 2, 0.08);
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
    const syncing = finaleT >= 0;
    for (const c of this.crickets) if (t > c.next) {
      for (let k = 0; k < c.pulses; k++) {
        const t0 = c.next + k * 0.065; c.g.gain.setValueAtTime(0, t0); c.g.gain.linearRampToValueAtTime(c.vol, t0 + 0.01); c.g.gain.linearRampToValueAtTime(0, t0 + 0.045);
      }
      c.next = t + (Math.random() < 0.12 ? rand(3, 8) : rand(0.45, 1.4)) * (syncing ? 0.8 : 1);
    }
    if (mode !== 'ar') {
      if (t > this.nextOwl) { this.owl(); this.nextOwl = t + rand(25, 60); }
      if (t > this.nextCrack) { this.crack(); this.nextCrack = t + rand(12, 35); }
    }
    for (const c of cairns) if (c.hum) { c.hum.p.positionX.value = c.world.x; c.hum.p.positionY.value = c.world.y; c.hum.p.positionZ.value = c.world.z; }
  },
};

// ---------------------------------------------------------------- entrada: controles e mãos reais
const ctrlFactory = new XRControllerModelFactory(new GLTFLoader()); ctrlFactory.setPath('./assets/profiles');
const handFactory = new XRHandModelFactory(new GLTFLoader()); handFactory.setPath('./assets/profiles/generic-hand/');
const hands = [0, 1].map((i) => {
  const grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
  grip.add(ctrlFactory.createControllerModel(grip));
  hand.add(handFactory.createHandModel(hand, 'mesh'));
  rig.add(grip, hand);
  const h = { i, grip, hand, light: handLights[i], source: null, isHand: false, handed: '', active: false, pos: V(), carried: 0, pinch: false, cool: 0 };
  const onConn = (e) => { h.source = e.data; h.isHand = !!e.data.hand; h.handed = e.data.handedness; };
  const onDisc = () => { h.source = null; h.active = false; };
  grip.addEventListener('connected', onConn); grip.addEventListener('disconnected', onDisc);
  hand.addEventListener('connected', onConn); hand.addEventListener('disconnected', onDisc);
  return h;
});
const desktopHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xd4ff6e, transparent: true, opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending }));
desktopHalo.scale.setScalar(0.12); scene.add(desktopHalo); desktopHalo.visible = false;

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
let mode = 'menu', litCount = 0, finaleT = -1, time = 0, need = 12, ready = false;

function setupMode(m) {
  mode = m;
  const ar = m === 'ar';
  forest.visible = !ar;
  scene.background = ar ? null : FOG.clone();
  scene.fog = ar ? null : new THREE.FogExp2(FOG.getHex(), 0.032);
  moonLight.castShadow = !ar;
  hemi.intensity = ar ? 1.6 : 1.5; moonLight.intensity = ar ? 0.8 : 2.4;
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
  if (m === 'desktop') { camera.position.set(0, 1.6, 0); yaw = 0; pitch = 0; }
  ffMat.uniforms.uFade.value = ar ? 0.15 : 0.03;
  need = ar ? 8 : 12;
  litCount = 0; finaleT = -1; aurora.visible = false; finale.mesh.visible = false;
  if (motherGlow) motherGlow.material.opacity = 0;
  cairns.forEach((c, i) => {
    c.fill = 0; c.shown = 0; c.lit = false;
    c.active = !ar || i < 3;
    c.g.visible = c.active;
    if (ar) {
      const a = -Math.PI / 2 + (i - 1) * 0.95; // à sua frente, em arco
      c.g.position.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7); c.g.scale.setScalar(0.75);
    } else {
      const [x, z] = CAIRN_SPOTS[i]; c.g.position.set(x, groundHeight(x, z) - 0.08, z); c.g.scale.setScalar(1);
    }
    c.g.updateMatrixWorld(true); c.world.set(0, c.topY || 1.5, 0).applyMatrix4(c.g.matrixWorld);
    if (c.hum && A.ctx) {
      const t = A.ctx.currentTime;
      c.hum.o1.frequency.setTargetAtTime(c.note, t, 0.1); c.hum.o1b.frequency.setTargetAtTime(c.note * 1.003, t, 0.1);
      c.hum.g.gain.setTargetAtTime(c.active && m !== 'menu' ? 0.045 : 0, t, 0.3);
    }
  });
  if (ar) nests = [[0, -1.2, 1.2], [1.3, 0.2, 1], [-1.3, 0.2, 1], [0, 1.4, 1]];
  else buildNestsVR();
  ff.active = ar ? 180 : FF;
  ffGeo.setDrawRange(0, ff.active);
  spawnAll();
  intro.mesh.visible = m !== 'menu'; introTimer = 0;
  intro.mesh.position.set(0, 1.55, ar ? -1.4 : -2.4); intro.mesh.rotation.set(0, 0, 0); intro.mesh.scale.setScalar(ar ? 0.7 : 1);
  sky.material.uniforms.uWake.value = 0;
  A.progress(0);
}

const menu = document.getElementById('menu'), note = document.getElementById('note'), hudEl = document.getElementById('hud');
const btnVR = document.getElementById('btnVR'), btnAR = document.getElementById('btnAR'), btnDesk = document.getElementById('btnDesk');
let xrSupport = { vr: false, ar: false };
async function checkXR() {
  if (!navigator.xr) return;
  const [vr, ar] = await Promise.all([navigator.xr.isSessionSupported('immersive-vr').catch(() => false), navigator.xr.isSessionSupported('immersive-ar').catch(() => false)]);
  xrSupport = { vr, ar };
  refreshMenu();
}
function refreshMenu() {
  btnVR.disabled = !ready || !xrSupport.vr; btnAR.disabled = !ready || !xrSupport.ar; btnDesk.disabled = !ready;
  if (!ready) return;
  note.textContent = !navigator.xr ? 'WebXR não encontrado: abra esta página no navegador do Meta Quest (precisa ser https).'
    : xrSupport.vr ? 'Use fones ou o áudio do Quest: o som espacial é metade da experiência.' : 'Este navegador não tem VR. Abra no navegador do Meta Quest.';
}
manager.onProgress = (_u, done, total) => { if (!ready) note.textContent = `Carregando a floresta… ${Math.round(done / total * 100)}%`; };
manager.onLoad = () => {
  if (ready) return;
  note.textContent = 'Plantando as árvores…';
  setTimeout(() => {
    buildWorld(); ready = true; setupMode('menu'); bakeShadow();
    renderer.compile(scene, camera);
    refreshMenu();
  }, 30);
};
checkXR();
refreshMenu();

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
addEventListener('keydown', (e) => { if (e.code === 'Escape' && mode === 'desktop') { menu.style.display = 'flex'; hudEl.style.display = 'none'; setupMode('menu'); } });

// ---------------------------------------------------------------- movimento
const headPos = V(), headDir = V();
function snapTurn(angle) {
  camera.getWorldPosition(headPos);
  rig.position.sub(headPos).applyAxisAngle(UP, angle).add(headPos);
  rig.rotation.y += angle;
}
function moveRig(dx, dz) {
  camera.getWorldPosition(headPos);
  let hx = headPos.x + dx, hz = headPos.z + dz;
  if (Math.hypot(hx, hz) > 68) return;
  for (const t of trees) { // não atravessar troncos nem pedras dos marcos
    if (!t.r) continue;
    const ox = hx - t.x, oz = hz - t.z, d = Math.hypot(ox, oz), min = t.r + 0.25;
    if (d < min && d > 1e-4) { hx = t.x + ox / d * min; hz = t.z + oz / d * min; }
  }
  for (const c of cairns) {
    if (!c.active) continue;
    const ox = hx - c.g.position.x, oz = hz - c.g.position.z, d = Math.hypot(ox, oz), min = 0.75;
    if (d < min && d > 1e-4) { hx = c.g.position.x + ox / d * min; hz = c.g.position.z + oz / d * min; }
  }
  rig.position.x += hx - headPos.x; rig.position.z += hz - headPos.z;
  rig.position.y = groundHeight(hx, hz);
}

function updateInput(dt) {
  camera.getWorldPosition(headPos);
  camera.getWorldDirection(headDir); headDir.y = 0; headDir.normalize();
  if (mode === 'desktop') {
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    const sp = 2.0 * dt, right = tmpC.set(-headDir.z, 0, headDir.x);
    let mx = 0, mz = 0;
    if (keys.KeyW || keys.ArrowUp) { mx += headDir.x; mz += headDir.z; }
    if (keys.KeyS || keys.ArrowDown) { mx -= headDir.x; mz -= headDir.z; }
    if (keys.KeyD || keys.ArrowRight) { mx += right.x; mz += right.z; }
    if (keys.KeyA || keys.ArrowLeft) { mx -= right.x; mz -= right.z; }
    if (mx || mz) moveRig(mx * sp, mz * sp);
    const h = hands[0]; h.active = true;
    tmpA.set(0.12, -0.28, -0.6).applyQuaternion(camera.getWorldQuaternion(tmpQ));
    camera.getWorldPosition(h.pos).add(tmpA);
    desktopHalo.position.copy(h.pos); desktopHalo.visible = true;
    hands[1].active = false;
    return;
  }
  desktopHalo.visible = false;
  if (mode !== 'vr' && mode !== 'ar') { for (const h of hands) h.active = false; return; }
  for (const h of hands) {
    h.active = false;
    if (!h.source) continue;
    if (h.isHand) {
      const j = h.hand.joints;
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
          const right = tmpC.set(-headDir.z, 0, headDir.x), sp = 1.7 * dt;
          moveRig((headDir.x * -sy + right.x * sx) * sp, (headDir.z * -sy + right.z * sx) * sp);
        }
        if (h.handed === 'right') {
          h.cool -= dt;
          if (Math.abs(sx) > 0.7 && h.cool <= 0) { snapTurn(-Math.sign(sx) * Math.PI / 6); h.cool = 0.35; }
          if (Math.abs(sx) < 0.3) h.cool = 0;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- vaga-lumes: comportamento
const pending = new Int16Array(5);
function updateFireflies(dt) {
  const catchR = mode === 'desktop' ? 0.55 : 0.2, deliverR = mode === 'desktop' ? 1.4 : 0.8, maxCarry = 30;
  for (const h of hands) h.carried = 0;
  pending.fill(0);
  for (let i = 0; i < ff.active; i++) {
    if (ff.state[i] === 1) hands[ff.owner[i]].carried++;
    if (ff.state[i] === 2) pending[ff.target[i]]++;
  }
  for (let i = 0; i < ff.active; i++) {
    const k = i * 3, st = ff.state[i];
    let px = ff.pos[k], py = ff.pos[k + 1], pz = ff.pos[k + 2];
    if (st === 0) { // voando livre, em voo irregular e lento
      const ph = ff.phase[i] * 50, t = time * 0.45;
      let ax = Math.sin(t * 1.3 + ph) * 0.7 + (ff.home[k] - px) * 0.1;
      let ay = Math.cos(t * 1.7 + ph * 1.3) * 0.35 + (ff.home[k + 1] - py) * 0.25;
      let az = Math.sin(t * 1.1 + ph * 0.7) * 0.7 + (ff.home[k + 2] - pz) * 0.1;
      for (const h of hands) {
        if (!h.active) continue;
        const dx = h.pos.x - px, dy = h.pos.y - py, dz = h.pos.z - pz, d = Math.hypot(dx, dy, dz);
        if (d < catchR && h.carried < maxCarry) {
          ff.state[i] = 1; ff.owner[i] = h.i; h.carried++;
          A.ping(h.pos, 880 * Math.pow(2, [0, 2, 4, 7, 9][Math.floor(Math.random() * 5)] / 12), 0.05, 1.1);
          haptic(h, 0.2, 20);
          if (introTimer < 22) introTimer = 22;
          break;
        }
        if (d < 1.3) { const pull = (1.3 - d) * 1.4; ax += dx / d * pull; ay += dy / d * pull; az += dz / d * pull; }
      }
      const damp = Math.pow(0.4, dt);
      let vx = ff.vel[k] * damp + ax * dt, vy = ff.vel[k + 1] * damp + ay * dt, vz = ff.vel[k + 2] * damp + az * dt;
      const sp = Math.hypot(vx, vy, vz); if (sp > 0.7) { vx *= 0.7 / sp; vy *= 0.7 / sp; vz *= 0.7 / sp; }
      ff.vel[k] = vx; ff.vel[k + 1] = vy; ff.vel[k + 2] = vz;
      px += vx * dt; py += vy * dt; pz += vz * dt;
      if (mode !== 'ar') py = Math.max(py, groundHeight(px, pz) + 0.12);
      ff.bright[i] = Math.max(0, ff.bright[i] - dt);
    } else if (st === 1) { // na mão
      const h = hands[ff.owner[i]];
      if (!h.active) { ff.state[i] = 0; continue; }
      const ph = ff.phase[i] * 6.28, sp = 1.2 + ff.phase[i] * 1.8, r = 0.05 + ff.phase[i] * 0.08;
      const tx = h.pos.x + Math.cos(time * sp + ph) * r, ty = h.pos.y + Math.sin(time * sp * 1.3 + ph * 2) * r * 0.7 + 0.04, tz = h.pos.z + Math.sin(time * sp + ph) * r;
      const f = 1 - Math.exp(-6 * dt);
      px += (tx - px) * f; py += (ty - py) * f; pz += (tz - pz) * f;
      ff.bright[i] = Math.min(1, ff.bright[i] + dt * 3);
      for (let s = 0; s < cairns.length; s++) {
        const c = cairns[s];
        if (!c.active || c.lit || c.fill + pending[s] >= need) continue;
        if (h.pos.distanceTo(c.world) < deliverR) {
          pending[s]++; ff.state[i] = 2; ff.target[i] = s; ff.timer[i] = rand(0, 0.7);
          const a = Math.random() * 6.28; ff.orbit.set([a, rand(0.15, 0.45), rand(-0.05, 0.35)], k);
          break;
        }
      }
    } else if (st === 2 || st === 5) { // indo para o marco / pairando sobre ele
      ff.timer[i] -= dt;
      if (ff.timer[i] < 0) {
        const c = cairns[ff.target[i]];
        const a = ff.orbit[k] + time * (0.3 + ff.phase[i] * 0.4) * (i % 2 ? 1 : -1), r = ff.orbit[k + 1] * c.g.scale.x;
        const tx = c.world.x + Math.cos(a) * r, ty = c.world.y + ff.orbit[k + 2] * c.g.scale.x + Math.sin(time * 0.9 + i) * 0.05, tz = c.world.z + Math.sin(a) * r;
        const f = 1 - Math.exp(-(st === 2 ? 3 : 2) * dt);
        px += (tx - px) * f; py += (ty - py) * f; pz += (tz - pz) * f;
        if (st === 2 && Math.hypot(tx - px, ty - py, tz - pz) < 0.08) { ff.state[i] = 5; feedCairn(ff.target[i]); }
        ff.bright[i] = Math.max(st === 5 ? 0.6 : 0, ff.bright[i] - dt * 0.5);
        if (st === 5 && c.lit) ff.sync[i] = Math.min(1, ff.sync[i] + dt * 0.5);
      }
    }
    if (finaleT >= 0 && ff.state[i] !== 4) ff.sync[i] = Math.min(1, ff.sync[i] + dt * (0.08 + ff.phase[i] * 0.1)); // a floresta toda entra em sincronia
    ff.pos[k] = px; ff.pos[k + 1] = py; ff.pos[k + 2] = pz;
  }
  ffGeo.attributes.position.needsUpdate = true;
  ffGeo.attributes.aBright.needsUpdate = true;
  ffGeo.attributes.aSync.needsUpdate = true;
}

function feedCairn(s) {
  const c = cairns[s];
  if (c.lit) return;
  c.fill++;
  A.ping(c.world, c.note * 2 * Math.pow(2, [0, 2, 4, 7, 9, 12][c.fill % 6] / 12), 0.07, 2);
  for (const h of hands) if (h.active && h.pos.distanceTo(c.world) < 1.5) haptic(h, 0.12, 15);
  if (c.fill >= need) lightCairn(s);
}

function lightCairn(s) {
  const c = cairns[s];
  c.lit = true; litCount++;
  const ctx = A.ctx;
  if (ctx) {
    for (const [m, d] of [[1, 0], [1.25, 0.14], [1.5, 0.28], [2, 0.42], [3, 0.6]]) setTimeout(() => A.ping(c.world, c.note * 2 * m, 0.09, 4.5), d * 1000);
    c.hum.o1.frequency.setTargetAtTime(c.note * 2, ctx.currentTime, 0.8); c.hum.o1b.frequency.setTargetAtTime(c.note * 2.004, ctx.currentTime, 0.8);
    c.hum.g.gain.setTargetAtTime(0.025, ctx.currentTime, 1);
  }
  for (const h of hands) if (h.active) haptic(h, 0.5, 120);
  const total = cairns.filter((x) => x.active).length;
  A.progress(litCount / total);
  if (litCount >= total) startFinale();
}

function startFinale() {
  finaleT = 0;
  aurora.visible = mode !== 'ar';
  camera.getWorldPosition(headPos); camera.getWorldDirection(headDir); headDir.y = 0; headDir.normalize();
  finale.mesh.position.copy(headPos).addScaledVector(headDir, mode === 'ar' ? 1.6 : 3).add(tmpA.set(0, 0.5, 0));
  finale.mesh.lookAt(headPos.x, finale.mesh.position.y, headPos.z);
  finale.mesh.scale.setScalar(mode === 'ar' ? 0.6 : 1);
  finale.mesh.visible = true; finale.mesh.material.opacity = 0;
  [220, 277.18, 329.63, 440, 554.37, 659.25].forEach((f, i) => setTimeout(() => A.ping(headPos.clone().add(tmpB.set(Math.cos(i) * 3, 2, Math.sin(i) * 3)), f, 0.08, 6), i * 280));
}

// ---------------------------------------------------------------- visual por quadro
function syncFlash(t) { const ph = (t / 2.6) % 1; return smooth(0, 0.05, ph) * (1 - smooth(0.07, 0.3, ph)); }

function updateVisuals(dt) {
  wind.uTime.value = time;
  ffMat.uniforms.uTime.value = time;
  const sf = syncFlash(time);
  ffMat.uniforms.uSync.value = sf;
  sky.material.uniforms.uTime.value = time;
  const xrCam = renderer.xr.isPresenting ? renderer.xr.getCamera() : null;
  ffMat.uniforms.uHalfH.value = xrCam && xrCam.cameras.length ? xrCam.cameras[0].viewport.w / 2 : renderer.domElement.height / 2;
  const wake = litCount / Math.max(1, cairns.filter((c) => c.active).length);
  if (scene.fog) {
    scene.fog.density += ((0.032 - wake * 0.012) - scene.fog.density) * dt * 0.5;
    sky.material.uniforms.uWake.value += (wake - sky.material.uniforms.uWake.value) * dt * 0.5;
  }
  for (const m of mists) { m.position.x = m.userData.base.x + Math.sin(time * m.userData.v) * 3; }

  // luz dos vaga-lumes nas mãos (ilumina mãos, controles, grama e troncos)
  for (const h of hands) {
    const k = Math.min(h.carried, 30) / 30;
    h.light.intensity = h.active ? (k > 0 ? 0.15 + k * 1.6 : 0) * (0.85 + 0.15 * Math.sin(time * 9 + h.i * 2)) : 0;
    h.light.position.copy(h.pos).y += 0.05;
  }
  // marco mais próximo com luz
  camera.getWorldPosition(headPos);
  let best = null, bd = 1e9;
  for (const c of cairns) {
    if (!c.active) continue;
    c.shown += (c.fill - c.shown) * Math.min(1, dt * 3);
    const k = c.lit ? 1 : c.shown / need;
    c.glow.material.opacity = c.lit ? 0.25 + 0.5 * sf : k * 0.18;
    c.glow.scale.setScalar(0.5 + k * 0.9);
    const d = headPos.distanceTo(c.world);
    if (k > 0 && d < bd) { bd = d; best = c; }
  }
  if (best) {
    const k = best.lit ? 1 : best.shown / need;
    cairnLight.position.copy(best.world).y += 0.25;
    cairnLight.intensity = best.lit ? 1.2 + 3.5 * sf : k * 0.9;
  } else cairnLight.intensity = 0;

  if (intro.mesh.visible) {
    introTimer += dt;
    intro.mesh.material.opacity = smooth(0, 1.5, introTimer) * (1 - smooth(26, 30, introTimer));
    if (introTimer > 30) intro.mesh.visible = false;
  }
  const left = hands.find((h) => h.active && h.handed === 'left') || hands.find((h) => h.active);
  const total = cairns.filter((c) => c.active).length;
  const hudText = `Marcos ${litCount}/${total}  ·  na mão ${hands.reduce((a, h) => a + h.carried, 0)}`;
  if (hudText !== hud.last) { hud.draw(null, [hudText], { size: 34 }); hud.last = hudText; hudEl.textContent = hudText + '  —  arraste para olhar · WASD para andar · Esc: menu'; }
  if (left && mode !== 'desktop' && mode !== 'menu') {
    hud.mesh.visible = true;
    hud.mesh.position.copy(left.pos).add(tmpA.set(0, 0.14, 0));
    hud.mesh.lookAt(headPos);
  } else hud.mesh.visible = false;

  if (finaleT >= 0) {
    finaleT += dt;
    aurora.material.uniforms.uTime.value = time;
    aurora.material.uniforms.uAlpha.value = smooth(0, 14, finaleT);
    if (motherGlow) motherGlow.material.opacity = smooth(2, 10, finaleT) * (0.35 + 0.65 * sf);
    finale.mesh.material.opacity = smooth(3, 6, finaleT) * (1 - smooth(20, 24, finaleT));
    if (finaleT > 24) finale.mesh.visible = false;
  }
}

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05); last = now;
  time += dt;
  if (mode === 'menu') { camera.position.set(0, 1.7, 0); camera.rotation.set(0.06, Math.sin(time * 0.04) * 0.7, 0, 'YXZ'); }
  updateInput(dt);
  if (ready) {
    if (mode !== 'menu') updateFireflies(dt);
    updateTrees();
  }
  updateVisuals(dt);
  A.update(camera);
  renderer.render(scene, camera);
  shadowBake = false;
});

window.lume = { treeVariants: () => treeVariants, cairns, feedCairn, hands, ff, get mode() { return mode; }, get ready() { return ready; }, renderer, camera, rig }; // ajuda para testes no navegador
