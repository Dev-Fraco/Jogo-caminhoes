/**
 * Relógio da simulação. `t` = segundos de tempo coordenado desde a época inicial.
 * Corre sempre em 1:1 com o tempo real — não existe aceleração temporal no projeto.
 * O tempo próprio da nave é integrado à parte pela dilatação relativística.
 */
import { DAY, J2000_UNIX_MS } from './constants.js';

export class SimulationClock {
  constructor(epochMs) {
    this.epochMs = epochMs;
    this.t = 0;
    this.shipTime = 0;
  }
  advance(dt, gamma = 1) { this.t += dt; this.shipTime += dt / gamma; }
  /** Dias UT desde J2000, a escala usada pela astronomy-engine. */
  static daysJ2000(epochMs, t) { return (epochMs - J2000_UNIX_MS) / (DAY * 1000) + t / DAY; }
  date() { return new Date(this.epochMs + this.t * 1000); }
}
