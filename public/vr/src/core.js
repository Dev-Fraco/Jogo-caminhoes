// Núcleo: renderizador, cena, câmera, estado global e utilidades.
import * as THREE from 'three';

export { THREE };
let seed = 20261220;
export const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; // mundo sempre igual
export const rand = (a, b) => a + Math.random() * (b - a);
export const srand = (a, b) => a + rnd() * (b - a);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const V = () => new THREE.Vector3();
export const UP = new THREE.Vector3(0, 1, 0);
export const hash2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };

export const IS_QUEST = /OculusBrowser|Quest/i.test(navigator.userAgent) || location.search.includes('quest');

// configurações (salvas no aparelho)
const DEFAULTS = { move: 'smooth', turn: 'snap', vignette: true, seated: false, quality: IS_QUEST ? 'media' : 'alta', volume: 1 };
export const settings = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem('lume.settings') || '{}'));
export const saveSettings = () => localStorage.setItem('lume.settings', JSON.stringify(settings));
export const QUALITY = {
  baixa: { hi: 10, far: 42, grass: 5000, fog: 1.25 },
  media: { hi: 14, far: 52, grass: 9000, fog: 1.0 },
  alta: { hi: 24, far: 75, grass: 18000, fog: 0.9 },
};
/** Escala automática de desempenho (1 = qualidade escolhida; cai sozinha se o óculos perder quadros). */
export const perf = { scale: 1, acc: 0, n: 0, good: 0 };
export const Q = () => {
  const b = QUALITY[settings.quality] || QUALITY.media, s = perf.scale;
  return { hi: b.hi * s, far: b.far * (0.7 + 0.3 * s), grass: Math.round(b.grass * s), fog: b.fog };
};

// estado do jogo
export const G = { mode: 'menu', time: 0, dt: 0, ready: false, underwater: false, swimming: false, region: 'floresta' };

export const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.9;
renderer.shadowMap.enabled = false; // mundo grande: sombra das copas é pintada no chão (mapa de copas), sem custo por quadro
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
document.body.prepend(renderer.domElement);
export const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

export const scene = new THREE.Scene();
export const FOG_COLOR = new THREE.Color(0x18243a);
scene.background = FOG_COLOR.clone();
scene.fog = new THREE.FogExp2(FOG_COLOR.getHex(), 0.022);

export const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.03, 900);
export const rig = new THREE.Group(); // o "corpo" do jogador: mover o rig move você
rig.add(camera);
scene.add(rig);
camera.position.set(0, 1.6, 0);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

export const world = new THREE.Group(); // tudo o que some na realidade mista
scene.add(world);

export const headPos = V(), headDir = V();
export function readHead() {
  camera.getWorldPosition(headPos);
  camera.getWorldDirection(headDir); headDir.y = 0;
  if (headDir.lengthSq() < 1e-6) headDir.set(0, 0, -1);
  headDir.normalize();
}

export function glowTexture(stops = [[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const GLOW = glowTexture();

// carregamento compartilhado
export const manager = new THREE.LoadingManager();
export const texLoader = new THREE.TextureLoader(manager);
export function tex(name, srgb = true, rep = 1) {
  const t = texLoader.load('./assets/textures/' + name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}

// vento compartilhado por folhas e grama (o clima muda a força)
export const wind = { uTime: { value: 0 }, uWind: { value: 0.4 } };
export function addWind(mat, amp, useUvY) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.uTime; sh.uniforms.uWind = wind.uWind;
    sh.vertexShader = 'uniform float uTime, uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wph = instanceMatrix[3].x*0.21 + instanceMatrix[3].z*0.17;
      #else
        float wph = 0.0;
      #endif
      float wk = ${useUvY ? 'uv.y' : 'clamp(position.y, 0.0, 2.0)'};
      float gust = 0.35 + 0.65*sin(uTime*0.23 + wph*0.3)*0.5 + 0.5*uWind;
      float spd = 1.0 + uWind*1.6;
      vec3 sway = vec3(sin(uTime*1.2*spd + wph + position.y*0.08), 0.0, cos(uTime*0.93*spd + wph*1.3 + position.x*0.08));
      sway += 0.35*vec3(sin(uTime*3.1*spd + position.z*0.6), 0.0, sin(uTime*2.7*spd + position.x*0.6));
      transformed += sway * ${amp.toFixed(4)} * wk * gust * (0.5 + uWind*1.5);`);
  };
  mat.customProgramCacheKey = () => 'wind' + amp + useUvY;
}
