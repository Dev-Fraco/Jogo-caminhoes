/**
 * Missão em Jezero: buscar os tubos do depósito e o robô, sem pousar e sem sair da nave. Lógica pura.
 * Quem vai ao chão é um drone (ficção). A nave só precisa pairar por perto.
 * Posições em metros a leste, para cima e ao norte do depósito.
 */
import { clamp, smoothstep } from '../core/vec3.js';
import { DEPOT } from '../data/places.js';

const KEY = 'universe.missao';
export const REACH = Object.freeze({ tubo: 130, robo: 70, solto: 280 }), MAX_SPEED = 12;
const TIMES = Object.freeze({ tubo: 16, robo: 34 });

export class Mission {
  /** @param {{getItem,setItem}|null} storage */
  constructor(bus, storage = null) {
    Object.assign(this, { bus, storage });
    this.tubes = new Set(); this.rover = false; this.delivered = false;
    this.op = null;                                     // { kind: 'tubo'|'robo', index, t, duration }
    this.near = null;                                   // última posição da nave vista por update()
    try {
      const s = JSON.parse(storage?.getItem(KEY) ?? 'null');
      for (const i of s?.tubes ?? []) if (DEPOT.tubes[i]) this.tubes.add(i);
      this.rover = !!s?.rover && this.tubes.size === DEPOT.tubes.length; this.delivered = !!s?.delivered && this.rover;
    } catch { /* gravação ilegível ou bloqueada: começa do zero */ }
  }
  get stage() { return this.delivered ? 'concluida' : this.rover ? 'entregar' : this.tubes.size === DEPOT.tubes.length ? 'robo' : 'tubos'; }
  /** Há carga a bordo para entregar na estação? */
  get cargo() { return this.stage === 'entregar'; }
  #save() {
    try { this.storage?.setItem(KEY, JSON.stringify({ tubes: [...this.tubes], rover: this.rover, delivered: this.delivered })); } catch { /* vale só nesta sessão */ }
    this.bus?.emit('mission:changed', { stage: this.stage });
  }
  restart() { this.tubes.clear(); this.rover = this.delivered = false; this.op = null; this.#save(); }

  /** Tubo mais próximo que ainda está no chão. */
  next(at) {
    let best = null;
    DEPOT.tubes.forEach((tube, index) => {
      if (this.tubes.has(index)) return;
      const d = Math.hypot(tube.at[0] - at[0], tube.at[1] - at[2]); if (!best || d < best.distance) best = { index, tube, distance: d };
    });
    return best;
  }
  /**
   * O que dá para fazer agora, daqui?
   * @returns {null|{label:string, why?:string, run?:()=>void}} `why` = o que falta para poder
   */
  action() {
    const n = this.near; if (!n || this.op || this.stage === 'entregar' || this.stage === 'concluida') return null;
    const robot = this.stage === 'robo', item = robot ? { index: -1, distance: Math.hypot(n.at[0] - DEPOT.rover.at[0], n.at[2] - DEPOT.rover.at[1]) } : this.next(n.at);
    if (item.distance > 1500) return null;
    const label = robot ? 'Içar o robô' : `Buscar ${item.tube.name}`, reach = robot ? REACH.robo : REACH.tubo;
    if (Math.hypot(item.distance, n.at[1]) > reach) return { label, why: `Chegue a menos de ${reach} m` };
    if (n.speed > MAX_SPEED) return { label, why: 'Pare a nave' };
    return { label, run: () => this.#begin(robot ? 'robo' : 'tubo', item.index) };
  }
  #begin(kind, index) {
    this.op = { kind, index, t: 0, duration: TIMES[kind] };
    this.bus?.emit('mission:operation', { kind, index, state: 'comeco' });
  }
  /** @param {null|{at:number[], speed:number}} near nave em relação ao depósito; null = longe de Marte */
  update(dt, near) {
    this.near = near;
    const { op } = this; if (!op) return;
    const at = op.kind === 'tubo' ? DEPOT.tubes[op.index].at : DEPOT.rover.at;
    if (!near || Math.hypot(near.at[0] - at[0], near.at[1], near.at[2] - at[1]) > REACH.solto) {
      this.op = null; this.bus?.emit('mission:operation', { kind: op.kind, index: op.index, state: 'perdida' }); return;
    }
    op.t += dt; if (op.t < op.duration) return;
    this.op = null;
    if (op.kind === 'tubo') this.tubes.add(op.index); else this.rover = true;
    this.bus?.emit('mission:operation', { kind: op.kind, index: op.index, state: 'fim' }); this.#save();
  }
  deliver() { if (!this.cargo) return false; this.delivered = true; this.#save(); return true; }

  /**
   * Coreografia da operação, de 0 (na nave) a 1 (no chão), para quem desenha.
   * @returns {null|{kind, index, reach:number, holding:boolean, lift:number}} `lift`: altura do robô, 0 no chão e 1 na nave
   */
  pose() {
    const { op } = this; if (!op) return null;
    const k = clamp(op.t / op.duration, 0, 1);
    if (op.kind === 'tubo') return { kind: 'tubo', index: op.index, reach: k < 0.42 ? smoothstep(0, 0.42, k) : 1 - smoothstep(0.55, 1, k), holding: k > 0.49, lift: 0 };
    return { kind: 'robo', index: -1, reach: smoothstep(0, 0.28, k), holding: k > 0.3, lift: smoothstep(0.36, 1, k) };
  }
  /** Uma linha para o painel. */
  get line() {
    const n = this.tubes.size, all = DEPOT.tubes.length;
    return { tubos: n ? `Amostras: ${n} de ${all}` : 'Missão: buscar as amostras em Marte', robo: 'Amostras a bordo. Falta o robô', entregar: 'Entregue as amostras na estação', concluida: 'Missão cumprida' }[this.stage];
  }
}
