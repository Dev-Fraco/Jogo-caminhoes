import { QUALITY } from '../config/quality.js';
import { SETTINGS_SCHEMA } from '../config/settings.js';

const $ = (id) => document.getElementById(id);
export const number = (value, digits = 0) =>
  value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const OPTION_LABELS = {
  quality: { auto: 'Automática', ...Object.fromEntries(Object.entries(QUALITY).map(([k, q]) => [k, q.label])) },
  targetFps: { 30: '30 (economiza bateria)', 60: '60' },
  scene: { drive: 'Interlagos: dirigir', interlagos: 'Interlagos: volta de inspeção', provingGround: 'Campo de provas' },
  racingLine: { off: 'Desligado', braking: 'Só onde frear', full: 'Inteiro' },
  steerMode: { slide: 'Barra: deslizar para os lados', buttons: 'Botões ‹ e ›', gyro: 'Giroscópio (inclinar o celular)' },
};

const CHECKS = ['showStats', 'traction', 'abs', 'stability', 'antiSpin', 'automatic', 'autoDrs', 'brakeAssist', 'cornerAssist', 'steerAssist', 'gyroInvert'];

/** Interface comum a todos os cenários: ajustes, câmera, desempenho. O `panel` traz o que é próprio de cada um. */
export class Hud {
  name = 'hud';
  #cleanup = [];
  #age = Infinity;
  #frames = 0;
  #sums = { frame: 0, sim: 0, render: 0 };

  constructor({ settings, storage, bus, clock, loop, physics, graphics, panel, cameraKey, cameraLabels }) {
    Object.assign(this, { settings, storage, bus, clock, loop, physics, graphics, panel, cameraKey, cameraLabels });
  }

  init() {
    this.panel.init((...args) => this.#listen(...args));
    for (const element of document.querySelectorAll('[data-scene]')) element.hidden = !element.dataset.scene.split(' ').includes(this.settings.get('scene'));
    $('hud').dataset.mode = this.settings.get('scene');
    this.#listen($('camera'), 'click', () => this.nextCamera());
    this.#listen($('open-settings'), 'click', () => $('settings').showModal());
    this.#listen($('fullscreen'), 'click', () => this.#toggleFullscreen());
    this.#listen(window, 'keydown', (e) => this.#onKey(e));
    this.#buildSettings();
    this.#cleanup.push(this.bus.on('settings:changed', async ({ key }) => {
      this.#syncSettings();
      this.panel.syncSettings?.();
      if (key !== 'scene') return;
      // Trocar de cenário recarrega a página: libera toda a memória de vídeo, o que importa no celular.
      await this.settings.pendingSave;
      location.reload();
    }));
    this.panel.syncSettings?.();
    this.#syncSettings();
    $('hud').hidden = false;
  }

  #listen(target, type, handler) {
    target.addEventListener(type, handler);
    this.#cleanup.push(() => target.removeEventListener(type, handler));
  }

  nextCamera() {
    const ids = SETTINGS_SCHEMA[this.cameraKey].options;
    this.settings.set(this.cameraKey, ids[(ids.indexOf(this.settings.get(this.cameraKey)) + 1) % ids.length]);
  }

  #onKey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || document.body.hasAttribute('data-menu')) return;
    const actions = { KeyC: () => this.nextCamera(), ...this.panel.keys };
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
    for (const key of CHECKS) this.#listen($(`set-${key}`), 'change', (e) => this.settings.set(key, e.target.checked));
    this.#listen($('go-drive'), 'click', () => this.settings.set('scene', 'drive'));
    $('save-note').textContent = this.storage.persistent
      ? 'Os ajustes ficam salvos neste aparelho.'
      : 'O navegador bloqueou o armazenamento: os ajustes valem só até fechar.';
  }

  #syncSettings() {
    for (const key of Object.keys(OPTION_LABELS)) $(`set-${key}`).value = String(this.settings.get(key));
    for (const key of CHECKS) $(`set-${key}`).checked = this.settings.get(key);
    $('stats').hidden = !this.settings.get('showStats');
    $('camera').textContent = `Câmera: ${this.cameraLabels[this.settings.get(this.cameraKey)]}`;
  }

  update(frameDt) {
    const { frameMs, simMs, renderMs } = this.loop.stats;
    this.#frames += 1;
    this.#sums.frame += frameMs;
    this.#sums.sim += simMs;
    this.#sums.render += renderMs;
    this.#age += frameDt;
    this.panel.frame?.(frameDt);
    // Texto a 5 Hz: reescrever a página a cada quadro custa caro no celular e fica ilegível.
    if (this.#age < 0.2) return;
    this.panel.refresh();
    if (this.settings.get('showStats')) this.#showStats();
    this.#age = 0;
    this.#frames = 0;
    this.#sums = { frame: 0, sim: 0, render: 0 };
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
