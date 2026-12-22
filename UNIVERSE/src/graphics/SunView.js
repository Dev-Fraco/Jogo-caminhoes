/** Sol: disco com tamanho aparente real, desenhado como quadro voltado para a câmera. */
import * as THREE from 'three';
import { sunFragment, sunVertex } from './shaders/sky.glsl.js';

export class SunView {
  constructor() {
    this.scene = new THREE.Scene();
    this.uniforms = { uTint: { value: new THREE.Color(1, 0.96, 0.90) }, uDisc: { value: 160 }, uGlare: { value: 1 }, uExtent: { value: 1 } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: sunVertex, fragmentShader: sunFragment,
      uniforms: this.uniforms, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  /** @param {number[]} direction ICRF @param {number} distance m @param {number[]} tint transmitância atmosférica */
  update(direction, distance, radius, tint, camera) {
    const ang = Math.asin(Math.min(0.999, radius / distance)), D = 1000, r = Math.tan(ang) * D;
    // O halo tem tamanho angular próprio (óptica do olho), não proporcional ao disco.
    const extent = Math.max(1.6, (Math.tan(0.13) * D) / r + 1);
    this.uniforms.uExtent.value = extent;
    this.uniforms.uGlare.value = Math.min(6, 2.2 * (ang / 0.00465) ** 0.5);
    this.uniforms.uDisc.value = ang > 0.05 ? 30 : 160;
    this.uniforms.uTint.value.setRGB(tint[0], 0.96 * tint[1], 0.90 * tint[2]);
    this.mesh.position.set(direction[0] * D, direction[1] * D, direction[2] * D);
    this.mesh.scale.setScalar(r * extent);
    this.mesh.quaternion.copy(camera.quaternion);
  }
}
