import { FLAGS, PENALTIES } from '../config/rules.js';
import { checkFailures } from './reliability.js';
import { DrsControl } from './DrsControl.js';
import { Wake } from './Wake.js';

/** Meia largura do carro com as rodas (m): fora do limite só quando nenhuma roda toca a pista. */
const HALF_CAR = 0.95;

/**
 * Direção de prova: limites de pista, bandeiras, safety car virtual, batidas e punições. Também liga vácuo e DRS,
 * que dependem da posição de todos.
 *
 * Eventos: race:flag { flag }, race:notice, race:penalty { entrant, seconds, reason }.
 * Cada carro recebe `flag`: 'green', 'yellow', 'blue' ou 'vsc'.
 */
export class RaceControl {
  /** @param {{ track: object, bus: object, weather: object, random?: () => number }} context */
  constructor({ track, bus, weather, random = Math.random }) {
    Object.assign(this, { track, bus, weather, random });
    this.wake = new Wake(track);
    this.drs = new DrsControl(track);
    this.enabled = true;
    this.reset();
    this.off = bus.on('physics:impact', ({ a, b, force }) => { if (a?.car && b?.car) this.#touch(a.car, b.car, force); });
  }

  reset() {
    this.posts = new Array(FLAGS.posts).fill(0);
    this.vsc = 0;
    this.pairs = new Map();
    this.flag = 'green';
  }

  /** @param {import('./RaceWeekend.js').RaceWeekend | null} weekend null = pista livre */
  step(dt, cars, weekend = null) {
    const phase = weekend?.phase ?? 'free';
    const racing = phase === 'race';
    this.cars = cars;
    this.clock = weekend?.clock ?? 0;
    this.wake.step(dt, cars);
    this.drs.step(cars, { race: racing, enabled: ['free', 'qualifying', 'race'].includes(phase) && !this.weather.wet && !this.vsc && phase !== 'over' });
    for (const e of cars) {
      e.control ??= { off: 0, armed: true, warnings: 0, blue: 0, fast: 0, ahead: new Map() };
      if (this.enabled && !e.out) this.#limits(dt, e, phase);
      else e.flag = 'green';
    }
    if (racing) {
      for (const e of checkFailures(dt, cars, weekend.format.laps * this.track.length)) {
        const near = e.s !== null && weekend.format.laps > 2;
        weekend.retire(e, e.reason);
        if (near && !e.player) this.neutralize();
      }
    }
    if (!this.enabled) return;
    if (racing) {
      this.#dangers(dt, cars);
      this.#neutral(dt, cars);
      this.#blue(dt, cars);
      this.#yellowPasses(cars);
      this.#settleContacts(dt, weekend);
    } else {
      this.posts.fill(0);
      this.vsc = 0;
      this.pairs.clear();
      for (const e of cars) e.blue = false;
      if (phase === 'qualifying') this.#traffic(cars);
    }
    this.#announce(cars, weekend);
  }

  penalize(e, seconds, reason) {
    e.penalty = (e.penalty ?? 0) + seconds;
    this.bus.emit('race:penalty', { entrant: e, seconds, reason });
    if (e.player) this.bus.emit('race:notice', { text: `${reason}: ${seconds} s somados no fim`, state: 'slower' });
  }

  // --- limites de pista ------------------------------------------------------------------------------------------

  #limits(dt, e, phase) {
    if (e.finished || !['free', 'qualifying', 'race'].includes(phase)) return;
    const { control: c, here } = e;
    if (e.pit !== null || (phase === 'qualifying' && e.pitted)) return; // boxes e volta de aquecer
    let outside = !here;
    if (here) {
      const f = this.track.at(here.s, (this.frame ??= {}));
      outside = here.lateral - HALF_CAR > f.left || here.lateral + HALF_CAR < -f.right;
    }
    c.off = outside ? c.off + dt : 0;
    c.inside = outside ? 0 : (c.inside ?? 0) + dt;
    if (c.inside > 1.5) c.armed = true;
    if (phase === 'race' && (e.gained ?? 0) > PENALTIES.cutDistance) {
      this.penalize(e, PENALTIES.cut, 'Corte de pista');
      e.gained = 0;
      c.armed = false;
      return;
    }
    // Quem saiu e perdeu velocidade já pagou pelo erro.
    if (!c.armed || c.off < 0.25 || e.speed < 25) return;
    c.armed = false;
    if (phase !== 'race') {
      if (e.lapVoid) return;
      e.lapVoid = true;
      this.bus.emit('race:limits', { entrant: e });
      if (e.player) this.bus.emit('race:notice', { text: 'Limite de pista: volta anulada', state: 'slower' });
      return;
    }
    c.warnings += 1;
    if (e.ai) e.ai.wary = c.warnings >= PENALTIES.limitWarnings - 1;
    if (c.warnings > PENALTIES.limitWarnings) this.penalize(e, PENALTIES.limits, 'Limites de pista');
    else if (e.player) this.bus.emit('race:notice', { text: `Limite de pista: aviso ${c.warnings} de ${PENALTIES.limitWarnings}`, state: 'slower' });
  }

  // --- bandeiras -------------------------------------------------------------------------------------------------

  postOf(s) {
    return Math.min(FLAGS.posts - 1, Math.floor((this.track.wrap(s) / this.track.length) * FLAGS.posts));
  }

  #dangers(dt, cars) {
    for (let i = 0; i < this.posts.length; i += 1) this.posts[i] = Math.max(0, this.posts[i] - dt);
    if (this.clock < 12) return;
    for (const e of cars) {
      if (e.out || e.finished || e.s === null || e.speed > FLAGS.slow) {
        e.stopped = 0;
        continue;
      }
      e.stopped = (e.stopped ?? 0) + dt;
      if (e.stopped < 1) continue;
      const post = this.postOf(e.s);
      this.posts[post] = FLAGS.clear;
      this.posts[(post + FLAGS.posts - 1) % FLAGS.posts] = FLAGS.clear; // avisa também quem ainda vai chegar
    }
  }

