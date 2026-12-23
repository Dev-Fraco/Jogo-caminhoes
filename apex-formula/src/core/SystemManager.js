/**
 * Registro e ciclo de vida dos sistemas do simulador.
 *
 * Um sistema é um objeto com `name` e qualquer um destes métodos opcionais:
 *   init(ctx)              preparação (pode ser async); roda na ordem de registro
 *   fixedUpdate(dt, time)  passo fixo da simulação (física, IA, regras de corrida)
 *   update(frameDt, alpha) uma vez por quadro desenhado (câmera, interface, áudio)
 *   dispose()              libera recursos; roda na ordem inversa
 *
 * @typedef {{
 *   name: string,
 *   init?: (ctx: object) => void | Promise<void>,
 *   fixedUpdate?: (dt: number, time: number) => void,
 *   update?: (frameDt: number, alpha: number) => void,
 *   dispose?: () => void,
 * }} System
 */
export class SystemManager {
  /** @type {System[]} */
  #systems = [];
  #fixed = [];
  #frame = [];

  /** @param {System} system */
  add(system) {
    if (!system.name) throw new Error('SystemManager: todo sistema precisa de um nome');
    if (this.has(system.name)) throw new Error(`SystemManager: sistema repetido "${system.name}"`);
    this.#systems.push(system);
    return this;
  }

  has(name) {
    return this.#systems.some((s) => s.name === name);
  }

  /** Inicializa em ordem; `onProgress(nome, índice, total)` alimenta a tela de carregamento. */
  async init(ctx, onProgress) {
    for (const [i, system] of this.#systems.entries()) {
      await onProgress?.(system.name, i, this.#systems.length);
      try {
        await system.init?.(ctx);
      } catch (cause) {
        throw new Error(`Falha ao iniciar o sistema "${system.name}": ${cause?.message ?? cause}`, { cause });
      }
    }
    this.#fixed = this.#systems.filter((s) => s.fixedUpdate);
    this.#frame = this.#systems.filter((s) => s.update);
  }

  fixedUpdate(dt, time) {
    for (const s of this.#fixed) s.fixedUpdate(dt, time);
  }

  update(frameDt, alpha) {
    for (const s of this.#frame) s.update(frameDt, alpha);
  }

  dispose() {
    for (const s of [...this.#systems].reverse()) s.dispose?.();
    this.#systems = [];
    this.#fixed = [];
    this.#frame = [];
  }
}
