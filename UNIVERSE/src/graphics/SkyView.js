/**
 * Céu: estrelas do Yale Bright Star Catalogue e, mais fracas, do Hipparcos, nas posições reais (J2000/ICRF), a Via Láctea,
 * nebulosas e galáxias (DeepSkyView) e astros distantes
 * como pontos com posição e brilho calculados. Cada estrela tem distância (medida, ou estimada pelo tipo espectral:
 * ver tools/build-stars.mjs), então o céu visto de outro sistema é outro.
 */
import * as THREE from 'three';
import { DEG } from '../core/constants.js';
import { starFragment, starVertex } from './shaders/sky.glsl.js';
import { DeepSkyView } from './DeepSkyView.js';
import catalogUrl from '../../assets/stars/bsc5.json?url';

/** Temperatura a partir de B−V (Ballesteros 2012, EPL 97, 34008). */
export const temperatureFromBV = (bv) => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));

/** Cor linear aproximada de corpo negro, normalizada pelo maior canal (ajuste de T. Helland). */
export function blackbodyColor(T) {
  const t = Math.min(40000, Math.max(1000, T)) / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const c = new THREE.Color().setRGB(...[r, g, b].map((x) => Math.min(255, Math.max(0, x)) / 255), THREE.SRGBColorSpace);
  return c.multiplyScalar(1 / Math.max(c.r, c.g, c.b));
}
const fluxOf = (mag) => 10 ** (-0.4 * mag) * 2.2;

export class SkyView {
  constructor(profile, bodyCount) {
    this.profile = profile;
    this.scene = new THREE.Scene();
    this.uniforms = { uPx: { value: 1 }, uVisible: { value: 1 }, uObserver: { value: new THREE.Vector3() }, uBeta: { value: new THREE.Vector3() } };
    this.hidden = [];
    this.material = new THREE.ShaderMaterial({ vertexShader: starVertex, fragmentShader: starFragment, uniforms: this.uniforms,
      blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false });
    this.starMaterial = this.material.clone(); this.starMaterial.uniforms = this.uniforms; this.starMaterial.defines = { CATALOG: 1 };
    const g = new THREE.BufferGeometry();
    for (const [n, k] of [['position', 3], ['aColor', 3], ['aFlux', 1]]) {
      g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(bodyCount * k), k).setUsage(THREE.DynamicDrawUsage));
    }
    this.bodyPoints = new THREE.Points(g, this.material);
    this.bodyPoints.frustumCulled = false;
    this.scene.add(this.bodyPoints);
    this.deep = new DeepSkyView(this.scene, this.uniforms); this.deep.pointMaterial = this.material; this.deep.enter(null, [0, 0, 0]);
  }
  async load() {
    this.catalog = await (await fetch(catalogUrl)).json();
    this.#buildStars();
    // O resto do céu chega em segundo plano; sem estes arquivos, ficam as estrelas do catálogo principal.
    const small = this.profile.textureSize < 4096;
    this.deep.load(small).then(() => this.deep.enter(this.system ?? null, this.parsecs ?? [0, 0, 0]), (e) => console.warn(`céu profundo: ${e.message}`));
    fetch(new URL('sky/stars.bin', document.baseURI)).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => {
      const d = new DataView(b); this.faint = Array.from({ length: b.byteLength / 8 }, (_, i) => { const o = i * 8; return [0, d.getUint16(o, true) * 360 / 65536, d.getInt16(o + 2, true) * 90 / 32767, d.getUint8(o + 4) / 25, d.getUint8(o + 5) / 80 - 0.5, 0, 0, 0, '', 20_000 / d.getUint16(o + 6, true)]; });
      this.#buildStars();
    }).catch((e) => console.warn(`estrelas fracas: ${e.message}`));
  }
  /** A nave entrou em outro sistema. */
  enter(system, parsecs) { this.system = system; this.parsecs = parsecs; this.deep.enter(system, parsecs); }
  setProfile(p) { this.profile = p; if (this.catalog) this.#buildStars(); }

  #buildStars() {
    const rows = [...this.catalog, ...(this.faint ?? [])].filter((s) => s[3] <= this.profile.starLimit), n = rows.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), flux = new Float32Array(n), near = new Float32Array(n);
    rows.forEach(([hr, ra, dec, mag, bv, , , , , distance], i) => {
      const c = Math.cos(dec * DEG);
      pos.set([c * Math.cos(ra * DEG), c * Math.sin(ra * DEG), Math.sin(dec * DEG)], i * 3);
      const k = blackbodyColor(temperatureFromBV(bv ?? 0.6));
      col.set([k.r, k.g, k.b], i * 3);
      flux[i] = hr && this.hidden.includes(hr) ? 0 : fluxOf(mag); near[i] = 1 / distance;
    });
    this.stars?.geometry.dispose();
    if (this.stars) this.scene.remove(this.stars);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aFlux', new THREE.BufferAttribute(flux, 1));
    g.setAttribute('aNear', new THREE.BufferAttribute(near, 1));
    this.stars = new THREE.Points(g, this.starMaterial);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }
  /** Estrelas do sistema em que a nave está saem do catálogo: são desenhadas como astros. `hr` = números do catálogo de Yale. */
  hide(hr) { this.hidden = hr; if (this.catalog) this.#buildStars(); }
  /** @param {number[]} parsecs posição a partir do Sol @param {number[]} beta velocidade / c */
  observe(parsecs, beta) { this.uniforms.uObserver.value.set(...parsecs); this.uniforms.uBeta.value.set(...beta); }
  /** @param {{direction:number[], magnitude:number, color:number[]}[]} list */
  updateBodies(list, pixelRatio) {
    this.uniforms.uPx.value = pixelRatio;
    const { position, aColor, aFlux } = this.bodyPoints.geometry.attributes;
    list.forEach((b, i) => {
      position.setXYZ(i, ...b.direction); aColor.setXYZ(i, ...b.color); aFlux.setX(i, Math.min(40, fluxOf(b.magnitude)));
    });
    position.needsUpdate = aColor.needsUpdate = aFlux.needsUpdate = true;
    this.bodyPoints.geometry.setDrawRange(0, list.length);
  }
}
