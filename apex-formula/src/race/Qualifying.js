import { PitDriver } from '../ai/PitDriver.js';
import { garageOf } from '../track/placeOnTrack.js';

/** Volta de aquecer, volta rápida e volta de recolher, mais a folga para outra saída (s). */
const RUN = 320;
/** Quem sai com menos tempo que isto não chega a abrir volta antes do zero. */
const LATEST = 118;
const STEP = 12; // m

/**
 * Uma parte da classificação. Todos começam parados diante das garagens; cada um sai na sua hora, aquece, faz a volta
 * rápida e volta. `e.run.stage`: box → out → fast → in → box.
 *
 * `advance` adianta o relógio sem calcular a física: percorre a pista na velocidade planejada de cada piloto e recoloca
 * cada carro onde ele estaria. Quem fecha uma volta no intervalo recebe o tempo desse mesmo cálculo.
 */
export class Qualifying {
  /** @param {{ track: object, random: () => number, place: Function, park: Function, prepare: Function, onLap: Function, estimate: (e: object) => number }} context */
  constructor(context) {
    Object.assign(this, context);
    const { pit, length } = this.track;
    this.pit = pit;
    this.length = length;
  }

  start(pool, seconds) {
    this.clock = 0;
    this.seconds = seconds;
    this.pool = pool;
    const runs = Math.max(1, Math.min(3, Math.floor((seconds - 40) / RUN)));
    // Os mais lentos costumam sair primeiro; o sorteio embaralha um pouco.
    const queue = pool.filter((e) => !e.player).sort((a, b) => a.driver.skill - b.driver.skill + (this.random() - 0.5) * 0.25);
    const gap = Math.min(9, (seconds - LATEST - 20) / Math.max(1, queue.length));
    queue.forEach((e, i) => {
      const last = seconds - LATEST - 8 - (queue.length - 1 - i) * Math.min(5, gap);
      e.run = { stage: 'box', outAt: 6 + i * gap, left: runs, last };
    });
    for (const e of pool) {
      if (e.player) e.run = { stage: 'box', outAt: Infinity, left: Infinity };
      e.run.pit = new PitDriver(this.pit, e.garage);
      e.quickLap = null;
      e.voided = false;
      this.#box(e);
    }
  }