  /** Um carro que abandona precisa ser retirado: a corrida é neutralizada. */
  neutralize() {
    if (!this.enabled || this.vsc) return;
    this.vsc = FLAGS.vsc[0] + this.random() * FLAGS.vsc[1];
    this.bus.emit('race:notice', { text: 'Safety car virtual: reduza e não ultrapasse', state: 'slower' });
  }

  #neutral(dt, cars) {
    if (!this.vsc) return;
    this.vsc = Math.max(0, this.vsc - dt);
    if (!this.vsc) {
      this.bus.emit('race:notice', { text: 'Bandeira verde', state: 'best' });
      for (const e of cars) e.control.fast = 0;
      return;
    }
    // Só o jogador pode desobedecer; os adversários respeitam o teto por conta própria.
    for (const e of cars) {
      if (!e.player || e.finished || !e.ai) continue;
      const limit = e.ai.speedAt(e.s) * FLAGS.vscPace * 1.15 + 6;
      e.control.fast = Math.max(0, e.control.fast + (e.speed > limit ? dt : -dt));
      if (e.control.fast > FLAGS.vscTolerance) {
        e.control.fast = -10;
        this.penalize(e, PENALTIES.vsc, 'Rápido demais no safety car virtual');
      }
    }
  }

  #blue(dt, cars) {
    const { track } = this;
    for (const e of cars) {
      let chased = false;
      if (!e.finished && !e.out && e.s !== null) {
        for (const o of cars) {
          if (o === e || o.out || o.progress - e.progress < track.length * 0.5) continue;
          const behind = track.wrap(e.s - o.s);
          if (behind < Math.max(12, o.speed * FLAGS.blueGap)) chased = true;
        }
      }
      e.blue = chased;
      e.control.blue = chased ? e.control.blue + dt : 0;
      if (e.player && e.control.blue > FLAGS.blueLimit) {
        e.control.blue = 0;
        this.penalize(e, PENALTIES.blue, 'Ignorou a bandeira azul');
      }
    }
  }

  /** Na classificação, quem aquece ou volta para os boxes dá passagem a quem está em volta rápida. */
  #traffic(cars) {
    const { track } = this;
    for (const e of cars) {
      if (e.out || e.s === null || e.pit !== null || !['out', 'in'].includes(e.run?.stage)) continue;
      e.blue = cars.some((o) => o !== e && !o.out && o.s !== null && o.run?.stage === 'fast' && o.pit === null && track.wrap(e.s - o.s) < Math.max(25, o.speed * 3.2));
    }
  }

  /** Passar alguém em movimento num trecho com amarela é proibido. */
  #yellowPasses(cars) {
    const me = cars.find((e) => e.player);
    if (!me || me.out || me.finished || me.s === null) return;
    const slowed = this.vsc > 0 || this.posts[this.postOf(me.s)] > 0;
    const { ahead } = me.control;
    if (!slowed) {
      ahead.clear();
      return;
    }
    for (const o of cars) {
      if (o === me || o.out) continue;
      const lead = o.progress - me.progress;
      if (lead > 1 && lead < 90) ahead.set(o, true);
      else if (lead < -6 && ahead.delete(o) && o.speed > FLAGS.slow * 1.5 && !o.finished) this.penalize(me, PENALTIES.yellow, 'Ultrapassou com bandeira amarela');
    }
  }

  #announce(cars, weekend) {
    for (const e of cars) {
      if (e.out || e.s === null) continue;
      const yellow = this.posts[this.postOf(e.s + 60)] > 0 || this.posts[this.postOf(e.s)] > 0;
      e.flag = this.vsc ? 'vsc' : yellow ? 'yellow' : e.blue ? 'blue' : 'green';
    }
    const me = cars.find((e) => e.player);
    const flag = weekend?.flag && me?.finished ? 'chequered' : me?.flag ?? 'green';
    if (flag === this.flag) return;
    this.flag = flag;
    this.bus.emit('race:flag', { flag });
  }

  // --- batidas ---------------------------------------------------------------------------------------------------

  #touch(a, b, force) {
    if (!this.cars) return;
    const key = this.#pair(a, b);
    if (!key) return;
    key.blow += (force / 120) / a.mass;
    key.quiet = 0;
  }

  #pair(a, b) {
    for (const p of this.pairs.values()) if ((p.a.vehicle === a && p.b.vehicle === b) || (p.a.vehicle === b && p.b.vehicle === a)) return p;
    const [x, y] = [this.cars.find((e) => e.vehicle === a), this.cars.find((e) => e.vehicle === b)];
    if (!x || !y || x.s === null || y.s === null) return null;
    const half = this.track.length / 2;
    const ds = this.track.wrap(y.s - x.s + half) - half;
    const p = { a: x, b: y, blow: 0, quiet: 0, guilty: this.#blame(x, y, ds) };
    this.pairs.set(p, p);
    return p;
  }

  /** Culpa de quem vem atrás; lado a lado, de quem se moveu para cima do outro. Na dúvida, acidente de corrida. */
  #blame(x, y, ds) {
    if (ds > 2.5) return x;
    if (ds < -2.5) return y;
    const towards = Math.sign(y.lateral - x.lateral) || 1;
    const [vx, vy] = [x.drift * towards, -y.drift * towards];
    if (Math.max(vx, vy) < 1.2 || Math.abs(vx - vy) < 0.8) return null;
    return vx > vy ? x : y;
  }

  #settleContacts(dt, weekend) {
    const { minor, major, minorTime, majorTime } = PENALTIES.contact;
    for (const p of this.pairs.values()) {
      p.quiet += dt;
      if (p.quiet < 0.7) continue;
      this.pairs.delete(p);
      if (!p.guilty || p.guilty.finished || weekend.clock < PENALTIES.grace || p.blow < minor) continue;
      const seconds = p.blow > major ? majorTime : minorTime;
      this.penalize(p.guilty, seconds, 'Causou uma batida');
      const other = p.guilty === p.a ? p.b : p.a;
      if (other.player) this.bus.emit('race:notice', { text: `${p.guilty.driver.name}: ${seconds} s por bater em você` });
    }
  }

  dispose() {
    this.off?.();
  }
}
