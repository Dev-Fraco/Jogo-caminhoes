/** Destino, distância, aproximação e estimativa de chegada. */
import { add, dot, length, normalize, scale } from '../core/vec3.js';

export class Navigation {
  constructor(system, bus) {
    this.system = system; this.bus = bus; this.targetId = null;
  }
  setTarget(id) {
    if (id !== null) this.system.place(id);
    if (id === this.targetId) return;
    this.targetId = id;
    this.bus?.emit('nav:target-changed', { id });
  }
  /** Próximo destino: estrelas, planetas, a Lua, buracos de minhoca e as luas do planeta em que se está (`frameId`). */
  cycle(step = 1, frameId = null) {
    const { bodies, wormholes } = this.system, here = bodies.find((b) => b.id === frameId), star = this.system.star.id, host = here?.parent === star ? here.id : here?.parent;
    const ids = [...bodies.filter((b) => b.kind !== 'satélite natural' || b.id === 'moon' || b.parent === host || b.id === this.targetId), ...wormholes].map((b) => b.id);
    this.setTarget(ids[(ids.indexOf(this.targetId) + step + ids.length) % ids.length]);
  }
  /** @returns {null|{id,name,direction:number[],surfaceDistance:number,closing:number,eta:number,etaShip:number,lightTime:number}} */
  solution(flight, t) {
    if (!this.targetId) return null;
    const b = this.system.place(this.targetId), hole = !!b.twin;
    const to = hole ? this.system.wormholePosition(b.id, t).minus(flight.universal(t)) : scale(flight.offsetFrom(b.id, t), -1);
    const direction = normalize(to);
    const surfaceDistance = Math.max(0, length(to) - (!hole && length(to) < b.radius * 3 ? this.system.groundRadius(b.id, scale(to, -1), t) : b.radius));
    const closing = dot(add(flight.velocityRelativeTo(hole ? b.anchor : b.id, t), flight.warpVelocity()), direction);
    // Estimativa em velocidade constante: não prevê aceleração nem frenagem.
    const moving = !flight.landed && (flight.warp || flight.localSpeed(t) > 5);
    const eta = moving && closing > 1 ? surfaceDistance / closing : Infinity;
    return { id: b.id, name: b.name, direction, surfaceDistance, closing, eta,
      etaShip: eta / flight.gamma(), lightTime: surfaceDistance / 299_792_458 };
  }
}
