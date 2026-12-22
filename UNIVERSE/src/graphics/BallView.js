/**
 * Astro desenhado como esfera (ou elipsoide) exata: gigantes gasosos com anéis, Vênus, luas e planetas anões.
 * Um quadro por astro; a forma vem da interseção raio–elipsoide no shader, então o limbo é liso a qualquer distância.
 */
import * as THREE from 'three';
import MAPS from '../data/maps.json' with { type: 'json' };
import { RINGS, ringProfile } from '../data/rings.js';
import { length, mulMV, scale } from '../core/vec3.js';
import { makeShape } from '../celestial/shape.js';
import { loadTexture, solidTexture, textureBytes } from './assets.js';
import { ballFragment, ballVertex } from './shaders/ball.glsl.js';

const SHADERS = 5, SUN_RADIUS = 695_700e3;
export const hasBallView = (body) => body.detail === 'esfera' && (body.id in MAPS || !!body.procedural);

/** Cores inventadas dos exoplanetas, em torno de 1: [escura, média, clara]. O albedo e a luz dão o resto. */
const PALETTES = {
  lava: [[[0.55, 0.5, 0.5], [0.9, 0.8, 0.75], [1.5, 1.3, 1.15]]],
  rocha: [[[0.62, 0.52, 0.45], [1.1, 0.94, 0.78], [1.6, 1.42, 1.2]], [[0.6, 0.58, 0.58], [1, 0.98, 0.96], [1.5, 1.45, 1.38]], [[0.7, 0.44, 0.32], [1.2, 0.86, 0.62], [1.55, 1.3, 1.05]]],
  gelo: [[[0.55, 0.6, 0.68], [0.95, 1, 1.06], [1.25, 1.28, 1.3]], [[0.62, 0.52, 0.46], [1, 0.95, 0.9], [1.25, 1.27, 1.3]]],
  nevoa: [[[0.78, 0.92, 1.05], [0.92, 1.02, 1.1], [1.12, 1.14, 1.12]], [[0.95, 0.88, 0.76], [1.08, 1, 0.88], [1.2, 1.14, 1.02]]],
  gigante: [[[0.72, 0.58, 0.45], [1.05, 0.93, 0.78], [1.35, 1.25, 1.1]], [[0.6, 0.68, 0.85], [0.9, 0.98, 1.1], [1.2, 1.25, 1.3]], [[0.5, 0.42, 0.4], [0.9, 0.75, 0.66], [1.3, 1.1, 0.95]]],
};

