/**
 * Hierarquia de referenciais. Um referencial = origem móvel + eixos + velocidade.
 * Todos se resolvem em UniversalPosition/ICRF, então a conversão entre quaisquer dois
 * passa pela diferença exata de setores, nunca por um "metros desde o Sol" gigante.
 *
 * Os cinco níveis de escala do projeto são o campo `level`.
 */
import { AU, KPC, LY, MPC } from './constants.js';
import { IDENTITY } from './astroFrames.js';
import { UniversalPosition } from './UniversalPosition.js';
import { mulMV, mulMtV, sub } from './vec3.js';

export const ScaleLevel = Object.freeze({
  PLANETARY: 1, STELLAR_SYSTEM: 2, INTERSTELLAR: 3, GALACTIC: 4, INTERGALACTIC: 5,
});
export const LEVEL_INFO = Object.freeze({
  1: { name: 'Planetário', unit: 'km', meters: 1e3 },
  2: { name: 'Sistema Solar', unit: 'UA', meters: AU },
  3: { name: 'Interestelar', unit: 'al', meters: LY },
  4: { name: 'Galáctico', unit: 'kpc', meters: KPC },
  5: { name: 'Intergaláctico', unit: 'Mpc', meters: MPC },
});

/**
 * @typedef {Object} ReferenceFrame
 * @property {string} id
 * @property {string|null} parentId
 * @property {1|2|3|4|5} level
 * @property {string} name
 * @property {(t:number)=>UniversalPosition} origin   origem no instante t
 * @property {(t:number)=>number[][]} [axes]          matriz ICRF→local (padrão: identidade)
 * @property {(t:number)=>number[]} [velocity]        velocidade baricêntrica da origem, m/s ICRF
 */
export class ReferenceFrames {
  #frames = new Map();

  /** @param {ReferenceFrame} f */
  register(f) {
    if (this.#frames.has(f.id)) throw new Error(`Referencial duplicado: ${f.id}`);
    if (f.parentId !== null && !this.#frames.has(f.parentId)) throw new Error(`Pai inexistente: ${f.parentId}`);
    this.#frames.set(f.id, { axes: () => IDENTITY, velocity: () => [0, 0, 0], ...f });
    return this;
  }
  has(id) { return this.#frames.has(id); }
  get(id) {
    const f = this.#frames.get(id);
    if (!f) throw new Error(`Referencial desconhecido: ${id}`);
    return f;
  }
  ids() { return [...this.#frames.keys()]; }

  /** Caminho do referencial até a raiz: ['earth-fixed', 'earth', 'ssb', …]. */
  chain(id) {
    const out = [];
    for (let f = this.get(id); f; f = f.parentId === null ? null : this.get(f.parentId)) out.push(f.id);
    return out;
  }

  /** Posição universal → vetor local (m) nos eixos do referencial. */
  toLocal(position, id, t) {
    const f = this.get(id);
    return mulMV(f.axes(t), position.minus(f.origin(t)));
  }
  /** Vetor local (m) → posição universal. */
  toUniversal(local, id, t) {
    const f = this.get(id);
    return f.origin(t).plus(mulMtV(f.axes(t), local));
  }
  /**
   * Converte um PONTO entre referenciais. A diferença de origens é formada em ponto fixo,
   * e o resultado tem erro relativo de double sobre a distância envolvida.
   */
  convertPoint(local, from, to, t) { return this.toLocal(this.toUniversal(local, from, t), to, t); }

  /** Converte uma DIREÇÃO (só rotação) entre referenciais. */
  convertDirection(d, from, to, t) {
    return mulMV(this.get(to).axes(t), mulMtV(this.get(from).axes(t), d));
  }
  /** Velocidade da origem de `a` vista da origem de `b` (m/s, ICRF). */
  relativeVelocity(a, b, t) { return sub(this.get(a).velocity(t), this.get(b).velocity(t)); }
}

/**
 * Nível de escala correspondente a uma posição. Limites de projeto (não são dados científicos):
 * dentro da esfera de influência → planetário; até 1 al → Sistema Solar (contém a nuvem de Oort interna);
 * até 1 kpc → interestelar; até 100 kpc do centro galáctico → galáctico; além → intergaláctico.
 */
export function scaleLevelFor({ insidePlanetaryInfluence, distanceToSun, distanceToGalacticCenter }) {
  if (insidePlanetaryInfluence) return ScaleLevel.PLANETARY;
  if (distanceToSun < LY) return ScaleLevel.STELLAR_SYSTEM;
  if (distanceToSun < KPC) return ScaleLevel.INTERSTELLAR;
  if (distanceToGalacticCenter < 100 * KPC) return ScaleLevel.GALACTIC;
  return ScaleLevel.INTERGALACTIC;
}
