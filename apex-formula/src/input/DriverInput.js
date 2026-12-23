import { CAR } from '../config/car.js';
import { defaultSettings } from '../config/settings.js';
import { shapeAxis, shapePedal, steeringRange } from './shaping.js';

const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'throttle', KeyW: 'throttle', ArrowDown: 'brake', KeyS: 'brake',
};
/** Deriva máxima que tecla e botão pedem do pneu dianteiro: um pouco além do pico, para ainda dar para errar. */
const DIGITAL_SLIP = 0.112;

const approach = (value, target, step) => value + Math.min(step, Math.max(-step, target - value));

/** Inclinação do celular que pede o volante todo, com sensibilidade 1. */
const FULL_TILT = 40;
/** Barra de direção: o volante alcança o dedo em até 0,12 s, para um toque na ponta não virar de uma vez. */
const BAR_RATE = 8;

/**
 * Junta teclado, toque (botões ou faixa de deslizar), giroscópio e volante ou controle USB num único comando de volante e pedais.
 *
 * Botão só tem "tudo ou nada". Para o carro continuar pilotável, o comando digital vira um ângulo de volante que cresce
 * aos poucos e para quando o pneu dianteiro chega perto do limite. O que sai daqui é só posição de volante e de pedal.
 */
export class DriverInput {
  /**
   * @param {{ settings?: { get(key: string): any }, gyro?: import('./GyroSteering.js').GyroSteering, gamepad?: import('./GamepadInput.js').GamepadInput }} devices
   */
  constructor({ settings, gyro = null, gamepad = null } = {}) {
    const defaults = defaultSettings();
    this.setting = settings ? (key) => settings.get(key) : (key) => defaults[key];
    this.gyro = gyro;
    this.gamepad = gamepad;
    this.padActive = false;
    this.held = { left: false, right: false, throttle: false, brake: false };
    this.touch = { left: false, right: false, wheel: null, throttle: 0, brake: 0 };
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
    Object.assign(this.touch, { left: false, right: false, wheel: null, throttle: 0, brake: 0 });
    this.releases = (this.releases ?? 0) + 1;
    this.direction = 0;
    this.loose = 0;
    this.bar = 0;
    this.pedal = { throttle: 0, brake: 0 };
  }

  step(dt, vehicle, out = vehicle.controls) {
    const { held, touch, pedal } = this;
    const { setting } = this;
    const pad = this.#pad(vehicle);
    const want = Number(held.left || touch.left) - Number(held.right || touch.right);
    const reversing = want * this.direction < 0;
    this.direction = approach(this.direction, want, dt * (want === 0 ? 5 * setting('buttonReturn') : (reversing ? 7 : 2.6) * setting('buttonSensitivity')));

    // Ângulo em que a roda dianteira apontaria exatamente para onde o eixo dianteiro está indo.
    const { slide, yawRate, forward } = vehicle.telemetry;
    const speed = Math.max(4, Math.abs(forward));
    const arm = CAR.wheelbase * (1 - CAR.frontWeight);
    const heading = forward > 3 ? Math.atan(Math.tan(slide) + (arm * yawRate) / speed) : 0;
    const max = CAR.steering.maxAngle;
    const ease = Math.min(1, Math.max(0, (speed - 5) / 8)); // em manobra lenta o esterço todo fica disponível
    // Freando, o pneu dianteiro já gasta aderência: pedir a curva toda junto é o que fazia o carro balançar e rodar.
    const slip = DIGITAL_SLIP * (vehicle.assists.stability ? 1 - 0.45 * Math.min(1, out.brake * 1.5) : 1);
    const span = max + (slip - max) * ease;
    // Botão ou tecla apertados mandam; soltos e já no centro, vale o comando analógico em uso.
    const analog = want === 0 && Math.abs(this.direction) < 0.01 ? this.#analog(dt, pad, speed) : null;
    const turn = Math.sign(want || this.direction || analog || 0);

    // Com o auxílio ligado, o comando para de pedir curva quando a traseira começa a sair, e chega a desfazer volante.
    const rear = vehicle.assists.stability ? (turn * (vehicle.wheels[2].slipAngle + vehicle.wheels[3].slipAngle)) / 2 : 0;
    const aim = Math.min(1, Math.max(0, (rear - 0.05) / 0.09)) * ease;
    this.loose += (aim - this.loose) * Math.min(1, dt / 0.03);
    const { loose } = this;
    // Esterço máximo para o lado pedido; negativo é contraesterço.
    const angle = Math.max(loose > 0 ? -max : 0, turn * heading * ease + span * (1 - loose));
    if (analog === null) out.steer = turn * Math.min(1, (Math.abs(this.direction) * angle) / max);
    // O volante USB tem curso e retorno de verdade: quem segura o carro é o jogador.
    else out.steer = vehicle.assists.stability && !this.padActive ? turn * Math.min(Math.abs(analog), angle / max) : analog;
    out.steer = Math.min(1, Math.max(-1, out.steer));

    // Tecla é tudo ou nada, então o pedal sobe em rampa; a barra de toque já é progressiva.
    for (const [id, up] of [['throttle', 3.5], ['brake', 5]]) {
      const key = held[id] ? 1 : 0;
      pedal[id] = approach(pedal[id], key, dt * (key ? up : 9));
      out[id] = Math.max(pedal[id], shapePedal(Math.max(touch[id], pad ? pad[id] : 0), setting(`${id}Sensitivity`)));
    }
    // Parado e sem acelerar, o piloto segura o freio: quase nenhum trecho da pista é plano e o carro rolaria sozinho.
    if (Math.abs(forward) < 0.6 && out.throttle < 0.02) out.brake = Math.max(out.brake, 0.12);
    return out;
  }

  /** O volante USB assume quando é mexido e devolve o comando quando o jogador usa outra coisa. */
  #pad(vehicle) {
    const pad = this.gamepad?.read();
    if (!pad) {
      this.padActive = false;
      return null;
    }
    const { held, touch } = this;
    if (pad.touched) this.padActive = this.used = true;
    else if (held.left || held.right || touch.left || touch.right) this.padActive = false;
    if (pad.up) vehicle.shift(1);
    if (pad.down) vehicle.shift(-1);
    return pad;
  }

  #analog(dt, pad, speed) {
    if (pad && this.padActive) return pad.stick ? pad.steer * steeringRange(speed) : pad.steer;
    const { gyro, setting, touch } = this;
    this.bar = approach(this.bar, touch.wheel ?? 0, dt * BAR_RATE);
    if (touch.wheel !== null || this.bar !== 0) return shapeAxis(this.bar, 0.04, 1.35) * steeringRange(speed);
    if (setting('steerMode') !== 'gyro' || gyro?.state !== 'active') return null;
    const full = FULL_TILT / setting('gyroSensitivity');
    const tilt = gyro.read(dt, setting('gyroCenter')) * (setting('gyroInvert') ? -1 : 1);
    return shapeAxis(tilt / full, setting('gyroDeadzone') / full, setting('gyroResponse')) * steeringRange(speed);
  }
}
