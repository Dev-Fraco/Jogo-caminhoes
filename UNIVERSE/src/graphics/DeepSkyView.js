/**
 * Fundo do céu: Via Láctea (NASA/GSFC, a partir do Gaia), fotos do Hubble e do Webb no lugar delas, a foto que enche o céu de um destino,
 * a galáxia em 3D vista de fora e o feixe do pulsar. Tudo no infinito: sem paralaxe entre os olhos.
 */
import * as THREE from 'three';
import { DEG, KPC, PC } from '../core/constants.js';
import { ICRF_TO_GALACTIC, GALACTIC_CENTER_FROM_SUN } from '../core/astroFrames.js';
import { cross, mulMtV, normalize, seededRandom } from '../core/vec3.js';
import { DEEP_BY_KEY, DEEP_SKY, magnification } from '../data/deepsky.js';
import { NOISE_GLSL } from './shaders/common.glsl.js';

const R = 1000, url = (name) => new URL(`sky/${name}`, document.baseURI).href;
const additive = { blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false };
/** Leste e norte do céu na direção `d` (norte da foto = norte celeste girado). */
function tangents(d, north) {
  const east = normalize(cross([0, 0, 1], d)), up = cross(d, east), a = north * DEG, c = Math.cos(a), s = Math.sin(a);
  // Visto de dentro da esfera, o leste fica à esquerda. O norte aparece girado `north` graus para a esquerda do vertical.
  const right = east.map((e) => -e);
  return { up: up.map((u, i) => u * c + right[i] * s), right: right.map((r, i) => r * c - up[i] * s) };
}
export function loadPhoto(name) {
  return new Promise((ok, no) => new THREE.TextureLoader().load(url(name), (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; ok(t); }, undefined, () => no(new Error(`foto ${name}`))));
}

