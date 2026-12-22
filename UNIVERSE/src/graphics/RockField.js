/**
 * Pedras soltas em volta da nave, em Marte. PROCEDURAL: tamanho e lugar saem de um sorteio fixo por ponto do solo, então são sempre
 * as mesmas ao voltar, mas não reproduzem pedras reais.
 */
import * as THREE from 'three';
import { seededRandom } from '../core/vec3.js';
import { facePoint, toFace } from '../celestial/terrain/cube.js';

const SHAPES = 4;
/** Pedra facetada: esfera cortada por planos. */
function rock(seed, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, rnd = seededRandom(seed), cuts = [];
  for (let i = 0; i < 13; i++) { const z = rnd() * 2 - 1, a = rnd() * 6.283, s = Math.sqrt(1 - z * z); cuts.push([s * Math.cos(a), z, s * Math.sin(a), 0.5 + rnd() * 0.38]); }
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [x, y, z, d] of cuts) { const k = v.x * x + v.y * y + v.z * z - d; if (k > 0) { v.x -= x * k; v.y -= y * k; v.z -= z * k; } }
    p.setXYZ(i, v.x, v.y * 0.72, v.z);
  }
  g.computeVertexNormals();                              // sem índice: uma normal por triângulo
  return g;
}
/** Sorteio por célula: quatro números de 0 a 1. */
function dice(i, j, k) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647)) | 0; const out = [];
  for (let n = 0; n < 6; n++) { h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; out.push((h >>> 0) / 4294967296); }
  return out;
}
/** Anéis: lado da célula, alcance, raio menor e maior (m), fração das células com pedra. */
const RINGS = Object.freeze([{ cell: 5, range: 150, min: 0.09, max: 0.7, fill: 0.55 }, { cell: 22, range: 700, min: 0.5, max: 2.3, fill: 0.3 }]);

export class RockField {
  constructor(profile) {
    this.group = new THREE.Group(); this.group.visible = false;
    this.light = profile.id.startsWith('vr') || profile.id === 'economico' ? 0.55 : 1;
    const detail = this.light < 1 ? 1 : 2;
    this.capacity = Math.round(1500 * this.light);
    this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    // Sombra: a própria pedra achatada no chão na direção do Sol. Convexa, então cada ponto é escurecido uma vez só.
    this.shade = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uDark: { value: 0.6 } },
      vertexShader: `uniform vec3 uSun, uUp;
        void main() { vec4 p = instanceMatrix * vec4(position, 1.0), o = instanceMatrix * vec4(0.0, -0.25, 0.0, 1.0); float h = max(0.0, dot(p.xyz - o.xyz, uUp)); p.xyz += -uSun * h / max(0.12, dot(uSun, uUp)) + uUp * 0.03; gl_Position = projectionMatrix * modelViewMatrix * p; }`,
      fragmentShader: 'uniform float uDark; void main() { gl_FragColor = vec4(0.05, 0.03, 0.02, uDark); }' });
    this.shapes = Array.from({ length: SHAPES }, (_, i) => rock(31 + i * 17, detail)); this.flat = this.shapes.map((_, i) => rock(31 + i * 17, 1));
    this.solid = this.shapes.map((g) => this.#batch(g, this.material)); this.shadow = this.flat.map((g) => this.#batch(g, this.shade));
    this.shadow.forEach((m) => { m.instanceMatrix = this.solid[this.shadow.indexOf(m)].instanceMatrix; m.renderOrder = 0.5; });
    this.at = null;
  }
  #batch(geometry, material) {
    const m = new THREE.InstancedMesh(geometry, material, this.capacity); m.count = 0; m.frustumCulled = false; this.group.add(m); return m;
  }
  /**
   * @param {import('../celestial/terrain/TerrainField.js').TerrainField} field @param {number[]} cam câmera nos eixos do astro (m)
   * @param {number[]} sun direção do Sol nos mesmos eixos @param {number} height altura sobre o solo (m)
   */
  update(field, cam, sun, height) {
    this.group.visible = height < 900 && field.loadedLevels[0] >= 8; if (!this.group.visible) return;
    if (!this.at || Math.hypot(cam[0] - this.at[0], cam[1] - this.at[1], cam[2] - this.at[2]) > 25 || (field.version !== this.version && performance.now() - this.built > 1500)) this.#build(field, cam);
    this.group.position.set(this.at[0] - cam[0], this.at[1] - cam[1], this.at[2] - cam[2]);
    this.shade.uniforms.uSun.value.set(...sun); this.shade.uniforms.uDark.value = sun[0] * this.up[0] + sun[1] * this.up[1] + sun[2] * this.up[2] > 0.03 ? 0.55 : 0;
  }
  #build(field, cam) {
    const R = field.shape.a, r = Math.hypot(...cam), up = cam.map((c) => c / r), [face, u, v] = toFace(up);
    this.at = [...cam]; this.up = up; this.version = field.version; this.built = performance.now();
    const counts = this.solid.map(() => 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), tint = new THREE.Color(), base = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...up)), Y = new THREE.Vector3(0, 1, 0);
    RINGS.forEach((ring, k) => {
      const step = ring.cell / R, n = Math.ceil((ring.range * this.light) / ring.cell * 1.3), i0 = Math.round(u / step), j0 = Math.round(v / step);
      for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) {
        const [a, b, c, d, e, f] = dice(i, j, k), [clump] = dice(Math.floor(i / 6), Math.floor(j / 6), 9 + k);
        if (a > ring.fill * (this.light < 1 ? 0.6 : 1) * (0.15 + 1.7 * clump * clump)) continue;
        const dir = facePoint(face, (i + b) * step, (j + c) * step), size = ring.min * (ring.max / ring.min) ** (d ** 2.6), shape = Math.floor(e * SHAPES);
        if (counts[shape] >= this.capacity) continue;
        const h = field.shape.radiusAt(dir[2]) + field.height(dir, 4) + size * 0.22; p.set(dir[0] * h - cam[0], dir[1] * h - cam[1], dir[2] * h - cam[2]);
        if (p.length() > ring.range * 1.5 + 60) continue;
        q.copy(base).multiply(turn.setFromAxisAngle(Y, f * 6.283)); s.set(size * (0.8 + 0.5 * b), size * (0.7 + 0.5 * c), size);
        const index = counts[shape]++; this.solid[shape].setMatrixAt(index, m.compose(p, q, s));
        this.solid[shape].setColorAt(index, tint.setRGB(0.20 + 0.10 * f, 0.125 + 0.055 * f, 0.082 + 0.03 * b));
      }
    });
    this.solid.forEach((b, i) => { b.count = this.shadow[i].count = counts[i]; b.instanceMatrix.needsUpdate = true; if (b.instanceColor) b.instanceColor.needsUpdate = true; });
    this.count = counts.reduce((x, y) => x + y, 0);
  }
  dispose() { for (const g of [...this.shapes, ...this.flat]) g.dispose(); for (const b of [...this.solid, ...this.shadow]) b.dispose(); this.material.dispose(); this.shade.dispose(); }
}
