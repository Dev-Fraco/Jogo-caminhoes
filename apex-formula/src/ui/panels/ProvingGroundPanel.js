import { number } from '../Hud.js';

const $ = (id) => document.getElementById(id);
const kmh = (ms) => number(ms * 3.6);

/** Botões e resultados dos ensaios do campo de provas. */
export class ProvingGroundPanel {
  constructor({ ground, clock }) {
    this.ground = ground;
    this.clock = clock;
    this.keys = {
      KeyT: () => this.launch(),
      KeyR: () => this.ground.sim.releaseWheels(),
      Backspace: () => this.ground.sim.reset(),
      KeyL: () => this.toggleSlowMotion(),
    };
  }

  init(listen) {
    listen($('launch'), 'click', () => this.launch());
    listen($('wheels'), 'click', () => this.ground.sim.releaseWheels());
    listen($('reset'), 'click', () => this.ground.sim.reset());
    listen($('slow'), 'click', () => this.toggleSlowMotion());
  }

  launch() {
    const speed = Number(document.querySelector('input[name=speed]:checked').value) / 3.6;
    if (this.ground.sim.readings.sled.state !== 'ready') this.ground.sim.reset();
    this.ground.sim.launchSled(speed);
  }

  toggleSlowMotion() {
    const slow = this.clock.timeScale === 1;
    this.clock.timeScale = slow ? 0.2 : 1;
    $('slow').setAttribute('aria-pressed', String(slow));
  }

  refresh() {
    const { sled, ramp } = this.ground.sim.readings;
    $('sled-speed').textContent = kmh(sled.speed);
    $('sled-note').textContent = sled.impactSpeed
      ? `Impacto a ${kmh(sled.impactSpeed)} km/h`
      : { ready: 'Pronto para disparar', thrust: 'Foguete ligado', coasting: 'Foguete desligado', stopped: 'Parado' }[sled.state];
    $('ramp-value').textContent = number(ramp.measured, 3);
    const theory = `Teoria: ${number(ramp.theory, 3)}`;
    $('ramp-note').textContent = ramp.state === 'done'
      ? `${theory} · erro ${number(Math.abs(ramp.measured / ramp.theory - 1) * 100, 1)}%`
      : theory;
    $('wheels').disabled = ramp.state !== 'ready';
  }
}
