import { ADJUSTERS } from '../../config/wheelControls.js';
import { TouchControls } from '../../input/TouchControls.js';
import { formatLap } from '../../race/LapTimer.js';
import { number } from '../Hud.js';
import { CAR } from '../../config/car.js';
import { DriveSettings } from './DriveSettings.js';
import { HudLayout } from '../HudLayout.js';
import { HudEditor } from './HudEditor.js';
import { GaragePanel } from './GaragePanel.js';
import { SystemsPanel } from './SystemsPanel.js';
import { RacePanel } from './RacePanel.js';
import { MenuPanel } from './MenuPanel.js';

const $ = (id) => document.getElementById(id);
const LIGHTS = 12;

/** Painel de pilotagem: marcha, velocidade, giro, tempos, pneus e controles de toque. */
export class DrivePanel {
  constructor({ scene, settings, bus, graphics }) {
    Object.assign(this, { scene, settings, bus, graphics });
    this.options = new DriveSettings({ scene, settings, bus });
    this.race = new RacePanel({ scene, settings, bus, toast: (...args) => this.toast(...args) });
    this.garage = new GaragePanel({ scene, settings, toast: (...args) => this.toast(...args) });
    this.start = new MenuPanel({ scene, settings, graphics, race: this.race, garage: this.garage });
    this.systems = new SystemsPanel({ scene, settings, bus, toast: (...args) => this.toast(...args) });
    this.hudLayout = new HudLayout(settings);
    this.hudEditor = new HudEditor({ scene, settings, layout: this.hudLayout, toast: (...args) => this.toast(...args) });
    this.keys = {
      KeyH: () => this.press('energy'),
      KeyB: () => this.press('drs'),
      KeyJ: () => !scene.replay && this.garage.open(),
      KeyL: () => this.systems.toggle(),
      KeyG: () => this.race.open(),
      KeyE: () => this.shift(1),
      KeyQ: () => this.shift(-1),
      KeyR: () => this.scene.recover(),
      KeyU: () => this.toggleGearbox(),
      KeyP: () => this.toggleAuto(),
      KeyM: () => this.toggleMenu(),
      KeyV: () => (scene.replay ? scene.endReplay() : this.startReplay()),
      KeyN: () => this.press('neutral'),
      KeyF: () => this.press('page'),
      KeyT: () => this.press(`knob${(this.selected + 1) % ADJUSTERS.length}`),
      Comma: () => this.press('minus'),
      Period: () => this.press('plus'),
      Escape: () => (scene.replay ? scene.endReplay() : this.toggleMenu(false)),
    };
  }