export class BallView {
  constructor(body, { renderer, streaming, profile }) {
    Object.assign(this, { body, renderer, streaming });
    const made = body.procedural, map = made ? { max: 0, mean: 1 } : MAPS[body.id], shape = this.shape = makeShape(body), rings = RINGS[body.rings];
    this.sizes = [1024, 2048, 4096].filter((w) => w <= Math.min(map.max, profile.textureSize));
    this.scene = new THREE.Scene();
    this.fallback = solidTexture(110, 110, 110, true);
    this.reach = Math.max(1 + 7 * (body.haze?.scale ?? 0), rings ? rings.outer / shape.a : 0);
    const cloudy = body.look === 'gas' || body.look === 'nuvens';
    const u = this.uniforms = {
      uMap: { value: this.fallback }, uRing: { value: null }, uToFixed: { value: new THREE.Matrix3() },
      uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() }, uHaze: { value: new THREE.Vector3(...(body.haze?.color ?? [0, 0, 0])) }, uHazeH: { value: body.haze?.scale ?? 0 },
      uC: { value: 0 }, uStretch: { value: shape.stretch }, uFlat: { value: 1 / (1 - shape.f) ** 2 }, uSunE: { value: 20 }, uTime: { value: 0 },
      // Leva a média do mapa ao albedo medido. Encélado passa de 1 por retroespalhamento; aqui satura em 0,95.
      uTone: { value: Math.min(0.95, body.albedo) / map.mean }, uRadiusM: { value: shape.a }, uTexel: { value: (2 * Math.PI * shape.a) / this.sizes.at(-1) },
      uGlossy: { value: body.look === 'liso' ? 0.12 : 1 }, uShade: { value: Array.from({ length: SHADERS }, () => new THREE.Vector4()) }, uSunR: { value: 0.0047 }, uSunTint: { value: new THREE.Vector3(1, 1, 1) },
    };
    if (made) {
      const sets = PALETTES[made.look], [dark, mid, light] = sets[Math.floor(made.seed * 997) % sets.length].map((c) => new THREE.Vector3(...c));
      // Brilho próprio: rocha derretida acima de ~1.100 K; os gigantes jovens e os muito quentes brilham um pouco.
      Object.assign(u, { uDark: { value: dark }, uMid: { value: mid }, uLight: { value: light }, uSeed: { value: made.seed }, uGlow: { value: made.look === 'lava' ? 2.4 : Math.max(0, (made.temp - 900) / 1400) * 0.9 } });
      u.uTexel.value = (2 * Math.PI * shape.a) / 2048;
    }
    const defines = { SHADERS, OCTAVES: { economico: 3, vr: 3, alto: 6, ultra: 8 }[profile.id] };
    if (made) defines.PROCEDURAL = 1;
    if (cloudy) defines.CLOUDY = 1;
    if (rings) {
      defines.HAS_RINGS = 1;
      u.uRingR = { value: new THREE.Vector2(rings.inner / shape.a, rings.outer / shape.a) }; u.uRingTone = { value: new THREE.Vector3(...rings.tone) };
      if (!rings.texture) {
        const { data, width } = ringProfile(rings);
        const t = u.uRing.value = new THREE.DataTexture(data, width, 1);
        t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
        this.ownRing = t;
      } else u.uRing.value = this.noRing = new THREE.DataTexture(new Uint8Array(4), 1, 1);
      this.ringTexture = rings.texture;
    }
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: ballVertex, fragmentShader: ballFragment, uniforms: u, defines,
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }

  requestTextures(tier, priority) {
    if (this.body.procedural) return;
    const { id } = this.body, wanted = [];
    for (const w of tier >= 2 ? this.sizes : tier > 0 ? [1024] : []) {
      const name = `${id}-${w}`;
      wanted.push({ id: `tex:${name}`, priority: priority + (w === 1024 ? 1e4 : 0), bytes: textureBytes(w, 'srgb'), load: () => loadTexture(this.renderer, name, 'srgb'), dispose: (t) => t.dispose() });
    }
    if (tier > 0 && this.ringTexture) wanted.push({ id: `tex:${this.ringTexture}`, priority: priority + 5e3, bytes: 12e3,
      load: async () => { const t = await loadTexture(this.renderer, this.ringTexture, 'srgb'); t.wrapS = THREE.ClampToEdgeWrapping; t.needsUpdate = false; return t; }, dispose: (t) => t.dispose() });
    this.streaming.demand(`tex:${id}`, wanted);
  }
  bindTextures() {
    if (this.body.procedural) return;
    this.uniforms.uMap.value = this.sizes.map((w) => this.streaming.get(`tex:${this.body.id}-${w}`)).filter(Boolean).at(-1) ?? this.fallback;
    if (this.ringTexture) this.uniforms.uRing.value = this.streaming.get(`tex:${this.ringTexture}`) ?? this.noRing;
  }
  ready() { return !!this.body.procedural || this.streaming.isReady(`tex:${this.body.id}-1024`); }

  /**
   * @param {{camOffset:number[], axes:number[][], sunDirection:number[], sunDistance:number, sunE:number, shaders:{offset:number[],radius:number}[], starRadius?:number, tint?:number[]}} s
   *   camOffset: centro → câmera (m, ICRF); shaders: astros que podem encobrir o Sol, com offset centro → astro
   */
  update({ camOffset, axes, sunDirection, sunDistance, sunE, shaders, starRadius = SUN_RADIUS, tint }) {
    const { uniforms: u, shape: { a, stretch } } = this;
    u.uToFixed.value.set(...axes[0], ...axes[1], ...axes[2]);
    u.uSun.value.set(...mulMV(axes, sunDirection)); u.uSunE.value = sunE; u.uSunR.value = starRadius / sunDistance; if (tint) u.uSunTint.value.set(...tint);
    const cam = mulMV(axes, camOffset), x = cam[0] / a, y = cam[1] / a, z = cam[2] / a;
    u.uCam.value.set(x, y, z);
    const r = Math.hypot(x, y, z * stretch);
    u.uC.value = (r - 1) * (r + 1);                   // em double: exato mesmo rente às nuvens
    u.uShade.value.forEach((v, i) => { const s = shaders[i]; if (s) v.set(...scale(mulMV(axes, s.offset), 1 / a), s.radius / a); else v.set(0, 0, 0, 0); });
    this.camOffset = camOffset;
  }
  /** Quadro que cobre o astro; de perto, a tela toda. Uma vez por câmera (no modo VR, uma por olho). */
  face(camera) {
    const { camOffset, shape: { a } } = this;
    const d = length(camOffset), sin = (this.reach * a) / d, D = 1000, { mesh } = this;
    if (sin < 0.7) {
      mesh.position.set(...scale(camOffset, -D / d));
      mesh.scale.setScalar((D * sin) / Math.sqrt(1 - sin * sin) * 1.02 + D * 0.004);
      mesh.lookAt(0, 0, 0);
    } else {
      const h = Math.tan((camera.fov * Math.PI) / 360) * D;
      mesh.quaternion.copy(camera.quaternion); mesh.position.set(0, 0, -D).applyQuaternion(camera.quaternion);
      mesh.scale.set(h * camera.aspect * 1.01, h * 1.01, 1);
    }
  }
  depthRange() { return [1, 5000]; }
  dispose() {
    this.streaming.dropGroup(`tex:${this.body.id}`);
    this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.fallback.dispose(); this.ownRing?.dispose(); this.noRing?.dispose();
  }
}
