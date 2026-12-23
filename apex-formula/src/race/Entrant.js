/** Salto máximo de distância (m) aceito entre dois passos. Mais que isso é atalho: a volta fica parada até o carro voltar. */
const JUMP = 260;

/** Um carro inscrito: piloto, equipe, progresso na pista e tempos. */
export class Entrant {
  constructor({ team, driver, vehicle, ai, player = false }) {
    Object.assign(this, { team, driver, vehicle, ai, player });
    this.reset();
  }

  /** `progress`: metros desde a linha de chegada na largada; negativo no grid atrás dela. */
  reset(progress = 0) {
    Object.assign(this, {
      progress, laps: 0, lapStart: 0, lastLap: null, bestLap: null, position: 0, out: false, finished: false, time: null, penalty: 0,
      s: null, lateral: 0, speed: 0, drift: 0, here: null, cutting: false, idle: 0, rescues: 0, gap: 0, reaction: 0,
      drs: null, control: null, flag: 'green', blue: false, stopped: 0, gained: 0, lapVoid: false, broken: 0,
      /** Metros na faixa de boxes, ou null na pista; `pitted`: esta volta passou por ela e não vale tempo. */
      pit: null, pitted: false,
    });
  }

  /** Lê onde o carro está. @returns {number | null} tempo da volta que fechou neste passo */
  observe(dt, track, time) {
    const p = this.vehicle.body.translation();
    const here = this.#inPits(track, p) ?? track.project(p.x, p.z);
    this.here = here;
    this.speed = Math.max(0, this.vehicle.telemetry.forward);
    if (!here) return null;
    this.drift += ((here.lateral - this.lateral) / dt - this.drift) * 0.08;
    this.lateral = here.lateral;
    const half = track.length / 2;
    const ds = this.s === null ? 0 : track.wrap(here.s - this.s + half) - half;
    this.cutting = Math.abs(ds) > JUMP;
    // Metros ganhos de uma vez, por cima do que o carro andou: sinal de corte de caminho.
    if (ds > 12) this.gained += ds;
    if (this.cutting) return null;
    this.s = here.s;
    this.progress += ds;
    if (Math.floor(this.progress / track.length) <= this.laps - 1 || this.progress < (this.laps + 1) * track.length) return null;
    // Instante exato da linha dentro do passo.
    const after = ds > 0 ? ((this.progress - (this.laps + 1) * track.length) / ds) * dt : 0;
    this.laps += 1;
    const lap = time - after - this.lapStart;
    this.lapStart = time - after;
    this.lastLap = lap;
    if (this.bestLap === null || lap < this.bestLap) this.bestLap = lap;
    return lap;
  }

  /** Na faixa de boxes a posição vem dela: medida pela pista, saltaria para outra reta. */
  #inPits(track, p) {
    const { pit } = track;
    // Só procura quem pode estar lá: a faixa vai do fim da volta até a Reta Oposta.
    if (!pit || (this.pit === null && (this.here?.inside || (this.s !== null && this.s > pit.exitS + 50 && this.s < pit.entryS - 50)))) return null;
    const q = pit.project(p.x, p.z);
    this.pit = q && q.a > 45 && q.a < pit.end - 45 && q.outside < 1 ? q.a : null;
    if (this.pit === null) return null;
    this.pitted = true;
    return Object.assign(this.lane ??= { inside: false }, { s: pit.trackS(q.a), lateral: 20 });
  }

  /** Recolocado na pista: a próxima leitura não conta como distância percorrida. */
  replaced(s, track) {
    if (this.s !== null) {
      const half = track.length / 2;
      this.progress += track.wrap(s - this.s + half) - half;
    }
    this.s = s;
  }
}
