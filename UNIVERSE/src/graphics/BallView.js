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
export const hasBallView = (body) => body.detail === 'esfera' && body.id in MAPS;

export class BallView {
  constructor(body, { renderer, streaming, profile }) {
    Object.assign(this, { body, renderer, streaming });
    const map = MAPS[body.id], shape = this.shape = makeShape(body), rings = RINGS[body.rings];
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
      uGlossy: { value: body.look === 'liso' ? 0.12 : 1 }, uShade: { value: Array.from({ length: SHADERS }, () => new THREE.Vector4()) }, uSunR: { value: 0.0047 },
    };
    const defines = { SHADERS, OCTAVES: { economico: 3, alto: 6, ultra: 8 }[profile.id] };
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
    this.uniforms.uMap.value = this.sizes.map((w) => this.streaming.get(`tex:${this.body.id}-${w}`)).filter(Boolean).at(-1) ?? this.fallback;
    if (this.ringTexture) this.uniforms.uRing.value = this.streaming.get(`tex:${this.ringTexture}`) ?? this.noRing;
  }
  ready() { return this.streaming.isReady(`tex:${this.body.id}-1024`); }

  /**
   * @param {{camOffset:number[], axes:number[][], sunDirection:number[], sunDistance:number, sunE:number, shaders:{offset:number[],radius:number}[], camera:THREE.Camera}} s
   *   camOffset: centro → câmera (m, ICRF); shaders: astros que podem encobrir o Sol, com offset centro → astro
   */
  update({ camOffset, axes, sunDirection, sunDistance, sunE, shaders, camera }) {
    const { uniforms: u, shape: { a, stretch } } = this;
    u.uToFixed.value.set(...axes[0], ...axes[1], ...axes[2]);
    u.uSun.value.set(...mulMV(axes, sunDirection)); u.uSunE.value = sunE; u.uSunR.value = SUN_RADIUS / sunDistance;
    const cam = mulMV(axes, camOffset), x = cam[0] / a, y = cam[1] / a, z = cam[2] / a;
    u.uCam.value.set(x, y, z);
    const r = Math.hypot(x, y, z * stretch);
    u.uC.value = (r - 1) * (r + 1);                   // em double: exato mesmo rente às nuvens
    u.uShade.value.forEach((v, i) => { const s = shaders[i]; if (s) v.set(...scale(mulMV(axes, s.offset), 1 / a), s.radius / a); else v.set(0, 0, 0, 0); });
    // Quadro que cobre o astro; de perto, a tela toda.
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
