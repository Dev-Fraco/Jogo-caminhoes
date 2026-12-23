/** Motor a combustão: curva de torque, marcha lenta, corte de giro e freio-motor. */
export class Engine {
  constructor(spec) {
    this.spec = spec;
    const [last] = spec.torque.at(-1);
    this.table = new Float32Array(Math.ceil(last / 100) + 1);
    for (let i = 0; i < this.table.length; i += 1) this.table[i] = interpolate(spec.torque, i * 100);
    this.speed = spec.idle;
    this.load = 0;
    this.cut = false;
    this.torque = 0;
    /** Fração da mistura que chega e queima: 0 sem combustível ou com o motor quebrado. */
    this.supply = 1;
    /** Torque da queima, sem descontar atrito: é o que gasta combustível. */
    this.burn = 0;
  }

  get rpm() {
    return (this.speed * 30) / Math.PI;
  }

  /** Torque a pleno acelerador nesta rotação (rad/s). */
  fullTorque(speed) {
    const x = Math.max(0, (speed * 30) / Math.PI / 100);
    const i = Math.min(this.table.length - 2, Math.floor(x));
    return this.table[i] + (this.table[i + 1] - this.table[i]) * Math.min(1, x - i);
  }

  /** Torque líquido no virabrequim. `throttle` já vem com cortes do câmbio e do controle de tração. */
  update(dt, throttle) {
    const { spec } = this;
    this.load += (throttle - this.load) * Math.min(1, dt / spec.response);
    if (this.speed > spec.limiter) this.cut = true;
    else if (this.speed < spec.limiter - spec.limiterBand) this.cut = false;
    const friction = spec.brakeBase + spec.brakePerSpeed * Math.max(0, this.speed);
    let burn = this.cut ? 0 : this.load * (this.fullTorque(this.speed) + friction);
    // Marcha lenta: a injeção mantém a rotação mínima.
    if (this.speed < spec.idle * 1.03) burn = Math.max(burn, friction + (spec.idle - this.speed) * 3);
    this.burn = burn *= this.supply;
    this.torque = burn - friction;
    return this.torque;
  }
}

function interpolate(points, x) {
  for (let i = 1; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    if (x > x1) continue;
    const [x0, y0] = points[i - 1];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points.at(-1)[1];
}
