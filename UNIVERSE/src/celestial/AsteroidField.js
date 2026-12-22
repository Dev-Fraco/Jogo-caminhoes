/**
 * Asteroides reais (elementos da NASA/JPL), por órbita de dois corpos. O cinturão é quase vazio: entre um corpo e outro
 * há em média centenas de milhares de quilômetros, então daqui sai o mapa e, no céu, só o que teria brilho para ser visto.
 */
import info from '../data/asteroids.json' with { type: 'json' };
import { AU, DEG } from '../core/constants.js';
import { ICRF_TO_ECLIPTIC } from '../core/astroFrames.js';
import { mulMtV } from '../core/vec3.js';

const K = 0.01720209895;                               // constante de Gauss, rad/dia
export { info as ASTEROID_INFO };

export class AsteroidField {
  /** @param {Float32Array} elements 7 por objeto: a (UA), e, i, ω, Ω, M (graus), H */
  constructor(elements) {
    this.n = elements.length / 7; this.elements = elements;
    this.position = new Float64Array(this.n * 3);     // m, ICRF, a partir do Sol
    this.when = NaN; this.list = []; this.next = 0;
  }
  static async load(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Asteroides indisponíveis (${r.status})`);
    return new AsteroidField(new Float32Array(await r.arrayBuffer()));
  }
  /** Recalcula as posições quando a data mudou mais de uma hora. */
  update(days) {
    if (Math.abs(days - this.when) < 1 / 24) return;
    this.when = days;
    const E = this.elements, P = this.position, dt = days - info.epoch;
    for (let k = 0; k < this.n; k++) {
      const [a, e, i, w, O, M0] = E.subarray(k * 7, k * 7 + 6), M = (M0 * DEG + (K / a ** 1.5) * dt) % (2 * Math.PI);
      let x = M + e * Math.sin(M);
      for (let j = 0; j < 12; j++) { const d = (x - e * Math.sin(x) - M) / (1 - e * Math.cos(x)); x -= d; if (Math.abs(d) < 1e-9) break; }
      const u = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(x / 2), Math.sqrt(1 - e) * Math.cos(x / 2)) + w * DEG, r = a * AU * (1 - e * Math.cos(x));
      const cu = Math.cos(u), su = Math.sin(u), cO = Math.cos(O * DEG), sO = Math.sin(O * DEG), ci = Math.cos(i * DEG);
      const p = mulMtV(ICRF_TO_ECLIPTIC, [r * (cO * cu - sO * su * ci), r * (sO * cu + cO * su * ci), r * su * Math.sin(i * DEG)]);
      P[k * 3] = p[0]; P[k * 3 + 1] = p[1]; P[k * 3 + 2] = p[2];
    }
  }
  /** Os que um olho veria de `at` (m, ICRF, a partir do Sol); magnitude pela fórmula H, sem o termo de fase G. */
  visible(at, limit = 6.3) {
    const out = [], P = this.position;
    for (let k = 0; k < this.n; k++) {
      const x = P[k * 3] - at[0], y = P[k * 3 + 1] - at[1], z = P[k * 3 + 2] - at[2], d = Math.hypot(x, y, z), H = this.elements[k * 7 + 6];
      const magnitude = H + 5 * Math.log10((d / AU) * (Math.hypot(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]) / AU));
      if (magnitude < limit) out.push({ k, magnitude, position: [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]] });
    }
    return out.sort((a, b) => a.magnitude - b.magnitude).slice(0, 40);
  }
}
