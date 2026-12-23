/** Barramento de eventos: permite que os sistemas conversem sem se importarem uns aos outros. */
export class EventBus {
  #handlers = new Map();

  /** Registra um ouvinte e devolve a função que o remove. */
  on(type, handler) {
    let set = this.#handlers.get(type);
    if (!set) this.#handlers.set(type, (set = new Set()));
    set.add(handler);
    return () => set.delete(handler);
  }

  emit(type, payload) {
    const set = this.#handlers.get(type);
    if (!set) return;
    // Cópia: um ouvinte pode remover a si mesmo durante o envio.
    for (const handler of [...set]) handler(payload);
  }

  clear() {
    this.#handlers.clear();
  }
}
