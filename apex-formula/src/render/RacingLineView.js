import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from 'three';

const SPACING = 5; // m entre traços
const LENGTH = 2.4;
const WIDTH = 0.26;

/**
 * Traçado ideal pontilhado. Cada traço sabe a velocidade certa naquele ponto; a cor compara com a freada que o carro
 * ainda precisa fazer até ali: verde acelera, amarelo prepara, vermelho freia. Uma chamada de desenho, sem trabalho por quadro.
 */
export class RacingLineView {
  constructor(line) {
    const { track } = line;
    this.length = track.length;
    const count = Math.floor(track.length / SPACING);
    const position = new Float32Array(count * 12);
    const mark = new Float32Array(count * 8);
    const index = new Uint32Array(count * 6);
    const at = (s, side) => {
      const o = line.sample(line.offset, s) + side * WIDTH * 0.5;
      const p = track.point(s, o, {});
      return [p.px, track.roadHeight(s, o) + 0.025, p.pz];
    };
    for (let i = 0; i < count; i += 1) {
      const s = i * SPACING;
      [[s, 1], [s, -1], [s + LENGTH, 1], [s + LENGTH, -1]].forEach(([d, side], k) => {
        position.set(at(d, side), (i * 4 + k) * 3);
        mark.set([s, line.sample(line.speed, s)], (i * 4 + k) * 2);
      });
      const b = i * 4;
      index.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], i * 6);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('mark', new BufferAttribute(mark, 2));
    g.setIndex(new BufferAttribute(index, 1));
    this.uniforms = { at: { value: 0 }, speed: { value: 0 }, pace: { value: 1 }, onlyBraking: { value: 0 }, lap: { value: track.length }, stop: { value: 34 } };
    const material = new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -8, side: 2, toneMapped: false,
      vertexShader: `attribute vec2 mark; uniform float at, speed, pace, lap, stop, onlyBraking; varying vec4 vTint;
        void main() {
          float ahead = mod(mark.x - at + 20.0, lap) - 20.0;
          float goal = mark.y * pace;
          float need = max(0.0, speed * speed - goal * goal) / (2.0 * max(3.0, ahead) * stop);
          vec3 tint = need > 0.8 ? vec3(1.0, 0.09, 0.06) : need > 0.45 ? vec3(1.0, 0.72, 0.05) : vec3(0.12, 0.85, 0.3);
          float shown = onlyBraking > 0.5 ? step(0.45, need) : 1.0;
          vTint = vec4(tint, 0.85 * shown * smoothstep(4.0, 12.0, ahead) * (1.0 - smoothstep(150.0, 230.0, ahead)));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `varying vec4 vTint;
        void main() { if (vTint.a < 0.02) discard; gl_FragColor = vTint; }`,
    });
    this.object = new Mesh(g, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 2;
  }

  /** @param {'off' | 'braking' | 'full'} mode */
  update(mode, s, speed, pace) {
    this.object.visible = mode !== 'off' && s !== undefined;
    if (!this.object.visible) return;
    const u = this.uniforms;
    u.at.value = s;
    u.speed.value = speed;
    u.pace.value = pace;
    u.stop.value = 34 * pace * pace;
    u.onlyBraking.value = Number(mode === 'braking');
  }

  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