  /** Estaciona, com pneus novos e tanque para mais uma saída. Rivais parados não gastam cálculo. */
  #box(e) {
    const { run } = e;
    run.stage = 'box';
    run.pit.mode = null;
    e.vehicle.setActive(true);
    this.prepare(e, 'qualifying');
    this.park(e, e.garage);
    const { at } = garageOf(this.pit, e.garage);
    const s = this.pit.trackS(at);
    this.#at(e, s);
    Object.assign(e, { pit: at, pitted: true, speed: 0, idle: 0, lapVoid: false });
    e.ai.reset();
    if (!e.player) e.vehicle.setActive(false);
  }

  /** Reaparece em `s` na volta em que já estava. Num salto longo não dá para saber pela distância mais curta. */
  #at(e, s) {
    e.s = s;
    e.progress = e.laps * this.length + s;
  }

  /** O carro volta já para a garagem: escolha do jogador, ou recolhido pelos fiscais. */
  toBox(e) {
    if (!e.player) this.#nextRun(e);
    this.#box(e);
  }

  #nextRun(e) {
    const { run } = e;
    run.left -= 1;
    const ready = this.clock + 45 + this.random() * 50;
    // A última saída é guardada para o fim da sessão, quando a pista está melhor.
    run.outAt = run.left <= 0 ? Infinity : run.left === 1 ? Math.max(ready, run.last) : ready;
    if (run.outAt > this.seconds - LATEST) run.outAt = Infinity;
  }

  leave(e) {
    if (e.run?.stage !== 'box') return;
    e.vehicle.setActive(true);
    e.run.stage = 'out';
    e.run.pit.start('leave');
  }

  /** Carros andando na faixa, menos `me`. */
  lane(me) {
    return this.pool.filter((e) => e !== me && e.pit !== null && e.run.stage !== 'box').map((e) => ({ a: e.pit, speed: e.speed }));
  }

  /** Ninguém vindo por trás nem parado logo à frente da garagem. */
  #clear(e) {
    const { at } = garageOf(this.pit, e.garage);
    return this.lane(e).every(({ a }) => a < at - 75 || a > at + 30);
  }

  step(dt) {
    this.clock += dt;
    const over = this.clock >= this.seconds;
    for (const e of this.pool) {
      const { run } = e;
      if (e.out) continue;
      if (run.stage === 'box') {
        if (!e.player && this.clock >= run.outAt && !over && this.#clear(e)) this.leave(e);
        continue;
      }
      const { pit } = run;
      if (pit.mode) {
        pit.locate(e.vehicle);
        if (pit.mode === 'leave' && pit.a > this.pit.end - 4) pit.mode = null;
        else if (pit.arrived && e.speed < 0.6) {
          pit.still += dt;
          if (pit.still > 1.2) this.toBox(e); // os mecânicos empurram o carro para a garagem
        }
      } else if (e.here && (run.stage === 'in' || e.player)) {
        // O jogador entra nos boxes quando quiser: basta passar pela entrada.
        if (run.stage === 'in' && e.here.inside && this.track.wrap(e.here.s - this.pit.entryS) < 40) pit.start('enter');
        else if (e.player && e.pit !== null && e.pit < 330) { pit.start('enter'); run.stage = 'in'; }
      }
    }
  }

  /** Passou pela linha de chegada na pista. @returns {boolean} se fechou uma volta rápida */
  crossed(e, over) {
    const { run } = e;
    if (e.pit !== null || run.stage === 'in') return false;
    if (run.stage === 'out') {
      run.stage = over ? 'in' : 'fast';
      run.ratio = null;
      return false;
    }
    if (!e.player || over) run.stage = 'in';
    return true;
  }

  /** Alguém ainda está em volta rápida aberta. */
  get open() {
    return this.pool.some((e) => e.run.stage === 'fast' && !e.out);
  }

  /** Segundos de uma volta somados com o mesmo passo de `#travel`, para o total bater com o tempo previsto. */
  #sum(e) {
    let t = 0;
    for (let s = 0; s < this.length; s += STEP) t += Math.min(STEP, this.length - s) / e.ai.speedAt(s);
    return t;
  }

  // --- adiantar o tempo ------------------------------------------------------------------------------------------

  advance(seconds) {
    const moving = [];
    for (const e of this.pool) {
      if (e.player || e.out) continue;
      const state = this.#travel(e, seconds);
      if (state) moving.push([e, state]);
    }
    this.clock += seconds;
    // Na pista, ninguém reaparece em cima de outro: quem vem atrás recua.
    moving.sort((a, b) => b[1].s - a[1].s);
    moving.forEach(([e, state], i) => {
      if (i) state.s = Math.min(state.s, moving[i - 1][1].s - 32);
      state.s = Math.max(5, state.s);
      const v = e.ai.speedAt(state.s) * (e.run.stage === 'fast' ? 0.95 : 0.8);
      e.vehicle.setActive(true);
      this.place(e, state.s, e.ai.lateral(state.s, 0), v);
      this.#at(e, state.s);
      Object.assign(e, { pit: null, pitted: e.run.stage !== 'fast', speed: v, idle: 0, here: null, lateral: e.ai.lateral(state.s, 0) });
      e.run.pit.mode = null;
    });
  }

  /** Percorre `t` segundos do programa de um piloto. Devolve a posição na pista, ou null se terminou nos boxes. */
  #travel(e, t) {
    const { pit, length } = this;
    const { run } = e;
    const from = this.clock;
    let left = t;
    let [a, s] = [e.pit, e.pit === null ? e.s ?? 0 : null];
    if (run.stage === 'box') {
      const wait = Math.max(0, run.outAt - from);
      if (wait >= t) return null;
      left -= wait;
      run.stage = 'out';
      a = garageOf(pit, e.garage).at;
    }
    const profile = run.pit.profile;
    while (left > 0) {
      if (a !== null) {
        if (run.stage === 'in') {
          this.toBox(e);
          return null;
        }
        left -= STEP / Math.max(8, profile.at(a));
        a += STEP;
        if (a >= pit.end) [a, s] = [null, pit.exitS];
        continue;
      }
      if (run.stage === 'in' && s >= pit.entryS && s < pit.entryS + 40) {
        this.toBox(e);
        return null;
      }
      const ds = Math.min(STEP, length - s + 0.01);
      const fast = run.stage === 'fast';
      if (fast) run.ratio ??= this.estimate(e) / this.#sum(e);
      const dt = (ds / e.ai.speedAt(s)) * (fast ? run.ratio : 1.12);
      left -= dt;
      s += ds;
      if (s < length) continue;
      s = 0;
      const now = from + t - left;
      if (this.crossed({ ...e, pit: null, run }, now >= this.seconds)) this.onLap(e, now - e.lapStart);
      e.lapStart = now;
      e.laps += 1;
    }
    if (a !== null) {
      // Ainda na faixa: espera na garagem e sai assim que o tempo voltar a correr.
      if (run.stage === 'out') Object.assign(run, { outAt: from + t });
      if (run.stage === 'in') this.toBox(e);
      else this.#box(e);
      return null;
    }
    return { s };
  }

}
