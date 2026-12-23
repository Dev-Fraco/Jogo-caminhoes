import { Vector3 } from 'three';

/**
 * Volta de inspeção: um ponto que percorre o eixo em velocidade constante, para conferir traçado e relevo.
 * NÃO é um veículo e não usa física; o carro chega na Etapa 3.
 */
export class TrackInspector {
  constructor(track) {
    this.track = track;
    this.speed = 200 / 3.6;
    this.playing = true;
    this.s = track.length - 90;
    this.previous = this.s;
    this.shown = this.s;
    this.position = new Vector3();
    this.frame = {};
  }

  jump(s) {
    this.s = this.track.wrap(s);
    this.previous = this.s;
  }

  step(dt) {
    this.previous = this.s;
    if (this.playing) this.s += this.speed * dt;
    if (this.s >= this.track.length) {
      this.s -= this.track.length;
      this.previous -= this.track.length;
    }
  }

  interpolate(alpha) {
    this.shown = this.track.wrap(this.previous + (this.s - this.previous) * alpha);
    this.track.at(this.shown, this.frame);
    this.position.set(this.frame.x, this.frame.y, this.frame.z);
  }

  /** Ponto do eixo a `ahead` metros, com média curta para a câmera não sentir cada estação. */
  look(ahead, out) {
    const p = {};
    out.set(0, 0, 0);
    for (const d of [-6, -3, 0, 3, 6]) {
      this.track.at(this.shown + ahead + d, p);
      out.x += p.x / 5;
      out.y += p.y / 5;
      out.z += p.z / 5;
    }
    return out;
  }
}
