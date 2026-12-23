import { DIFFICULTY, QUALIFYING, RACE } from '../config/race.js';
import { TEAMS } from '../config/teams.js';
import { Qualifying } from './Qualifying.js';

/**
 * Regras do fim de semana, sem nada de tela: classificação em três partes, grid, luzes, corrida, bandeirada e resultado.
 *
 * `phase`: idle → [qualifying →] grid → lights → race → over
 * Eventos: race:phase, race:light, race:start, race:lap, race:finish, race:notice.
 */
export class RaceWeekend {
  /**
   * @param {{ track: object, bus: { emit(type: string, payload: object): void }, random: () => number,
   *   place: (entrant: object, s: number, lateral: number, speed?: number) => void, park?: (entrant: object, slot: number) => void, prepare?: (entrant: object, session: string) => void }} context
   *   `place` põe o carro na pista; `park`, diante da garagem; `prepare` calça pneus e abastece antes de cada sessão
   */
  constructor({ track, bus, random, place, park = () => {}, prepare = () => {} }) {
    Object.assign(this, { track, bus, random, place, park, prepare });
    this.phase = 'idle';
    this.entrants = [];
    this.order = [];
  }

  get player() {
    return this.entrants.find((e) => e.player);
  }

  get running() {
    return !['idle', 'over'].includes(this.phase);
  }

  /** @param {{ laps: number, difficulty: string, qualifying: 'short' | 'full' | 'none', start: 'last' | 'middle' | 'first' }} format */
  begin(entrants, format) {
    this.entrants = entrants;
    this.format = format;
    this.grip = DIFFICULTY[format.difficulty].grip;
    this.results = null;
    this.session = null;
    this.waiting = false;
    this.qualified = [];
    for (const e of entrants) {
      const team = TEAMS.indexOf(e.team);
      e.garage = team * 2 + Math.max(0, e.team.drivers.indexOf(e.driver));
    }
    const { minutes } = QUALIFYING[format.qualifying];
    if (minutes) {
      this.minutes = minutes;
      this.#startQualifying();
    } else {
      // Sem classificação: do melhor para o pior conjunto, com um pouco de sorte.
      const rivals = entrants.filter((e) => !e.player).sort((a, b) => this.#strength(b) - this.#strength(a));
      const slot = { first: 0, middle: Math.floor(rivals.length / 2), last: rivals.length }[format.start];
      if (this.player) rivals.splice(slot, 0, this.player);
      this.#toGrid(rivals);
    }
  }

  #strength(e) {
    e.luck ??= this.random();
    return e.driver.skill * 0.1 + e.team.power * 0.5 + e.team.downforce * 0.5 + e.luck * 0.012;
  }

