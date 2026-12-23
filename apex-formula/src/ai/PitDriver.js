import { CAR } from '../config/car.js';
import { PIT } from '../config/race.js';
import { garageOf } from '../track/placeOnTrack.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const profiles = new WeakMap();

/** Velocidade possível no meio da faixa, metro a metro de 5 em 5, com o limite entre as linhas e a freada antes de cada ponto. */
function profileOf(pit) {
  if (profiles.has(pit)) return profiles.get(pit);
  const step = 5;
  const n = Math.floor(pit.end / step) + 1;
  const at = (a) => { const f = pit.at(a); return pit.point(a, f.mid); };
  const speed = Float32Array.from({ length: n }, (_, i) => {
    const a = clamp(i * step, 10, pit.end - 10);
    const [p, q, r] = [{ ...at(a - 10) }, { ...at(a) }, { ...at(a + 10) }];
    const [ux, uz, vx, vz] = [q.px - p.px, q.pz - p.pz, r.px - q.px, r.pz - q.pz];
    const k = Math.abs(ux * vz - uz * vx) / (10 * Math.hypot(ux, uz) * Math.hypot(vx, vz));
    const bend = Math.sqrt(PIT.cornering / Math.max(k, 1e-4));
    return Math.min(i * step >= pit.limitFrom - 5 && i * step <= pit.limitTo + 5 ? PIT.speed - 0.7 : 90, bend);
  });
  for (let i = n - 2; i >= 0; i -= 1) speed[i] = Math.min(speed[i], Math.sqrt(speed[i + 1] ** 2 + 2 * PIT.braking * step));
  const profile = { step, speed, at: (a) => { const f = clamp(a / step, 0, n - 1.001); const i = Math.floor(f); return speed[i] + (speed[i + 1] - speed[i]) * (f - i); } };
  profiles.set(pit, profile);
  return profile;
}

/**
 * Leva um carro da garagem até a pista (`leave`) ou da pista até a frente da garagem (`enter`), pelos mesmos comandos
 * do jogador. Respeita o limite de velocidade entre as linhas e freia para quem estiver à frente na faixa.
 */
export class PitDriver {
  constructor(pit, slot) {
    this.pit = pit;
    this.garage = garageOf(pit, slot);
    this.profile = profileOf(pit);
    this.mode = null;
    /** Metros desde a entrada da faixa. */
    this.a = null;
  }

  start(mode) {
    this.mode = mode;
    this.a = mode === 'leave' ? this.garage.at : 0;
    this.still = 0;
  }

  locate(vehicle) {
    const p = vehicle.body.translation();
    const q = this.pit.project(p.x, p.z);
    if (q) this.a = q.a;
    this.lateral = q?.lateral ?? 0;
  }

  /** @param {{ a: number, speed: number }[]} lane outros carros andando na faixa */
  drive(vehicle, lane, out = vehicle.controls) {
    const { pit, a } = this;
    const speed = Math.max(0, vehicle.telemetry.forward);
    const p = vehicle.body.translation();
    const q = vehicle.body.rotation();
    const ahead = a + 6.5 + speed * 0.32;
    const t = pit.point(ahead, pit.at(ahead).mid);
    const [dx, dz] = [t.px - p.x, t.pz - p.z];
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const arc = (2 * (dx * fz - dz * fx)) / (dx * dx + dz * dz);
    const slip = clamp(((arc * speed * speed) / 25) * 0.055, -0.06, 0.06);
    out.steer = clamp((Math.atan(arc * CAR.wheelbase) + slip) / CAR.steering.maxAngle, -1, 1);

    let target = Math.min(this.profile.at(a + speed * 0.05), this.profile.at(a + speed * 0.15));
    if (this.mode === 'leave' && a < this.garage.at + 14) target = Math.min(target, 8); // manobra para sair da vaga
    let room = Infinity;
    if (this.mode === 'enter') room = this.garage.at - a;
    let cap = room < Infinity ? Math.sqrt(Math.max(0, 2 * 7 * (room - 0.3))) : Infinity;
    for (const o of lane) {
      const gap = o.a - a - 8.5;
      if (o.a > a && gap < 60) cap = Math.min(cap, gap > 0 ? Math.sqrt(o.speed ** 2 + 2 * 8 * gap) : 0);
    }
    const error = Math.min(target, cap) - speed;
    out.throttle = error > -0.2 ? clamp(0.12 + error * 0.25, 0, speed < 25 ? 0.55 : 1) : 0;
    out.brake = error < -0.5 ? Math.min(1, -error * 0.3) : 0;
    if (cap < 0.6) Object.assign(out, { throttle: 0, brake: 1 });
    return out;
  }

  /** Chegou à frente da garagem e parou. */
  get arrived() {
    return this.mode === 'enter' && Math.abs(this.garage.at - this.a) < 2.5;
  }
}
