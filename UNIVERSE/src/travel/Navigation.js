/** Destino, distância, aproximação e estimativa de chegada. */
import { dot, length, normalize, scale } from '../core/vec3.js';

export class Navigation {
  constructor(system, bus) {
    this.system = system; this.bus = bus; this.targetId = null;
  }
  setTarget(id) {
    if (id !== null) this.system.body(id);
    if (id === this.targetId) return;
    this.targetId = id;
    this.bus?.emit('nav:target-changed', { id });
  }
  cycle(step = 1) {
    const ids = this.system.bodies.map((b) => b.id);
    this.setTarget(ids[(ids.indexOf(this.targetId) + step + ids.length) % ids.length]);
  }
  /** @returns {null|{id,name,direction:number[],surfaceDistance:number,closing:number,eta:number,etaShip:number,lightTime:number}} */
  solution(flight, t) {
    if (!this.targetId) return null;
    const b = this.system.body(this.targetId);
    const to = scale(flight.offsetFrom(b.id, t), -1);
    const direction = normalize(to);
    const surfaceDistance = Math.max(0, length(to) - (length(to) < b.radius * 3 ? this.system.groundRadius(b.id, scale(to, -1), t) : b.radius));
    const closing = dot(flight.velocityRelativeTo(b.id, t), direction);
    // Estimativa em velocidade constante: não prevê aceleração nem frenagem.
    const moving = !flight.landed && flight.localSpeed(t) > 5;
    const eta = moving && closing > 1 ? surfaceDistance / closing : Infinity;
    return { id: b.id, name: b.name, direction, surfaceDistance, closing, eta,
      etaShip: eta / flight.gamma(), lightTime: surfaceDistance / 299_792_458 };
  }
}
