import { shapeAxis } from './shaping.js';

/** Controle comum, já com a disposição padrão do navegador: alavanca esquerda, gatilhos e botões de ombro. */
const STANDARD = Object.freeze({
  left: { axis: 0, rest: 0, full: -1 }, throttle: { button: 7 }, brake: { button: 6 }, up: { button: 5 }, down: { button: 4 }, stick: true,
});
const pressed = (b) => (typeof b === 'object' ? b.value || Number(b.pressed) : Number(b)) || 0;

/** Curso de um comando: 0 em repouso, 1 no fim; pode passar para o lado negativo se `signed`. */
export function readControl(pad, control, signed = false) {
  if (!control) return 0;
  if (control.button !== undefined) return pressed(pad.buttons[control.button] ?? 0);
  const v = ((pad.axes[control.axis] ?? control.rest) - control.rest) / (control.full - control.rest);
  return Math.min(1, Math.max(signed ? -1 : 0, v));
}

/** Volante e controle USB pela Gamepad API, que só entrega valores quando perguntada. */
export class GamepadInput {
  constructor({ list = () => navigator.getGamepads?.() ?? [], maps = () => ({}) } = {}) {
    this.list = list;
    this.maps = maps;
    this.held = { up: false, down: false };
    this.moved = new Set();
    this.out = { steer: 0, throttle: 0, brake: 0, up: false, down: false, stick: true, touched: false };
  }

  /** Todos os aparelhos ligados. O navegador só os revela depois de um botão apertado. */
  get pads() {
    try {
      return [...this.list()].filter((p) => p?.connected !== false && p);
    } catch {
      return []; // página sem permissão para usar controles
    }
  }

  mapOf(pad) {
    return this.maps()[pad.id] ?? (pad.mapping === 'standard' ? STANDARD : null);
  }

  /** @returns {object | null} comandos do primeiro aparelho configurado, ou null */
  read() {
    const pad = this.pads.find((p) => this.mapOf(p));
    if (!pad) return null;
    const map = this.mapOf(pad);
    const { out } = this;
    // Antes do primeiro movimento o navegador informa zero, que num pedal pode significar "meio curso".
    const pedal = (id) => {
      const c = map[id];
      if (c.axis === undefined) return readControl(pad, c);
      const key = `${pad.id}:${c.axis}`;
      if ((pad.axes[c.axis] ?? 0) !== 0) this.moved.add(key);
      return this.moved.has(key) ? shapeAxis(readControl(pad, c), 0.03) : 0;
    };
    const steer = shapeAxis(readControl(pad, map.left, true), map.stick ? 0.1 : 0.005, map.stick ? 1.6 : 1);
    const throttle = pedal('throttle');
    const brake = pedal('brake');
    out.touched = Math.abs(steer - out.steer) > 0.004 || Math.abs(throttle - out.throttle) > 0.02 || Math.abs(brake - out.brake) > 0.02;
    for (const id of ['up', 'down']) {
      const down = readControl(pad, map[id]) > 0.5;
      out[id] = down && !this.held[id];
      this.held[id] = down;
      out.touched ||= down;
    }
    return Object.assign(out, { steer, throttle, brake, stick: Boolean(map.stick) });
  }
}

/** Passos do assistente que descobre os comandos de um volante desconhecido. */
export const WIZARD_STEPS = Object.freeze([
  { id: 'left', text: 'Gire o volante todo para a esquerda e segure' },
  { id: 'throttle', text: 'Pise fundo no acelerador e segure' },
  { id: 'brake', text: 'Pise fundo no freio e segure' },
  { id: 'up', text: 'Aperte a borboleta ou o botão de subir marcha' },
  { id: 'down', text: 'Aperte a borboleta ou o botão de reduzir marcha' },
]);

/**
 * Descobre qual eixo ou botão o jogador moveu, comparando com o repouso. Cada comando precisa voltar ao repouso
 * antes do seguinte, para o mesmo movimento não valer por dois.
 */
export class GamepadWizard {
  constructor(pad) {
    this.map = {};
    this.index = 0;
    this.rest = snapshot(pad);
    this.peak = null;
  }

  get step() {
    return WIZARD_STEPS[this.index] ?? null;
  }

  skip() {
    this.map[this.step.id] = null;
    this.index += 1;
    this.peak = null;
  }

  /** Chamar a cada quadro; devolve o mapa quando terminar. */
  update(dt, pad) {
    if (!this.step) return this.map;
    const { rest } = this;
    let best = { size: 0 };
    pad.axes.forEach((v, axis) => {
      if (this.uses('axis', axis)) return;
      const size = Math.abs(v - rest.axes[axis]);
      if (size > best.size) best = { size, axis, value: v };
    });
    pad.buttons.forEach((b, button) => {
      if (this.uses('button', button)) return;
      const size = pressed(b) - rest.buttons[button];
      // Pedais e borboletas podem ser botões; o volante é sempre eixo.
      if (this.step.id !== 'left' && size > 0.5 && size * 1.01 > best.size) best = { size: size * 1.01, button };
    });
    const same = this.peak && this.peak.axis === best.axis && this.peak.button === best.button;
    if (best.size > 0.45) {
      if (!same) this.peak = { ...best, time: 0 };
      else if (best.size > this.peak.size + 0.01) Object.assign(this.peak, best, { time: 0 });
      else this.peak.time += dt;
      // Fim de curso: parado no máximo por meio segundo.
      if (this.peak.time > 0.5) {
        const { axis, button, value } = this.peak;
        this.map[this.step.id] = button !== undefined ? { button } : { axis, rest: rest.axes[axis], full: value };
        this.index += 1;
        this.peak = null;
      }
    } else this.peak = null;
    return this.step ? null : this.map;
  }

  uses(kind, index) {
    return Object.values(this.map).some((c) => c && c[kind] === index);
  }
}

const snapshot = (pad) => ({ axes: [...pad.axes], buttons: pad.buttons.map(pressed) });
