/** Destino, distância, aproximação e estimativa de chegada. */
import { add, addScaled, clamp, cross, dot, length, normalize, scale, sub } from '../core/vec3.js';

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
  /** Próximo destino: estrelas, planetas, a Lua, buracos de minhoca, estação, depósito e as luas do planeta em que se está (`frameId`). */
  cycle(step = 1, frameId = null) {
    const { bodies, wormholes, spots } = this.system, here = bodies.find((b) => b.id === frameId), star = this.system.star.id, host = here?.parent === star ? here.id : here?.parent;
    const ids = [...bodies.filter((b) => b.kind !== 'satélite natural' || b.id === 'moon' || b.parent === host || b.id === this.targetId), ...wormholes, ...spots].map((b) => b.id);
    this.setTarget(ids[(ids.indexOf(this.targetId) + step + ids.length) % ids.length]);
  }
  /** @returns {null|{id,name,direction:number[],surfaceDistance:number,closing:number,eta:number,etaShip:number,lightTime:number}} */
  solution(flight, t) {
    if (!this.targetId) return null;
    const b = this.system.place(this.targetId), hole = !!b.twin;
    if (b.spot) return this.#toSpot(b, flight, t);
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

  /**
   * Rumo até um lugar na superfície ou em órbita. Se o astro está no caminho, contorna: aponta para logo acima do horizonte
   * do lado do lugar, e só mira nele quando já dá para vê-lo.
   */
  #toSpot(b, flight, t) {
    const { system } = this, host = system.body(b.anchor), own = flight.offsetFrom(b.anchor, t), s = system.spot(b, t), r = length(own), up = scale(own, 1 / r);
    const goal = b.station ? add(s.offset, scale(system.stationFrame(t).z, b.port[2] + b.hold)) : addScaled(s.offset, s.up, b.hover), to = sub(goal, own), distance = length(to);
    // Alto enquanto falta muito, porque perto do solo a velocidade é limitada; vai descendo na chegada.
    const arc = Math.acos(clamp(dot(goal, up) / length(goal), -1, 1)) * host.radius, cruise = host.radius + clamp(0.3 * arc, b.station ? 2.5e5 : 1.5e4, 1.5e6), along = -dot(own, to) / distance, clear = Math.sqrt(Math.max(0, r * r - along * along));
    let direction = scale(to, 1 / Math.max(1e-6, distance)), around = false;
    if (along > 0 && along < distance && clear < host.radius) {
      const across = addScaled(goal, up, -dot(goal, up)), side = length(across) > 1e3 ? normalize(across) : normalize(cross(up, Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), a = r > cruise ? Math.asin(cruise / r) : Math.PI / 2;
      direction = normalize(add(scale(up, r > cruise ? -Math.cos(a) : clamp((cruise - r) / 4e5, 0, 1)), scale(side, Math.sin(a)))); around = true;
    }
    else if (!b.station && arc > 300) {
      // Rampa de descida: chega de cima, porque rente ao chão a nave voa devagar.
      const ramp = Math.min(1.5e6, 0.4 * (arc - 300)); if (r - length(goal) < 1.3 * ramp + 500) direction = normalize(addScaled(to, up, Math.min(ramp, 0.9 * distance)));
    }
    const closing = dot(add(sub(flight.velocityRelativeTo(b.anchor, t), s.velocity), flight.warpVelocity()), direction);
    const eta = !flight.landed && !flight.docked && closing > 1 ? distance / closing : Infinity;
    return { id: b.id, name: b.name, direction, surfaceDistance: distance, closing, eta, etaShip: eta / flight.gamma(), lightTime: distance / 299_792_458, around };
  }
}
