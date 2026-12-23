import { CAR } from '../config/car.js';

/**
 * Piloto automático de demonstração e de ensaio. Usa só os comandos que o jogador tem (volante e pedais):
 * mira um ponto à frente na linha de corrida e segue o perfil de velocidade. Os adversários (Etapa 5) partem daqui.
 */
export class AutoDriver {
  constructor(line, { pace = 1 } = {}) {
    this.line = line;
    this.pace = pace;
    this.reset();
  }

  reset() {
    this.integral = 0;
  }

  /** @returns {{ steer: number, throttle: number, brake: number }} */
  drive(dt, vehicle, out = vehicle.controls) {
    const { line } = this;
    const { track } = line;
    const p = vehicle.body.translation();
    const q = vehicle.body.rotation();
    const here = track.project(p.x, p.z);
    this.s = undefined;
    if (!here) return Object.assign(out, { steer: 0, throttle: 0, brake: 1 });
    this.s = here.s;
    const speed = Math.max(0, vehicle.telemetry.forward);

    // Direção: arco que leva ao ponto visado, com a compensação da deriva dos pneus dianteiros.
    const ahead = 5 + speed * 0.24;
    const s = here.s + ahead;
    const f = track.at(s, (this.frame ??= {}));
    const offset = line.sample(line.offset, s);
    const dx = f.x + f.tz * offset - p.x;
    const dz = f.z - f.tx * offset - p.z;
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const side = dx * fz - dz * fx; // positivo = alvo à esquerda
    const arc = (2 * side) / (dx * dx + dz * dz);
    const lateral = arc * speed * speed;
    const limit = (9.81 * 1.7 + 0.0065 * speed * speed * 1.7) * this.pace * this.pace;
    const slip = Math.max(-0.075, Math.min(0.075, (lateral / limit) * 0.055));
    // Segura a traseira: quando o carro gira mais do que o arco pede, desfaz volante.
    const spin = vehicle.telemetry.yawRate - arc * speed;
    const angle = Math.atan(arc * CAR.wheelbase) + slip - 0.05 * spin;
    out.steer = Math.max(-1, Math.min(1, angle / CAR.steering.maxAngle));

    // Pedais: olha um pouco à frente porque o freio e o pneu demoram a responder.
    const target = Math.min(line.sample(line.speed, here.s + speed * 0.05), line.sample(line.speed, here.s + speed * 0.12)) * this.pace;
    this.target = target;
    const error = target - speed;
    if (error >= -0.4) {
      out.throttle = Math.max(0, Math.min(1, 0.35 + error * 0.45));
      out.brake = 0;
    } else {
      out.throttle = 0;
      out.brake = Math.min(1, (-error - 0.4) * 0.28);
    }
    return out;
  }
}
