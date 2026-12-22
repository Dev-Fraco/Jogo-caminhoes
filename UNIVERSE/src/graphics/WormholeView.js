/** Boca de um buraco de minhoca: quadro voltado para a câmera. Imagem ilustrativa, não simulação de lente. */
import * as THREE from 'three';

/** Cor da boca conforme o destino, para distinguir uma da outra; as estelares levam a cor da estrela. */
export const TINT = { earth: [0.25, 0.55, 1], saturn: [1, 0.62, 0.22], mars: [1, 0.3, 0.14], neptune: [0.3, 0.34, 1], sol: [1, 0.86, 0.5] };

export class WormholeView {
  constructor() {
    this.scene = new THREE.Scene();
    this.uniforms = { uDisc: { value: 0.6 }, uTime: { value: 0 }, uTint: { value: new THREE.Color() } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; varying vec2 vP; uniform float uDisc, uTime; uniform vec3 uTint;
        float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          float r = length(vP) / uDisc, aa = fwidth(r) + 1e-4;
          float inside = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
          // O céu do outro lado, comprimido na direção da borda.
          vec2 q = vP / uDisc * (0.6 + 0.9 / max(0.12, sqrt(max(0.0, 1.0 - min(r, 0.999) * min(r, 0.999)))));
          float c = cos(uTime * 0.02), s = sin(uTime * 0.02); q = mat2(c, s, -s, c) * q;
          vec2 cell = floor(q * 14.0), f = fract(q * 14.0) - 0.5; float k = h(cell);
          float star = step(0.86, k) * smoothstep(0.13, 0.0, length(f - (vec2(h(cell + 3.1), h(cell + 7.7)) - 0.5) * 0.6)) * (k - 0.8) * 22.0;
          float cloud = n(q * 1.7 + 4.0) * 0.6 + n(q * 4.1) * 0.4;
          vec3 far = uTint * pow(cloud, 2.6) * 1.6 + vec3(star);
          // Anel de luz concentrada na borda e halo.
          float ring = exp(-pow((r - 1.0) * 13.0, 2.0)) * 2.6 + 0.32 * exp(-abs(r - 1.0) * 5.0);
          float fade = smoothstep(1.0, 0.7, length(vP));
          gl_FragColor = vec4((far * inside + mix(uTint, vec3(1.0), 0.12) * ring) * fade, inside);
        }` }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  /** @param {number[]} tint cor linear do outro lado */
  update(direction, distance, radius, tint, camera, time) {
    const D = 1000, r = Math.tan(Math.asin(Math.min(0.998, radius / distance))) * D;
    const extent = Math.max(r * 1.7, 3.2);                // de longe vira um ponto de luz, ainda visível
    this.uniforms.uDisc.value = Math.max(0.12, r / extent); this.uniforms.uTime.value = time % 10_000; this.uniforms.uTint.value.setRGB(...tint);
    this.mesh.position.set(...direction.map((c) => c * D)); this.mesh.scale.setScalar(extent); this.mesh.quaternion.copy(camera.quaternion);
  }
}
