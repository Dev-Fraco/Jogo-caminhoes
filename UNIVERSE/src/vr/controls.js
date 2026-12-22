/**
 * Controles Touch (mapeamento "xr-standard") → os mesmos comandos do teclado. Lógica pura.
 * Direito: manche guia; gatilho escolhe no painel; aperto desce; A alinha; B troca o destino; apertar o manche recentraliza.
 * Esquerdo: manche dá potência e inclina; gatilho freia; aperto sobe; X abre o painel; Y liga a dobra; apertar o manche levanta ou senta.
 */
import { clamp } from '../core/vec3.js';

const DEAD = 0.14;
const curve = (x = 0) => (Math.abs(x) < DEAD ? 0 : Math.sign(x) * ((Math.abs(x) - DEAD) / (1 - DEAD)) ** 1.6);
const EMPTY = { axes: [0, 0, 0, 0], buttons: [] };
const pressed = (p, i) => !!p.buttons[i]?.pressed, value = (p, i) => p.buttons[i]?.value ?? 0;

/** @returns {import('../core/contracts.js').ControlInput} `busy` = painel aberto: o gatilho escolhe, não freia */
export function flightInput(left = EMPTY, right = EMPTY, busy = false) {
  const lx = curve(left.axes[2]), ly = curve(left.axes[3]);
  // O manche esquerdo faz uma coisa por vez: potência ou rolagem.
  const roll = Math.abs(lx) > Math.abs(ly) ? lx : 0, power = roll ? 0 : 0 - ly;
  return { pitch: clamp(curve(right.axes[3]), -1, 1), yaw: clamp(curve(right.axes[2]), -1, 1), roll, strafe: 0, lift: clamp(value(left, 1) - value(right, 1), -1, 1),
    throttleRate: power, throttleSet: null, brake: !busy && value(left, 0) > 0.3 };
}
/** Andar: a frente é para onde a pessoa olha (`headYaw`); o giro é em saltos de 30°, que enjoam menos. */
export class WalkInput {
  constructor() { this.ready = true; }
  sample(left = EMPTY, right = EMPTY, headYaw = 0) {
    const x = curve(left.axes[2]), z = 0 - curve(left.axes[3]), s = Math.sin(headYaw), c = Math.cos(headYaw), t = right.axes[2] ?? 0;
    let yaw = 0;
    if (this.ready && Math.abs(t) > 0.65) { yaw = -Math.sign(t) * Math.PI / 6; this.ready = false; } else if (Math.abs(t) < 0.35) this.ready = true;
    return { x: x * c - z * s, z: x * s + z * c, run: pressed(left, 0), yaw, pitch: 0 };
  }
}
/** Botões que acabaram de ser apertados. */
export class Edges {
  constructor() { this.down = new Map(); }
  /** @returns {number[]} */
  sample(hand, pad = EMPTY) {
    const before = this.down.get(hand) ?? new Set(), now = new Set(pad.buttons.flatMap((b, i) => (b.pressed ? [i] : [])));
    this.down.set(hand, now);
    return [...now].filter((i) => !before.has(i));
  }
}
