import { Quaternion } from 'three';
import { PACKED_SIZE, createCarState, packState, readVehicle, unpackState } from '../render/carState.js';

/** Dos adversários basta o que se vê de fora: posição, giro, esterço, rodas, freio, motor e se está na pista. */
const RIVAL_SIZE = 13;
const [qa, qb] = [new Quaternion(), new Quaternion()];

/** Grava os últimos segundos do carro em memória fixa (cerca de 900 KB para 90 s) e reproduz em qualquer instante. */
export class ReplayRecorder {
  constructor({ seconds = 90, rate = 30 } = {}) {
    this.rate = rate;
    this.capacity = seconds * rate;
    this.data = new Float64Array(this.capacity * PACKED_SIZE);
    this.scratch = createCarState();
    this.clear();
  }

  /** Recolocar o carro na pista começa outra gravação: um salto no meio pareceria defeito. */
  clear() {
    this.head = 0;
    this.count = 0;
    this.wait = 0;
  }

  /** Duração gravada, em segundos. */
  get duration() {
    return Math.max(0, this.count - 1) / this.rate;
  }

  /** @param {{ state: object, hidden: boolean, entrant: object }[]} [rivals] */
  step(dt, vehicle, rivals = []) {
    this.wait -= dt;
    if (this.wait > 1e-9) return;
    this.wait += 1 / this.rate;
    packState(readVehicle(this.scratch, vehicle, 1), this.data, this.head * PACKED_SIZE);
    this.#packRivals(rivals);
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.capacity, this.count + 1);
  }

  #packRivals(rivals) {
    const size = rivals.length * RIVAL_SIZE;
    if (this.stride !== size) {
      this.stride = size;
      this.field = size ? new Float32Array(this.capacity * size) : null;
    }
    rivals.forEach(({ entrant: { vehicle: v, out } }, i) => {
      const o = this.head * size + i * RIVAL_SIZE;
      const p = v.body.translation();
      const q = v.body.rotation();
      this.field.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.wheels[0].steer, v.wheels[2].angle, v.controls.brake, out ? 0 : 1, v.rpm, v.engine.load], o);
    });
  }

  #readRivals(rivals, a, b, t) {
    if (!this.field || this.stride !== rivals.length * RIVAL_SIZE) return;
    const { field } = this;
    rivals.forEach((car, i) => {
      const [x, y] = [a * this.stride + i * RIVAL_SIZE, b * this.stride + i * RIVAL_SIZE];
      const mix = (k) => field[x + k] + (field[y + k] - field[x + k]) * t;
      const { state } = car;
      car.hidden = field[y + 10] === 0 || field[x + 10] === 0;
      // Recolocado na pista entre dois quadros: salta em vez de atravessar o cenário.
      const jump = Math.hypot(field[y] - field[x], field[y + 2] - field[x + 2]) > 15;
      if (jump) state.position.set(field[y], field[y + 1], field[y + 2]);
      else state.position.set(mix(0), mix(1), mix(2));
      state.quaternion.copy(qa.fromArray(field, x + 3).slerp(qb.fromArray(field, y + 3), t));
      state.brake = field[x + 9];
      state.rpm = mix(11);
      state.load = field[x + 12];
      const k = jump ? 0 : this.rate;
      state.velocity.set((field[y] - field[x]) * k, (field[y + 1] - field[x + 1]) * k, (field[y + 2] - field[x + 2]) * k);
      state.forward = state.velocity.length();
      state.wheels.forEach((w, k) => { w.angle = mix(8); w.steer = k < 2 ? mix(7) : 0; });
    });
  }

  /** @param {number} time segundos desde o começo da gravação */
  read(state, time, rivals = []) {
    if (!this.count) return state;
    const x = Math.min(this.count - 1, Math.max(0, time * this.rate));
    const i = Math.min(Math.max(0, this.count - 2), Math.floor(x));
    const first = this.head - this.count + this.capacity;
    const at = (k) => ((first + Math.min(k, this.count - 1)) % this.capacity) * PACKED_SIZE;
    this.#readRivals(rivals, at(i) / PACKED_SIZE, at(i + 1) / PACKED_SIZE, Math.min(1, x - i));
    return unpackState(state, this.data, at(i), at(i + 1), Math.min(1, x - i));
  }
}
