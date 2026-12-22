/**
 * Representação próxima de um astro sólido: blocos do quadtree + nuvens + atmosfera.
 * A câmera está sempre na origem da cena; o grupo só gira e cada bloco recebe (centro − câmera),
 * calculado em double. É a Origem Móvel aplicada à superfície.
 */
import * as THREE from 'three';
import { ATMOSPHERES } from '../data/atmospheres.js';
import { buildChunk, chunkIndices, selectChunks } from '../celestial/PlanetQuadtree.js';
import { length, mulMV } from '../core/vec3.js';
import { buildTransmittance } from './transmittance.js';
import { loadTexture, solidTexture, textureBytes } from './assets.js';
import { cloudFragment, cloudVertex, surfaceFragment, surfaceVertex } from './shaders/surface.glsl.js';
import { atmosphereFragment, atmosphereVertex } from './shaders/atmosphere.glsl.js';

const CLOUD_ALTITUDE = 7000;
/** Conjuntos de textura por astro: [uniforme, arquivo, tipo, 'color'|'mask' p/ escolher tamanho]. */
const TEXTURES = {
  earth: [['uDay', 'earth-day', 'srgb'], ['uNight', 'earth-night', 'mask'], ['uClouds', 'earth-clouds', 'mask'], ['uMasks', 'earth-masks', 'rgb']],
  moon: [['uDay', 'moon-color', 'srgb']],
};
const SIZES = { 'earth-masks': [2048], 'moon-color': [1024] };
export const hasDetailedView = (id) => id in TEXTURES;

export class PlanetView {
  constructor(body, { renderer, streaming, profile }) {
    Object.assign(this, { body, renderer, streaming, profile });
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.meshes = new Map();
    this.pool = [];
    this.index = new THREE.BufferAttribute(chunkIndices(profile.chunkGrid), 1);
    this.textureTier = 0;
    this.#materials();
  }

  #materials() {
    const { body, profile } = this;
    const atm = body.atmosphere ? ATMOSPHERES[body.atmosphere] : null;
    this.atm = atm;
    this.fallback = { uDay: solidTexture(40, 60, 90, true), uNight: solidTexture(0, 0, 0), uClouds: solidTexture(0, 0, 0), uMasks: solidTexture(255, 0, 0) };
    const u = this.uniforms = {
      uSun: { value: new THREE.Vector3(1, 0, 0) }, uToFixed: { value: new THREE.Matrix3() },
      uSunE: { value: 20 }, uRadiusM: { value: body.radius },
      uDay: { value: this.fallback.uDay }, uNight: { value: this.fallback.uNight },
      uClouds: { value: this.fallback.uClouds }, uMasks: { value: this.fallback.uMasks },
    };
    const defines = { NOISE_OCTAVES: profile.noiseOctaves };
    if (atm) {
      this.transmittance = buildTransmittance(atm, body.radius / 1e3);
      const { data, width, height } = this.transmittance;
      const half = new Uint16Array(data.length);
      for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
      const lut = new THREE.DataTexture(half, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
      lut.minFilter = lut.magFilter = THREE.LinearFilter;
      lut.needsUpdate = true;
      Object.assign(u, { uTrans: { value: lut }, uAtmH: { value: atm.height } });
      defines.HAS_ATMOSPHERE = 1;
      if (profile.cloudShadows) defines.CLOUD_SHADOWS = 1;
    }
    this.surfaceMaterial = new THREE.ShaderMaterial({ vertexShader: surfaceVertex, fragmentShader: surfaceFragment, uniforms: u, defines });

    if (!atm) return;
    this.cloudUniforms = { ...u, uBelow: { value: 0 } };
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(body.radius + CLOUD_ALTITUDE, 256, 128),
      new THREE.ShaderMaterial({ vertexShader: cloudVertex, fragmentShader: cloudFragment, uniforms: this.cloudUniforms, transparent: true, depthWrite: false }));
    this.clouds.geometry.rotateX(Math.PI / 2);         // polos do three (Y) → eixo Z do corpo
    this.clouds.matrixAutoUpdate = false;
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 1;

