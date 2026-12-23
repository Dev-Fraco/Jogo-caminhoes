import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineSegments, ShaderMaterial, Vector3 } from 'three';
import { seededRandom } from './textures.js';

const BOX = [34, 16, 34]; // m em volta da câmera
const DROPS = { low: 700, medium: 1200, high: 2200, ultra: 3200 };
const HAZE = { clear: new Color(0xb4c4d2), grey: new Color(0x9aa3aa), storm: new Color(0x7d858b) };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Aparência do tempo: céu, luz, névoa, asfalto molhado e chuva caindo. Só lê o clima; não muda nada nele. */
export class WeatherView {
  constructor({ graphics, materials, weather, level }) {
    Object.assign(this, { graphics, materials, weather });
    const count = DROPS[level] ?? 1200;
    const random = seededRandom(31);
    const seed = new Float32Array(count * 2 * 3);
    const tail = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      const p = [random(), random(), random()];
      seed.set([...p, ...p], i * 6);
      tail[i * 2 + 1] = 1;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(seed, 3));
    g.setAttribute('tail', new BufferAttribute(tail, 1));
    this.count = count;
    this.uniforms = { eye: { value: new Vector3() }, shift: { value: new Vector3() }, streak: { value: new Vector3() }, box: { value: new Vector3(...BOX) }, strength: { value: 0 } };
    const material = new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `attribute float tail; uniform vec3 eye, shift, streak, box; varying float vFade;
        void main() {
          // Cada gota vive numa caixa que anda com a câmera e se repete: a quantidade é fixa em qualquer lugar.
          vec3 p = mod(position * box + shift - eye, box) - box * 0.5;
          float d = length(p.xz);
          vFade = (1.0 - tail) * smoothstep(1.2, 3.0, d) * (1.0 - smoothstep(box.x * 0.3, box.x * 0.5, d));
          gl_Position = projectionMatrix * viewMatrix * vec4(eye + p - streak * tail, 1.0);
        }`,
      fragmentShader: `uniform float strength; varying float vFade;
        void main() { gl_FragColor = vec4(vec3(0.62, 0.68, 0.74), vFade * strength); }`,
    });
    this.rain = new LineSegments(g, material);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    graphics.scene.add(this.rain);
    this.velocity = new Vector3();
    this.previous = null;
    this.refresh();
  }

  /** Aplica o céu já no estado atual, sem transição. */
  refresh() {
    const { graphics, weather } = this;
    this.baked = weather.cloud;
    graphics.setSky(weather.cloud);
    this.#light();
  }

  #light() {
    const { graphics, weather, materials } = this;
    const { cloud, rain } = weather;
    const grey = smooth(0.3, 1, cloud);
    const wet = Math.min(1, rain / 16);
    graphics.setDaylight({ sun: 1 - 0.93 * grey, ambient: 1 + 0.9 * grey * (1 - 0.35 * wet), environment: 1 + 0.8 * grey });
    graphics.scene.backgroundIntensity = 1 - 0.18 * grey - 0.22 * wet;
    const { fog } = graphics.scene;
    fog.color.copy(HAZE.clear).lerp(HAZE.grey, grey).lerp(HAZE.storm, wet);
    fog.near = 600 * (1 - 0.92 * Math.sqrt(wet)) ** 1.2;
    fog.far = 5200 - 4550 * Math.sqrt(wet);
    materials.setWater(weather.water, weather.line);
  }

  update(dt, camera, running = true) {
    const { weather, uniforms } = this;
    // Refazer o céu custa caro: só em degraus que se notam.
    if (Math.abs(weather.cloud - this.baked) > 0.22) this.refresh();
    else this.#light();
    this.rain.visible = weather.rain > 0.15;
    const eye = camera.position;
    if (this.rain.visible && dt > 0) {
      const v = this.velocity;
      if (this.previous && this.previous.distanceTo(eye) < 6) v.lerp(uniforms.eye.value.copy(eye).sub(this.previous).divideScalar(dt), Math.min(1, dt * 8));
      else v.set(0, 0, 0);
      const fall = 9.5;
      const time = running ? dt : 0;
      uniforms.shift.value.y = (uniforms.shift.value.y - fall * time) % BOX[1];
      uniforms.shift.value.x = (uniforms.shift.value.x + 1.1 * time) % BOX[0];
      // O risco é o caminho da gota visto pela câmera durante a exposição.
      uniforms.streak.value.set(1.1 - v.x, -fall - v.y, -v.z).multiplyScalar(0.022);
      uniforms.strength.value = 0.3 + 0.35 * Math.min(1, weather.rain / 14);
      this.rain.geometry.setDrawRange(0, 2 * Math.round(this.count * Math.min(1, 0.25 + weather.rain / 14)));
    }
    (this.previous ??= new Vector3()).copy(eye);
    uniforms.eye.value.copy(eye);
  }

  dispose() {
    this.graphics.scene.remove(this.rain);
    this.rain.geometry.dispose();
    this.rain.material.dispose();
  }
}
