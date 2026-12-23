/** Esteira dos carros: quem segue de perto fura o ar com menos esforço, mas perde sustentação. */
const RATE = 1 / 30;
const REACH = 75;

export class Wake {
  constructor(track) {
    this.track = track;
    this.wait = 0;
  }

  /** @param {{ s: number, lateral: number, speed: number, out?: boolean, vehicle: object }[]} cars */
  step(dt, cars) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait += RATE;
    const { track } = this;
    const half = track.length / 2;
    for (const me of cars) {
      if (me.out || me.s === null) continue;
      let free = 1;
      for (const o of cars) {
        if (o === me || o.out || o.s === null) continue;
        const ds = track.wrap(o.s - me.s + half) - half;
        if (ds <= 2 || ds > REACH) continue;
        const width = 0.95 + ds * 0.022; // a esteira alarga e enfraquece com a distância
        const across = (o.lateral - me.lateral) / width;
        free *= 1 - Math.exp(-(ds - 5) / 34 - across * across) * Math.min(1, o.speed / 45) * (ds < 5 ? 0.9 : 1);
      }
      const want = Math.min(1, 1 - Math.max(0, free));
      me.vehicle.wake += (want - me.vehicle.wake) * Math.min(1, RATE / 0.12);
    }
  }
}
