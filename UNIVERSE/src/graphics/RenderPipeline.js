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
import { finalFragment, finalVertex, heatFragment, warpFragment } from './shaders/sky.glsl.js';

/** Projeção de um olho (campo assimétrico dado pelo visor) com os planos de corte da camada. */
function clipProjection(camera) {
  const { near, far } = camera, e = camera.projectionMatrix.fromArray(camera.userData.projection).elements;
  e[10] = (far + near) / (near - far); e[14] = (2 * far * near) / (near - far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

export class RenderPipeline {
  constructor(canvas) {
    const attributes = { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
    // Num visor autônomo o contexto já nasce compatível: convertê-lo depois pode fazer o navegador perdê-lo.
    if (/OculusBrowser|Quest \d/i.test(navigator.userAgent)) attributes.xrCompatible = true;
    const gl = canvas.getContext('webgl2', attributes), extension = gl.getExtension.bind(gl), blit = gl.blitFramebuffer.bind(gl);
    // Suavização de bordas sempre pelo caminho padrão do WebGL 2, igual em todo aparelho. O atalho do Quest descarta amostras entre chamadas.
    gl.getExtension = (name) => (name === 'WEBGL_multisampled_render_to_texture' ? null : extension(name));
    // O quadro soma várias camadas no mesmo alvo; juntar as amostras uma vez, no fim, basta.
    gl.blitFramebuffer = (...a) => { if (!this.composing) blit(...a); };
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, ...attributes });
    this.renderer.autoClear = false;
    // O three.js pode descartar as amostras depois de cada render(); aqui isso apagaria as camadas anteriores.
    this.renderer.getContext().invalidateFramebuffer = () => {};
    this.renderer.toneMapping = THREE.NoToneMapping;      // feito no passe final
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.1, 1000);
    this.camera.matrixAutoUpdate = true;
    this.final = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: finalVertex, fragmentShader: finalFragment,
      uniforms: { tDiffuse: { value: null }, toneMappingExposure: { value: 1 } }, depthTest: false, depthWrite: false }));
    this.heat = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: finalVertex, fragmentShader: heatFragment, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: { uHeat: { value: 0 }, uTime: { value: 0 }, uFlow: { value: new THREE.Vector2(0.5, 0.5) } } }));
    this.warp = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: finalVertex, fragmentShader: warpFragment, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: { uStreak: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uFlow: { value: new THREE.Vector2(0.5, 0.5) } } }));
    this.scale = 1; this.nothing = new THREE.Scene(); this.composing = false;
  }
  /** Ar incandescente à frente da nave; flow = ponto da tela para onde ela se move. */
  drawHeat(heat, time, flow) {
    if (heat <= 0.002) return;
    const u = this.heat.material.uniforms;
    u.uHeat.value = heat; u.uTime.value = time % 1000; u.uFlow.value.set(flow.x, 1 - flow.y);
    this.heat.render(this.renderer);
  }
  /** Rastros de luz da dobra e clarão da travessia; flow = ponto da tela para onde a nave vai. */
  drawWarp(streak, flash, time, flow) {
    if (streak <= 0.002 && flash <= 0.002) return;
    const u = this.warp.material.uniforms;
    u.uStreak.value = streak; u.uFlash.value = flash; u.uTime.value = time % 1000; u.uAspect.value = this.camera.aspect; u.uFlow.value.set(flow.x, 1 - flow.y);
    this.warp.render(this.renderer);
  }
  get exposure() { return this.final.material.uniforms.toneMappingExposure.value; }
  set exposure(v) { this.final.material.uniforms.toneMappingExposure.value = v; }

  configure(profile) {
    this.profile = profile;
    this.renderer.shadowMap.enabled = profile.shadows;
    this.target?.dispose(); this.bloom?.dispose();
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: profile.msaa, depthBuffer: true, stencilBuffer: false, resolveDepthBuffer: false });
    this.bloom = profile.bloom ? new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.55, 4.5) : null;
    this.resize();
  }
  setScale(s) { this.scale = s; this.resize(); }
  resize() {
    if (this.eye) { const { width, height, aspect, fov } = this.eye; this.#size(width, height, 1); this.camera.aspect = aspect; this.camera.fov = this.baseFov = fov; return; }
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const ratio = Math.min(devicePixelRatio || 1, this.profile.pixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.#size(w, h, ratio);
    this.camera.aspect = w / h;
    // Em retrato, abre o campo vertical para manter o horizonte e o painel visíveis.
    this.baseFov = w >= h ? 68 : 88;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }
  #size(w, h, ratio) {
    this.renderWidth = Math.max(2, Math.round(w * ratio * this.scale));
    this.renderHeight = Math.max(2, Math.round(h * ratio * this.scale));
    this.target.setSize(this.renderWidth, this.renderHeight);
    this.bloom?.setSize(this.renderWidth, this.renderHeight);
  }
  /** Modo VR: a imagem passa a ter o tamanho de um olho; null volta à tela. */
  setEye(eye) { this.eye = eye; this.resize(); }
  get pixelsPerRadian() { return this.renderHeight / (2 * Math.tan((this.camera.fov * Math.PI) / 360)); }

  begin() {
    this.composing = true;
    this.renderer.info.reset();
    this.renderer.setRenderTarget(this.target);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear(true, true, false);
  }
  /** Desenha uma camada com seus planos de corte. clear = false continua na profundidade da anterior. */
  layer(scene, near, far, camera = this.camera, clear = true) {
    camera.near = near; camera.far = far;
    if (camera.userData.projection) clipProjection(camera); else camera.updateProjectionMatrix();
    if (clear) this.renderer.clearDepth();
    this.renderer.render(scene, camera);
  }
  /** @param {null|{target:THREE.WebGLRenderTarget, viewport:{x,y,width,height}}} output onde pôr a imagem pronta; null = tela */
  end(output = null) {
    this.composing = false;
    if (this.target.samples) this.renderer.render(this.nothing, this.camera);   // junta as amostras
    if (this.bloom) this.bloom.render(this.renderer, null, this.target, 0, false);
    if (output) { const { x, y, width, height } = output.viewport; output.target.viewport.set(x, y, width, height); output.target.scissor.set(x, y, width, height); output.target.scissorTest = true; }
    this.renderer.setRenderTarget(output?.target ?? null);
    this.final.material.uniforms.tDiffuse.value = this.target.texture;
    this.final.render(this.renderer);
  }
}