    const shellKm = (body.radius / 1e3 + atm.height) * 1.03;
    this.atmUniforms = {
      uSun: u.uSun, uSunE: u.uSunE, uTrans: u.uTrans, uAtmH: u.uAtmH,
      uCamKm: { value: new THREE.Vector3() }, uCamH: { value: 0 }, uRadiusKm: { value: body.radius / 1e3 }, uShellKm: { value: shellKm },
      uRayleigh: { value: new THREE.Vector3(...atm.rayleigh) }, uOzone: { value: new THREE.Vector3(...atm.ozone) },
      uRayH: { value: atm.rayleighH }, uMieS: { value: atm.mieScattering }, uMieE: { value: atm.mieExtinction },
      uMieH: { value: atm.mieH }, uMieG: { value: atm.mieG }, uOzC: { value: atm.ozoneCenter }, uOzW: { value: atm.ozoneWidth },
    };
    this.atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), new THREE.ShaderMaterial({
      vertexShader: atmosphereVertex, fragmentShader: atmosphereFragment, uniforms: this.atmUniforms, defines: { STEPS: profile.atmosphereSteps },
      side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.shellMeters = shellKm * 1e3;
    this.atmosphere.matrixAutoUpdate = false;
    this.atmosphere.frustumCulled = false;
    this.atmosphere.renderOrder = 2;
    this.group.add(this.clouds, this.atmosphere);
  }

  /** Publica a demanda de texturas para o tier pedido pelo WorldStreamer. */
  requestTextures(tier, priority) {
    const id = this.body.id, wanted = [];
    for (const [, file, kind] of TEXTURES[id]) {
      const sizes = SIZES[file] ?? [1024, this.profile.textureSize];
      const pick = tier >= 2 ? sizes : sizes.slice(0, 1);
      for (const w of pick) {
        const name = `${file}-${w}`;
        wanted.push({ id: `tex:${name}`, priority: priority + (w === sizes[0] ? 1e4 : 0), bytes: textureBytes(w, kind),
          load: () => loadTexture(this.renderer, name, kind), dispose: (t) => t.dispose() });
      }
    }
    this.streaming.demand(`tex:${id}`, tier > 0 ? wanted : []);
  }
  /**
   * Aponta os uniformes para a melhor textura pronta. Chamar DEPOIS de streaming.update():
   * antes, o quadro poderia usar uma textura que acabou de ser descartada.
   */
  bindTextures() {
    for (const [uniform, file] of TEXTURES[this.body.id]) {
      const sizes = SIZES[file] ?? [1024, this.profile.textureSize];
      const best = sizes.map((w) => this.streaming.get(`tex:${file}-${w}`)).filter(Boolean).at(-1);
      this.uniforms[uniform].value = best ?? this.fallback[uniform];
    }
  }
  basicTexturesReady() {
    return TEXTURES[this.body.id].every(([, file]) => this.streaming.isReady(`tex:${file}-${(SIZES[file] ?? [1024])[0]}`));
  }

  /**
   * @param {{camOffset:number[], axes:number[][], sunDirection:number[], sunE:number}} s
   *   camOffset: centro do astro → câmera (m, ICRF)
   */
  update({ camOffset, axes, sunDirection, sunE }) {
    const { group, body, uniforms: u } = this;
    // Colunas = eixos do corpo no ICRF (a transposta de `axes`).
    group.matrix.set(
      axes[0][0], axes[1][0], axes[2][0], 0, axes[0][1], axes[1][1], axes[2][1], 0,
      axes[0][2], axes[1][2], axes[2][2], 0, 0, 0, 0, 1);
    group.matrixWorldNeedsUpdate = true;
    u.uToFixed.value.set(...axes[0], ...axes[1], ...axes[2]);
    u.uSun.value.set(...mulMV(axes, sunDirection));
    u.uSunE.value = sunE;
    const cam = mulMV(axes, camOffset);
    const alt = length(cam) - body.radius;
    this.#updateChunks(cam);
    if (this.atm) {
      this.clouds.matrix.makeTranslation(-cam[0], -cam[1], -cam[2]);
      this.clouds.material.side = alt < CLOUD_ALTITUDE ? THREE.BackSide : THREE.FrontSide;
      this.cloudUniforms.uBelow.value = alt < CLOUD_ALTITUDE ? 1 : 0;
      this.atmosphere.matrix.makeScale(this.shellMeters, this.shellMeters, this.shellMeters).setPosition(-cam[0], -cam[1], -cam[2]);
      this.clouds.matrixWorldNeedsUpdate = this.atmosphere.matrixWorldNeedsUpdate = true;
      this.atmUniforms.uCamKm.value.set(cam[0] / 1e3, cam[1] / 1e3, cam[2] / 1e3);
      this.atmUniforms.uCamH.value = Math.max(0.001, alt / 1e3);
    }
    this.camera = cam;
  }

  #updateChunks(cam) {
    const { body, profile, streaming } = this, prefix = `chunk:${body.id}:`;
    const { draw, want } = selectChunks({ camera: cam, radius: body.radius, detail: profile.chunkDetail, maxLevel: profile.maxLevel,
      isReady: (id) => streaming.isReady(prefix + id) });
    streaming.demand(`chunks:${body.id}`, want.map(({ node, priority }) => ({
      id: prefix + node.id, priority: 1e3 + priority, bytes: (profile.chunkGrid + 3) ** 2 * 36,
      load: () => this.#geometry(node), dispose: (g) => g.dispose(),
    })));
    const active = new Set();
    for (const n of draw) {
      const geometry = streaming.get(prefix + n.id);
      if (!geometry) continue;
      active.add(n.id);
      let mesh = this.meshes.get(n.id);
      if (!mesh) {
        mesh = this.pool.pop() ?? new THREE.Mesh(undefined, this.surfaceMaterial);
        mesh.geometry = geometry; mesh.matrixAutoUpdate = false;
        this.meshes.set(n.id, mesh); this.group.add(mesh);
      }
      const c = geometry.userData.center;
      mesh.matrix.makeTranslation(c[0] - cam[0], c[1] - cam[1], c[2] - cam[2]);
      mesh.matrixWorldNeedsUpdate = true;
    }
    for (const [id, mesh] of this.meshes) {
      if (active.has(id)) continue;
      this.group.remove(mesh); this.meshes.delete(id); this.pool.push(mesh);
    }
  }

  #geometry(node) {
    const c = buildChunk(node, this.body.radius, this.profile.chunkGrid);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(c.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(c.normal, 3));
    g.setAttribute('aDetail', new THREE.BufferAttribute(c.detail, 3));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    g.userData.center = c.center;
    return g;
  }

  /** Planos de corte justos para a camada deste astro (m). */
  depthRange() {
    const r = length(this.camera), R = this.body.radius, top = R + (this.atm ? CLOUD_ALTITUDE + 1000 : 0), alt = r - R;
    if (alt > R * 0.5) return [Math.max(1, (r - top) * 0.9), r + top];
    // Perto: do solo sob a nave até o horizonte das nuvens.
    const reach = Math.sqrt(Math.max(0, r * r - R * R)) + Math.sqrt(Math.max(0, top * top - R * R));
    const gap = this.atm ? Math.min(alt, Math.abs(alt - CLOUD_ALTITUDE) + 50) : alt;
    return [Math.max(0.5, gap * 0.2), reach * 1.2 + 1000];
  }

  dispose() {
    this.streaming.dropGroup(`chunks:${this.body.id}`);
    this.streaming.dropGroup(`tex:${this.body.id}`);
    this.surfaceMaterial.dispose();
    this.uniforms.uTrans?.value.dispose();
    for (const m of [this.clouds, this.atmosphere]) { m?.geometry.dispose(); m?.material.dispose(); }
    for (const t of Object.values(this.fallback)) t.dispose();
  }
}
