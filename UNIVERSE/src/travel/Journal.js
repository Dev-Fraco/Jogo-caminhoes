/** Diário de descobertas: sistemas e astros visitados. Lógica pura; onde guardar é decisão de quem cria (localStorage no App). */
const KEY = 'universe.diario';

export class Journal {
  /** @param {{getItem,setItem}|null} storage */
  constructor(bus, system, storage = null) {
    Object.assign(this, { bus, system, storage });
    this.systems = new Set(['sol']); this.bodies = new Set(['earth']);
    try {
      const saved = JSON.parse(storage?.getItem(KEY) ?? 'null');
      for (const id of saved?.systems ?? []) if (id in system.origins) this.systems.add(id);
      for (const id of saved?.bodies ?? []) { try { system.body(id); this.bodies.add(id); } catch { /* astro que não existe mais */ } }
    } catch { /* diário ilegível ou armazenamento bloqueado: começa um novo */ }
    bus.on('flight:frame-changed', ({ to }) => this.#add(this.bodies, to));
    bus.on('system:changed', ({ id }) => this.#add(this.systems, id));
  }
  #add(set, id) {
    if (set.has(id)) return;
    set.add(id);
    try { this.storage?.setItem(KEY, JSON.stringify({ systems: [...this.systems], bodies: [...this.bodies] })); } catch { /* sem espaço ou bloqueado: vale só nesta sessão */ }
    this.bus.emit('journal:changed');
  }
  /** Planetas e luas contam; estrelas, só as de outros sistemas ou o Sol, se a nave chegou perto. */
  summary() { return { systems: this.systems.size, totalSystems: Object.keys(this.system.origins).length, bodies: this.bodies.size }; }
}
