import { AutoDriver } from '../vehicle/AutoDriver.js';

/**
 * Auxílios que ajudam a mão do jogador: freada, acelerador em curva e direção. Só corrigem volante e pedais, com os mesmos
 * comandos que ele tem; não dão aderência nem empurram o carro. A referência é a linha de corrida para a aderência atual.
 */
export class DrivingAids {
  constructor(line, setting) {
    this.line = line;
    this.setting = setting;
    this.guide = new AutoDriver(line);
    this.wish = { steer: 0, throttle: 0, brake: 0 };
  }

  apply(dt, vehicle) {
    const [brake, corner, steer] = ['brakeAssist', 'cornerAssist', 'steerAssist'].map((k) => this.setting(k));
    if (!(brake || corner || steer) || vehicle.telemetry.forward < 6 || vehicle.gear < 1) return;
    const { controls } = vehicle;
    const { guide, wish, line } = this;
    guide.pace = Math.sqrt(vehicle.gripAt(45));
    guide.drive(dt, vehicle, wish);
    const speed = vehicle.telemetry.forward;
    if (guide.s === undefined) return;
    const over = speed - guide.target;
    if (brake && over > 1) {
      // Freia o que falta para a velocidade da curva, um pouco mais tarde do que o piloto automático.
      controls.throttle = 0;
      controls.brake = Math.max(controls.brake, Math.min(0.95, (over - 1) * 0.24));
    }
    const curve = Math.abs(line.sample(line.curvature, guide.s + speed * 0.15));
    if (corner && curve > 0.004) controls.throttle = Math.min(controls.throttle, Math.max(0.12, wish.throttle + 0.12));
    if (steer) {
      // Soma até 45%: puxa para o traçado, e quem insiste no volante continua mandando.
      const share = 0.45 * (1 - 0.6 * Math.abs(controls.steer));
      controls.steer += (wish.steer - controls.steer) * share;
    }
  }
}
