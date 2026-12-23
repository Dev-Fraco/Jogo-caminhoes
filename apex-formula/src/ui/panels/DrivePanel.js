import { TouchControls } from '../../input/TouchControls.js';
import { formatLap } from '../../race/LapTimer.js';
import { number } from '../Hud.js';
import { CAR } from '../../config/car.js';

const $ = (id) => document.getElementById(id);
const LIGHTS = 12;

/** Painel de pilotagem: marcha, velocidade, giro, tempos, pneus e controles de toque. */
export class DrivePanel {
  constructor({ scene }) {
    this.scene = scene;
    this.keys = {
      KeyE: () => this.shift(1),
      KeyQ: () => this.shift(-1),
      KeyR: () => this.scene.recover(),
      KeyP: () => this.toggleAuto(),
    };
  }

  init(listen) {
    const { scene } = this;
    scene.input.attach(listen);
    new TouchControls($('touch'), scene.input).attach(listen);
    listen($('recover'), 'click', () => scene.recover());
    listen($('auto'), 'click', () => this.toggleAuto());
    listen($('gear-up'), 'click', () => this.shift(1));
    listen($('gear-down'), 'click', () => this.shift(-1));
    $('lights').replaceChildren(...Array.from({ length: LIGHTS }, () => document.createElement('i')));
    this.lights = [...$('lights').children];
    this.tyres = [...document.querySelectorAll('#tyres i')];
    this.#drawMap();
  }

  shift(direction) {
    this.scene.input.used = true;
    this.scene.vehicle.shift(direction);
  }

  toggleAuto() {
    const { scene } = this;
    scene.autopilot = !scene.autopilot;
    scene.input.release();
    scene.input.used = true;
    // Parado de ré o piloto automático não sairia do lugar.
    if (scene.autopilot && scene.vehicle.gear < 1) scene.vehicle.transmission.request(1, 0);
    $('auto').setAttribute('aria-pressed', String(scene.autopilot));
  }

  #drawMap() {
    const { track } = this.scene;
    const [w, h] = [100, 126];
    const minX = Math.min(...track.x);
    const minZ = Math.min(...track.z);
    const scale = Math.min((w - 10) / (Math.max(...track.x) - minX), (h - 10) / (Math.max(...track.z) - minZ));
    this.toMap = (x, z) => [5 + (x - minX) * scale, 5 + (z - minZ) * scale];
    const path = [];
    for (let i = 0; i < track.count; i += 5) path.push(this.toMap(track.x[i], track.z[i]).map((v) => v.toFixed(1)).join());
    $('drive-map-line').setAttribute('points', `${path.join(' ')} ${path[0]}`);
  }

  /** A cada quadro: só o que precisa parecer instantâneo. */
  frame() {
    const { vehicle, input } = this.scene;
    const { limiter } = CAR.engine;
    const from = limiter * 0.8;
    const lit = Math.round(((vehicle.engine.speed - from) / (limiter * 0.975 - from)) * LIGHTS);
    if (lit !== this.lit) {
      this.lit = lit;
      this.lights.forEach((e, i) => e.classList.toggle('on', i < lit));
      $('lights').classList.toggle('full', lit > LIGHTS);
    }
    const g = vehicle.gear;
    const gear = g < 0 ? 'R' : g === 0 ? 'N' : String(g);
    if (gear !== this.gear) $('gear').textContent = this.gear = gear;
    const speed = Math.round(Math.abs(vehicle.telemetry.forward) * 3.6);
    if (speed !== this.speed) $('speed').textContent = this.speed = speed;
    if (input.used && !$('drive-hint').hidden) $('drive-hint').hidden = true;
  }

  refresh() {
    const { scene } = this;
    const { vehicle, timer, here } = scene;
    $('drive-place').textContent = here ? scene.track.sectionAt(here.s).name : 'Fora da pista';
    $('lap-now').textContent = timer.valid === false ? 'anulada' : formatLap(timer.time);
    $('lap-last').textContent = formatLap(timer.last ?? undefined);
    $('lap-best').textContent = formatLap(timer.best);
    $('rpm').textContent = `${number(Math.round(vehicle.rpm / 50) * 50)} rpm`;
    $('force').textContent = `${number(Math.abs(vehicle.telemetry.accelLat) / 9.81, 1)} g`;
    vehicle.wheels.forEach((w, i) => {
      // Verde: sobra aderência. Amarelo: no limite. Vermelho: deslizando.
      const state = w.load < 50 ? 'air' : w.use > 1.25 ? 'slide' : w.use > 0.85 ? 'edge' : '';
      if (this.tyres[i].className !== state) this.tyres[i].className = state;
    });
    const p = vehicle.body.translation();
    const [x, y] = this.toMap(p.x, p.z);
    $('drive-map-dot').setAttribute('cx', x);
    $('drive-map-dot').setAttribute('cy', y);
  }
}
