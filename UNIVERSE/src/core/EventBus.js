/** Barramento de eventos síncrono. Nomes e cargas dos eventos: src/core/contracts.js. */
import { EVENTS } from './contracts.js';

export class EventBus {
  #handlers = new Map();
  on(type, fn) {
    if (!(type in EVENTS)) throw new Error(`Evento fora do contrato: ${type}`);
    if (!this.#handlers.has(type)) this.#handlers.set(type, new Set());
    this.#handlers.get(type).add(fn);
    return () => this.#handlers.get(type)?.delete(fn);
  }
  emit(type, payload) {
    if (!(type in EVENTS)) throw new Error(`Evento fora do contrato: ${type}`);
    for (const fn of [...(this.#handlers.get(type) ?? [])]) {
      try { fn(payload); } catch (e) { console.error(`[EventBus] ouvinte de ${type} falhou`, e); }
    }
  }
}
