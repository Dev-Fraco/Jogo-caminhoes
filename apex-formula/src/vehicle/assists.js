import { tyreGrip } from './tyre.js';

/** Auxílios eletrônicos. Só regulam pedal e pressão de freio; nunca empurram nem giram o carro. */

/**
 * Controle de tração. Parte do acelerador que a carga nos pneus traseiros aguenta em asfalto seco e corrige pelo
 * escorregamento medido; por isso também serve em piso com menos aderência, onde a estimativa inicial erra.
 */
export class TractionControl {
  factor = 1;
  trim = 0.9;

  update(dt, enabled, throttle, use, gripThrottle) {
    if (!enabled || throttle < 0.02) {
      this.trim = Math.min(0.9, this.trim + dt);
      return (this.factor = 1);
    }
    const error = 0.9 - use;
    this.trim = Math.min(1.35, Math.max(0.12, this.trim + dt * (error > 0 ? 1.2 * error : 3.5 * Math.max(-1.5, error))));
    const quick = error < 0 ? 1 + 0.45 * Math.max(-1.2, error) : 1; // reação imediata ao patinar
    const limit = Math.max(0.05, gripThrottle * this.trim * quick);
    return (this.factor = Math.min(1, limit / throttle));
  }
}

/** ABS: limita a pressão de cada roda ao que a carga nela aguenta, corrigindo pelo escorregamento medido. */
export class AntiLock {
  factor = [1, 1, 1, 1];
  trim = [0.85, 0.85, 0.85, 0.85];

  /** @returns {number} torque de freio liberado para a roda */
  update(dt, enabled, i, wheel, torque, speed) {
    if (!enabled || speed < 2.5 || torque < 1) {
      this.trim[i] = Math.min(0.85, this.trim[i] + dt);
      this.factor[i] = 1;
      return torque;
    }
    const error = wheel.slip < 0 ? 0.92 - wheel.use : 0.5;
    this.trim[i] = Math.min(1.1, Math.max(0.1, this.trim[i] + dt * (error > 0 ? 1.5 * error : 4 * Math.max(-1.5, error))));
    const quick = error < 0 ? 1 + 0.5 * Math.max(-1.4, error) : 1;
    // Se a roda já desacelerou demais, o torque precisa ficar abaixo do que o pneu devolve para ela voltar a girar.
    const limit = wheel.load * tyreGrip(wheel.tyre, wheel.load) * wheel.axle.radius * this.trim[i] * quick;
    this.factor[i] = Math.min(1, limit / torque);
    return torque * this.factor[i];
  }
}

/** Câmbio automático opcional. Usa a velocidade do carro, não a das rodas, para não trocar marcha por patinar. */
export function automaticGear({ gear, engineSpeed, groundSpeed, ratioOf, braking, limiter }) {
  if (gear < 1) return gear;
  const at = (g) => (groundSpeed * ratioOf(g)) / limiter; // rotação que a marcha g teria, como fração do limite
  if (gear < 8 && engineSpeed > limiter * 0.955 && at(gear) > 0.88) return gear + 1;
  if (gear > 1 && at(gear - 1) < (braking ? 0.9 : 0.72)) return gear - 1;
  return gear;
}