  #enter(phase) {
    this.phase = phase;
    this.clock = 0;
    this.bus.emit('race:phase', { phase, part: this.part });
  }

  // --- classificação ---------------------------------------------------------------------------------------------

  #startQualifying() {
    const { track, random, place, park, prepare } = this;
    this.session = new Qualifying({
      track, random, place, park, prepare,
      estimate: (e) => this.#estimate(e),
      onLap: (e, lap) => this.#timed(e, lap),
    });
    for (const e of this.entrants) {
      e.vehicle.setActive(true);
      e.reset(0);
      e.quickLap = null;
      e.s = 0; // a garagem corrige; o progresso só precisa ser coerente com a volta
    }
    this.#qualify(1);
  }

  #qualify(part) {
    this.part = part;
    this.pool = part === 1 ? [...this.entrants] : this.advancing;
    // Quem foi eliminado já está estacionado e fica lá até a largada.
    for (const e of this.entrants) if (!this.pool.includes(e)) this.session.toBox(Object.assign(e, { eliminated: true }));
    this.flag = false;
    this.session.start(this.pool, this.minutes[part - 1] * 60);
    this.order = this.#byTime(this.pool);
    this.#enter('qualifying');
  }

  /** Tempo restante de pista nesta parte (s). */
  get remaining() {
    return Math.max(0, this.session.seconds - this.session.clock);
  }

  /** O jogador está parado na garagem, à espera de sair. */
  get inBox() {
    return this.phase === 'qualifying' && this.player?.run.stage === 'box';
  }

  leaveBox() {
    if (this.inBox) this.session.leave(this.player);
  }

  /** O jogador desiste da volta e reaparece na garagem. */
  backToBox() {
    if (this.phase === 'qualifying' && !this.player.out) this.session.toBox(this.player);
  }

  /** Adianta a sessão com o jogador parado na garagem. @returns {number} segundos adiantados */
  skipTime(seconds) {
    if (!this.inBox && this.player) return 0;
    if (this.phase !== 'qualifying') return 0;
    const step = Math.max(1, Math.min(seconds, this.remaining || seconds));
    this.session.advance(step);
    this.clock = this.session.clock;
    this.#stepQualifying();
    return step;
  }

  #stepQualifying() {
    if (this.remaining === 0) this.flag = true;
    this.order = this.#byTime(this.pool);
    if (!this.flag) return;
    // Acaba quando se fecha a última volta aberta; quem está perdido há muito tempo não segura a sessão.
    if (!this.session.open || this.session.clock > this.session.seconds + 130) this.finishQualifying();
  }

  #timed(e, lap) {
    if (e.quickLap === null || lap < e.quickLap) e.quickLap = lap;
    this.bus.emit('race:lap', { entrant: e, lap });
  }

  /** Encerra a parte atual. Quem ainda não tem volta recebe um tempo estimado pelo ritmo, menos o jogador e quem teve a volta anulada. */
  finishQualifying() {
    if (this.phase !== 'qualifying') return;
    for (const e of this.pool) if (e.quickLap === null && !e.player && !e.voided) e.quickLap = this.#estimate(e);
    this.#settle();
  }

  #estimate(e) {
    return e.ai.estimate() * (1 + (this.random() - 0.5) * 0.006) * (1 + (1 - (e.team.power + e.team.downforce) / 2) * 0.35);
  }

  #byTime(list) {
    return [...list].sort((a, b) => (a.quickLap ?? 1e6 + (a.driver.number)) - (b.quickLap ?? 1e6 + b.driver.number));
  }

  #settle() {
    const order = this.#byTime(this.pool);
    const cut = this.#cut(this.part);
    const eliminated = this.part === 3 ? order : order.slice(cut);
    for (const e of order) (e.quali ??= {})[`q${this.part}`] = e.quickLap;
    this.qualified = [...eliminated, ...this.qualified];
    this.advancing = order.slice(0, cut);
    this.order = order;
    if (this.part === 3) {
      this.#toGrid(this.qualified);
      return;
    }
    const inside = !this.player || this.advancing.includes(this.player);
    if (inside) {
      this.bus.emit('race:notice', { text: this.player ? `Você passou para o Q${this.part + 1}` : `Q${this.part + 1}` });
      this.#qualify(this.part + 1);
      return;
    }
    // O jogador ficou fora: o resto da classificação sai por estimativa, para não fazê-lo esperar.
    this.bus.emit('race:notice', { text: `Eliminado no Q${this.part}: você larga em ${this.qualified.indexOf(this.player) + 1 + cut}º` });
    for (let part = this.part + 1; part <= 3; part += 1) {
      this.part = part;
      this.pool = this.advancing;
      for (const e of this.pool) {
        e.quickLap = this.#estimate(e);
        (e.quali ??= {})[`q${part}`] = e.quickLap;
      }
      const list = this.#byTime(this.pool);
      const keep = part === 3 ? 0 : this.#cut(part);
      this.qualified = [...list.slice(keep), ...this.qualified];
      this.advancing = list.slice(0, keep);
    }
    this.#toGrid(this.qualified);
  }

  /** Com menos de 22 carros a proporção de eliminados é a mesma. */
  #cut(part) {
    return part === 3 ? 0 : Math.max(2, Math.round((RACE.cut[part - 1] / 22) * this.entrants.length));
  }

  /** Quantos passam da parte atual da classificação; 0 no Q3. */
  get survivors() {
    return this.#cut(this.part);
  }

  /** Grid formado e jogador pronto: acende as luzes. */
  toLights() {
    if (this.phase !== 'grid') return;
    this.waiting = false;
    this.clock = 0;
  }

  // --- largada e corrida -----------------------------------------------------------------------------------------

  #toGrid(order) {
    const { track } = this;
    this.grid = [...order];
    order.forEach((e, i) => {
      const { poleAt, spacing, poleLateral, otherLateral } = track.grid;
      // O bico, 2,8 m à frente do centro do carro, fica atrás da marca pintada.
      const at = poleAt - i * spacing - 3.2;
      this.#release(e, track.wrap(at), at, i % 2 === 0 ? poleLateral : otherLateral, 'race');
      e.gridSlot = i + 1;
      e.position = i + 1;
      e.reaction = 0.17 + this.random() * 0.12 + (1 - e.driver.skill) * 0.25;
    });
    this.order = order;
    this.lights = 0;
    this.flag = false;
    // Depois da classificação o jogador vê o grid antes de largar.
    this.waiting = Boolean(this.player && this.session);
    this.session = null;
    this.#enter('grid');
  }

  #release(e, s, progress, lateral, session) {
    e.vehicle.setActive(true);
    e.reset(progress);
    this.prepare(e, session);
    this.place(e, s, lateral);
    e.s = this.track.wrap(s);
    e.lateral = lateral;
    e.run = null;
    e.laps = progress < 0 ? -1 : 0;
    e.ai.reset();
  }

  /** Quebra ou dano grave: fim de prova. O carro do jogador fica onde parou e a corrida dele termina. */
  retire(e, reason) {
    if (e.out || e.finished) return;
    e.retirement = reason;
    this.bus.emit('race:retired', { entrant: e, reason });
    this.bus.emit('race:notice', { text: e.player ? `Fim de prova: ${reason}` : `${e.driver.name} abandonou: ${reason}` });
    if (!e.player) this.#remove(e);
    else {
      e.out = true;
      if (this.phase === 'race') this.#close();
    }
  }

  #remove(e) {
    e.out = true;
    e.vehicle.setActive(false);
  }

  /** Avança as regras. Chamar depois da física, uma vez por passo. */
  step(dt) {
    if (this.phase === 'idle') return;
    this.clock += dt;
    for (const e of this.entrants) {
      if (e.out) continue;
      const lap = e.observe(dt, this.track, this.phase === 'qualifying' ? this.session.clock : this.clock);
      if (lap !== null) this.#lap(e, lap);
      if (!e.player && ['race', 'qualifying', 'over'].includes(this.phase)) this.#watch(dt, e);
    }
    this[{ qualifying: 'stepQualifying', grid: 'stepGrid', lights: 'stepLights', race: 'stepRace', over: 'stepOver' }[this.phase]](dt);
  }

  stepQualifying(dt) {
    this.session.step(dt);
    this.#stepQualifying();
  }

  stepOver() {}

  stepGrid() {
    if (!this.waiting && this.clock > RACE.gridWait) this.#enter('lights');
  }

  stepLights() {
    const lit = Math.min(5, Math.floor(this.clock / RACE.lightEvery));
    if (lit !== this.lights) {
      this.lights = lit;
      this.bus.emit('race:light', { lit });
      if (lit === 5) this.outAt = this.clock + RACE.hold[0] + this.random() * (RACE.hold[1] - RACE.hold[0]);
    }
    const { player } = this;
    if (player && !player.penalty && Math.abs(player.vehicle.telemetry.forward) > 0.6) {
      player.penalty = RACE.jumpStart;
      this.bus.emit('race:notice', { text: `Largada queimada: ${RACE.jumpStart} s somados no fim`, state: 'slower' });
    }
    if (lit === 5 && this.clock >= this.outAt) {
      this.lights = 0;
      this.#enter('race');
      for (const e of this.entrants) e.lapStart = 0;
      this.bus.emit('race:light', { lit: 0 });
      this.bus.emit('race:start', {});
    }
  }

  stepRace() {
    this.#rank();
    if (!this.flag) return;
    this.flagClock ??= this.clock;
    if (this.entrants.every((e) => e.finished || e.out) || this.clock > this.flagClock + RACE.finishWindow) this.#close();
  }

  #lap(e, lap) {
    if (this.phase === 'qualifying') {
      const closed = this.session.crossed(e, this.flag);
      if (closed && !e.lapVoid && !e.pitted) this.#timed(e, lap);
      else if (closed) e.voided = true;
      e.lapVoid = false;
      e.pitted = e.pit !== null;
      return;
    }
    if (this.phase !== 'race') return;
    // Quem larga atrás da linha abre a primeira volta ao cruzá-la, mas o tempo dela conta desde as luzes.
    if (e.laps === 0) {
      e.lapStart = 0;
      e.lastLap = e.bestLap = null;
      return;
    }
    this.bus.emit('race:lap', { entrant: e, lap });
    if (e.laps >= this.format.laps || this.flag) {
      e.finished = true;
      e.time = this.clock + e.penalty;
      if (!this.flag) {
        this.flag = true;
        this.flagClock = this.clock;
      }
      this.bus.emit('race:finish', { entrant: e });
    }
  }

  #rank() {
    this.order = [...this.entrants].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return b.laps - a.laps || a.time - b.time;
      if (a.out !== b.out) return a.out ? 1 : -1;
      return b.progress - a.progress;
    });
    const leader = this.order[0];
    this.order.forEach((e, i) => {
      e.position = i + 1;
      const ahead = this.order[i - 1];
      // Intervalo: distância até o da frente na velocidade de quem persegue.
      e.gap = ahead ? (ahead.progress - e.progress) / Math.max(18, e.speed) : 0;
      e.behind = leader ? Math.floor((leader.progress - e.progress) / this.track.length) : 0;
    });
  }

  /** Classificação final. Quem não recebeu a bandeirada entra pela distância percorrida. */
  #close() {
    this.#rank();
    const winner = this.order[0];
    this.results = this.order.map((e, i) => ({
      entrant: e, position: i + 1, grid: e.gridSlot, laps: Math.max(0, e.laps), bestLap: e.bestLap,
      time: e.finished ? e.time : null, gap: e.finished && e.laps === winner.laps ? e.time - winner.time : null,
      lapsDown: winner.laps - Math.max(0, e.laps), retired: e.out && !e.finished, points: (e.finished || !e.out) && i < RACE.points.length ? RACE.points[i] : 0, penalty: e.penalty,
    }));
    this.#enter('over');
  }

  /** Encerra já: usado quando o jogador recebeu a bandeirada e não quer esperar o resto. */
  finishRace() {
    if (this.phase !== 'race') return;
    this.#close();
  }

  abandon() {
    for (const e of this.entrants) if (!e.player) this.#remove(e);
    this.entrants = this.player ? [this.player] : [];
    this.order = [];
    this.#enter('idle');
  }

  /** Adversário parado: os fiscais o recolocam na pista quando ela está livre; na terceira vez ele abandona. */
  #watch(dt, e) {
    if (e.finished || this.phase === 'over') {
      // Recolhe aos boxes depois da bandeirada, quando ninguém está vendo.
      const { player } = this;
      const half = this.track.length / 2;
      const gap = player?.s == null ? half : Math.abs(this.track.wrap(e.s - player.s + half) - half);
      if (e.progress > (e.laps + 0.12) * this.track.length && gap > 300) this.#remove(e);
      return;
    }
    if (e.run && (e.run.stage === 'box' || e.eliminated)) return;
    const moving = e.speed > 2.5 && e.here;
    e.idle = moving ? 0 : e.idle + dt;
    if (e.idle < 5 || (this.phase === 'race' && this.clock < 8)) return;
    if (e.run?.pit.mode && e.idle < 25) return; // fila na faixa de boxes
    if (this.phase === 'qualifying') {
      this.session.toBox(e);
      return;
    }
    if (e.rescues >= 2) {
      this.retire(e, 'acidente');
      return;
    }
    const { track } = this;
    const s = e.here?.s ?? e.s;
    const half = track.length / 2;
    const busy = this.entrants.some((o) => {
      if (o === e || o.out || o.s === null) return false;
      const ds = track.wrap(o.s - s + half) - half;
      return ds > -(25 + o.speed * 3) && ds < 12;
    });
    if (busy) return;
    e.rescues += 1;
    e.idle = 0;
    const lateral = e.ai.lateral(s, 0) * 0.6;
    this.place(e, s, lateral);
    e.replaced(s, track);
    e.ai.reset();
  }

  /** Cautela (0 a 1) do pelotão nas primeiras curvas depois da largada. */
  get caution() {
    return this.phase === 'race' ? Math.max(0, Math.min(1, (34 - this.clock) / 12)) : 0;
  }

  /** O que o piloto virtual deve fazer agora: null = dirigir; caso contrário, segurar o carro. */
  holds(e) {
    if (this.phase === 'grid' || this.phase === 'lights') return true;
    if (this.phase === 'qualifying') return e.run.stage === 'box';
    return this.phase === 'race' && this.clock < e.reaction;
  }
}
