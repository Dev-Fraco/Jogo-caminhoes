/**
 * Efemérides: astronomy-engine (VSOP87 + ELP/MPP truncados, precisão declarada de ~1′ de arco).
 * Avaliar as séries a cada quadro seria caro no celular e o tempo em "dias" quantiza em 0,16 µs.
 * Por isso amostramos posição+velocidade a cada SEGMENT segundos e interpolamos por Hermite cúbica
 * (diferença < 25 cm em relação às séries; ver tests/ephemeris.test.js).
 */
import * as Astronomy from 'astronomy-engine';
import { ORBITS, orbitAxes, orbitState } from './moonOrbits.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { AU, DAY, DEG } from '../core/constants.js';
import { addScaled, cross, dot, normalize, scale } from '../core/vec3.js';
import { STAR_BODIES, STAR_BODY_BY_ID } from '../data/starSystems.js';
import { starBodySpin, starBodyState } from './starOrbits.js';
import { SimulationClock } from '../core/SimulationClock.js';

const SEGMENT = 600;
const NAMES = {
  sun: 'Sun', mercury: 'Mercury', venus: 'Venus', earth: 'Earth', moon: 'Moon', mars: 'Mars',
  jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', pluto: 'Pluto',
};
/** Polo e rotação que astronomy-engine não traz: IAU WGCCRE 2015. [α₀, δ₀, W₀, graus/dia] */
const SPIN = { ceres: [291.418, 66.764, 170.65, 952.1532635], vesta: [309.031, 42.235, 285.39, 1617.3329428] };
const mod360 = (x) => ((x % 360) + 360) % 360;

/** Duração do segmento (s): luas rápidas usam trechos menores, para o erro de Hermite, a·ω⁴h⁴/384, ficar abaixo de 3 cm. */
const SPAN = Object.fromEntries(Object.entries(ORBITS).map(([id, o]) => {
  let h = SEGMENT;
  while (o.a * 1e3 * ((o.n * DEG) / DAY * h) ** 4 / 384 > 0.03) h /= 2;
  return [id, h];
}));
// A série de Plutão tem degraus de até centenas de metros (integração numérica): um trecho de um dia os alisa.
SPAN.pluto = DAY;
// Planetas de outras estrelas chegam a dar a volta em 18 h: trechos curtos, com o mesmo critério das luas.
for (const b of STAR_BODIES) {
  let h = SEGMENT;
  if (b.orbit) while (b.orbit.a * ((2 * Math.PI * h) / (b.orbit.period * DAY * (1 - b.orbit.e) ** 1.5)) ** 4 / 384 > 0.03 && h > 5) h /= 2;
  SPAN[b.id] = h;
}

export class Ephemeris {
  #segments = new Map();
  constructor(epochMs) { this.epochMs = epochMs; }

  static supports(id) { return id in NAMES || id in ORBITS || id in STAR_BODY_BY_ID; }

  /** Estado exato das séries (sem interpolação). m e m/s, ICRF, a partir do baricentro do sistema do astro (o Solar ou o de outra estrela). */
  sample(id, t) {
    const days = SimulationClock.daysJ2000(this.epochMs, t);
    if (id in STAR_BODY_BY_ID) return starBodyState(id, days);
    if (!(id in NAMES)) {
      // Luas e planetas anões: órbita ajustada à JPL Horizons, somada ao astro que os prende.
      const parent = BODY_BY_ID[id].parent, smooth = parent === 'pluto' && this.state(parent, t);
      const host = smooth ? { p: smooth.position, v: smooth.velocity } : this.sample(parent, t), o = orbitState(id, days);
      return { p: addScaled(host.p, o.p, 1), v: addScaled(host.v, o.v, 1) };
    }
    const time = Astronomy.MakeTime(days);
    const s = Astronomy.BaryState(NAMES[id], time);
    const k = AU / DAY;
    return { p: [s.x * AU, s.y * AU, s.z * AU], v: [s.vx * k, s.vy * k, s.vz * k] };
  }
  /** { pole, x }: polo norte e direção da longitude 0 no ICRF. */
  #axis(id, t) {
    const days = SimulationClock.daysJ2000(this.epochMs, t);
    if (id in STAR_BODY_BY_ID) return starBodySpin(id, days);
    if (id in SPIN) {
      const [ra, dec, w0, rate] = SPIN[id], pole = [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];
      const node = normalize(cross([0, 0, 1], pole)), W = mod360(w0 + rate * days) * DEG;
      return { pole, x: addScaled(scale(node, Math.cos(W)), cross(pole, node), Math.sin(W)) };
    }
    if (!(id in NAMES)) return orbitAxes(id, days);       // rotação síncrona: sempre a mesma face para o planeta
    const time = Astronomy.MakeTime(days);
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
    const h = SPAN[id] ?? SEGMENT, k = Math.floor(t / h);
    let s = this.#segments.get(id);
    if (s?.k !== k) {
      const t0 = k * h, t1 = t0 + h;
      const a = this.#axis(id, t0), b = this.#axis(id, t1);
      // Ângulo girado no segmento: nenhum astro gira meia volta em 10 min, então atan2 basta.
      const angle = Math.atan2(dot(cross(a.x, b.x), a.pole), dot(a.x, b.x));
      s = { k, h, t0, a: s?.k === k - 1 ? s.b : this.sample(id, t0), b: this.sample(id, t1),
        pole: a.pole, x: a.x, rate: angle / h };
      this.#segments.set(id, s);
    }
    return s;
  }

  /** { position:[m], velocity:[m/s] } */
  state(id, t) {
    const { t0, h, a, b } = this.#segment(id, t);
    const u = (t - t0) / h, w = 1 - u;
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