  init(listen) {
    const { scene } = this;
    scene.input.attach(listen);
    new TouchControls($('touch'), scene.input).attach(listen);
    listen($('recover'), 'click', () => scene.recover());
    listen($('auto'), 'click', () => this.toggleAuto());
    listen($('more'), 'click', () => this.toggleMenu());
    listen($('neutral'), 'click', () => this.press('neutral'));
    listen($('center-gyro'), 'click', () => this.options.center() && this.toast('Centro marcado'));
    listen($('start-replay'), 'click', () => this.startReplay());
    this.options.onBlocked = () => this.toast('Este aplicativo não libera o sensor: deslize o dedo para virar', '', 5000);
    this.options.init(listen);
    this.race.init(listen);
    this.garage.init(listen);
    this.start.init(listen);
    this.race.onLeave = () => this.start.open();
    this.race.onStart = () => this.start.close();
    this.race.garage = this.garage;
    this.hudLayout.init(listen);
    this.hudEditor.init(listen);
    this.systems.init(listen);
    this.#buildTune(listen);
    this.#wireReplay(listen);
    // Tocar num botão do volante, na câmera do cockpit, aciona aquele botão.
    listen(this.graphics.canvas, 'pointerdown', (e) => {
      if (!['cockpit', 'helmet'].includes(this.settings.get('driveCamera')) || scene.replay || scene.resting) return;
      const box = e.target.getBoundingClientRect();
      const item = scene.view.cockpit.pick(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2, this.graphics.camera, { x: box.width, y: box.height });
      if (item) this.press(item.id);
    });
    this.off = [
      this.bus.on('drive:replay', ({ active }) => this.#showReplay(active)),
      this.bus.on('drive:lap', ({ time, valid }) => !scene.race.active && this.toast(`Volta: ${formatLap(time)}${valid ? '' : ' (anulada)'}`)),
      this.bus.on('drive:sector', ({ sector, time, state }) => sector < 2 && !scene.race.active && this.toast(`Setor ${sector + 1}: ${number(time, 3)}`, state)),
    ];
    listen($('gear-up'), 'click', () => this.shift(1));
    listen($('gear-down'), 'click', () => this.shift(-1));
    // Ao encostar, não ao soltar: marcha não pode esperar o dedo sair. O clique sem dedo é o do leitor de tela.
    for (const [id, direction] of [['shift-up', 1], ['shift-down', -1]]) {
      listen($(id), 'pointerdown', (e) => { e.preventDefault(); this.shift(direction); });
      listen($(id), 'click', (e) => e.detail === 0 && this.shift(direction));
    }
    listen($('gearbox'), 'click', () => this.toggleGearbox());
    listen(window, 'keydown', (e) => this.#volumeKey(e));
    $('lights').replaceChildren(...Array.from({ length: LIGHTS }, () => document.createElement('i')));
    this.lights = [...$('lights').children];
    this.pedalBars = [...document.querySelectorAll('#pedals i')];
    this.sectors = [...document.querySelectorAll('#sectors li')];
    this.tyres = [...document.querySelectorAll('#tyres i')];
    this.#drawMap();
  }

  get selected() {
    return this.scene.view.cockpit.display.selected;
  }

  /** Botões do volante: mesmos comandos para toque, teclado e menu. */
  press(id) {
    const { scene } = this;
    if (scene.replay) return;
    const { display } = scene.view.cockpit;
    if (id === 'neutral') {
      // Tocar de novo sai do neutro: na tela do celular pode não haver botão de marcha à vista.
      if (scene.vehicle.transmission.gear === 0) scene.vehicle.shift(1);
      else {
        if (scene.vehicle.neutral()) display.say('CÂMBIO', 'NEUTRO');
        if (scene.vehicle.assists.automatic) this.toast('Neutro: toque de novo para engatar a primeira');
      }
    } else if (id === 'page') display.page = (display.page + 1) % 3;
    else if (id === 'energy') this.systems.energy();
    else if (id === 'drs') this.systems.drs();
    else if (id === 'plus' || id === 'minus') this.adjust(this.selected, id === 'plus' ? 1 : -1);
    else if (id.startsWith('knob')) {
      display.selected = Number(id.slice(4));
      const a = ADJUSTERS[display.selected];
      display.say(a.label.toUpperCase(), a.format(scene.vehicle.setup[a.key]));
    } else {
      const text = { radio: 'Rádio chega na Etapa 7', box: 'Parada nos boxes chega na Etapa 7' }[id];
      this.toast(text);
    }
    this.#syncTune();
  }

  adjust(index, direction) {
    const text = this.scene.adjust(index, direction);
    this.#syncTune();
    // Quem vê o volante de perto já lê o valor nele.
    if (!['cockpit', 'helmet'].includes(this.settings.get('driveCamera')) && $('menu').hidden) this.toast(`${ADJUSTERS[index].label}: ${text}`);
  }

  toggleGearbox() {
    const automatic = !this.settings.get('automatic');
    this.settings.set('automatic', automatic);
    this.toast(automatic ? 'Câmbio automático' : 'Câmbio manual: você troca as marchas');
  }

  /**
   * Botões de volume como borboletas. O Chrome do Android não entrega essas teclas às páginas; um aplicativo próprio, sim.
   * Só no câmbio manual e na pilotagem, para o volume continuar funcionando no resto do tempo.
   */
  #volumeKey(e) {
    const direction = { AudioVolumeUp: 1, VolumeUp: 1, AudioVolumeDown: -1, VolumeDown: -1 }[e.key];
    if (!direction || this.settings.get('automatic') || this.scene.replay || this.scene.resting || document.querySelector('dialog[open]')) return;
    if (!matchMedia('(pointer: coarse)').matches) return;
    e.preventDefault();
    if (!e.repeat) this.shift(direction);
  }

  toast(text, state = '', time = 2200) {
    const element = $('toast');
    element.textContent = text;
    element.className = state;
    element.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { element.hidden = true; }, time);
  }

  toggleMenu(open = $('menu').hidden) {
    $('menu').hidden = !open;
    $('more').setAttribute('aria-expanded', String(open));
    if (open) this.#syncTune();
  }

