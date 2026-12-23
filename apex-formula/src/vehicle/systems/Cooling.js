import { BRAKES, COOLING } from '../../config/powertrain.js';
import { lookup } from './curves.js';

/** Temperatura de motor, câmbio e bateria. Quente demais, o componente rende menos e se desgasta. */
export class Cooling {
  constructor() {
    this.reset();
  }

  reset() {
    this.engine = COOLING.engine.start;
    this.gearbox = COOLING.gearbox.start;
    this.battery = COOLING.battery.start;
  }

  /** @param {number} flow ar que chega aos radiadores: 1 livre; menos colado em outro carro */
  update(dt, { engine, gearbox, battery }, speed, air, flow) {
    this.#node('engine', dt, engine, speed * flow, air);
    this.#node('gearbox', dt, gearbox, speed * flow, air);
    this.#node('battery', dt, battery, speed * flow, air);
  }

  #node(id, dt, power, speed, air) {
    const c = COOLING[id];
    this[id] += ((c.heat * power - (c.air + c.perSpeed * speed) * (this[id] - air)) * dt) / c.capacity;
  }

  /** Quanto passou do limite, de 0 a 1. */
  excess(id) {
    const c = COOLING[id];
    return Math.min(1, Math.max(0, (this[id] - c.limit) / c.span));
  }

  /** Rendimento do componente: 1 dentro do limite. */
  factor(id) {
    return 1 - COOLING[id].loss * this.excess(id);
  }
}

/** Disco e pastilha de uma roda. */
export class BrakeState {
  constructor() {
    this.reset();
  }

  reset() {
    this.temperature = BRAKES.start;
    this.wear = 0;
    this.friction = 1;
  }

  update(dt, power, speed, air, water, rate) {
    const b = BRAKES;
    this.temperature += ((power - (b.air + b.perSpeed * speed) * (1 + 0.3 * Math.min(1, water)) * (this.temperature - air)) * dt) / b.capacity;
    this.wear = Math.min(1, this.wear + (power * dt * rate) / (b.life * 1e6));
    this.friction = lookup(b.friction, this.temperature) * (1 - b.wearLoss * this.wear);
  }
}
