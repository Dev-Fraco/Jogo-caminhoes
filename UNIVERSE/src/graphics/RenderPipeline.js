/**
 * Pipeline HDR com PARTIÇÃO DE PROFUNDIDADE.
 *
 * O universo vai de 10 cm (painel) a 10¹² m (Netuno): nenhum buffer de profundidade cobre isso.
 * Cada camada é desenhada de trás para frente com planos de corte próprios e o buffer de
 * profundidade limpo entre elas. Funciona igual em qualquer GPU, sem extensões nem
 * logarithmicDepthBuffer (que desliga o early-Z e pesa no celular).
 */
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { finalFragment, finalVertex } from './shaders/sky.glsl.js';

export class RenderPipeline {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false });
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NoToneMapping;      // feito no passe final
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.1, 1000);
    this.camera.matrixAutoUpdate = true;
    this.final = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: finalVertex, fragmentShader: finalFragment,
      uniforms: { tDiffuse: { value: null }, toneMappingExposure: { value: 1 } }, depthTest: false, depthWrite: false }));
    this.scale = 1;
  }
  get exposure() { return this.final.material.uniforms.toneMappingExposure.value; }
  set exposure(v) { this.final.material.uniforms.toneMappingExposure.value = v; }

  configure(profile) {
    this.profile = profile;
    this.renderer.shadowMap.enabled = profile.shadows;
    this.target?.dispose(); this.bloom?.dispose();
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: profile.msaa, depthBuffer: true, stencilBuffer: false });
    this.bloom = profile.bloom ? new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.55, 2.4) : null;
    this.resize();
  }
  setScale(s) { this.scale = s; this.resize(); }
  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const ratio = Math.min(devicePixelRatio || 1, this.profile.pixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.renderWidth = Math.max(2, Math.round(w * ratio * this.scale));
    this.renderHeight = Math.max(2, Math.round(h * ratio * this.scale));
    this.target.setSize(this.renderWidth, this.renderHeight);
    this.bloom?.setSize(this.renderWidth, this.renderHeight);
    this.camera.aspect = w / h;
    // Em retrato, abre o campo vertical para manter o horizonte e o painel visíveis.
    this.camera.fov = w >= h ? 68 : 88;
    this.camera.updateProjectionMatrix();
  }
  get pixelsPerRadian() { return this.renderHeight / (2 * Math.tan((this.camera.fov * Math.PI) / 360)); }

  begin() {
    this.renderer.info.reset();
    this.renderer.setRenderTarget(this.target);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear(true, true, false);
  }
  /** Desenha uma camada com seus planos de corte. */
  layer(scene, near, far, camera = this.camera) {
    camera.near = near; camera.far = far;
    camera.updateProjectionMatrix();
    this.renderer.clearDepth();
    this.renderer.render(scene, camera);
  }
  end() {
    if (this.bloom) this.bloom.render(this.renderer, null, this.target, 0, false);
    this.renderer.setRenderTarget(null);
    this.final.material.uniforms.tDiffuse.value = this.target.texture;
    this.final.render(this.renderer);
  }
}
