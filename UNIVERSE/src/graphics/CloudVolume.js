/**
 * Nuvens volumétricas em meia resolução, compostas com a profundidade do terreno.
 * Só trabalha perto da camada; do espaço, a camada plana (mapa global) basta.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { smoothstep } from '../core/vec3.js';
import { NOISE_SIZE } from './cloudNoise.js';
import { compositeFragment, volumeFragment, volumeVertex } from './shaders/volume.glsl.js';

const PERIOD_KM = 9;

export class CloudVolume {
  constructor(renderer, profile, atmosphere, relief) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(4, 4, { count: 2, type: THREE.HalfFloatType, depthBuffer: false });
    this.target.textures[1].minFilter = this.target.textures[1].magFilter = THREE.NearestFilter;
    this.uniforms = { ...atmosphere, uNoise: { value: null }, uCamMod: { value: new THREE.Vector3() }, uRay: { value: new THREE.Matrix3() }, uFade: { value: 0 } };
    this.pass = new FullScreenQuad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: volumeVertex, fragmentShader: volumeFragment, uniforms: this.uniforms,
      defines: { SCATTER_STEPS: 4, CLOUD_STEPS: profile.cloudSteps, LIGHT_STEPS: profile.cloudLightSteps, CLOUD_RANGE: profile.cloudRange.toFixed(1), CLOUD_GROWTH: profile.cloudGrowth.toFixed(3) }, depthTest: false, depthWrite: false }));
    const [color, dist] = this.target.textures;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vNdc; void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: compositeFragment,
      uniforms: { tColor: { value: color }, tDist: { value: dist }, uClip: { value: new THREE.Vector2() }, uViewZ: { value: new THREE.Vector3() } },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false;
    relief.run({ kind: 'cloud-noise' }).then(({ noise }) => {
      if (this.disposed) return;
      const t = new THREE.Data3DTexture(noise, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
      t.format = THREE.RGFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
      t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
      this.uniforms.uNoise.value = t;
    }, (e) => console.warn('nuvens volumétricas indisponíveis:', e.message));
  }

  /** 1 perto da camada, 0 do alto. */
  static presence(altitude) { return 1 - smoothstep(16_000, 32_000, altitude); }

  /** @param {number[]} cam posição da câmera nos eixos do corpo (m) */
  render(cam, altitude, camera, size, clip, stretch) {
    const fade = this.uniforms.uNoise.value ? CloudVolume.presence(altitude) : 0;
    this.mesh.visible = fade > 0; this.fade = fade;
    if (!fade) return;
    const u = this.uniforms, w = Math.max(2, size[0] >> 1), h = Math.max(2, size[1] >> 1);
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const ty = Math.tan((camera.fov * Math.PI) / 360), tx = ty * camera.aspect;
    // Raio da tela → eixos do corpo, em uma única matriz.
    const e = camera.matrixWorld.elements, m = new THREE.Matrix3().set(e[0] * tx, e[4] * ty, -e[8], e[1] * tx, e[5] * ty, -e[9], e[2] * tx, e[6] * ty, -e[10]);
    u.uRay.value.copy(m.premultiply(u.uToFixed.value));
    const mod = (x) => { const k = x / 1e3; return k - Math.floor(k / PERIOD_KM) * PERIOD_KM; };
    u.uCamMod.value.set(mod(cam[0]), mod(cam[1]), mod(cam[2] * stretch));
    u.uFade.value = fade;
    const c = this.mesh.material.uniforms;
    c.uClip.value.set(...clip); c.uViewZ.value.set(tx, ty, 1);
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    this.pass.render(this.renderer);
    this.renderer.setRenderTarget(prev);
  }
  dispose() { this.disposed = true; this.target.dispose(); this.uniforms.uNoise.value?.dispose(); this.pass.material.dispose(); this.pass.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
