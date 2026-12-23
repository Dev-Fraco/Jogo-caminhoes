/** Laço principal: liga o requestAnimationFrame ao relógio de passo fixo e mede o custo de cada parte. */
export class GameLoop {
  #raf = 0;
  #last = 0;

  /**
   * @param {{
   *   clock: import('./FixedClock.js').FixedClock,
   *   systems: import('./SystemManager.js').SystemManager,
   *   render: () => void,
   *   onError: (error: unknown) => void,
   * }} deps
   */
  constructor({ clock, systems, render, onError }) {
    this.clock = clock;
    this.systems = systems;
    this.render = render;
    this.onError = onError;
    this.stats = { frameMs: 0, simMs: 0, renderMs: 0, steps: 0 };
  }

  start() {
    if (this.#raf) return;
    this.#last = performance.now();
    this.#raf = requestAnimationFrame(this.#frame);
    document.addEventListener('visibilitychange', this.#onVisibility);
  }

  stop() {
    cancelAnimationFrame(this.#raf);
    this.#raf = 0;
    document.removeEventListener('visibilitychange', this.#onVisibility);
  }

  #onVisibility = () => {
    // Ao voltar do segundo plano, o tempo em que o app ficou escondido não conta para a simulação.
    this.#last = performance.now();
  };

  #frame = (now) => {
    this.#raf = requestAnimationFrame(this.#frame);
    try {
      const frameMs = Math.max(0, now - this.#last);
      this.#last = now;
      // Os sistemas precisam do tempo real do quadro; já a simulação limita o atraso pelo próprio relógio.
      const frameDt = Math.min(frameMs / 1000, 0.25);

      const t0 = performance.now();
      const steps = this.clock.advance(frameDt, (dt, time) => this.systems.fixedUpdate(dt, time));
      const t1 = performance.now();
      this.stats.frameMs = frameMs;
      this.stats.simMs = t1 - t0;
      this.stats.steps = steps;
      this.systems.update(frameDt, this.clock.alpha);
      const t2 = performance.now();
      this.render();
      this.stats.renderMs = performance.now() - t2;
    } catch (error) {
      this.stop();
      this.onError(error);
    }
  };
}
