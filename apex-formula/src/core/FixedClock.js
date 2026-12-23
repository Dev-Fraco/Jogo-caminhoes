/**
 * Relógio de simulação com passo fixo.
 *
 * A física avança sempre em blocos de `step` segundos, não importa a quantos quadros por segundo a tela roda.
 * O que sobra no acumulador vira `alpha` (0..1), usado para interpolar o desenho entre os dois últimos passos.
 */
export class FixedClock {
  /**
   * @param {{ step: number, maxStepsPerFrame: number }} options
   */
  constructor({ step, maxStepsPerFrame }) {
    if (!(step > 0)) throw new RangeError('FixedClock: step deve ser maior que zero');
    if (!(maxStepsPerFrame >= 1)) throw new RangeError('FixedClock: maxStepsPerFrame deve ser >= 1');
    this.step = step;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this.timeScale = 1;
    this.paused = false;
    this.reset();
  }

  reset() {
    this.accumulator = 0;
    this.tick = 0;
    /** Tempo real descartado porque o aparelho não acompanhou (em segundos). */
    this.droppedTime = 0;
  }

  /** Tempo de simulação. Calculado pelo contador inteiro para não acumular erro de ponto flutuante. */
  get time() {
    return this.tick * this.step;
  }

  get alpha() {
    return this.accumulator / this.step;
  }

  /**
   * Consome `realDelta` segundos de tempo real e executa os passos necessários.
   * @param {number} realDelta
   * @param {(dt: number, time: number) => void} onStep
   * @returns {number} quantidade de passos executados
   */
  advance(realDelta, onStep) {
    if (this.paused || !(realDelta > 0)) return 0;
    this.accumulator += realDelta * this.timeScale;
    let steps = 0;
    // A folga de 1e-9 evita perder um passo por arredondamento (ex.: 0.1 + 0.2).
    while (this.accumulator >= this.step - 1e-9 && steps < this.maxStepsPerFrame) {
      onStep(this.step, this.time);
      this.tick += 1;
      this.accumulator = Math.max(0, this.accumulator - this.step);
      steps += 1;
    }
    if (this.accumulator >= this.step) {
      // Aparelho lento: descarta o atraso em vez de entrar na "espiral da morte" (cada quadro com mais passos que o anterior).
      const keep = this.accumulator % this.step;
      this.droppedTime += this.accumulator - keep;
      this.accumulator = keep;
    }
    return steps;
  }
}
