// Clima dinâmico: limpo → nublado → chuva → tempestade (raios e trovões), com vento que balança a mata.
import { THREE, world, wind, rand, lerp, smooth, headPos, G } from './core.js';
import { skyUniforms, setMoonVisibility, sky, moonGroup, aurora, MOON_DIR } from './sky.js';
import { waterUniforms } from './water.js';
import { A } from './audio.js';

const STATES = {
  limpo: { cloud: 0.12, rain: 0, wind: 0.25, fog: 1.0, storm: 0 },
  nublado: { cloud: 0.6, rain: 0, wind: 0.5, fog: 1.15, storm: 0 },
  garoa: { cloud: 0.8, rain: 0.3, wind: 0.45, fog: 1.35, storm: 0 },
  chuva: { cloud: 0.95, rain: 0.75, wind: 0.7, fog: 1.5, storm: 0.15 },
  tempestade: { cloud: 1.0, rain: 1.0, wind: 1.0, fog: 1.65, storm: 1 },
};
const NEXT = { limpo: ['limpo', 'nublado'], nublado: ['limpo', 'garoa', 'chuva'], garoa: ['nublado', 'chuva'], chuva: ['garoa', 'tempestade', 'nublado'], tempestade: ['chuva'] };
export const W = { name: 'limpo', cur: { ...STATES.limpo }, timer: 120, flash: 0, nextBolt: 10, windAngle: 0.6, wet: 0, locked: false };

// chuva: milhares de riscos que caem em volta de você (calculados na placa de vídeo)
const DROPS = 5000, BOX = 26;
const rainGeo = new THREE.BufferGeometry();
{
  const p = new Float32Array(DROPS * 6), seed = new Float32Array(DROPS * 2);
  for (let i = 0; i < DROPS; i++) {
    const x = Math.random() * BOX, y = Math.random() * 20, z = Math.random() * BOX, r = Math.random();
    p.set([x, y, z, x, y, z], i * 6); seed.set([r, r], i * 2);
  }
  const end = new Float32Array(DROPS * 2); for (let i = 0; i < DROPS; i++) end.set([0, 1], i * 2);
  rainGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  rainGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  rainGeo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
}
const rainMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: true,
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uRain: { value: 0 }, uWind: { value: new THREE.Vector2() }, uFlash: { value: 0 } }]),
  vertexShader: `attribute float aSeed, aEnd; uniform float uTime, uRain; uniform vec3 uCenter; uniform vec2 uWind; varying float vA;
    #include <fog_pars_vertex>
    void main(){
      float B = ${BOX.toFixed(1)};
      vec3 p = position;
      float fall = 9.0 + aSeed*3.0;
      p.y = mod(p.y - uTime*fall, 20.0);
      p.xz = mod(p.xz + uWind*uTime*0.8 - uCenter.xz + B*0.5, B) + uCenter.xz - B*0.5;
      p.y += uCenter.y - 6.0;
      vec3 dir = normalize(vec3(uWind.x*0.08, -1.0, uWind.y*0.08));
      p += dir * aEnd * (0.35 + aSeed*0.3);
      vA = step(aSeed, uRain) * (0.25 + 0.35*aEnd);
      vec4 mvPosition = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `varying float vA; uniform float uFlash;
    #include <fog_pars_fragment>
    void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(vec3(0.55,0.6,0.7)*(0.6+uFlash*2.0), vA*0.55);
      #include <fog_fragment>
    }`,
});
const rain = new THREE.LineSegments(rainGeo, rainMat);
rain.frustumCulled = false; rain.renderOrder = 4;
world.add(rain);

let lights = null, terrainU = null;
export function initWeather(hemi, moonLight, terrainUniforms) { lights = { hemi, moonLight, h0: hemi.intensity, m0: moonLight.intensity }; terrainU = terrainUniforms; }

export function setWeather(name) { W.name = name; W.timer = rand(90, 240); }

export function updateWeather(dt, t) {
  // muda de clima sozinho de tempos em tempos
  if (!W.locked && (W.timer -= dt) < 0) { const opts = NEXT[W.name]; setWeather(opts[Math.floor(Math.random() * opts.length)]); }
  const target = STATES[W.name], k = 1 - Math.exp(-dt / 12);
  for (const key in target) W.cur[key] = lerp(W.cur[key], target[key], k);
  const c = W.cur;
  W.windAngle += (Math.sin(t * 0.01) * 0.002);
  wind.uWind.value = c.wind;
  skyUniforms.uCloud.value = c.cloud;
  skyUniforms.uWindT.value += dt * (0.004 + c.wind * 0.02);
  setMoonVisibility(1 - smooth(0.5, 0.95, c.cloud));
  waterUniforms.uRain.value = c.rain; waterUniforms.uWind.value = c.wind;
  W.wet = Math.min(1, Math.max(0, W.wet + (c.rain > 0.2 ? dt / 40 : -dt / 200)));
  if (terrainU) terrainU.uWet.value = W.wet;
  // raios
  W.flash = Math.max(0, W.flash - dt * 4);
  if (c.storm > 0.3 && (W.nextBolt -= dt) < 0) {
    W.nextBolt = rand(6, 22) / c.storm;
    const a = Math.random() * 6.28, d = rand(250, 3000);
    W.flash = d < 900 ? 1 : 0.55;
    W.boltPos = new THREE.Vector3(headPos.x + Math.cos(a) * d, 300, headPos.z + Math.sin(a) * d);
    A.thunder(W.boltPos, d);
    W.flicker = [0.08, 0.17, 0.3].map((x) => t + x * Math.random() * 2);
  }
  if (W.flicker && W.flicker.length && t > W.flicker[0]) { W.flash = Math.max(W.flash, 0.6); W.flicker.shift(); }
  skyUniforms.uFlash.value = W.flash; rainMat.uniforms.uFlash.value = W.flash;
  if (lights && G.mode !== 'ar') {
    lights.moonLight.intensity = lights.m0 * (1 - c.cloud * 0.6) + W.flash * 4;
    lights.hemi.intensity = lights.h0 * (1 - c.cloud * 0.25) + W.flash * 2.5;
  }
  // chuva acompanha você
  rain.visible = c.rain > 0.02 && G.mode !== 'ar' && !G.underwater;
  rainMat.uniforms.uTime.value = t; rainMat.uniforms.uRain.value = c.rain;
  rainMat.uniforms.uCenter.value.copy(headPos);
  rainMat.uniforms.uWind.value.set(Math.cos(W.windAngle), Math.sin(W.windAngle)).multiplyScalar(c.wind * 6);
  // céu, lua e aurora seguem você (estão "no infinito")
  sky.position.set(headPos.x, 0, headPos.z);
  moonGroup.position.copy(MOON_DIR).multiplyScalar(650).add(sky.position);
  aurora.position.x = headPos.x; aurora.position.z = headPos.z;
  // sons do clima
  if (A.ctx && !G.underwater) {
    A.setBed('chuva', c.rain * 0.9);
    A.setBed('vento', 0.05 + c.wind * 0.35);
  }
}
