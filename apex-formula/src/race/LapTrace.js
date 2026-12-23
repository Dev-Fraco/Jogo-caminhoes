const SPACING = 10; // m

/**
 * Setores e diferença para a melhor volta, ponto a ponto. Os três setores são terços da pista: a posição oficial das
 * linhas de Interlagos não estava disponível, então isto é aproximação e fica em `sectors`.
 */
export class LapTrace {
  constructor(length, { sectors = [1 / 3, 2 / 3] } = {}) {
    this.length = length;
    this.bounds = [...sectors.map((v) => v * length), length];
    this.points = Math.ceil(length / SPACING) + 1;
    this.best = null;
    this.bestSectors = [null, null, null];
    this.lastSectors = [null, null, null];
    this.topSpeed = 0;
    this.restart(false);
  }

  /** `full`: a volta começou na linha de chegada, então serve de referência. */
  restart(full) {
    this.current = new Float32Array(this.points).fill(NaN);
    if (full) this.current[0] = 0;
    this.full = full;
    this.filled = 0;
    this.sector = 0;
    this.sectorStart = full ? 0 : null;
    this.splits = [];
  }

  /**
   * @param {number | null} lap tempo da volta, se ela fechou neste passo
   * @returns {{ sector: number, time: number, state: 'best' | 'slower' } | null} setor recém-fechado
   */
  step(s, time, speed, lap = null, valid = true) {
    this.topSpeed = Math.max(this.topSpeed, speed);
    let closed = null;
    if (lap !== null || s < this.previous - this.length / 2) {
      if (lap !== null && valid) {
        closed = this.#close(2, lap);
        if (this.full && (!this.best || lap < this.bestLap)) {
          this.current[this.points - 1] = lap;
          this.best = this.current;
          this.bestLap = lap;
        }
      }
      this.restart(true);
      this.topSpeed = speed;
    }
    this.previous = s;
    this.time = time;
    const i = Math.floor(s / SPACING);
    // Preenche o que um passo longo pulou, para a referência não ter buracos.
    if (i > this.filled && i - this.filled < 6) for (let k = this.filled + 1; k <= i; k += 1) this.current[k] = time - ((s - k * SPACING) / Math.max(5, speed));
    if (i > this.filled) this.filled = i;
    if (this.sector < 2 && s >= this.bounds[this.sector] && s < this.bounds[this.sector] + 60) {
      closed = this.#close(this.sector, time);
      this.sector += 1;
      this.sectorStart = time;
    }
    return closed;
  }

  #close(sector, time) {
    if (this.sectorStart === null || this.sector !== sector) return null;
    const value = time - this.sectorStart;
    const best = this.bestSectors[sector];
    const state = best === null || value < best ? 'best' : 'slower';
    if (state === 'best') this.bestSectors[sector] = value;
    this.lastSectors[sector] = value;
    this.splits[sector] = { value, state };
    return { sector, time: value, state };
  }

  /** Segundos em relação à melhor volta no mesmo ponto: negativo é mais rápido. null sem referência. */
  get delta() {
    if (!this.best || !this.full) return null;
    const x = this.previous / SPACING;
    const i = Math.min(this.points - 2, Math.floor(x));
    const reference = this.best[i] + (this.best[i + 1] - this.best[i]) * (x - i);
    return Number.isFinite(reference) ? this.time - reference : null;
  }
}
