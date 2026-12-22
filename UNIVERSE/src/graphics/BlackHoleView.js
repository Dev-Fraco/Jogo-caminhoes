/**
 * Buraco negro sem rotação (Schwarzschild): cada raio de luz é seguido pela curvatura do espaço, em unidades do raio do horizonte.
 * A sombra, o anel de fótons e o céu dobrado em volta saem dessa conta; o disco de gás é ilustrativo.
 */
import * as THREE from 'three';
import { NOISE_GLSL } from './shaders/common.glsl.js';

const EXTENT = 15;                                    // meio lado do quadro, em raios do horizonte
export class BlackHoleView {
  constructor(sky) {
    this.scene = new THREE.Scene();
    this.uniforms = { tSky: sky.tMap, uD: { value: 100 }, uDisc: { value: 1 }, uTime: { value: 0 }, uTint: { value: new THREE.Color(1, 0.7, 0.4) }, uSky: { value: 0.42 }, uHot: { value: 0 },
      uTo: { value: new THREE.Vector3() }, uAxis: { value: new THREE.Vector3(0, 0, 1) }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, defines: { STEPS: 56 }, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; varying vec2 vP; uniform sampler2D tSky; uniform float uD, uDisc, uTime, uSky, uHot; uniform vec3 uTo, uAxis, uRight, uUp, uTint; ${NOISE_GLSL}
        float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        vec3 heavens(vec3 d){
          vec2 u = vec2(fract(0.5 - atan(d.y, d.x) / 6.2831853), asin(clamp(d.z, -1.0, 1.0)) / 3.14159265 + 0.5); vec3 c = textureLod(tSky, u, 0.0).rgb; c = c * c * uSky;
          vec3 a = abs(d); vec2 f = a.z > max(a.x, a.y) ? d.xy / a.z : a.x > a.y ? d.yz / a.x : d.xz / a.y; vec2 g = f * 42.0, i = floor(g); float k = h2(i + dot(sign(d), vec3(3.0, 7.0, 13.0)));
          return c + vec3(1.0, 0.92, 0.82) * step(0.90, k) * smoothstep(0.10, 0.0, length(fract(g) - 0.5 - 0.6 * (vec2(h2(i + 1.3), h2(i + 5.7)) - 0.5))) * (k - 0.88) * 14.0; }
        void main(){
          // Raio da câmera; longe, começa já perto do buraco.
          vec3 dir = normalize(uTo * uD + (uRight * vP.x + uUp * vP.y) * ${EXTENT}.0), p = -uTo * uD; float skip = max(0.0, dot(-p, dir) - 26.0); p += dir * skip;
          vec3 v = dir, X = normalize(cross(abs(uAxis.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), uAxis)), Y = cross(uAxis, X); vec3 h = cross(p, v); float hh = dot(h, h), side = dot(p, uAxis), alpha = 0.0; vec3 light = vec3(0.0); bool eaten = false; float closest = 1e3;
          for (int i = 0; i < STEPS; i++) {
            float r = length(p); closest = min(closest, r); if (r < 1.02) { eaten = true; break; } if (r > 30.0 && dot(p, v) > 0.0) break;
            float dt = clamp(0.16 * (r - 0.6), 0.05, 3.5); vec3 a = -1.5 * hh * p / pow(r, 5.0), v2 = v + a * dt, q = p + (v + v2) * 0.5 * dt; float s2 = dot(q, uAxis);
            if (uDisc > 0.0 && side * s2 < 0.0) {
              vec3 c = mix(p, q, side / (side - s2)); float R = length(c);
              if (R > 2.6 && R < 12.5) {
                float w = 1.0 / pow(R, 1.5), t = uTime * 2.2, ph = atan(dot(c, Y), dot(c, X)), band = 0.0;
                // O gás gira mais depressa perto do buraco: duas camadas de ruído se alternam para o desenho não se enrolar sem fim.
                for (int k = 0; k < 2; k++) { float cyc = fract(t / 40.0 + 0.5 * float(k)), A = ph - w * cyc * 40.0; band += (vnoise(vec3(cos(A) * R * 0.8, sin(A) * R * 0.8, R * 2.4 + float(k) * 17.0), 4096.0) * 0.6 + vnoise(vec3(cos(A) * R * 2.6, sin(A) * R * 2.6, R * 6.0), 4096.0) * 0.4) * (1.0 - abs(2.0 * cyc - 1.0)); }
                float edge = smoothstep(2.6, 3.3, R) * smoothstep(12.5, 6.5, R), heat = pow(3.2 / R, 0.9);
                vec3 way = normalize(cross(uAxis, c)); float b = 0.70 / sqrt(R - 1.0), D = pow(1.0 / (1.0 + b * dot(way, normalize(v))), 3.0) * sqrt(max(0.05, 1.0 - 1.0 / R));    // lado que vem na nossa direção brilha mais
                vec3 col = mix(uTint, vec3(1.0, 0.97, 0.92), clamp(heat * 0.8 - 0.15, 0.0, 1.0)); col = mix(col, vec3(0.75, 0.85, 1.0), uHot * clamp(heat, 0.0, 1.0));
                float dens = edge * (0.18 + 1.25 * band * band) * uDisc, o = 1.0 - exp(-dens * 2.6); light += (1.0 - alpha) * col * dens * heat * D * 3.4; alpha += (1.0 - alpha) * o * 0.85;
              }
            }
            v = v2; p = q; side = s2;
          }
          float r2 = length(vP), fade = smoothstep(1.0, 0.72, r2);
          vec3 back = eaten || closest < 1.5 ? vec3(0.0) : heavens(normalize(v));
          gl_FragColor = vec4((light + (1.0 - alpha) * back) * fade, fade);
        }` }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  setSteps(n) { if (this.mesh.material.defines.STEPS !== n) { this.mesh.material.defines.STEPS = n; this.mesh.material.needsUpdate = true; } }
  /** @param {number[]} direction até o buraco @param {number} distance em raios do horizonte @param {number[]} axis eixo do disco */
  update(direction, distance, hole, axis, tint, up, time, visible) {
    const D = Math.max(1.5, distance), u = this.uniforms, to = new THREE.Vector3(...direction), right = new THREE.Vector3().crossVectors(to, new THREE.Vector3(...up)).normalize(), top = new THREE.Vector3().crossVectors(right, to);
    u.uD.value = D; u.uDisc.value = hole.disc; u.uTime.value = time % 4000; u.uTint.value.setRGB(...tint); u.uHot.value = hole.disc === 1 ? 0.7 : 0; u.uSky.value = 0.42 * visible; u.uTo.value.copy(to); u.uAxis.value.set(...axis); u.uRight.value.copy(right); u.uUp.value.copy(top);
    this.mesh.position.copy(to).multiplyScalar(1000); this.mesh.scale.setScalar((1000 * EXTENT) / D); this.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, top, to.clone().negate()));
  }
}
