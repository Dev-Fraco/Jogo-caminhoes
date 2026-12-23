import { HUD_DEFAULT, HUD_ITEMS, HUD_LIMITS, cleanHud } from '../../config/hud.js';

const $ = (id) => document.getElementById(id);
const LABELS = Object.fromEntries(HUD_ITEMS.map((i) => [i.id, i.label]));

/** Editor da tela: toque numa parte para escolher, arraste para mover; tamanho e transparência nas barras. */
export class HudEditor {
  constructor({ scene, settings, layout, toast }) {
    Object.assign(this, { scene, settings, layout, toast });
    this.selected = 'all';
    this.frames = new Map();
  }

  init(listen) {
    this.listen = listen;
    listen($('edit-hud'), 'click', () => this.open());
    listen($('hud-all'), 'click', () => this.#select('all'));
    listen($('hud-size'), 'input', (e) => this.#change({ size: Number(e.target.value) / 100 }));
    listen($('hud-clear'), 'input', (e) => this.#change({ opacity: 1 - Number(e.target.value) / 100 }));
    listen($('hud-reset'), 'click', () => this.#reset());
    listen($('hud-cancel'), 'click', () => this.close(false));
    listen($('hud-save'), 'click', () => this.close(true));
    listen(window, 'resize', () => this.active && this.refresh());
    listen(window, 'keydown', (e) => { if (this.active && e.code === 'Escape') this.close(false); });
    const panel = $('hud-panel');
    this.#drag($('hud-grip'), () => {
      const from = panel.getBoundingClientRect();
      return (dx, dy) => {
        panel.style.left = `${Math.min(innerWidth - from.width, Math.max(0, from.left + dx))}px`;
        panel.style.top = `${Math.min(innerHeight - from.height, Math.max(0, from.top + dy))}px`;
        panel.style.translate = 'none';
      };
    });
  }

  get active() {
    return this.layout.draft !== null;
  }

  open() {
    if (this.scene.replay) return;
    $('settings').close();
    $('menu').hidden = true;
    $('telemetry').hidden = true;
    this.scene.input.release();
    this.paused = this.scene.clock.paused;
    this.scene.clock.paused = true;
    this.layout.draft = structuredClone(this.settings.get('hud'));
    $('hud').dataset.editing = '';
    $('hud-editor').hidden = false;
    $('hud-panel').removeAttribute('style');
    this.selected = 'all';
    this.refresh();
  }

  close(save) {
    const { draft } = this.layout;
    this.layout.draft = null;
    this.scene.clock.paused = this.paused;
    delete $('hud').dataset.editing;
    $('hud-editor').hidden = true;
    if (save) {
      this.settings.set('hud', draft);
      this.toast('Tela guardada');
    }
    this.layout.apply();
  }

  /** Refaz as molduras sobre as partes que estão na tela. */
  refresh() {
    this.layout.apply();
    for (const frame of this.frames.values()) frame.remove();
    this.frames.clear();
    for (const { id } of this.layout.shown) {
      const frame = Object.assign(document.createElement('button'), { type: 'button', className: 'hud-frame' });
      frame.dataset.item = id;
      frame.setAttribute('aria-label', LABELS[id]);
      frame.append(Object.assign(document.createElement('span'), { textContent: LABELS[id] }));
      frame.addEventListener('click', () => this.#select(id));
      this.#drag(frame, () => {
        this.#select(id);
        const { x, y } = this.layout.itemOf(id);
        return (dx, dy) => this.#set(id, { x: x + dx / innerWidth, y: y + dy / innerHeight });
      }, (target, type, handler) => target.addEventListener(type, handler));
      this.frames.set(id, frame);
      $('hud-editor').prepend(frame);
    }
    if (!this.frames.has(this.selected)) this.selected = 'all';
    this.#sync();
  }

  #select(id) {
    this.selected = id;
    this.#sync();
  }

  #change(values) {
    for (const id of this.selected === 'all' ? HUD_ITEMS.map((i) => i.id) : [this.selected]) this.#set(id, values, false);
    this.#sync();
  }

  #set(id, values, sync = true) {
    const { layout } = this;
    layout.draft = cleanHud({ ...layout.draft, [layout.layout]: { ...layout.draft[layout.layout], [id]: { ...layout.itemOf(id), ...values } } });
    if (sync) this.#sync();
  }

  #reset() {
    if (this.selected !== 'all') return this.#set(this.selected, HUD_DEFAULT);
    this.layout.draft = { ...this.layout.draft, [this.layout.layout]: undefined };
    return this.#sync();
  }

  #sync() {
    this.layout.position();
    for (const { id, element } of this.layout.shown) {
      const box = element.getBoundingClientRect();
      const frame = this.frames.get(id);
      Object.assign(frame.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
      frame.classList.toggle('chosen', id === this.selected);
    }
    const all = this.selected === 'all';
    const { size, opacity } = this.layout.itemOf(all ? 'gas' : this.selected);
    $('hud-name').textContent = all ? 'Todos os controles' : LABELS[this.selected];
    $('hud-all').setAttribute('aria-pressed', String(all));
    const [min, max] = HUD_LIMITS.size;
    Object.assign($('hud-size'), { min: min * 100, max: max * 100, value: Math.round(size * 100) });
    Object.assign($('hud-clear'), { min: 0, max: Math.round((1 - HUD_LIMITS.opacity[0]) * 100), value: Math.round((1 - opacity) * 100) });
    $('hud-size-value').textContent = `${Math.round(size * 100)}%`;
    $('hud-clear-value').textContent = `${Math.round((1 - opacity) * 100)}%`;
  }

  /** Arrasto com um dedo; `begin` devolve quem recebe o deslocamento em px. */
  #drag(element, begin, listen = this.listen) {
    let from = null;
    let move = null;
    listen(element, 'pointerdown', (e) => {
      if (from || e.button > 0) return;
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      element.setPointerCapture(e.pointerId);
      move = begin();
    });
    listen(element, 'pointermove', (e) => {
      if (from?.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      // Um toque para escolher nunca é perfeitamente parado: até 5 px não conta como arrasto.
      from.moved ||= Math.hypot(dx, dy) > 5;
      if (from.moved) move(dx, dy);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(element, type, (e) => { if (from?.id === e.pointerId) from = null; });
  }
}
