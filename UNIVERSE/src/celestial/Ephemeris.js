/**
 * Efemérides: astronomy-engine (VSOP87 + ELP/MPP truncados, precisão declarada de ~1′ de arco).
 * Avaliar as séries a cada quadro seria caro no celular e o tempo em "dias" quantiza em 0,16 µs.
 * Por isso amostramos posição+velocidade a cada SEGMENT segundos e interpolamos por Hermite cúbica
 * (diferença < 25 cm em relação às séries; ver tests/ephemeris.test.js).
 */
import * as Astronomy from 'astronomy-engine';
import { AU, DAY, DEG } from '../core/constants.js';
import { addScaled, cross, dot, normalize, scale } from '../core/vec3.js';
import { SimulationClock } from '../core/SimulationClock.js';

const SEGMENT = 600;
const NAMES = {
  sun: 'Sun', mercury: 'Mercury', venus: 'Venus', earth: 'Earth', moon: 'Moon', mars: 'Mars',
  jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune',
};
const mod360 = (x) => ((x % 360) + 360) % 360;

export class Ephemeris {
  #segments = new Map();
  constructor(epochMs) { this.epochMs = epochMs; }

  static supports(id) { return id in NAMES; }

  /** Estado exato das séries (sem interpolação). m e m/s, baricêntrico, ICRF. */
  sample(id, t) {
    const time = Astronomy.MakeTime(SimulationClock.daysJ2000(this.epochMs, t));
    const s = Astronomy.BaryState(NAMES[id], time);
    const k = AU / DAY;
    return { p: [s.x * AU, s.y * AU, s.z * AU], v: [s.vx * k, s.vy * k, s.vz * k] };
  }
  /** { pole, x }: polo norte e direção da longitude 0 no ICRF. */
  #axis(id, t) {
    const time = Astronomy.MakeTime(SimulationClock.daysJ2000(this.epochMs, t));
    if (id === 'earth') {
      // RotationAxis(Earth) supõe o nó do equador fixo desde J2000 e erra 0,48° (54 km) em 2026.
      // Aqui: tempo sideral aparente de Greenwich + precessão e nutação completas.
      const g = Astronomy.SiderealTime(time) * 15 * DEG;
      const back = Astronomy.Rotation_EQD_EQJ(time);
      const r = (x, y, z) => { const o = Astronomy.RotateVector(back, new Astronomy.Vector(x, y, z, time)); return normalize([o.x, o.y, o.z]); };
      return { pole: r(0, 0, 1), x: r(Math.cos(g), Math.sin(g), 0) };
    }
    const a = Astronomy.RotationAxis(NAMES[id], time);
    const pole = normalize([a.north.x, a.north.y, a.north.z]);
    const node = normalize(cross([0, 0, 1], pole));         // α₀ + 90°, sobre o equador ICRF
    const W = mod360(a.spin) * DEG;
    return { pole, x: addScaled(scale(node, Math.cos(W)), cross(pole, node), Math.sin(W)) };
  }
  #segment(id, t) {
    const k = Math.floor(t / SEGMENT);
    let s = this.#segments.get(id);
    if (s?.k !== k) {
      const t0 = k * SEGMENT, t1 = t0 + SEGMENT;
      const a = this.#axis(id, t0), b = this.#axis(id, t1);
      // Ângulo girado no segmento: nenhum astro gira meia volta em 10 min, então atan2 basta.
      const angle = Math.atan2(dot(cross(a.x, b.x), a.pole), dot(a.x, b.x));
      s = { k, t0, a: s?.k === k - 1 ? s.b : this.sample(id, t0), b: this.sample(id, t1),
        pole: a.pole, x: a.x, rate: angle / SEGMENT };
      this.#segments.set(id, s);
    }
    return s;
  }

  /** { position:[m], velocity:[m/s] } */
  state(id, t) {
    const { t0, a, b } = this.#segment(id, t);
    const h = SEGMENT, u = (t - t0) / h, w = 1 - u;
    const p = [0, 0, 0], v = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const dp = b.p[i] - a.p[i];
      // Forma "a + incremento": evita cancelar números da ordem de 1e12 m.
      p[i] = a.p[i] + (dp * u * u * (3 - 2 * u) + h * u * w * (w * a.v[i] - u * b.v[i]));
      v[i] = (6 * u * w * dp) / h + w * (1 - 3 * u) * a.v[i] + u * (3 * u - 2) * b.v[i];
    }
    return { position: p, velocity: v };
  }

  /**
   * Rotação IAU: { axes, pole, rate }. `axes` leva ICRF → eixos fixos ao corpo:
   * z = polo norte, x = meridiano principal (longitude 0).
   */
  rotation(id, t) {
    const s = this.#segment(id, t);
    const W = s.rate * (t - s.t0);
    const x = addScaled(scale(s.x, Math.cos(W)), cross(s.pole, s.x), Math.sin(W));
    return { axes: [x, cross(s.pole, x), s.pole], pole: s.pole, rate: s.rate };
  }
}
