import { CAR } from '../config/car.js';

const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'throttle', KeyW: 'throttle', ArrowDown: 'brake', KeyS: 'brake',
};
/** Deriva máxima que tecla e botão pedem do pneu dianteiro: um pouco além do pico, para ainda dar para errar. */
const DIGITAL_SLIP = 0.125;

const approach = (value, target, step) => value + Math.min(step, Math.max(-step, target - value));

/**
 * Junta teclado e toque num único comando de volante e pedais.
 *
 * Botão só tem "tudo ou nada". Para o carro continuar pilotável, o comando digital vira um ângulo de volante que cresce
 * aos poucos e para quando o pneu dianteiro chega perto do limite. O que sai daqui é só posição de volante e de pedal.
 */
export class DriverInput {
  constructor() {
    this.held = { left: false, right: false, throttle: false, brake: false };
    this.touch = { left: false, right: false, throttle: 0, brake: 0 };
    this.release();
  }

  attach(listen) {
    listen(window, 'keydown', (e) => this.#key(e, true));
    listen(window, 'keyup', (e) => this.#key(e, false));
    // Sair da janela com a tecla apertada nunca pode deixar o acelerador preso.
    listen(window, 'blur', () => this.release());
    listen(document, 'visibilitychange', () => this.release());
  }

  #key(e, down) {
    const id = KEYS[e.code];
    if (!id || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    this.held[id] = down;
    this.used = true;
  }

  release() {
    for (const k of Object.keys(this.held)) this.held[k] = false;
    Object.assign(this.touch, { left: false, right: false, throttle: 0, brake: 0 });
    this.releases = (this.releases ?? 0) + 1;
    this.direction = 0;
    this.pedal = { throttle: 0, brake: 0 };
  }

  step(dt, vehicle, out = vehicle.controls) {
    const { held, touch, pedal } = this;
    const want = Number(held.left || touch.left) - Number(held.right || touch.right);
    const reversing = want * this.direction < 0;
    this.direction = approach(this.direction, want, dt * (want === 0 ? 5 : reversing ? 7 : 2.6));

    // Ângulo em que a roda dianteira apontaria exatamente para onde o eixo dianteiro está indo.
    const { slide, yawRate, forward } = vehicle.telemetry;
    const speed = Math.max(4, Math.abs(forward));
    const arm = CAR.wheelbase * (1 - CAR.frontWeight);
    const heading = forward > 3 ? Math.atan(Math.tan(slide) + (arm * yawRate) / speed) : 0;
    const max = CAR.steering.maxAngle;
    const ease = Math.min(1, Math.max(0, (speed - 5) / 8)); // em manobra lenta o esterço todo fica disponível
    const span = max + (DIGITAL_SLIP - max) * ease;
    const angle = this.direction > 0 ? Math.max(0, heading * ease + span) : Math.min(0, heading * ease - span);
    out.steer = Math.min(1, Math.max(-1, (Math.abs(this.direction) * angle) / max));

    // Tecla é tudo ou nada, então o pedal sobe em rampa; a barra de toque já é progressiva.
    for (const [id, up] of [['throttle', 3.5], ['brake', 5]]) {
      const key = held[id] ? 1 : 0;
      pedal[id] = approach(pedal[id], key, dt * (key ? up : 9));
      out[id] = Math.max(pedal[id], touch[id]);
    }
    // Parado e sem acelerar, o piloto segura o freio: quase nenhum trecho da pista é plano e o carro rolaria sozinho.
    if (Math.abs(forward) < 0.6 && out.throttle < 0.02) out.brake = Math.max(out.brake, 0.12);
    return out;
  }
}
