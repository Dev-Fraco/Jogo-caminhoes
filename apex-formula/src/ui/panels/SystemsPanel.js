import { BRAKES, COOLING, ENERGY_MODES } from '../../config/powertrain.js';
import { PARTS } from '../../config/damage.js';
import { COMPOUNDS } from '../../config/tyres.js';
import { SKIES } from '../../config/weather.js';
import { lapsLeft } from '../../race/strategy.js';
import { number } from '../Hud.js';

const $ = (id) => document.getElementById(id);
const FLAG_TEXT = { yellow: 'Bandeira amarela', blue: 'Bandeira azul: deixe passar', vsc: 'Safety car virtual', chequered: 'Bandeirada' };
const WHEEL_NAMES = ['dianteiro esquerdo', 'dianteiro direito', 'traseiro esquerdo', 'traseiro direito'];
const percent = (v) => `${Math.round(v * 100)}%`;

/** Sistemas do carro no HUD: bateria, DRS, combustível, pneus, bandeiras, alertas e o painel de telemetria. */
export class SystemsPanel {
  constructor({ scene, settings, bus, toast }) {
    Object.assign(this, { scene, settings, bus, toast });
    this.warned = new Set();
  }

  init(listen) {
    listen($('energy'), 'click', () => this.energy());
    listen($('drs-now'), 'click', () => this.drs());
    listen($('open-telemetry'), 'click', () => this.toggle());
    // Em tela baixa o botão Fechar não cabe: tocar no painel fecha.
    listen($('telemetry'), 'click', () => this.toggle(false));
    this.tyres = [...document.querySelectorAll('#tyres i')];
    this.off = [
      this.bus.on('race:flag', ({ flag }) => this.#flag(flag)),
      this.bus.on('race:phase', () => this.#flag('green')),
      this.bus.on('car:damage', ({ car, part, amount, puncture }) => {
        if (car !== this.scene.vehicle) return;
        if (puncture !== null) this.toast(`Pneu ${WHEEL_NAMES[puncture]} furado`, 'slower', 4000);
        else if (amount > 0.08) this.toast(`${PARTS[part].label} danificad${part === 'floor' || part === 'engine' ? 'o' : 'a'}`, 'slower', 3000);
      }),
      this.bus.on('drive:placed', () => this.warned.clear()),
    ];
  }

  energy() {
    if (this.scene.replay) return;
    const mode = this.scene.vehicle.energy.cycle();
    this.scene.view.cockpit.display.say('BATERIA', mode.label.toUpperCase());
    this.toast(`Bateria: ${mode.label.toLowerCase()}`);
    this.refresh();
  }

  drs() {
    const { drs } = this.scene.race.me;
    if (this.scene.replay || !drs) return;
    if (this.settings.get('autoDrs')) this.toast('O DRS abre sozinho; para usar o botão, desligue o auxílio em Ajustes');
    else if (!drs.allowed) this.toast(this.scene.weather.wet ? 'DRS proibido com pista molhada' : 'DRS só nas retas marcadas e, na corrida, a menos de 1 s do carro da frente', '', 3200);
    else drs.wanted = !drs.wanted;
  }

  toggle(open = $('telemetry').hidden) {
    $('telemetry').hidden = !open;
    $('menu').hidden = true;
    $('more').setAttribute('aria-expanded', 'false');
    this.refresh();
  }

  #flag(flag) {
    const e = $('flag');
    e.hidden = !FLAG_TEXT[flag];
    e.className = flag;
    e.textContent = FLAG_TEXT[flag] ?? '';
  }

  /** Cinco vezes por segundo. */
  refresh() {
    const { vehicle, race, weather } = this.scene;
    const { energy, tyres } = vehicle;
    const mode = ENERGY_MODES[energy.mode];
    $('battery').style.setProperty('--level', energy.level.toFixed(3));
    $('battery').dataset.mode = mode.id;
    $('battery-value').textContent = percent(energy.level);
    if ($('energy').dataset.mode !== mode.id) $('energy').replaceChildren(Object.assign(document.createElement('small'), { textContent: 'Bateria' }), mode.short);
    $('energy').dataset.mode = mode.id;
    const { drs } = race.me;
    const open = vehicle.drsOpen;
    const state = open ? 'open' : drs?.allowed ? 'ready' : drs?.zone || !drs?.next ? '' : 'near';
    for (const id of ['drs', 'drs-now']) $(id).className = state;
    $('drs-now').hidden = this.settings.get('autoDrs');
    $('fuel').textContent = `${number(lapsLeft(vehicle.fuel), 1)} v`;
    const { short, color } = COMPOUNDS[vehicle.compound];
    $('compound').textContent = `${short} ${Math.round(100 - Math.max(...tyres.map((t) => t.wear)) * 100)}%`;
    $('compound').style.setProperty('--tone', `#${color.toString(16).padStart(6, '0')}`);
    this.tyres.forEach((e, i) => {
      const t = tyres[i];
      const [cold, hot] = t.spec.window;
      const heat = t.flat ? 'flat' : t.temperature < cold - 12 ? 'cold' : t.temperature > hot ? 'hot' : 'good';
      if (e.dataset.heat !== heat) e.dataset.heat = heat;
    });
    this.#warnings(vehicle, weather);
    if (!$('telemetry').hidden) this.#telemetry(vehicle, weather);
  }

  /** Cada alerta aparece uma vez e só volta se o problema passar e voltar. */
  #warnings({ tyres, cooling, discs, fuel, useFuel }, weather) {
    const list = [
      ['rain', weather.rain > 0.4, 'Começou a chover', ''],
      ['dry', weather.rain < 0.1 && weather.water > 0.05, 'Parou de chover: o trilho seca primeiro', ''],
      ['engine', cooling.excess('engine') > 0.05, 'Motor quente demais: perde potência', 'slower'],
      ['battery', cooling.excess('battery') > 0.1, 'Bateria quente: entrega reduzida', 'slower'],
      ['gearbox', cooling.excess('gearbox') > 0.1, 'Câmbio quente demais', 'slower'],
      ['brakes', Math.max(...discs.map((d) => d.temperature)) > BRAKES.hot, 'Freios quentes demais', 'slower'],
      ['tyres', tyres.some((t) => t.temperature > t.spec.window[1] + 14), 'Pneus superaquecidos', 'slower'],
      ['worn', tyres.some((t) => t.wear > 0.7), 'Pneus no fim', 'slower'],
      ['fuel', useFuel && fuel < 1.6, 'Combustível para uma volta', 'slower'],
    ];
    for (const [id, on, text, state] of list) {
      if (on && !this.warned.has(id)) {
        this.warned.add(id);
        // O primeiro quadro só registra: abrir o jogo já na chuva não é novidade.
        if (this.ready) this.toast(text, state, 3000);
      } else if (!on) this.warned.delete(id);
    }
    this.ready = true;
  }

