/**
 * Embreagem, câmbio sequencial (ré, neutro, 8 marchas) e diferencial de deslizamento limitado.
 *
 * Embreagem e diferencial são resolvidos como atrito seco: calcula-se o torque que igualaria as rotações neste passo
 * e limita-se esse torque à capacidade do componente. Assim eles grudam de verdade, sem vibrar e sem mola artificial.
 */
export class Transmission {
  constructor(car, setup) {
    this.spec = car.transmission;
    this.engineSpec = car.engine;
    this.wheelInertia = car.rear.wheelInertia;
    this.setup = setup;
    this.gear = 1;
    this.target = 1;
    this.timer = 0;
    this.clutch = 0;
    this.locked = false;
  }

  ratioOf(gear) {
    if (gear === 0) return 0;
    if (gear < 0) return -this.spec.reverseRatio * this.setup.finalDrive;
    return this.setup.gears[gear - 1] * this.setup.finalDrive;
  }

  get ratio() {
    return this.ratioOf(this.gear);
  }

  get shifting() {
    return this.timer > 0;
  }

  /** Pede uma marcha. Recusa reduções que estourariam o motor e a ré em movimento. */
  request(gear, wheelSpeed) {
    if (this.shifting || gear === this.gear || gear < -1 || gear > this.setup.gears.length) return false;
    if (gear < 0 && wheelSpeed > 6) return false;
    if (gear > 0 && wheelSpeed < -6) return false;
    if (gear > 0 && gear < this.gear && Math.abs(wheelSpeed) * this.ratioOf(gear) > this.spec.overRev) return false;
    this.upshift = gear > this.gear;
    this.target = gear;
    this.timer = this.upshift ? this.spec.upshiftTime : this.spec.downshiftTime;
    this.duration = this.timer;
    return true;
  }

  /** Avança a troca e devolve o acelerador que o motor deve receber. */
  shiftThrottle(dt, throttle, engine, wheelSpeed) {
    if (!this.shifting) return throttle;
    this.timer -= dt;
    // Na metade do tempo os garfos já moveram a marcha seguinte.
    if (this.timer < this.duration / 2) this.gear = this.target;
    if (this.timer <= 0) this.timer = 0;
    if (this.upshift) return 0;
    // Redução: um toque no acelerador iguala a rotação antes de acoplar.
    return engine.speed < wheelSpeed * this.ratioOf(this.target) ? 0.75 : 0;
  }

  /**
   * Um passo do conjunto. Altera `engine.speed` e devolve o torque em cada roda traseira.
   * @param {{ left: number, right: number }} out
   */
  solve(dt, out, engine, engineTorque, left, right) {
    const { spec, engineSpec, setup } = this;
    const { ratio } = this;
    const ie = engineSpec.inertia;
    let clutchTorque = 0;
    if (ratio === 0 || this.shifting) {
      this.clutch = 0;
      this.locked = false;
    } else {
      const input = ((left + right) / 2) * ratio;
      // Embreagem automática: escorrega na saída e solta antes de o motor apagar.
      const grab = (Math.max(engine.speed, input) - spec.clutchBite) / (spec.clutchFull - spec.clutchBite);
      // Perto da velocidade de acoplar, fecha aos poucos: fechar de uma vez dá um tranco que faz o pneu patinar.
      const engage = (input / spec.clutchBite - 0.95) / 0.4;
      this.clutch = Math.min(1, Math.max(0, grab, engage));
      const inputInertia = spec.gearboxInertia + (2 * this.wheelInertia) / (ratio * ratio);
      const match = (engine.speed - input + (dt * engineTorque) / ie) / (dt * (1 / ie + 1 / inputInertia));
      const capacity = spec.clutchTorque * this.clutch;
      clutchTorque = Math.min(capacity, Math.max(-capacity, match));
      this.locked = clutchTorque === match;
    }
    engine.speed = Math.max(0, engine.speed + (dt * (engineTorque - clutchTorque)) / ie);
    const drive = clutchTorque * ratio * (clutchTorque > 0 ? spec.efficiency : 1);
    const lock = setup.diffPreload + Math.abs(drive) * (clutchTorque > 0 ? setup.diffPower : setup.diffCoast) * 0.5;
    const equal = ((right - left) * this.wheelInertia) / (2 * dt);
    const transfer = Math.min(lock, Math.max(-lock, equal));
    out.left = drive / 2 + transfer;
    out.right = drive / 2 - transfer;
    return out;
  }
}
