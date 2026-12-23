import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS, SURFACES } from '../config/physics.js';
import { PoseTrack } from './PoseTrack.js';

/**
 * Dono do mundo Rapier. Nenhum outro módulo chama `world.step()`.
 *
 * Ordem de cada passo fixo:
 *   1. guarda a pose anterior dos corpos (para interpolar o desenho)
 *   2. executa os geradores de força (motor, aerodinâmica, pneus...)
 *   3. o Rapier integra e resolve os contatos
 *   4. publica os impactos no barramento
 */
export class PhysicsWorld {
  name = 'physics';
  #forces = new Set();
  #tracks = new Map();
  #colliderInfo = new Map();
  /** Índice do colisor dentro do corpo dele. */
  #colliderPart = new Map();
  #events = null;

  /** @param {{ bus?: import('../core/EventBus.js').EventBus, step?: number }} [options] */
  constructor({ bus, step = PHYSICS.step } = {}) {
    this.bus = bus;
    this.stepSize = step;
    this.world = null;
  }

  async init() {
    await RAPIER.init();
    this.RAPIER = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -PHYSICS.gravity, z: 0 });
    this.world.timestep = this.stepSize;
    this.world.numSolverIterations = PHYSICS.solverIterations;
    this.#events = new RAPIER.EventQueue(true);
  }

  /** Registra `fn(dt, time)`, chamada antes de cada passo para aplicar forças. Devolve a função que a remove. */
  addForce(fn) {
    this.#forces.add(fn);
    return () => this.#forces.delete(fn);
  }

  /** Aplica atrito e restituição da tabela de superfícies a um ColliderDesc. */
  withSurface(desc, surfaceId) {
    const s = SURFACES[surfaceId];
    if (!s) throw new Error(`Superfície desconhecida: ${surfaceId}`);
    return desc.setFriction(s.friction).setRestitution(s.restitution);
  }

  /**
   * Cria um corpo dinâmico ou cinemático acompanhado: sua pose passa a ser interpolada para o desenho.
   * @returns {{ body: import('@dimforge/rapier3d-compat').RigidBody, track: PoseTrack }}
   */
  createBody(bodyDesc, colliderDescs, info = {}) {
    const body = this.world.createRigidBody(bodyDesc);
    colliderDescs.forEach((desc, i) => this.#colliderPart.set(this.#attach(desc, body, info).handle, i));
    const track = new PoseTrack(body);
    this.#tracks.set(body.handle, track);
    return { body, track };
  }

  /** Cria geometria estática (pista, muros). */
  createStatic(colliderDesc, info = {}) {
    return this.#attach(colliderDesc, undefined, info);
  }

  #attach(desc, body, info) {
    const collider = this.world.createCollider(desc, body);
    this.#colliderInfo.set(collider.handle, info);
    return collider;
  }

  removeBody(body) {
    for (let i = 0; i < body.numColliders(); i += 1) {
      this.#colliderInfo.delete(body.collider(i).handle);
      this.#colliderPart.delete(body.collider(i).handle);
    }
    this.#tracks.delete(body.handle);
    this.world.removeRigidBody(body);
  }

  infoOf(colliderHandle) {
    return this.#colliderInfo.get(colliderHandle);
  }

  fixedUpdate(dt, time) {
    for (const track of this.#tracks.values()) track.beforeStep();
    for (const force of this.#forces) force(dt, time);
    this.world.step(this.#events);
    for (const track of this.#tracks.values()) track.afterStep();
    this.#events.drainContactForceEvents((event) => {
      const [c1, c2] = [event.collider1(), event.collider2()];
      const a = this.infoOf(c1);
      const b = this.infoOf(c2);
      const force = event.totalForceMagnitude();
      // Quem quiser reagir à batida (danos) recebe a força e qual dos seus volumes foi atingido.
      a?.onImpact?.(this.#colliderPart.get(c1), force, b);
      b?.onImpact?.(this.#colliderPart.get(c2), force, a);
      this.bus?.emit('physics:impact', { a, b, force: event.maxForceMagnitude(), time });
    });
  }

  get bodyCount() {
    return this.#tracks.size;
  }

  get awakeCount() {
    let n = 0;
    for (const t of this.#tracks.values()) if (!t.body.isSleeping()) n += 1;
    return n;
  }

  dispose() {
    this.#events?.free();
    this.world?.free();
    this.#tracks.clear();
    this.#colliderInfo.clear();
    this.#colliderPart.clear();
    this.#forces.clear();
    this.world = null;
  }
}
