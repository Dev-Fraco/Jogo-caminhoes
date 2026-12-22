/**
 * Céu: estrelas do Yale Bright Star Catalogue nas posições reais (J2000/ICRF) e astros distantes
 * como pontos com posição e brilho calculados. Dentro do Sistema Solar a paralaxe estelar é < 1″,
 * então as estrelas ficam no infinito; a posição 3D delas entra na etapa interestelar.
 */
import * as THREE from 'three';
import { DEG } from '../core/constants.js';
import { starFragment, starVertex } from './shaders/sky.glsl.js';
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
    this.uniforms = { uPx: { value: 1 }, uVisible: { value: 1 } };
    this.material = new THREE.ShaderMaterial({ vertexShader: starVertex, fragmentShader: starFragment, uniforms: this.uniforms,
      blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false });
    const g = new THREE.BufferGeometry();
    for (const [n, k] of [['position', 3], ['aColor', 3], ['aFlux', 1]]) {
      g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(bodyCount * k), k).setUsage(THREE.DynamicDrawUsage));
    }
    this.bodyPoints = new THREE.Points(g, this.material);
    this.bodyPoints.frustumCulled = false;
    this.scene.add(this.bodyPoints);
  }
  async load() {
    this.catalog = await (await fetch(catalogUrl)).json();
    this.#buildStars();
  }
  setProfile(p) { this.profile = p; if (this.catalog) this.#buildStars(); }

  #buildStars() {
    const rows = this.catalog.filter((s) => s[3] <= this.profile.starLimit), n = rows.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), flux = new Float32Array(n);
    rows.forEach(([, ra, dec, mag, bv], i) => {
      const c = Math.cos(dec * DEG);
      pos.set([c * Math.cos(ra * DEG), c * Math.sin(ra * DEG), Math.sin(dec * DEG)], i * 3);
      const k = blackbodyColor(temperatureFromBV(bv ?? 0.6));
      col.set([k.r, k.g, k.b], i * 3);
      flux[i] = fluxOf(mag);
    });
    this.stars?.geometry.dispose();
    if (this.stars) this.scene.remove(this.stars);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aFlux', new THREE.BufferAttribute(flux, 1));
    this.stars = new THREE.Points(g, this.material);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }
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
