import { CAMERA_LABELS } from '../render/CameraRig.js';
import { QUALITY } from '../config/quality.js';
import { SETTINGS_SCHEMA } from '../config/settings.js';
import { WHEELS } from '../world/provingGround/layout.js';

const $ = (id) => document.getElementById(id);
const number = (value, digits = 0) =>
  value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const kmh = (ms) => number(ms * 3.6);

const OPTION_LABELS = {
  quality: { auto: 'Automática', ...Object.fromEntries(Object.entries(QUALITY).map(([k, q]) => [k, q.label])) },
  targetFps: { 30: '30 (economiza bateria)', 60: '60' },
  camera: CAMERA_LABELS,
};

/** Interface da Etapa 1: botões dos ensaios, resultados, ajustes e painel de desempenho. */
export class Hud {
  name = 'hud';
  #cleanup = [];
  #age = Infinity;
  #frames = 0;
  #sums = { frame: 0, sim: 0, render: 0 };

  constructor({ settings, storage, bus, clock, loop, physics, graphics, ground }) {
    Object.assign(this, { settings, storage, bus, clock, loop, physics, graphics, ground });
  }

  init() {
    this.#listen($('launch'), 'click', () => this.launch());
    this.#listen($('wheels'), 'click', () => this.ground.sim.releaseWheels());
    this.#listen($('reset'), 'click', () => this.ground.sim.reset());
    this.#listen($('slow'), 'click', () => this.toggleSlowMotion());
    this.#listen($('camera'), 'click', () => this.nextCamera());
    this.#listen($('open-settings'), 'click', () => $('settings').showModal());
    this.#listen($('fullscreen'), 'click', () => this.#toggleFullscreen());
    this.#listen(window, 'keydown', (e) => this.#onKey(e));
    this.#buildSettings();
    this.#cleanup.push(this.bus.on('settings:changed', () => this.#syncSettings()));
    this.#syncSettings();
    $('hud').hidden = false;
  }

  #listen(target, type, handler) {
    target.addEventListener(type, handler);
    this.#cleanup.push(() => target.removeEventListener(type, handler));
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

  nextCamera() {
    const ids = SETTINGS_SCHEMA.camera.options;
    this.settings.set('camera', ids[(ids.indexOf(this.settings.get('camera')) + 1) % ids.length]);
  }

  #onKey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || $('settings').open) return;
    const actions = {
      KeyT: () => this.launch(),
      KeyR: () => this.ground.sim.releaseWheels(),
      Backspace: () => this.ground.sim.reset(),
      KeyL: () => this.toggleSlowMotion(),
      KeyC: () => this.nextCamera(),
    };
    if (!actions[e.code]) return;
    e.preventDefault();
    actions[e.code]();
  }

  async #toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      $('save-note').textContent = 'Este navegador não permite tela cheia aqui.';
    }
  }

  #buildSettings() {
    for (const [key, labels] of Object.entries(OPTION_LABELS)) {
      const select = $(`set-${key}`);
      select.replaceChildren(...SETTINGS_SCHEMA[key].options.map((v) => new Option(labels[v], v)));
      this.#listen(select, 'change', () => {
        this.settings.set(key, SETTINGS_SCHEMA[key].options.find((v) => String(v) === select.value));
      });
    }
    this.#listen($('set-showStats'), 'change', (e) => this.settings.set('showStats', e.target.checked));
    $('save-note').textContent = this.storage.persistent
      ? 'Os ajustes ficam salvos neste aparelho.'
      : 'O navegador bloqueou o armazenamento: os ajustes valem só até fechar.';
  }

  #syncSettings() {
    for (const key of Object.keys(OPTION_LABELS)) $(`set-${key}`).value = String(this.settings.get(key));
    $('set-showStats').checked = this.settings.get('showStats');
    $('stats').hidden = !this.settings.get('showStats');
    $('camera').textContent = `Câmera: ${CAMERA_LABELS[this.settings.get('camera')]}`;
  }

  update(frameDt) {
    const { frameMs, simMs, renderMs } = this.loop.stats;
    this.#frames += 1;
    this.#sums.frame += frameMs;
    this.#sums.sim += simMs;
    this.#sums.render += renderMs;
    this.#age += frameDt;
    // Texto a 5 Hz: reescrever a página a cada quadro custa caro no celular e fica ilegível.
    if (this.#age < 0.2) return;
    this.#showResults();
    if (this.settings.get('showStats')) this.#showStats();
    this.#age = 0;
    this.#frames = 0;
    this.#sums = { frame: 0, sim: 0, render: 0 };
  }

  #showResults() {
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

  #showStats() {
    const n = Math.max(1, this.#frames);
    const { info } = this.graphics.renderer;
    const rows = {
      FPS: number(1000 / Math.max(1, this.#sums.frame / n)),
      Física: `${number(this.#sums.sim / n, 2)} ms`,
      Desenho: `${number(this.#sums.render / n, 2)} ms`,
      Corpos: `${this.physics.awakeCount} de ${this.physics.bodyCount}`,
      Triângulos: number(info.render.triangles),
      Chamadas: number(info.render.calls),
      Qualidade: QUALITY[this.graphics.level].label,
      Resolução: `${number(this.graphics.scale * 100)}%`,
    };
    const list = $('stats');
    if (!list.childElementCount) {
      for (const label of Object.keys(rows)) {
        const dt = document.createElement('dt');
        dt.textContent = label;
        list.append(dt, document.createElement('dd'));
      }
    }
    Object.values(rows).forEach((value, i) => { list.children[i * 2 + 1].textContent = value; });
  }

  dispose() {
    for (const off of this.#cleanup) off();
    this.#cleanup = [];
  }
}
