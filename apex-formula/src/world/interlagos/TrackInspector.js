import { Vector3 } from 'three';

const PIT_SPEED = 80 / 3.6;
/** Distância (m) em que o ponto passa do eixo da pista para o da faixa de boxes, e vice-versa. */
const BLEND = 60;
const smooth = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

/**
 * Volta de inspeção: um ponto que percorre o eixo em velocidade constante, para conferir traçado e relevo.
 * NÃO é um veículo e não usa física; para pilotar existe o cenário `drive`.
 */
export class TrackInspector {
  constructor(track) {
    this.track = track;
    this.speed = 200 / 3.6;
    this.playing = true;
    /** Entrar nos boxes na próxima passagem pela entrada. */
    this.usePit = false;
    /** Distância na faixa de boxes; null quando está na pista. */
    this.pitAt = null;
    this.previousPit = null;
    this.s = track.length - 90;
    this.previous = this.s;
    this.shown = this.s;
    this.position = new Vector3();
    this.frame = {};
  }

  get inPit() {
    return this.pitAt !== null;
  }

  jump(s) {
    this.pitAt = this.previousPit = null;
    this.s = this.track.wrap(s);
    this.previous = this.s;
  }

  step(dt) {
    const { track } = this;
    const { pit } = track;
    this.previous = this.s;
    this.previousPit = this.pitAt;
    if (!this.playing) return;
    if (this.inPit) {
      const limited = this.pitAt > pit.limitFrom - 30 && this.pitAt < pit.limitTo;
      this.pitAt += (limited ? Math.min(PIT_SPEED, this.speed) : this.speed) * dt;
      if (this.pitAt >= pit.end) {
        this.s = this.previous = track.wrap(pit.exitS + this.pitAt - pit.end);
        this.pitAt = this.previousPit = null;
      }
      return;
    }
    this.s += this.speed * dt;
    if (this.usePit && this.previous < pit.entryS && this.s >= pit.entryS) this.pitAt = this.previousPit = this.s - pit.entryS;
    if (this.s >= track.length) {
      this.s -= track.length;
      this.previous -= track.length;
    }
  }

  interpolate(alpha) {
    if (this.inPit) this.pitShown = this.previousPit + (this.pitAt - this.previousPit) * alpha;
    else this.shown = this.track.wrap(this.previous + (this.s - this.previous) * alpha);
    this.#pose(0, this.frame);
    if (this.inPit) this.shown = this.track.project(this.frame.x, this.frame.z)?.s ?? this.shown;
    this.position.set(this.frame.x, this.frame.y, this.frame.z);
  }

  /** Posição e medidas `ahead` metros à frente, na pista ou nos boxes. */
  #pose(ahead, out) {
    const { track } = this;
    const { pit } = track;
    const onTrack = (s) => track.at(s, out);
    if (!this.inPit) return onTrack(this.shown + ahead);
    const a = this.pitShown + ahead;
    if (a <= 0) return onTrack(pit.entryS + a);
    if (a >= pit.end) return onTrack(pit.exitS + a - pit.end);
    const f = pit.at(a, out);
    const p = pit.point(a, f.mid);
    out.x = p.px;
    out.z = p.pz;
    // Junto das pontas mistura com o eixo da pista, para não saltar de um para o outro.
    const w = Math.min(smooth(a / BLEND), smooth((pit.end - a) / BLEND));
    if (w < 1) {
      const m = track.at(a < BLEND ? pit.entryS + a : pit.exitS - (pit.end - a));
      for (const key of ['x', 'z', 'y', 'tx', 'tz', 'camber', 'slope', 'width']) out[key] = m[key] + (out[key] - m[key]) * w;
    }
    return out;
  }

  /** Ponto do trajeto a `ahead` metros, com média curta para a câmera não sentir cada estação. */
  look(ahead, out) {
    const p = {};
    out.set(0, 0, 0);
    for (const d of [-6, -3, 0, 3, 6]) {
      this.#pose(ahead + d, p);
      out.x += p.x / 5;
      out.y += p.y / 5;
      out.z += p.z / 5;
    }
    return out;
  }
}