export class DeepSkyView {
  /** @param {THREE.Scene} scene cena do céu @param {object} uniforms uVisible, uBeta */
  constructor(scene, uniforms) {
    this.scene = scene; this.uniforms = uniforms; this.enlarged = true; this.zoom = { value: 1 };
    this.group = new THREE.Group(); this.group.renderOrder = -10; scene.add(this.group);
    // Via Láctea: esfera em coordenadas celestes; a aberração desloca os vértices.
    const g = new THREE.SphereGeometry(1, 96, 48), uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) { const ra = (0.5 - uv.getX(i)) * 2 * Math.PI, de = (uv.getY(i) - 0.5) * Math.PI; pos.setXYZ(i, Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)); }
    this.milky = { tMap: { value: null }, uGain: { value: 0.42 }, uVisible: uniforms.uVisible, uBeta: uniforms.uBeta };
    this.sphere = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.milky, side: THREE.DoubleSide, ...additive,
      vertexShader: `uniform vec3 uBeta; varying vec2 vUv; void main(){ vUv = uv; vec3 n = position; float b2 = dot(uBeta, uBeta);
        if (b2 > 1e-7) { float g = inversesqrt(max(1e-9, 1.0 - b2)), bn = dot(uBeta, n); n = normalize(n / g + uBeta * (1.0 + g / (g + 1.0) * bn)); }
        gl_Position = projectionMatrix * viewMatrix * vec4(n * ${R}.0, 1.0); }`,
      fragmentShader: 'precision highp float; uniform sampler2D tMap; uniform float uGain, uVisible; varying vec2 vUv; void main(){ vec3 c = texture2D(tMap, vUv).rgb; gl_FragColor = vec4(c * c * uGain * uVisible, 1.0); }' }));
    this.sphere.frustumCulled = false; this.sphere.visible = false; this.sphere.renderOrder = -10; this.group.add(this.sphere);
    this.#sprites();
    this.backdrop = null; this.galaxy = null;
  }

  async load(small) {
    const [map, atlas] = await Promise.all([new THREE.TextureLoader().loadAsync(url(small ? 'milkyway-2k.jpg' : 'milkyway.jpg')), loadPhoto('atlas.jpg')]);
    map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4; this.milky.tMap.value = map; atlas.generateMipmaps = true; this.atlas.tMap.value = atlas; this.sphere.visible = true; this.quads.visible = true;
  }

  /** Fotos pequenas: um quadro para cada, num só desenho. */
  #sprites() {
    const n = DEEP_SKY.length, g = new THREE.BufferGeometry(), centre = new Float32Array(n * 12), off = new Float32Array(n * 12), uv = new Float32Array(n * 8), q = new Float32Array(n * 8), mag = new Float32Array(n * 4), index = [];
    DEEP_SKY.forEach((d, i) => {
      const { up, right } = tangents(d.direction, d.north), [x, y, w, h] = d.cell, M = magnification(d);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
        const j = i * 4 + k; centre.set(d.direction, j * 3); mag[j] = M;
        off.set(right.map((r, m) => Math.tan((d.size[0] * DEG) / 2) * a * r + Math.tan((d.size[1] * DEG) / 2) * b * up[m]), j * 3);
        uv.set([(x + (w * (a + 1)) / 2) / 2048, 1 - (y + (h * (1 - b)) / 2) / 2048], j * 2); q.set([a, b], j * 2);
      });
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    for (const [name, a, k] of [['position', centre, 3], ['aOff', off, 3], ['uv', uv, 2], ['aQ', q, 2], ['aMag', mag, 1]]) g.setAttribute(name, new THREE.BufferAttribute(a, k));
    g.setAttribute('aOn', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 1)); g.setIndex(index);
    this.atlas = { tMap: { value: null }, uZoom: this.zoom, uVisible: this.uniforms.uVisible, uBeta: this.uniforms.uBeta };
    this.quads = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.atlas, side: THREE.DoubleSide, ...additive,
      vertexShader: `attribute vec3 aOff; attribute vec2 aQ; attribute float aMag, aOn; uniform float uZoom; uniform vec3 uBeta; varying vec2 vUv, vQ;
        void main(){ vUv = uv; vQ = aQ; vec3 n = normalize(position + aOff * mix(1.0, aMag, uZoom)); float b2 = dot(uBeta, uBeta);
        if (b2 > 1e-7) { float g = inversesqrt(max(1e-9, 1.0 - b2)), bn = dot(uBeta, n); n = normalize(n / g + uBeta * (1.0 + g / (g + 1.0) * bn)); }
        gl_Position = aOn > 0.5 ? projectionMatrix * viewMatrix * vec4(n * ${R}.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `precision highp float; uniform sampler2D tMap; uniform float uVisible; varying vec2 vUv, vQ;
        void main(){ vec3 c = max(vec3(0.0), texture2D(tMap, vUv).rgb - 0.012); float r = length(vQ * vec2(0.96)), e = smoothstep(1.0, 0.55, max(max(abs(vQ.x), abs(vQ.y)), r * 0.86)); gl_FragColor = vec4(c * e * e * 0.75 * uVisible, 1.0); }` }));
    this.quads.frustumCulled = false; this.quads.visible = false; this.quads.renderOrder = -9; this.group.add(this.quads);
  }

  /**
   * O céu do sistema em que a nave está.
   * @param {null|object} system null = Sistema Solar @param {number[]} parsecs posição a partir do Sol
   */
  enter(system, parsecs) {
    const outside = !!system?.outside; this.sphere.visible = !outside && !!this.milky.tMap.value; this.milky.uGain.value = system?.crowd === 'centro' ? 0.8 : 0.42;
    // Longe, cada objeto muda de direção; os da Via Láctea somem quando se sai dela.
    const g = this.quads.geometry, { position, aOn } = g.attributes; this.shown = [];
    DEEP_SKY.forEach((d, i) => {
      const pc = d.distance / 3.2616, v = d.direction.map((c, k) => c * pc - parsecs[k]), far = Math.hypot(...v), galaxy = d.distance > 1e5;
      const on = d.system !== system?.id && (galaxy || !outside) && far > pc * 0.25, dir = v.map((c) => c / Math.max(far, 1e-9));
      if (on) this.shown.push({ ...d, direction: dir, meters: far * PC });
      for (let k = 0; k < 4; k++) { position.setXYZ(i * 4 + k, ...dir); aOn.setX(i * 4 + k, on ? 1 : 0); }
    });
    position.needsUpdate = aOn.needsUpdate = true;
    this.#crowd(system); this.#photo(system); this.#galaxyOf(system, parsecs);
  }

  /** Estrelas (centro da galáxia) ou galáxias distantes (fora dela) sem catálogo: posições sorteadas. */
  #crowd(system) {
    if (this.crowd) { this.group.remove(this.crowd); this.crowd.geometry.dispose(); this.crowd = null; }
    if (!system?.crowd) return;
    const n = system.crowd === 'centro' ? 14_000 : 2600, rnd = seededRandom(system.name.length * 977 + n), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), flux = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const z = 2 * rnd() - 1, a = 2 * Math.PI * rnd(), s = Math.sqrt(1 - z * z), w = rnd(); pos.set([s * Math.cos(a), s * Math.sin(a), z], i * 3);
      col.set(w < 0.6 ? [1, 0.82, 0.6] : w < 0.85 ? [1, 0.95, 0.88] : [0.7, 0.82, 1], i * 3); flux[i] = system.crowd === 'centro' ? Math.min(3, 0.004 / (rnd() ** 1.3 + 0.0015)) : 0.0006 + 0.004 * rnd() ** 4;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3)); g.setAttribute('aFlux', new THREE.BufferAttribute(flux, 1));
    this.crowd = new THREE.Points(g, this.pointMaterial); this.crowd.frustumCulled = false; this.group.add(this.crowd);
  }

  /** A foto grande do destino. Fora das bordas a cor se dilui: a nuvem continua, sem detalhe. */
  #photo(system) {
    this.backdrop?.removeFromParent(); this.backdrop?.material.uniforms.tMap.value?.dispose(); this.backdrop?.geometry.dispose(); this.backdrop?.material.dispose(); this.backdrop = null;
    if (!system?.photo) return;
    this.show(system, system.photo);
  }
  show(system, key) {
    const d = DEEP_BY_KEY[key], { up, right } = tangents(system.direction, d.north), nebula = system.type === 'nebulosa', spread = nebula ? 2.1 : 1.15, w = Math.tan((system.wide * DEG) / 2) * spread, h = (w * d.pixels[1]) / d.pixels[0];
    const g = new THREE.BufferGeometry(), N = 12, pos = [], q = [], index = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const a = (2 * i) / N - 1, b = (2 * j) / N - 1; pos.push(...normalize(system.direction.map((c, k) => c + right[k] * a * w + up[k] * b * h)).map((c) => c * R)); q.push(a * spread, b * spread); if (i < N && j < N) { const p = j * (N + 1) + i; index.push(p, p + 1, p + N + 2, p, p + N + 2, p + N + 1); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 2)); g.setIndex(index);
    const uniforms = { tMap: { value: null }, uIn: { value: 0 }, uVisible: this.uniforms.uVisible, uCloud: { value: nebula ? 1 : 0 } };
    const mesh = this.backdrop = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide, ...additive,
      vertexShader: 'attribute vec2 aQ; varying vec2 vQ; void main(){ vQ = aQ; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; uniform sampler2D tMap; uniform float uIn, uVisible, uCloud; varying vec2 vQ; ${NOISE_GLSL}
        void main(){ vec2 u = vQ * 0.5 + 0.5; float m = max(abs(vQ.x), abs(vQ.y)), r = length(vQ);
          float n = vnoise(vec3(vQ * 2.3, 1.7), 4096.0) * 0.6 + vnoise(vec3(vQ * 6.1, 4.1), 4096.0) * 0.4;
          vec3 c = max(vec3(0.0), texture2D(tMap, clamp(u, 0.002, 0.998)).rgb - 0.010); float e = smoothstep(1.0, mix(0.86, 0.62, uCloud), m + (n - 0.5) * 0.18 * uCloud);
          vec3 soft = textureLod(tMap, clamp(u, 0.12, 0.88), 6.5).rgb * smoothstep(2.0, 0.7, r) * (0.25 + 0.9 * n * n) * 0.55 * uCloud;
          gl_FragColor = vec4(mix(soft, c * 0.95, e) * uIn * uVisible, 1.0); }` }));
    mesh.frustumCulled = false; mesh.renderOrder = -8; mesh.visible = false; this.group.add(mesh);
    loadPhoto(`${key}.jpg`).then((t) => { if (this.backdrop !== mesh) { t.dispose(); return; } uniforms.tMap.value = t; mesh.visible = true; }, (e) => console.warn(e.message));
  }

  /** A Via Láctea vista de fora: disco com braços e poeira (reconstrução), mais o bojo. */
  #galaxyOf(system, parsecs) {
    if (this.galaxy) this.galaxy.visible = false;
    if (!system?.outside) return;
    const centre = GALACTIC_CENTER_FROM_SUN.map((c, i) => c / PC - parsecs[i]).map((c) => c * (PC / KPC)), axis = (v) => mulMtV(ICRF_TO_GALACTIC, v), far = Math.hypot(...centre);
    if (!this.galaxy) {
      const g = new THREE.PlaneGeometry(2, 2, 24, 24);
      this.galaxy = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, ...additive, uniforms: { uCentre: { value: new THREE.Vector3() }, uX: { value: new THREE.Vector3() }, uY: { value: new THREE.Vector3() }, uZ: { value: new THREE.Vector3() }, uVisible: this.uniforms.uVisible },
        vertexShader: `uniform vec3 uCentre, uX, uY; varying vec2 vP; varying vec3 vV; void main(){ vP = position.xy * 19.0; vV = uCentre + uX * vP.x + uY * vP.y; gl_Position = projectionMatrix * viewMatrix * vec4(vV * ${R}.0 / length(uCentre), 1.0); }`,
        fragmentShader: `precision highp float; varying vec2 vP; varying vec3 vV; uniform vec3 uZ, uCentre; uniform float uVisible; ${NOISE_GLSL}
          float f(vec2 p){ return vnoise(vec3(p, 0.5), 4096.0); }
          void main(){ float r = length(vP), a = atan(vP.y, vP.x);                       // kpc; o Sol fica em (−8,2; 0)
            float w = f(vP * 0.45) * 0.42 + f(vP * 1.3 + 9.0) * 0.30 + f(vP * 4.1) * 0.18 + f(vP * 11.0) * 0.10, lr = log(max(r, 0.3));
            float ph = a - lr / tan(0.235) + (w - 0.5) * 3.4;                                // passo de 12,5°
            float arms = (pow(0.5 + 0.5 * cos(2.0 * ph), 2.2) + 0.45 * pow(0.5 + 0.5 * cos(2.0 * ph + 3.1416), 4.0) * smoothstep(3.0, 6.0, r)) * smoothstep(2.6, 4.4, r) * (0.25 + 1.5 * w * w * 2.0);
            float dust = pow(0.5 + 0.5 * cos(2.0 * ph + 0.75), 5.0) * smoothstep(2.5, 4.5, r) * (0.5 + w);
            float ca = cos(0.49), sa = sin(0.49); vec2 b = vec2(ca * vP.x - sa * vP.y, sa * vP.x + ca * vP.y);   // barra a 28° da linha do Sol
            float bar = exp(-pow(abs(b.x) / 4.2, 3.0) - pow(abs(b.y) / 1.1, 2.0)), disc = exp(-r / 3.6) * smoothstep(16.5, 11.0, r + (w - 0.5) * 5.0);
            float knots = smoothstep(0.70, 0.9, f(vP * 9.0)) * arms * smoothstep(3.0, 5.0, r), fine = smoothstep(0.78, 0.97, f(vP * 34.0));
            vec3 old = vec3(1.0, 0.80, 0.55), young = vec3(0.62, 0.76, 1.0);
            vec3 c = old * (bar * 0.62 * (0.7 + 0.6 * w) + 0.42 * disc * (0.6 + 0.8 * w)) + young * arms * disc * 1.9 + vec3(1.0, 0.42, 0.55) * knots * disc * 1.2 + vec3(0.9) * fine * disc * 0.5;
            c *= 1.0 - 0.6 * dust * smoothstep(0.35, 0.7, w); float tilt = max(0.25, abs(dot(normalize(vV), uZ)));       // disco fino: de lado, mais gás na linha de visada
            float glow = exp(-r * r / 1.1) * 0.9; c += old * glow;
            gl_FragColor = vec4(c * 0.62 / sqrt(tilt) * uVisible * smoothstep(19.0, 15.0, r), 1.0); }` }));
      this.galaxy.frustumCulled = false; this.galaxy.renderOrder = -9; this.group.add(this.galaxy);
      this.bulge = new THREE.Sprite(new THREE.ShaderMaterial({ ...additive, uniforms: { uVisible: this.uniforms.uVisible }, vertexShader: 'varying vec2 vQ; void main(){ vQ = position.xy * 2.0; vec4 c = viewMatrix * vec4(modelMatrix[3].xyz, 1.0); c.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * c; }',
        fragmentShader: 'precision highp float; varying vec2 vQ; uniform float uVisible; void main(){ float r = length(vQ); gl_FragColor = vec4(vec3(1.0, 0.82, 0.58) * exp(-r * r * 9.0) * smoothstep(1.0, 0.6, r) * 0.45 * uVisible, 1.0); }' }));
      this.bulge.frustumCulled = false; this.galaxy.add(this.bulge);
    }
    const u = this.galaxy.material.uniforms; u.uCentre.value.set(...centre); u.uX.value.set(...axis([1, 0, 0])); u.uY.value.set(...axis([0, 1, 0])); u.uZ.value.set(...axis([0, 0, 1]));
    this.bulge.position.set(...centre).multiplyScalar(R / far); this.bulge.scale.setScalar((7 * R) / far); this.galaxy.visible = true;
  }

  update(dt) {
    const goal = this.enlarged ? 1 : 0; this.zoom.value += (goal - this.zoom.value) * (1 - Math.exp(-dt * 3));
    if (this.backdrop?.visible) { const u = this.backdrop.material.uniforms.uIn; u.value += (1 - u.value) * (1 - Math.exp(-dt * 0.9)); }
  }
}
