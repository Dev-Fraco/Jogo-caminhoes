/**
 * Interior de um buraco de minhoca: FICÇÃO, sem pretensão de simular relatividade geral. É desenhado pela direção do olhar, não pela
 * tela, então vale para qualquer câmera e para os dois olhos no modo VR. No fim, a saída se abre sobre o céu real do destino.
 */
import * as THREE from 'three';
import { smoothstep } from '../core/vec3.js';
import { NOISE_GLSL } from './shaders/common.glsl.js';

export class TunnelView {
  constructor() {
    this.scene = new THREE.Scene();
    this.uniforms = { uAxes: { value: new THREE.Matrix3() }, uTime: { value: 0 }, uOpen: { value: 0 }, uStart: { value: 0 }, uFrom: { value: new THREE.Color() }, uTo: { value: new THREE.Color() }, uK: { value: 0 } };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec3 vDir; uniform mat3 uAxes; void main(){ vDir = uAxes * position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; varying vec3 vDir; uniform float uTime, uOpen, uStart, uK; uniform vec3 uFrom, uTo;
        ${NOISE_GLSL}
        void main(){
          vec3 d = normalize(vDir); float rho = max(1e-4, length(d.xy)), w = d.z / rho, ahead = atan(rho, d.z);   // w: metros de túnel, em raios
          vec2 c = d.xy / rho; float bend = w * 0.16; c = mat2(cos(bend), sin(bend), -sin(bend), cos(bend)) * c;
          float s = w * 0.55 + uTime * 1.5, far = 1.0 / (1.0 + w * w * 0.035);
          float cloud = vnoise(vec3(c * 1.6 + 20.0, s), 4096.0) * 0.55 + vnoise(vec3(c * 3.7 + 40.0, s * 1.9), 4096.0) * 0.3 + vnoise(vec3(c * 8.5 + 60.0, s * 3.1), 4096.0) * 0.15;
          float streak = pow(vnoise(vec3(c * 26.0 + 90.0, s * 0.8), 4096.0), 7.0) * smoothstep(0.0, 2.5, abs(w) + 0.6) * far;
          vec3 tone = mix(uFrom, uTo, smoothstep(0.1, 0.9, uK + 0.22 * clamp(w, -2.0, 2.0)));
          vec3 col = tone * pow(cloud, 2.4) * 2.1 * far + (tone * 0.5 + 0.5) * streak * 5.0;
          col += tone * 0.10;
          col += (uTo * 0.6 + 0.4) * (exp(-ahead * 9.0) * 1.6 + exp(-ahead * 45.0) * 5.0) * smoothstep(0.0, 0.25, uK);       // luz da saída
          col += (uFrom * 0.6 + 0.4) * exp(-(3.14159 - ahead) * 5.0) * (1.0 - uK);                                            // a entrada fica para trás
          float edge = ahead - uOpen, a = uOpen > 0.0 ? smoothstep(-0.02, 0.05, edge) : 1.0;
          col += (uTo * 0.5 + 0.5) * exp(-abs(edge) * 14.0) * 3.0 * step(0.0001, uOpen);
          gl_FragColor = vec4(col * a * uStart, a);
        }` }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  /** @param {number[]} forward rumo da nave no ICRF @param {{t:number,duration:number}} transit */
  update(forward, transit, from, to, calm) {
    const f = new THREE.Vector3(...forward), r = new THREE.Vector3(0, 0, 1).cross(f); if (r.lengthSq() < 1e-4) r.set(1, 0, 0); r.normalize(); const up = f.clone().cross(r), u = this.uniforms;
    u.uAxes.value.set(r.x, r.y, r.z, up.x, up.y, up.z, f.x, f.y, f.z);
    // Movimento reduzido: o túnel quase para.
    u.uTime.value = transit.t * (calm ? 0.08 : 1); u.uK.value = transit.t / transit.duration; u.uFrom.value.setRGB(...from); u.uTo.value.setRGB(...to);
    u.uStart.value = smoothstep(0, 0.6, transit.t);
    const left = transit.duration - transit.t, k = smoothstep(2.2, 0, left); u.uOpen.value = k * k * 3.3;
  }
  /** A saída já deixa ver o destino? */
  get open() { return this.uniforms.uOpen.value > 0; }
}
