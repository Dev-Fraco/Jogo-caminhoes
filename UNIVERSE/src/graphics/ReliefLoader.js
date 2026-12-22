/** Fila para o worker de relevo, com alternativa na própria thread se o navegador recusar workers. */
import { createReliefBuilder } from './reliefBuilder.js';

export class ReliefLoader {
  #pending = new Map();
  #next = 1;
  constructor() {
    try {
      this.worker = new Worker(new URL('./terrainWorker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }) => {
        const p = this.#pending.get(data.id); if (!p) return;
        this.#pending.delete(data.id);
        if (data.error) p.reject(new Error(data.error)); else p.resolve(data);
      };
      this.worker.onerror = () => this.#fallback();
    } catch { this.#fallback(); }
  }
  #fallback() {
    this.worker?.terminate(); this.worker = null;
    this.build ??= createReliefBuilder();
    for (const p of this.#pending.values()) this.build(p.job).then(p.resolve, p.reject);
    this.#pending.clear();
  }
  run(job) {
    if (!this.worker) return this.build(job);
    return new Promise((resolve, reject) => {
      const id = this.#next++;
      this.#pending.set(id, { resolve, reject, job });
      this.worker.postMessage({ ...job, id });
    });
  }
}
