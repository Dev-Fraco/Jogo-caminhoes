import { DRS } from '../config/rules.js';

/** Quem pode abrir o flap traseiro, e quando. */
export class DrsControl {
  constructor(track, zones = DRS.zones[track.id] ?? []) {
    this.track = track;
    this.zones = zones;
  }

  #inside(zone, s) {
    return zone.from <= zone.to ? s >= zone.from && s < zone.to : s >= zone.from || s < zone.to;
  }

  /**
   * @param {object[]} cars s, laps, speed, vehicle; recebem `drs`: { allowed, zone, armed }
   * @param {{ race: boolean, enabled: boolean }} state race: exige proximidade; enabled: falso com pista molhada ou neutralizada
   */
  step(cars, { race, enabled }) {
    const { track, zones } = this;
    const half = track.length / 2;
    for (const e of cars) {
      e.drs ??= { allowed: false, zone: null, armed: zones.map(() => false), last: null };
      const { drs } = e;
      if (e.out || e.s === null) {
        drs.allowed = e.vehicle.drsOpen = false;
        continue;
      }
      zones.forEach((zone, i) => {
        const before = drs.last === null ? 0 : track.wrap(zone.detect - drs.last + half) - half;
        const after = track.wrap(zone.detect - e.s + half) - half;
        if (!(before > 0 && after <= 0 && before < 60)) return;
        drs.armed[i] = !race || (e.laps >= DRS.afterLaps && this.#close(e, cars, half));
      });
      drs.last = e.s;
      const at = zones.findIndex((z) => this.#inside(z, e.s));
      drs.zone = at < 0 ? null : zones[at];
      drs.next = zones.some((z, i) => drs.armed[i] || !race);
      drs.allowed = enabled && e.pit == null && at >= 0 && (!race || drs.armed[at]);
      const { controls } = e.vehicle;
      if (!drs.allowed) drs.wanted = false;
      const asked = drs.automatic !== false || drs.wanted;
      e.vehicle.drsOpen = drs.allowed && asked && controls.brake < 0.05 && controls.throttle > 0.3;
    }
  }

  #close(e, cars, half) {
    for (const o of cars) {
      if (o === e || o.out || o.s === null) continue;
      const ds = this.track.wrap(o.s - e.s + half) - half;
      if (ds > 0 && ds / Math.max(10, e.speed) <= DRS.gap) return true;
    }
    return false;
  }
}
