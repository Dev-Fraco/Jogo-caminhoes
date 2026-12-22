/** Controles de toque: joystick de atitude, alavanca de potência, botões mantidos e olhar por arraste. */
import { clamp } from '../core/vec3.js';

export class TouchControls {
  constructor(input, bus, canvas) {
    this.input = input; this.bus = bus;
    this.root = document.getElementById('touch');
    this.#joystick(); this.#throttle(); this.#holds(); this.#look(canvas);
  }
  enable(on) { this.root.hidden = !on; document.documentElement.classList.toggle('is-touch', on); }

  #track(el, { start, move, end }) {
    let id = null;
    el.addEventListener('pointerdown', (e) => { if (id !== null) return; e.preventDefault(); id = e.pointerId; el.setPointerCapture(id); start?.(e); move?.(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move?.(e); });
    const stop = (e) => { if (e.pointerId === id) { id = null; end?.(e); } };
    el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
    el.addEventListener('lostpointercapture', stop);
  }

  #joystick() {
    const pad = document.getElementById('stick'), knob = pad.firstElementChild, t = this.input.touch;
    const curve = (x) => Math.sign(x) * Math.abs(x) ** 1.5;
    this.#track(pad, {
      move: (e) => {
        const r = pad.getBoundingClientRect(), R = r.width / 2;
        let x = (e.clientX - r.left - R) / (R * 0.75), y = (e.clientY - r.top - R) / (R * 0.75);
        const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
        knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
        t.yaw = curve(x); t.pitch = curve(y);           // puxar para baixo levanta o nariz
      },
      end: () => { knob.style.transform = ''; t.yaw = t.pitch = 0; },
    });
  }
  #throttle() {
    const bar = document.getElementById('throttle'), t = this.input.touch;
    this.#track(bar, {
      move: (e) => { const r = bar.getBoundingClientRect(); const v = clamp(1 - (e.clientY - r.top - 14) / (r.height - 28), 0, 1); t.throttleSet = v < 0.03 ? 0 : v; },
      end: () => { t.throttleSet = null; },
    });
    this.fill = bar.firstElementChild;
  }
  #holds() {
    const t = this.input.touch;
    for (const b of this.root.querySelectorAll('[data-hold]')) {
      const [axis, v] = b.dataset.hold.split(':');
      this.#track(b, {
        start: () => { t[axis] = axis === 'brake' ? true : Number(v); b.classList.add('on'); },
        end: () => { t[axis] = axis === 'brake' ? false : 0; b.classList.remove('on'); },
      });
    }
  }
  #look(canvas) {
    let p = null;
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && this.input.enabled && !p) { p = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.input.looking = true; } });
    canvas.addEventListener('pointermove', (e) => {
      if (!p || e.pointerId !== p.id) return;
      this.input.addLook((p.x - e.clientX) * 0.005, (p.y - e.clientY) * 0.005); p.x = e.clientX; p.y = e.clientY;
    });
    const end = (e) => { if (p && e.pointerId === p.id) { p = null; this.input.looking = false; } };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  }
  update(throttle) { this.fill.style.transform = `scaleY(${throttle})`; }
}
