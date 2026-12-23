import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial, Vector3 } from 'three';

const SIZE = { low: 260, medium: 480, high: 900, ultra: 1300 };
const REACH = 170; // m
const WHEELS = [[0.81, 1.853], [-0.81, 1.853], [0.77, -1.547], [-0.77, -1.547]];
const [ahead, left, spot, away] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/** Água levantada pelos pneus, fumaça de borracha e faíscas: partículas num único desenho, com quantidade fixa por qualidade. */
export class ParticleView {
  constructor(level) {
    this.size = SIZE[level] ?? 480;
    const n = this.size;
    this.position = new Float32Array(n * 3);
    this.look = new Float32Array(n * 4); // cor (0 água, 1 fumaça, 2 faísca), tamanho, opacidade, livre
    this.velocity = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.span = new Float32Array(n);
    this.next = 0;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.position, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('look', new BufferAttribute(this.look, 4).setUsage(DynamicDrawUsage));
    this.object = new Points(g, new ShaderMaterial({
      uniforms: { height: { value: 600 }, light: { value: 1 } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 look; uniform float height, light; varying vec4 vTint; varying float vSpark;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          float d = max(0.6, -p.z);
          gl_Position = projectionMatrix * p;
          gl_PointSize = min(height * 0.7, look.y * height * projectionMatrix[1][1] * 0.5 / d);
          vSpark = step(1.5, look.x);
          vec3 tint = look.x < 0.5 ? vec3(0.66, 0.7, 0.74) * light : look.x < 1.5 ? vec3(0.78) * light : vec3(1.0, 0.62, 0.2);
          vTint = vec4(tint, look.z * smoothstep(0.6, 2.5, d));
        }`,
      fragmentShader: `varying vec4 vTint; varying float vSpark;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = vTint.a * (vSpark > 0.5 ? step(r, 0.8) : pow(max(0.0, 1.0 - r), 1.4));
          if (a < 0.004) discard;
          gl_FragColor = vec4(vTint.rgb, a);
        }`,
    }));
    this.object.frustumCulled = false;
    this.object.renderOrder = 5;
    this.debt = new Map();
  }

  #emit(kind, p, v, size, alpha, life) {
    const i = this.next;
    this.next = (i + 1) % this.size;
    this.position.set([p.x, p.y, p.z], i * 3);
    this.velocity.set(v, i * 3);
    this.look.set([kind, size, alpha, alpha], i * 4);
    this.life[i] = this.span[i] = life;
  }

  /** Faíscas de uma batida ou da prancha raspando. */
  sparks(p, velocity, amount) {
    for (let i = 0; i < amount; i += 1) {
      const r = () => (Math.random() - 0.5) * 7;
      this.#emit(2, p, [velocity.x * 0.7 + r(), 1 + Math.random() * 3.5, velocity.z * 0.7 + r()], 0.035 + Math.random() * 0.03, 1, 0.25 + Math.random() * 0.4);
    }
  }

  /**
   * @param {{ state: object, hidden?: boolean }[]} cars
   * @param {number} water lâmina média na pista (mm)
   */
  update(dt, cars, camera, water, running = true) {
    if (!running) return;
    const budget = this.size / 1.1; // partículas por segundo que cabem
    let share = 0;
    const active = [];
    for (const car of cars) {
      if (car.hidden) continue;
      const { state } = car;
      const d = away.subVectors(state.position, camera.position).length();
      if (d > REACH) continue;
      const speed = state.velocity.length();
      const spray = water > 0.04 && speed > 12 ? Math.min(1, (speed - 12) / 45) * Math.min(1, 0.25 + water / 1.2) : 0;
      const smoke = water < 0.15 && speed > 4 ? Math.min(1, Math.max(0, (state.slide ?? 0) - 0.55)) : 0;
      if (!spray && !smoke) continue;
      const weight = (spray + smoke) / (1 + d / 60);
      active.push({ state, speed, spray, smoke, weight, car });
      share += weight;
    }
    for (const a of active) {
      const rate = Math.min(170, (budget * a.weight) / Math.max(1, share));
      let owed = (this.debt.get(a.car) ?? 0) + rate * dt;
      ahead.set(0, 0, 1).applyQuaternion(a.state.quaternion);
      left.set(1, 0, 0).applyQuaternion(a.state.quaternion);
      while (owed > 1) {
        owed -= 1;
        const [x, z] = WHEELS[a.spray ? 2 + (Math.random() < 0.5 ? 0 : 1) : a.state.wheels.reduce((m, w, i, all) => (w.use > all[m].use ? i : m), 0)];
        spot.copy(a.state.position).addScaledVector(left, x + (Math.random() - 0.5) * 0.3).addScaledVector(ahead, z - 0.3 - Math.random() * a.speed * dt);
        spot.y += 0.12;
        const k = a.spray ? 0.42 : 0.25;
        const spread = a.spray ? 2.2 : 1.1;
        const v = [a.state.velocity.x * k + (Math.random() - 0.5) * spread, a.spray ? 1.5 + Math.random() * 3 : 0.5 + Math.random(), a.state.velocity.z * k + (Math.random() - 0.5) * spread];
        if (a.spray) this.#emit(0, spot, v, 0.7 + Math.random() * 0.5, 0.2 * a.spray + 0.05, 0.7 + Math.random() * 0.6);
        else this.#emit(1, spot, v, 0.5, 0.22 * a.smoke + 0.04, 0.9 + Math.random() * 0.7);
      }
      this.debt.set(a.car, owed);
    }
    const { position, velocity, look, life, span } = this;
    let alive = 0;
    for (let i = 0; i < this.size; i += 1) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        look[i * 4 + 2] = 0;
        continue;
      }
      alive += 1;
      const spark = look[i * 4] > 1.5;
      const drag = Math.exp(-dt * (spark ? 0.8 : 1.6));
      for (let k = 0; k < 3; k += 1) position[i * 3 + k] += velocity[i * 3 + k] * dt;
      velocity[i * 3] *= drag;
      velocity[i * 3 + 2] *= drag;
      velocity[i * 3 + 1] = velocity[i * 3 + 1] * drag - (spark ? 9.8 : look[i * 4] < 0.5 ? 1.2 : -0.3) * dt;
      if (!spark) look[i * 4 + 1] += dt * (look[i * 4] < 0.5 ? 2.4 : 1.7);
      look[i * 4 + 2] = look[i * 4 + 3] * (spark ? 1 : life[i] / span[i]);
    }
    this.object.visible = alive > 0;
    if (!alive) return;
    this.object.geometry.attributes.position.needsUpdate = true;
    this.object.geometry.attributes.look.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    for (let i = 0; i < this.size; i += 1) this.look[i * 4 + 2] = 0;
    this.object.geometry.attributes.look.needsUpdate = true;
  }

  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
