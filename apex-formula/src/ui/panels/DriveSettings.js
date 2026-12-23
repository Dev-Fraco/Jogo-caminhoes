import { SETTINGS_SCHEMA } from '../../config/settings.js';
import { GamepadWizard, WIZARD_STEPS } from '../../input/GamepadInput.js';
import { DRIVE_CAMERA_LABELS } from '../../world/drive/driveCameras.js';
import { number } from '../Hud.js';

const $ = (id) => document.getElementById(id);
const percent = (v) => `${number(v * 100)}%`;
const FORMAT = {
  gyroSensitivity: (v) => `${percent(v)} (volante todo com ${number(40 / v)}°)`, gyroDeadzone: (v) => `${number(v, 1)}°`, gyroResponse: (v) => percent(v),
  buttonSensitivity: percent, buttonReturn: percent, throttleSensitivity: percent, brakeSensitivity: percent,
  shake: percent, volume: percent, fov: (v) => `${v > 0 ? '+' : ''}${number(v)}°`,
};
const GYRO_TEXT = {
  off: 'O sensor está desligado.',
  waiting: 'Procurando o sensor.',
  active: 'Sensor funcionando. Segure o celular como vai jogar e toque em Marcar centro.',
  denied: 'O acesso ao sensor foi negado. Toque em Ligar sensor e permita, ou deslize o dedo na faixa à esquerda.',
  unsupported: 'Este aparelho não tem sensor de orientação. Deslize o dedo na faixa à esquerda.',
  silent: 'O aplicativo onde o jogo está aberto não libera o sensor de movimento, e o jogo não consegue contornar isso. Aqui, deslize o dedo na faixa à esquerda. Para inclinar o celular, abra o link do jogo no Chrome e permita o sensor.',
};

/** Dentro de outro aplicativo (página embutida) não adianta tentar permitir: o bloqueio é dele. */
const gyroText = (state) => (globalThis.top !== globalThis && ['denied', 'unsupported'].includes(state) ? GYRO_TEXT.silent : GYRO_TEXT[state]);

/** Ajustes de direção, câmera e som, com o assistente do volante USB. */
export class DriveSettings {
  constructor({ scene, settings, bus }) {
    Object.assign(this, { scene, settings, bus });
    this.wizard = null;
  }

  init(listen) {
    const { scene, settings } = this;
    this.sliders = [...document.querySelectorAll('.slider')].map((box) => {
      const { key } = box.dataset;
      const rule = key === 'fov' ? { min: -15, max: 20, step: 1 } : SETTINGS_SCHEMA[key];
      const label = document.createElement('label');
      const name = document.createElement('span');
      const value = document.createElement('output');
      name.textContent = box.textContent;
      const input = Object.assign(document.createElement('input'), { type: 'range', min: rule.min, max: rule.max, step: rule.step });
      label.append(name, value, input);
      box.replaceChildren(label);
      listen(input, 'input', () => {
        if (key === 'fov') settings.set('cameraFov', { ...settings.get('cameraFov'), [settings.get('driveCamera')]: Number(input.value) });
        else settings.set(key, Number(input.value));
      });
      return { key, name, value, input };
    });
    listen($('gyro-enable'), 'click', () => scene.gyro.enable());
    listen($('gyro-center'), 'click', () => this.center());
    // Trocar o modo é um toque: serve também para o pedido de permissão do iPhone.
    listen($('set-steerMode'), 'change', (e) => { if (e.target.value === 'gyro') scene.gyro.enable(); });
    listen($('pad-map'), 'click', () => this.#startWizard());
    listen($('pad-skip'), 'click', () => { this.wizard?.skip(); this.#wizardText(); });
    listen($('settings'), 'close', () => { this.wizard = null; });
    this.off = this.bus.on('gyro:state', ({ state }) => {
      this.sync();
      if (state === 'silent') this.onBlocked?.();
    });
  }

  /** Marca a posição atual do celular como volante reto. */
  center() {
    const { gyro } = this.scene;
    if (gyro.state !== 'active') return false;
    this.settings.set('gyroCenter', gyro.tilt);
    return true;
  }

  sync() {
    const { settings, scene } = this;
    for (const { key, name, value, input } of this.sliders) {
      const camera = settings.get('driveCamera');
      const v = key === 'fov' ? settings.get('cameraFov')[camera] ?? 0 : settings.get(key);
      if (key === 'fov') name.textContent = `Campo de visão: ${DRIVE_CAMERA_LABELS[camera].toLowerCase()}`;
      if (document.activeElement !== input) input.value = v;
      value.textContent = FORMAT[key](v);
    }
    const gyro = settings.get('steerMode') === 'gyro';
    $('gyro-options').hidden = !gyro;
    $('button-options').hidden = settings.get('steerMode') !== 'buttons';
    $('gyro-note').textContent = gyroText(scene.gyro.state);
    $('gyro-enable').hidden = ['active', 'waiting'].includes(scene.gyro.state);
    $('gyro-center').hidden = scene.gyro.state !== 'active';
    // A tela só fica sem controle de virar quando o sensor está mesmo respondendo.
    const tilting = gyro && scene.gyro.state === 'active';
    $('hud').dataset.steer = tilting ? 'gyro' : settings.get('steerMode') === 'buttons' ? 'buttons' : 'slide';
    $('center-gyro').hidden = !tilting;
    $('hud').dataset.gears = settings.get('automatic') ? 'automatic' : 'manual';
    $('gearbox').textContent = settings.get('automatic') ? 'Usar câmbio manual' : 'Usar câmbio automático';
    $('hud').dataset.camera = settings.get('driveCamera');
  }

  #pad() {
    return this.scene.gamepad.pads[0] ?? null;
  }

  #startWizard() {
    const pad = this.#pad();
    if (!pad) return;
    this.wizard = new GamepadWizard(pad);
    this.#wizardText();
  }

  #wizardText() {
    const { wizard } = this;
    const step = wizard?.step;
    $('pad-skip').hidden = !step || !['up', 'down'].includes(step.id);
    if (step) $('pad-note').textContent = `${wizard.index + 1} de ${WIZARD_STEPS.length}: ${step.text}.`;
  }

  /** A cada quadro com os ajustes abertos: os controles USB só respondem quando consultados. */
  frame(dt) {
    if (!$('settings').open) return;
    const pad = this.#pad();
    $('pad-map').disabled = !pad;
    if (!pad) {
      this.wizard = null;
      $('pad-skip').hidden = true;
      $('pad-note').textContent = 'Nenhum aparelho encontrado. Conecte e aperte qualquer botão dele.';
      return;
    }
    if (!this.wizard) {
      const known = this.scene.gamepad.mapOf(pad);
      $('pad-note').textContent = `${pad.id.slice(0, 48)}: ${known ? 'pronto para usar.' : 'toque em Configurar para ensinar os comandos.'}`;
      return;
    }
    const before = this.wizard.index;
    const map = this.wizard.update(dt, pad);
    if (map || !this.wizard.step) {
      this.settings.set('gamepads', { ...this.settings.get('gamepads'), [pad.id]: map ?? this.wizard.map });
      this.wizard = null;
      $('pad-skip').hidden = true;
    } else if (this.wizard.index !== before || !$('pad-note').textContent.startsWith(String(before + 1))) this.#wizardText();
  }
}
