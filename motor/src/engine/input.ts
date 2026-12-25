import { clamp } from './math';

const ALIAS: Record<string, string> = { ' ': 'space', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right', control: 'ctrl' };
const norm = (k: string) => { const l = k.toLowerCase(); return ALIAS[l] ?? l; };

/** Teclado, controle (gamepad) e botões de toque numa interface só. */
export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  /** Alavanca virtual na tela, de -1 a 1. */
  stick = { x: 0, y: 0 };
  enabled = false;

  attach(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (!this.enabled || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? '')) return;
      const k = norm(e.key);
      if (['space', 'up', 'down', 'left', 'right'].includes(k)) e.preventDefault();
      if (!e.repeat) this.set(k, true);
    });
    target.addEventListener('keyup', (e) => this.set(norm(e.key), false));
    target.addEventListener('blur', () => this.reset());
  }
  set(k: string, on: boolean) { if (on) { if (!this.down.has(k)) this.pressed.add(k); this.down.add(k); } else this.down.delete(k); }
  reset() { this.down.clear(); this.pressed.clear(); this.stick = { x: 0, y: 0 }; }
  endFrame() { this.pressed.clear(); }

  key(k: string) { return this.down.has(norm(k)); }
  keyDown(k: string) { return this.pressed.has(norm(k)); }
  axis(name: 'horizontal' | 'vertical') {
    const h = name === 'horizontal', on = (...k: string[]) => (k.some((x) => this.down.has(x)) ? 1 : 0);
    const pad = typeof navigator !== 'undefined' && this.enabled ? navigator.getGamepads?.().find((g) => g?.connected) : null;
    const dead = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
    const gp = pad ? (h ? dead(pad.axes[0] ?? 0) : (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0)) : 0;
    return clamp((h ? on('d', 'right') - on('a', 'left') : on('w', 'up') - on('s', 'down')) + (h ? this.stick.x : this.stick.y) + gp, -1, 1);
  }
}
