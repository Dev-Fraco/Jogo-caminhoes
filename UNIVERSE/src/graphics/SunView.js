/** Estrela: disco com tamanho aparente real, desenhado como quadro voltado para a câmera. */
import * as THREE from 'three';
import { sunFragment, sunVertex } from './shaders/sky.glsl.js';

const SUN_COLOR = [1, 0.96, 0.90];

export class SunView {
  constructor() {
    this.scene = new THREE.Scene();
    this.uniforms = { uTint: { value: new THREE.Color(1, 0.96, 0.90) }, uDisc: { value: 160 }, uGlare: { value: 1 }, uExtent: { value: 1 }, uGrain: { value: 0 }, uTime: { value: 0 },
      uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uBack: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: sunVertex, fragmentShader: sunFragment,
      uniforms: this.uniforms, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  /** @param {number[]} direction ICRF @param {number} distance m @param {number[]} tint transmitância atmosférica @param {number[]} color cor da estrela */
  update(direction, distance, radius, tint, camera, color = SUN_COLOR, time = 0) {
    const ang = Math.asin(Math.min(0.999, radius / distance)), D = 1000, r = Math.tan(ang) * D;
    // O halo tem tamanho angular próprio (óptica do olho), não proporcional ao disco.
    const extent = Math.max(1.6, (Math.tan(0.13) * D) / r + 1);
    this.uniforms.uExtent.value = extent;
    // De perto o disco enche a vista e o olho se adapta: aparecem a cor e a granulação, e o halo diminui.
    const near = Math.min(1, Math.max(0, Math.log(ang / 0.03) / Math.log(10)));
    this.uniforms.uGlare.value = Math.min(6, 2.2 * (ang / 0.00465) ** 0.5) * (1 - 0.93 * near);
    this.uniforms.uDisc.value = ang < 0.03 ? 160 : 40 * (2.6 / 40) ** near;
    this.uniforms.uTint.value.setRGB(...tint.map((c, i) => c * color[i]));
    this.uniforms.uGrain.value = Math.min(1, Math.max(0, (ang - 0.01) / 0.05)); this.uniforms.uTime.value = time % 10_000;
    this.mesh.position.set(direction[0] * D, direction[1] * D, direction[2] * D);
    this.mesh.scale.setScalar(r * extent);
    this.mesh.quaternion.copy(camera.quaternion);
    const { uRight, uUp, uBack } = this.uniforms;
    uRight.value.set(1, 0, 0).applyQuaternion(camera.quaternion); uUp.value.set(0, 1, 0).applyQuaternion(camera.quaternion); uBack.value.set(...direction).negate();
  }
}