  #buildTune(listen) {
    this.tuneValues = ADJUSTERS.map((a, i) => {
      const row = document.createElement('div');
      const name = document.createElement('span');
      const value = document.createElement('output');
      name.textContent = a.label;
      name.title = a.hint;
      const button = (text, label, direction) => {
        const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
        b.setAttribute('aria-label', `${label}: ${a.label}`);
        listen(b, 'click', () => this.adjust(i, direction));
        return b;
      };
      row.append(name, button('−', 'Diminuir', -1), value, button('+', 'Aumentar', 1));
      $('tune').append(row);
      return value;
    });
  }

  #syncTune() {
    ADJUSTERS.forEach((a, i) => { this.tuneValues[i].textContent = a.brief(this.scene.vehicle.setup[a.key]); });
  }

  startReplay() {
    this.toggleMenu(false);
    if (!this.scene.startReplay()) this.toast('Ande um pouco antes de ver o replay');
  }

  #wireReplay(listen) {
    const { scene } = this;
    listen($('replay-exit'), 'click', () => scene.endReplay());
    listen($('replay-play'), 'click', () => {
      const { replay } = scene;
      if (!replay.playing && replay.time >= scene.recorder.duration - 0.05) replay.time = 0;
      replay.playing = !replay.playing;
    });
    listen($('replay-speed'), 'click', () => {
      const speeds = [1, 0.5, 0.25, 2];
      scene.replay.speed = speeds[(speeds.indexOf(scene.replay.speed) + 1) % speeds.length];
    });
    listen($('replay-time'), 'input', (e) => { scene.replay.time = Number(e.target.value); });
  }

  #showReplay(active) {
    $('replay').hidden = !active;
    $('hud').toggleAttribute('data-replay', active);
    if (active) {
      this.liveCamera = this.settings.get('driveCamera');
      $('replay-time').max = this.scene.recorder.duration;
      this.settings.set('driveCamera', 'cinematic');
    } else if (this.liveCamera) this.settings.set('driveCamera', this.liveCamera);
  }

  syncSettings() {
    this.options.sync();
    this.race.sync();
    this.start.sync();
    this.hudLayout.apply();
  }

  shift(direction) {
    if (this.scene.replay) return;
    this.scene.input.used = true;
    this.scene.vehicle.shift(direction);
  }

  toggleAuto() {
    const { scene } = this;
    if (scene.replay) return;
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

  /** Seta e distância da próxima freada: na tela pequena do celular as placas só ficam legíveis já perto. */
  #nextTurn() {
    const { track, corners, here, state, replay } = this.scene;
    const ahead = (c) => track.wrap(c.at - here.s);
    const next = here && here.inside && !replay && state.forward > 5 ? corners.reduce((a, b) => (ahead(a) < ahead(b) ? a : b)) : null;
    const distance = next ? ahead(next) : Infinity;
    const element = $('next-turn');
    element.hidden = distance > 500;
    if (element.hidden) return;
    element.className = next.side < 0 ? 'right' : '';
    element.lastElementChild.textContent = `${Math.ceil(distance / 10) * 10} m`;
  }

  /** A cada quadro: só o que precisa parecer instantâneo. */
  frame(dt) {
    this.start.frame(dt);
    this.options.frame(dt);
    const { vehicle, input, replay, state } = this.scene;
    if (replay) {
      const slider = $('replay-time');
      if (Math.abs(slider.value - replay.time) > 0.02) slider.value = replay.time;
      $('replay-play').textContent = replay.playing ? 'Pausar' : 'Tocar';
      $('replay-speed').textContent = `${number(replay.speed, replay.speed < 0.5 ? 2 : replay.speed % 1 ? 1 : 0)}×`;
    }
    this.pedalBars.forEach((e, i) => { e.style.transform = `scaleY(${(i ? state.throttle : state.brake).toFixed(2)})`; });
    const { limiter } = CAR.engine;
    const from = limiter * 0.8;
    const lit = Math.round((((state.rpm * Math.PI) / 30 - from) / (limiter * 0.975 - from)) * LIGHTS);
    if (lit !== this.lit) {
      this.lit = lit;
      this.lights.forEach((e, i) => e.classList.toggle('on', i < lit));
      $('lights').classList.toggle('full', lit > LIGHTS);
      $('shift-up').classList.toggle('now', lit >= LIGHTS - 1);
    }
    const g = state.gear;
    const gear = g < 0 ? 'R' : g === 0 ? 'N' : String(g);
    if (gear !== this.gear) $('gear').textContent = this.gear = gear;
    const speed = Math.round(Math.abs(state.forward) * 3.6);
    if (speed !== this.speed) $('speed').textContent = this.speed = speed;
    this.#nextTurn();
    if (input.used && !$('drive-hint').hidden) $('drive-hint').hidden = true;
  }

  refresh() {
    const { scene } = this;
    const { timer, here, trace, state } = scene;
    const { delta } = trace;
    $('drive-place').textContent = here ? scene.track.sectionAt(here.s).name : 'Fora da pista';
    $('lap-now').textContent = timer.valid === false ? 'anulada' : formatLap(timer.time);
    $('lap-last').textContent = formatLap(timer.last ?? undefined);
    $('lap-best').textContent = formatLap(timer.best);
    $('lap-delta').textContent = delta === null ? '–' : `${delta > 0 ? '+' : '−'}${number(Math.abs(delta), 2)}`;
    $('lap-delta').className = delta === null ? '' : delta > 0 ? 'slower' : 'best';
    this.sectors.forEach((e, i) => {
      // Durante a volta mostra o que já foi feito nela; antes disso, o da volta anterior, apagado.
      const now = trace.splits[i];
      const value = now?.value ?? trace.lastSectors[i];
      e.textContent = value === null || value === undefined ? `S${i + 1}` : number(value, 1);
      e.className = now?.state ?? '';
    });
    $('rpm').textContent = `${number(Math.round(state.rpm / 50) * 50)} rpm`;
    $('force').textContent = `${number(Math.abs(state.accelLat) / 9.81, 1)} g`;
    state.wheels.forEach((w, i) => {
      // Verde: sobra aderência. Amarelo: no limite. Vermelho: deslizando.
      const state = w.use > 1.25 ? 'loose' : w.use > 0.85 ? 'edge' : '';
      if (this.tyres[i].className !== state) this.tyres[i].className = state;
    });
    const p = state.position;
    const [x, y] = this.toMap(p.x, p.z);
    $('drive-map-dot').setAttribute('cx', x);
    $('drive-map-dot').setAttribute('cy', y);
    this.race.refresh(this.toMap);
    this.systems.refresh();
  }
}
