import { DAMAGE_EFFECT, DAMAGE_LEVELS, PARTS } from '../../config/damage.js';

/** Que peça cada volume de colisão representa, na ordem em que `chassis.js` os cria. */
const HULL_PART = ['frontWing', 'body', 'floor', 'frontWing', 'rearWing', 'wheel0', 'wheel1', 'wheel2', 'wheel3'];

/** Estado das peças, de 0 (inteira) a 1 (destruída). */
export class Damage {
  constructor(random = Math.random) {
    this.random = random;
    this.level = 'full';
    this.repair();
  }

  repair() {
    this.frontWing = this.rearWing = this.floor = this.engine = 0;
    this.suspension = [0, 0, 0, 0];
    /** Motor quebrado de vez: o carro precisa abandonar. */
    this.failed = false;
    this.version = (this.version ?? 0) + 1;
  }

  /**
   * Soma uma batida. `severity` é a variação de velocidade (m/s) deste passo; `hull`, o índice do volume atingido.
   * @returns {{ part: string, amount: number, puncture: number | null } | null}
   */
  hit(hull, severity) {
    const { scale, most } = DAMAGE_LEVELS[this.level];
    if (!scale) return null;
    let part = HULL_PART[hull] ?? 'body';
    const wheel = part.startsWith('wheel') ? Number(part.slice(5)) : null;
    if (wheel !== null) part = 'suspension';
    // O casco central é a célula de sobrevivência: quem sofre é o que está em volta.
    if (part === 'body') part = 'floor';
    const { from, to } = PARTS[part];
    const amount = Math.max(0, (severity - from) / (to - from)) * scale;
    let puncture = null;
    if (wheel !== null) {
      const [a, b] = DAMAGE_EFFECT.puncture;
      if (this.random() < ((severity - a) / (b - a)) * scale) puncture = wheel;
    }
    if (amount <= 0 && puncture === null) return null;
    if (part === 'suspension') this.suspension[wheel] = Math.min(most, this.suspension[wheel] + amount);
    else this[part] = Math.min(most, this[part] + amount);
    // Pancada forte atrás passa pela asa e chega ao motor.
    if (part === 'rearWing') this.engine = Math.min(most, this.engine + Math.max(0, (severity - PARTS.engine.from) / (PARTS.engine.to - PARTS.engine.from)) * scale);
    this.version += 1;
    return { part, amount, puncture };
  }

  /** Forte demais para continuar numa corrida. */
  get wrecked() {
    return this.failed || Math.max(...this.suspension) >= 0.95 || this.engine >= 0.95;
  }

  get worst() {
    return Math.max(this.frontWing, this.rearWing, this.floor, this.engine, ...this.suspension);
  }

  get power() {
    return this.failed ? 0 : 1 - DAMAGE_EFFECT.enginePower * this.engine;
  }
}
