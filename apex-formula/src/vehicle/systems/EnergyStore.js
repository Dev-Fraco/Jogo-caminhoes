import { ENERGY, ENERGY_MODES } from '../../config/powertrain.js';

/** Bateria e motor elétrico. Entrega torque no virabrequim e recupera na freada e pelo escape. */
export class EnergyStore {
  constructor() {
    this.enabled = true;
    this.reset();
  }

  reset(level = 0.8) {
    this.charge = ENERGY.capacity * level;
    this.mode = 1;
    /** Potência agora (W): positiva entregando, negativa recuperando. */
    this.power = 0;
  }

  get level() {
    return this.charge / ENERGY.capacity;
  }

  get modeInfo() {
    return ENERGY_MODES[this.mode];
  }

  cycle() {
    this.mode = (this.mode + 1) % ENERGY_MODES.length;
    return this.modeInfo;
  }

  /**
   * @param {number} throttle acelerador que chega ao motor
   * @param {number} rearBrake potência que o freio traseiro está dissipando (W)
   * @param {number} derate 1 = bateria fria o bastante; 0 = protegida por temperatura
   * @returns {number} torque no virabrequim (N·m)
   */
  update(dt, throttle, rearBrake, engineSpeed, speed, derate) {
    if (!this.enabled) return (this.power = 0);
    const { capacity } = ENERGY;
    let give = 0;
    let take = 0;
    if (rearBrake > 0) take = Math.min(ENERGY.harvest, rearBrake) * derate;
    else if (throttle > 0.9) take = ENERGY.exhaust * derate;
    if (throttle > 0.6 && speed > ENERGY.from && this.charge > 0) {
      const wish = [0, this.#balance(speed), 1][this.mode];
      give = ENERGY.deploy * wish * throttle * derate;
      give = Math.min(give, ENERGY.torque * engineSpeed, this.charge / dt);
    }
    // Recarregar: em meia carga o motor a combustão também empurra o gerador.
    if (this.mode === 0 && throttle > 0.15 && speed > ENERGY.from) take += 45e3 * derate;
    this.charge = Math.min(capacity, this.charge + (take * ENERGY.charging - give) * dt);
    this.power = give - take;
    const loaded = this.mode === 0 && rearBrake <= 0 && throttle > 0.15 && speed > ENERGY.from ? 45e3 * derate : 0;
    return engineSpeed > 100 ? (give - loaded) / engineSpeed : 0;
  }

  /** Equilibrado: gasta onde rende mais (saída de curva) e guarda uma reserva. */
  #balance(speed) {
    const [a, b] = ENERGY.taper;
    const fast = Math.min(1, Math.max(0, (b - speed) / (b - a)));
    return fast * Math.min(1, Math.max(0, (this.level - 0.2) / 0.25));
  }
}
