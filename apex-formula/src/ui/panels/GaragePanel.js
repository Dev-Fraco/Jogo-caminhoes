import { CAR, DEFAULT_SETUP, SETUP_LIMITS, sanitizeSetup } from '../../config/car.js';
import { SETUP_GROUPS, SETUP_PRESETS, setupChanges } from '../../config/setupGuide.js';
import { COMPOUNDS } from '../../config/tyres.js';
import { Aero } from '../../vehicle/aero.js';
import { number } from '../Hud.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};

/** Garagem: monta um acerto, mostra o que ele rende e guarda vários com nome. */
export class GaragePanel {
  constructor({ scene, settings, toast }) {
    Object.assign(this, { scene, settings, toast });
    this.draft = sanitizeSetup(settings.get('setup'));
    this.group = SETUP_GROUPS[0].id;
  }

  init(listen) {
    this.listen = listen;
    listen($('open-garage'), 'click', () => this.open());
    listen($('garage-apply'), 'click', () => this.apply());
    listen($('garage-load'), 'change', (e) => this.#load(e.target.value));
    listen($('garage-save'), 'click', () => this.#save());
    listen($('garage-delete'), 'click', () => this.#remove());
    listen($('garage-name'), 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.#save(); } });
    const tyres = $('set-tyreChoice');
    tyres.replaceChildren(new Option('Automático', 'auto'), ...Object.entries(COMPOUNDS).map(([id, c]) => new Option(c.label, id)));
    listen(tyres, 'change', () => this.settings.set('tyreChoice', tyres.value));
    $('garage-tabs').replaceChildren(...SETUP_GROUPS.map((g) => {
      const b = make('button', { type: 'button', textContent: g.label });
      b.dataset.group = g.id;
      listen(b, 'click', () => { this.group = g.id; this.#items(); });
      return b;
    }));
  }

  open() {
    const racing = this.scene.race.active && !this.scene.race.weekend.inBox;
    // Durante a corrida mostra o carro como está, com o que foi mudado no volante.
    this.draft = sanitizeSetup(racing ? this.scene.vehicle.setup : this.settings.get('setup'));
    $('garage-locked').hidden = !racing;
    $('garage-apply').disabled = racing;
    $('set-tyreChoice').value = this.settings.get('tyreChoice');
    this.#list();
    this.#items();
    $('menu').hidden = true;
    $('more').setAttribute('aria-expanded', 'false');
    $('garage').showModal();
  }

  apply() {
    const changes = setupChanges(this.draft);
    if (!this.scene.applySetup(this.draft)) return;
    this.settings.set('setup', changes);
    $('garage').close();
    this.toast('Acerto aplicado');
  }

  // --- acertos guardados -----------------------------------------------------------------------------------------

  #list(selected = '') {
    const mine = this.settings.get('setups');
    const group = (label, items) => {
      const g = make('optgroup', { label });
      g.append(...items);
      return g;
    };
    const select = $('garage-load');
    select.replaceChildren(new Option('Escolher acerto', ''), group('Prontos', SETUP_PRESETS.map((p, i) => new Option(p.name, `p${i}`))));
    if (mine.length) select.append(group('Meus', mine.map((s, i) => new Option(s.name, `m${i}`))));
    select.value = selected;
    $('garage-delete').hidden = !selected.startsWith('m');
  }

  #load(id) {
    const source = id.startsWith('p') ? SETUP_PRESETS[Number(id.slice(1))] : this.settings.get('setups')[Number(id.slice(1))];
    $('garage-delete').hidden = !id.startsWith('m');
    if (!source) return;
    this.draft = sanitizeSetup(source.setup);
    if (id.startsWith('m')) $('garage-name').value = source.name;
    this.#items();
  }

  #save() {
    const name = $('garage-name').value.trim();
    if (!name) {
      $('garage-name').focus();
      return;
    }
    const mine = [...this.settings.get('setups')];
    const at = mine.findIndex((s) => s.name === name);
    const entry = { name, setup: setupChanges(this.draft) };
    if (at >= 0) mine[at] = entry;
    else mine.push(entry);
    this.settings.set('setups', mine);
    const saved = this.settings.get('setups').findIndex((s) => s.name === name.slice(0, 24));
    this.#list(saved >= 0 ? `m${saved}` : '');
    this.toast(saved >= 0 ? `Acerto "${name}" guardado` : 'Limite de 20 acertos: apague um antes');
  }

  #remove() {
    const id = $('garage-load').value;
    if (!id.startsWith('m')) return;
    this.settings.set('setups', this.settings.get('setups').filter((_, i) => i !== Number(id.slice(1))));
    this.#list();
  }

  // --- ajustes ---------------------------------------------------------------------------------------------------

  #items() {
    for (const b of $('garage-tabs').children) b.setAttribute('aria-pressed', String(b.dataset.group === this.group));
    const group = SETUP_GROUPS.find((g) => g.id === this.group);
    const rows = group.items.map((item) => this.#row(item.label, item.hint, item.format, SETUP_LIMITS[item.key], item.step, () => this.draft[item.key], (v) => { this.draft[item.key] = v; }, DEFAULT_SETUP[item.key]));
    if (group.id === 'gears') {
      rows.push(...this.draft.gears.map((_, i) => this.#row(
        `${i + 1}ª marcha`, i ? '' : 'Relação maior acelera mais e termina antes. Cada marcha precisa ser mais longa que a anterior.',
        (v) => `${number(v, 2)} · ${number((CAR.engine.limiter / (v * this.draft.finalDrive)) * CAR.rear.radius * 3.6)} km/h`,
        () => [i === 7 ? 3.5 : this.draft.gears[i + 1] + 0.05, i === 0 ? 18 : this.draft.gears[i - 1] - 0.05], 0.05,
        () => this.draft.gears[i], (v) => { this.draft.gears = this.draft.gears.with(i, v); }, DEFAULT_SETUP.gears[i])));
    }
    this.syncs = rows.map((r) => r.sync);
    $('garage-items').replaceChildren(...rows.map((r) => r.element));
    $('garage-items').prepend(make('p', { className: 'note truth', textContent: group.note ?? 'Estes ajustes mudam a física do carro, não só o número na tela.' }));
    $('garage-items').scrollTop = 0;
    this.#sync();
  }

  #row(label, hint, format, limits, step, get, set, normal) {
    const range = () => (typeof limits === 'function' ? limits() : limits);
    const value = make('output');
    const input = make('input', { type: 'range', step: 'any' });
    input.setAttribute('aria-label', label);
    const move = (v) => {
      const [min, max] = range();
      set(Math.min(max, Math.max(min, v)));
      this.#sync();
    };
    const snap = (v) => normal + Math.round((v - normal) / step) * step;
    this.listen(input, 'input', () => move(snap(Number(input.value))));
    const button = (text, name, direction) => {
      const b = make('button', { type: 'button', textContent: text });
      b.setAttribute('aria-label', `${name}: ${label}`);
      this.listen(b, 'click', () => move(snap(get() + direction * step)));
      return b;
    };
    const element = make('div', { className: 'tuner' }, make('span', { textContent: label }), value, button('−', 'Diminuir', -1), input, button('+', 'Aumentar', 1));
    if (hint) element.append(make('p', { className: 'note', textContent: hint }));
    const sync = () => {
      const [min, max] = range();
      const v = get();
      Object.assign(input, { min, max, value: v });
      value.textContent = format(v);
      element.classList.toggle('changed', Math.abs(v - normal) > 1e-9);
    };
    return { element, sync };
  }

  #sync() {
    for (const sync of this.syncs) sync();
    // Números da própria física, a 250 km/h, com o carro na altura do acerto.
    const measure = (setup) => {
      const aero = new Aero(CAR, setup, this.scene.vehicle.downforce);
      const height = (setup.rideHeightFront + setup.rideHeightRear) / 2 - 0.02;
      aero.height = height;
      aero.compute(1 / 120, 0, 250 / 3.6, this.scene.airDensity, height);
      return aero;
    };
    const aero = measure(this.draft);
    const normal = measure(DEFAULT_SETUP);
    const change = (key) => {
      const d = Math.round((aero[key] - normal[key]) / 9.81);
      return d ? ` (${d > 0 ? '+' : '−'}${number(Math.abs(d))})` : '';
    };
    $('garage-aero').textContent = `A 250 km/h: ${number(aero.downforce / 9.81)} kg de pressão${change('downforce')}, ${number(aero.frontShare * 100, 1)}% na frente, ${number(aero.drag / 9.81)} kg de arrasto${change('drag')}`;
  }
}
