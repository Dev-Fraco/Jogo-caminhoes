/**
 * WorldStreamer — decide o nível de representação de cada astro ANTES de a nave chegar.
 *
 * Usa o maior tamanho aparente entre "agora" e a posição prevista em `lookahead` segundos na
 * velocidade atual; assim o que está à frente é pedido com antecedência. Lógica pura.
 *
 *   tier 0: ponto de luz · tier 1: globo com texturas básicas · tier 2: texturas do perfil gráfico
 */
import { add, addScaled, clamp, dot, length } from '../core/vec3.js';

/** Raio aparente em pixels de uma esfera a distância `d` do centro. */
export function apparentPixels(radius, d, pixelsPerRadian) {
  return d <= radius ? Infinity : Math.asin(radius / d) * pixelsPerRadian;
}

export class WorldStreamer {
  constructor(system, { lookahead = 6, enter1 = 1.2, enter2 = 90, hysteresis = 0.7 } = {}) {
    Object.assign(this, { system, lookahead, enter1, enter2, hysteresis });
    this.tiers = new Map();
  }
  /** @returns {{id:string, tier:0|1|2, pixels:number, priority:number}[]} */
  update(flight, t, pixelsPerRadian) {
    return this.system.bodies.map((b) => {
      const off = flight.offsetFrom(b.id, t), v = add(flight.velocityRelativeTo(b.id, t), flight.warpVelocity());
      const now = apparentPixels(b.radius, length(off), pixelsPerRadian);
      // Menor distância ao astro no trajeto previsto (não só no fim, para não "pular" o encontro).
      const vv = dot(v, v), s = vv > 0 ? clamp(-dot(off, v) / vv, 0, this.lookahead) : 0;
      const px = Math.max(now, apparentPixels(b.radius, length(addScaled(off, v, s)), pixelsPerRadian));
      const prev = this.tiers.get(b.id) ?? 0;
      let tier = px > this.enter2 ? 2 : px > this.enter1 ? 1 : 0;
      if (tier < prev && px > (prev === 2 ? this.enter2 : this.enter1) * this.hysteresis) tier = prev;
      this.tiers.set(b.id, tier);
      return { id: b.id, tier, pixels: now, priority: px };
    });
  }
}
