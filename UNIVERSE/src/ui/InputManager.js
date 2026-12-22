/**
 * Entrada unificada: teclado + mouse + toque produzem o mesmo ControlInput (core/contracts.js).
 * Comandos de um toque viram eventos no barramento. Nada aqui altera a nave diretamente.
 */
import { clamp } from '../core/vec3.js';

const KEY_COMMANDS = {
  KeyJ: ['command:action'], KeyX: ['command:throttle-zero'], KeyZ: ['command:assist-toggle'], KeyT: ['command:target-next'],
  KeyF: ['command:align-target'], KeyV: ['command:view-toggle'], KeyH: ['command:help-toggle'], KeyG: ['command:launch'], KeyM: ['command:mute-toggle'], KeyN: ['command:labels-toggle'], KeyL: ['command:stand-toggle'], Tab: ['command:map-toggle'], KeyO: ['command:orion-toggle'], KeyB: ['command:stars-toggle'], KeyI: ['command:summary', {}], Digit5: ['command:warp-set', { index: 0 }], Digit6: ['command:warp-set', { index: 1 }], Digit7: ['command:warp-set', { index: 2 }],
  Digit1: ['command:regime', { index: 0 }], Digit2: ['command:regime', { index: 1 }],
  Digit3: ['command:regime', { index: 2 }], Digit4: ['command:regime', { index: 3 }],
};
const FLIGHT_KEYS = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyC', 'Space', 'ShiftLeft', 'ShiftRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ...Object.keys(KEY_COMMANDS)]);

export class InputManager {
  constructor(canvas, bus) {
    this.canvas = canvas; this.bus = bus;
    this.enabled = false;
    this.keys = new Set();
    this.stick = [0, 0];             // manche do mouse: x = guinada, y = arfagem
    this.look = [0, 0];              // olhar livre: guinada, arfagem (rad)
    this.looking = false;
    this.walking = false;            // de pé: teclas movem o corpo e o mouse gira a cabeça
    this.turn = [0, 0];              // giro da cabeça desde o último quadro
    this.touch = { pitch: 0, yaw: 0, roll: 0, lift: 0, strafe: 0, brake: false, throttleSet: null };
    this.#keyboard(); this.#mouse();
  }

  #keyboard() {
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;   // digitando para a ORION
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey || !FLIGHT_KEYS.has(e.code)) return;
      if (e.target instanceof HTMLButtonElement && e.code === 'Space') e.target.blur();
      e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const c = KEY_COMMANDS[e.code];
      if (c) this.bus.emit(c[0], c[1]);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    const release = () => { this.keys.clear(); this.stick = [0, 0]; };
    addEventListener('blur', release);
    document.addEventListener('visibilitychange', () => document.hidden && release());
  }

  #mouse() {
    const { canvas } = this;
    let drag = null;                  // alternativa ao pointer lock: arrastar
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.pointerType === 'touch') return;
      if (e.button === 2) { this.looking = true; canvas.setPointerCapture(e.pointerId); return; }
      if (e.button !== 0) return;
      if (document.pointerLockElement === canvas) return;
      drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId);
      // Promise em navegadores novos; pode ser recusado dentro de iframe — o arraste continua valendo.
      try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* sem suporte */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.enabled || e.pointerType === 'touch') return;
      const locked = document.pointerLockElement === canvas;
      if (this.walking) { if (locked || drag || this.looking) { this.turn[0] -= e.movementX * 0.0026; this.turn[1] -= e.movementY * 0.0026; } }
      else if (this.looking) this.addLook(e.movementX * 0.0028, e.movementY * 0.0028);
      else if (locked) {
        this.stick[0] = clamp(this.stick[0] + e.movementX * 0.0032, -1, 1);
        this.stick[1] = clamp(this.stick[1] - e.movementY * 0.0032, -1, 1);
      } else if (drag) {
        this.stick = [clamp((e.clientX - drag[0]) / 160, -1, 1), clamp((drag[1] - e.clientY) / 160, -1, 1)];
      }
    });
    const up = (e) => {
      if (e.button === 2) this.looking = false;
      else if (drag) { drag = null; if (document.pointerLockElement !== canvas) this.stick = [0, 0]; }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', () => { drag = null; this.looking = false; this.stick = [0, 0]; });
    document.addEventListener('pointerlockchange', () => { this.stick = [0, 0]; });
    canvas.addEventListener('wheel', (e) => { if (this.enabled) { e.preventDefault(); this.wheel = (this.wheel ?? 0) - Math.sign(e.deltaY) * 0.03; } }, { passive: false });
  }

  addLook(dx, dy) {
    if (this.walking) { this.turn[0] += dx; this.turn[1] += dy; return; }
    this.look[0] = clamp(this.look[0] - dx, -2.6, 2.6);
    this.look[1] = clamp(this.look[1] - dy, -1.2, 1.3);
  }

  /** Comandos de quem anda pela nave. O giro acumulado é zerado a cada leitura. */
  sampleWalk(dt) {
    const k = (c) => (this.keys.has(c) ? 1 : 0), t = this.touch, turn = this.turn;
    this.turn = [0, 0];
    return { x: clamp(k('KeyD') - k('KeyA') + t.yaw, -1, 1), z: clamp(k('KeyW') - k('KeyS') - t.pitch, -1, 1), run: !!(k('ShiftLeft') || k('ShiftRight')),
      yaw: turn[0] + (k('ArrowLeft') - k('ArrowRight')) * 1.8 * dt, pitch: turn[1] + (k('ArrowUp') - k('ArrowDown')) * 1.2 * dt };
  }
  /** Comandos de voo em repouso: a nave segue sozinha enquanto o piloto anda. */
  static idle() { return { pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, throttleRate: 0, throttleSet: null, brake: false }; }

  /** @returns {import('../core/contracts.js').ControlInput} */
  sample(dt, throttle) {
    const k = (c) => (this.keys.has(c) ? 1 : 0), t = this.touch;
    // O manche do mouse volta sozinho ao centro; o olhar livre também, ao soltar.
    const locked = document.pointerLockElement === this.canvas;
    if (locked) { const d = Math.exp(-dt * 1.6); this.stick = this.stick.map((s) => s * d); }
    if (!this.looking) { const d = Math.exp(-dt * 5); this.look = this.look.map((s) => (Math.abs(s) < 1e-3 ? 0 : s * d)); }
    const curve = (x) => (Math.abs(x) < 0.04 ? 0 : Math.sign(x) * ((Math.abs(x) - 0.04) / 0.96) ** 1.5);
    let throttleSet = t.throttleSet;
    if (this.wheel) { throttleSet = clamp(throttle + this.wheel, 0, 1); this.wheel = 0; }
    const m = (a) => clamp(a, -1, 1);
    return {
      pitch: m(k('ArrowDown') - k('ArrowUp') + curve(this.stick[1]) + t.pitch),
      yaw: m(k('ArrowRight') - k('ArrowLeft') + curve(this.stick[0]) + t.yaw),
      roll: m(k('KeyE') - k('KeyQ') + t.roll),
      strafe: m(k('KeyD') - k('KeyA') + t.strafe),
      lift: m(k('KeyR') - k('KeyC') + t.lift),
      throttleRate: k('KeyW') - k('KeyS'),
      throttleSet,
      brake: !!k('Space') || t.brake,
    };
  }
}
