import { PACKED_SIZE, createCarState, packState, readVehicle, unpackState } from '../render/carState.js';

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

  step(dt, vehicle) {
    this.wait -= dt;
    if (this.wait > 1e-9) return;
    this.wait += 1 / this.rate;
    packState(readVehicle(this.scratch, vehicle, 1), this.data, this.head * PACKED_SIZE);
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.capacity, this.count + 1);
  }

  /** @param {number} time segundos desde o começo da gravação */
  read(state, time) {
    if (!this.count) return state;
    const x = Math.min(this.count - 1, Math.max(0, time * this.rate));
    const i = Math.min(Math.max(0, this.count - 2), Math.floor(x));
    const first = this.head - this.count + this.capacity;
    const at = (k) => ((first + Math.min(k, this.count - 1)) % this.capacity) * PACKED_SIZE;
    return unpackState(state, this.data, at(i), at(i + 1), Math.min(1, x - i));
  }
}