  #telemetry(v, weather) {
    const tone = (value, warn, bad) => (value >= bad ? 'bad' : value >= warn ? 'warn' : '');
    const cell = (label, value, state = '') => {
      const div = document.createElement('div');
      div.className = state;
      div.append(Object.assign(document.createElement('span'), { textContent: label }), Object.assign(document.createElement('b'), { textContent: value }));
      return div;
    };
    $('telemetry-tyres').replaceChildren(...v.tyres.map((t, i) => {
      const [cold, hot] = t.spec.window;
      const state = t.flat ? 'bad' : t.temperature > hot ? 'bad' : t.temperature < cold - 12 ? 'cold' : t.wear > 0.7 ? 'warn' : '';
      const box = cell(['DE', 'DD', 'TE', 'TD'][i], t.flat ? 'furado' : `${Math.round(t.surface)}° / ${Math.round(t.core)}°`, state);
      const small = document.createElement('small');
      small.append(...[`${number(t.pressure, 2)} bar`, `resta ${Math.round(100 - t.wear * 100)}%`, `freio ${Math.round(v.discs[i].temperature)}°`].map((textContent) => Object.assign(document.createElement('span'), { textContent })));
      box.append(small);
      return box;
    }));
    const parts = [['frontWing', v.damage.frontWing], ['rearWing', v.damage.rearWing], ['floor', v.damage.floor], ['suspension', Math.max(...v.damage.suspension)], ['engine', v.damage.engine]];
    const forecast = weather.forecast;
    $('telemetry-systems').replaceChildren(
      ...['engine', 'gearbox', 'battery'].map((id) => cell(COOLING[id].label, `${Math.round(v.cooling[id])}°`, tone(v.cooling[id], COOLING[id].limit - 6, COOLING[id].limit))),
      cell('Combustível', `${number(v.fuel, 1)} kg`),
      ...parts.map(([id, d]) => cell(PARTS[id].label, d < 0.01 ? 'inteira'.replace(/a$/, ['floor', 'engine'].includes(id) ? 'o' : 'a') : `${Math.round(d * 100)}% de dano`, tone(d, 0.01, 0.4))),
      cell('Vácuo', percent(v.wake)),
      cell('Ar / asfalto', `${Math.round(weather.air)}° / ${Math.round(weather.road)}°`),
      cell('Água na pista', weather.water < 0.02 ? 'seca' : `${number(weather.line, 1)} a ${number(weather.water, 1)} mm`, tone(weather.line, 0.1, 0.8)),
    );
    $('telemetry-sky').textContent = `${SKIES[weather.sky].label}${forecast ? ` · ${SKIES[forecast.sky].label.toLowerCase()} em ${Math.max(1, Math.round(forecast.in / 60))} min` : ''}`;
  }
}
