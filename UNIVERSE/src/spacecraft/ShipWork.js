/**
 * O que há para fazer dentro da nave: manutenção, telescópio e estante de amostras. Lógica pura.
 * Os aparelhos se desgastam com o uso; atrasar a manutenção nunca põe a viagem em risco, só deixa a dobra mais lenta (reator).
 */
import { clamp } from '../core/vec3.js';
import { DEEP_SKY } from '../data/deepsky.js';
import { DEPOT } from '../data/places.js';

const MIN = 60, KEY = 'universe.oficina';
/** at: posição (x, z) do aparelho na planta; hours: segundos de uso até pedir manutenção; wear: desgaste no começo do jogo. */
export const JOBS = Object.freeze([
  { id: 'filtro', name: 'Filtro de ar', act: 'Trocar o filtro de ar', done: 'Filtro novo. O ar da cabine está limpo.', at: [1.2, 0.05], seconds: 5, life: 25 * MIN, wear: 0.85 },
  { id: 'computador', name: 'Computador de voo', act: 'Reiniciar o computador de voo', done: 'Computador reiniciado. Todos os módulos respondem.', at: [1.3, 5.0], seconds: 6, life: 35 * MIN, wear: 0.6 },
  { id: 'reator', name: 'Reator', act: 'Estabilizar o reator', done: 'Plasma estável. A dobra volta a acelerar com toda a força.', at: [0, 5.9], life: 30 * MIN, wear: 0.4, tune: true },
].map(Object.freeze));
export const DESKS = Object.freeze({ telescopio: [1.05, 4.08], amostras: [-1.05, 4.08] });
const REACH = 1.35, DUE = 1, EARLY = 0.35, HITS = 3;

export class ShipWork {
  constructor(bus, storage = null) {
    Object.assign(this, { bus, storage }); this.wear = Object.fromEntries(JOBS.map((j) => [j.id, j.wear])); this.busy = null; this.photo = 0; this.sample = -1; this.done = 0;
    this.told = new Set();
    try { const s = JSON.parse(storage?.getItem(KEY) ?? 'null'); for (const j of JOBS) if (Number.isFinite(s?.wear?.[j.id])) this.wear[j.id] = clamp(s.wear[j.id], 0, 1); if (Number.isInteger(s?.done)) this.done = Math.max(0, s.done); } catch { /* ilegível: começa do zero */ }
  }
  #save() { try { this.storage?.setItem(KEY, JSON.stringify({ wear: this.wear, done: this.done })); } catch { /* vale só nesta sessão */ } }
  due(id) { return this.wear[id] >= DUE; }
  get pending() { return JOBS.filter((j) => this.due(j.id)); }
  /** Aceleração da dobra: metade enquanto o reator espera manutenção. */
  get warpTune() { return this.due('reator') ? 0.5 : 1; }
  /** Plasma do reator, de −1 a 1: 0 é o ponto certo. */
  get needle() { return this.busy?.job.tune ? Math.sin(this.busy.t * 2.1) : 0; }
  get centred() { return Math.abs(this.needle) < 0.42; }

  /** @param {{x:number, z:number, yaw:number}|null} walker null = sentado */
  update(dt, walker, warping = false) {
    for (const j of JOBS) {
      this.wear[j.id] = Math.min(DUE, this.wear[j.id] + (dt / j.life) * (j.tune && warping ? 4 : 1));
      if (this.due(j.id) && !this.told.has(j.id)) { this.told.add(j.id); this.bus?.emit('ship:work', { id: j.id, state: 'pendente' }); this.#save(); }
    }
    const { busy } = this; if (!busy) return;
    busy.t += dt;
    if (!walker || this.#distance(walker, busy.job.at) > REACH + 0.4) { this.busy = null; this.bus?.emit('ship:work', { id: busy.job.id, state: 'parado' }); return; }
    if (!busy.job.tune && busy.t >= busy.job.seconds) this.#finish(busy.job);
  }
  #finish(job) { this.busy = null; this.wear[job.id] = 0; this.told.delete(job.id); this.done++; this.#save(); this.bus?.emit('ship:work', { id: job.id, state: 'feito', text: job.done }); }
  #distance(w, at) { return Math.hypot(w.x - at[0], w.z - at[1]); }
  /** O que está ao alcance e na frente de quem anda. */
  #facing(w) {
    let best = null;
    for (const [id, at] of [...JOBS.map((j) => [j.id, j.at]), ...Object.entries(DESKS)]) {
      const dx = at[0] - w.x, dz = at[1] - w.z, d = Math.hypot(dx, dz), ahead = (-Math.sin(w.yaw) * dx - Math.cos(w.yaw) * dz) / Math.max(0.01, d);
      if (d < REACH && ahead > 0.55 && (!best || d - ahead < best.score)) best = { id, score: d - ahead };
    }
    return best?.id ?? null;
  }
  /** @param {{x,z,yaw}} w @param {import('../travel/Mission.js').Mission} mission @returns {null|{label:string, why?:string, run?:()=>void}} */
  action(w, mission) {
    const { busy } = this;
    if (busy && !busy.job.tune) return { label: busy.job.act, why: `${Math.ceil(busy.job.seconds - busy.t)} s` };
    if (busy) return { label: `Aperte quando o plasma ficar branco (${busy.hits} de ${HITS})`, run: () => {
      if (this.centred) { if (++busy.hits >= HITS) this.#finish(busy.job); else this.bus?.emit('ship:work', { id: 'reator', state: 'acerto' }); } else { busy.hits = Math.max(0, busy.hits - 1); this.bus?.emit('ship:work', { id: 'reator', state: 'erro' }); }
    } };
    const id = this.#facing(w); if (!id) return null;
    if (id === 'telescopio') return { label: 'Próxima foto do telescópio', run: () => this.showPhoto(this.photo + 1) };
    if (id === 'amostras') {
      const held = [...mission.tubes]; if (!held.length) return { label: 'Estante de amostras', why: 'Vazia: os tubos estão em Marte' };
      return { label: 'Examinar a próxima amostra', run: () => { const next = held[(held.indexOf(this.sample) + 1) % held.length], t = DEPOT.tubes[next]; this.sample = next; this.bus?.emit('ship:work', { id: 'amostras', state: 'exame', text: `${t.name}: ${t.content}.` }); } };
    }
    const job = JOBS.find((j) => j.id === id);
    if (this.wear[id] < EARLY) return { label: job.name, why: 'Em dia' };
    return { label: job.act, run: () => { this.busy = { job, t: 0, hits: 0 }; this.bus?.emit('ship:work', { id, state: 'comeco' }); } };
  }
  showPhoto(i) { this.photo = (i + DEEP_SKY.length) % DEEP_SKY.length; const d = DEEP_SKY[this.photo]; this.bus?.emit('ship:work', { id: 'telescopio', state: 'foto', text: `${d.name}. ${d.text}` }); return d; }
}
