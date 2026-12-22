/**
 * StreamingManager — carregamento progressivo sem telas de espera. Não conhece Three.js.
 *
 * Modelo de demanda: a cada quadro, cada grupo publica a lista do que quer ter
 * (`demand`), e o gerenciador concilia com o que existe:
 *
 *   ausente → na fila → carregando → pronto → (sem demanda) em espera → descartado
 *
 *  - prioridade maior carrega primeiro; o que sai da demanda antes de começar é cancelado;
 *  - `load` pode ser síncrono (geometria; limitado por ms/quadro) ou devolver Promise
 *    (texturas; limitado por concorrência);
 *  - itens prontos sem demanda ficam `keepAlive` segundos (histerese) e só então saem;
 *    acima do orçamento de memória saem antes, do menos recente para o mais recente;
 *  - um item em demanda nunca é descartado, então nada some da frente do jogador.
 */
export class StreamingManager {
  #items = new Map();
  #groups = new Map();
  #inFlight = 0;

  constructor({ maxConcurrent = 4, memoryBudget = 256e6, keepAlive = 8, maxRetries = 3, onReady, onError, clock } = {}) {
    Object.assign(this, { maxConcurrent, memoryBudget, keepAlive, maxRetries, onReady, onError });
    this.clock = clock ?? (() => performance.now());
  }

  /**
   * @param {string} group
   * @param {{id:string, priority:number, bytes:number, load:(signal:AbortSignal)=>any, dispose?:(data:any)=>void}[]} wanted
   */
  demand(group, wanted) {
    const ids = new Set();
    for (const w of wanted) {
      ids.add(w.id);
      const it = this.#items.get(w.id);
      if (it) { it.priority = w.priority; it.wanted = true; }
      else {
        this.#items.set(w.id, {
          ...w, group, state: 'queued', wanted: true, data: null, lastWanted: 0, retries: 0, notBefore: 0,
          controller: null,
        });
      }
    }
    for (const id of this.#groups.get(group) ?? []) {
      if (ids.has(id)) continue;
      const it = this.#items.get(id);
      if (it) it.wanted = false;
    }
    this.#groups.set(group, ids);
  }

  /** Dado pronto ou null. */
  get(id) {
    const it = this.#items.get(id);
    return it?.state === 'ready' ? it.data : null;
  }
  state(id) { return this.#items.get(id)?.state ?? null; }
  isReady(id) { return this.#items.get(id)?.state === 'ready'; }

  /**
   * @param {number} now segundos
   * @param {number} budgetMs tempo máximo para cargas síncronas neste quadro
   */
  update(now, budgetMs = 4) {
    const queue = [];
    for (const [id, it] of this.#items) {
      if (it.wanted) {
        it.lastWanted = now;
        if (it.state === 'queued' && now >= it.notBefore) queue.push(it);
      } else if (it.state === 'queued') this.#items.delete(id);
      else if (it.state === 'loading') { it.controller?.abort(); }
      else if (now - it.lastWanted > this.keepAlive) this.#discard(it);
    }
    queue.sort((a, b) => b.priority - a.priority);
    const start = this.clock();
    for (const it of queue) {
      if (this.#inFlight >= this.maxConcurrent) break;
      if (this.clock() - start >= budgetMs) break;
      this.#start(it, now);
    }
    this.#enforceBudget();
  }

  #start(it, now) {
    const t0 = this.clock();
    it.controller = new AbortController();
    const done = (data) => {
      it.data = data; it.state = 'ready'; it.controller = null;
      // Ficou pronto depois de cancelado: descarta já, para não vazar memória de GPU.
      if (!it.wanted) { this.#discard(it); return; }
      this.onReady?.({ id: it.id, group: it.group, ms: this.clock() - t0 });
    };
    const fail = (e) => {
      it.controller = null;
      if (!it.wanted) { this.#items.delete(it.id); return; }
      it.retries++;
      it.state = it.retries > this.maxRetries ? 'failed' : 'queued';
      it.notBefore = now + 2 ** it.retries;
      this.onError?.({ id: it.id, group: it.group, message: String(e?.message ?? e) });
    };
    let r;
    try { r = it.load(it.controller.signal); } catch (e) { fail(e); return; }
    if (typeof r?.then !== 'function') { done(r); return; }
    it.state = 'loading';
    this.#inFlight++;
    r.then((d) => { this.#inFlight--; done(d); }, (e) => { this.#inFlight--; fail(e); });
  }

  #discard(it) {
    if (it.state === 'ready') it.dispose?.(it.data);
    it.data = null;
    this.#items.delete(it.id);
  }

  #enforceBudget() {
    let used = this.usedBytes();
    if (used <= this.memoryBudget) return;
    const idle = [...this.#items.values()].filter((i) => i.state === 'ready' && !i.wanted)
      .sort((a, b) => a.lastWanted - b.lastWanted);
    for (const it of idle) {
      if (used <= this.memoryBudget) break;
      used -= it.bytes;
      this.#discard(it);
    }
  }

  usedBytes() {
    let n = 0;
    for (const i of this.#items.values()) if (i.state === 'ready') n += i.bytes;
    return n;
  }
  stats() {
    const s = { queued: 0, loading: 0, ready: 0, failed: 0, bytes: this.usedBytes() };
    for (const i of this.#items.values()) s[i.state]++;
    return s;
  }
  /** Descarta tudo de um grupo já (ex.: troca de perfil gráfico). */
  dropGroup(group) {
    for (const it of [...this.#items.values()]) {
      if (it.group !== group) continue;
      it.wanted = false;
      if (it.state === 'ready') this.#discard(it);
      else if (it.state === 'loading') it.controller?.abort();
      else this.#items.delete(it.id);
    }
    this.#groups.delete(group);
  }
}
