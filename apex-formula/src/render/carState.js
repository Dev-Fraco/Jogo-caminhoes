import { Quaternion, Vector3 } from 'three';

/**
 * Tudo que desenho, câmeras, som e volante precisam saber do carro num instante. Vem do carro ao vivo ou de uma
 * gravação, e quem lê não sabe a diferença.
 */
export function createCarState() {
  return {
    position: new Vector3(), quaternion: new Quaternion(), velocity: new Vector3(),
    steer: 0, rpm: 4000, load: 0, gear: 1, forward: 0, throttle: 0, brake: 0, drs: 0, shift: 0, cut: 0,
    accelLat: 0, accelLong: 0, vibration: 0, slide: 0, kerb: 0,
    wheels: Array.from({ length: 4 }, () => ({ travel: 0, angle: 0, steer: 0, use: 0, camber: 0, restY: 0.36 })),
  };
}

const mix = (a, b, t) => a + (b - a) * t;

/** Copia o carro ao vivo, interpolado entre os dois últimos passos. `shift`: 1 subindo, -1 reduzindo, 0 fora de troca. */
export function readVehicle(state, vehicle, alpha) {
  const { telemetry: t, transmission, controls, body } = vehicle;
  vehicle.track.interpolate(alpha, state.position, state.quaternion);
  const v = body.linvel();
  state.velocity.set(v.x, v.y, v.z);
  let vibration = 0;
  let slide = 0;
  let kerb = 0;
  vehicle.wheels.forEach((w, i) => {
    const o = state.wheels[i];
    o.travel = mix(w.previous.travel, w.travel, alpha);
    o.angle = mix(w.previous.angle, w.angle, alpha);
    o.steer = mix(w.previous.steer, w.steer, alpha);
    o.use = w.load > 50 ? w.use : 0;
    o.camber = w.camber;
    o.restY = w.restY;
    vibration += Math.abs(w.travelRate) / 4;
    if (w.load > 50) {
      slide = Math.max(slide, Math.min(3, w.use) - 1);
      if (w.ground.surface === 'kerb') kerb += 0.25;
    }
  });
  return Object.assign(state, {
    steer: vehicle.steer, rpm: vehicle.rpm, load: vehicle.engine.load, gear: vehicle.gear, forward: t.forward,
    throttle: controls.throttle, brake: controls.brake, drs: vehicle.drs, cut: Number(vehicle.engine.cut),
    shift: transmission.shifting ? (transmission.upshift ? 1 : -1) : 0,
    accelLat: t.accelLat, accelLong: t.accelLong, vibration, slide: Math.max(0, slide), kerb,
  });
}

const SCALARS = ['steer', 'rpm', 'load', 'gear', 'forward', 'throttle', 'brake', 'drs', 'shift', 'cut', 'accelLat', 'accelLong', 'vibration', 'slide', 'kerb'];
/** Não faz sentido "marcha 3,4": estes valores saltam em vez de interpolar. */
const DISCRETE = new Set(['gear', 'shift', 'cut']);
export const PACKED_SIZE = 10 + SCALARS.length + 4 * 4;

export function packState(state, out, at) {
  state.position.toArray(out, at);
  state.quaternion.toArray(out, at + 3);
  state.velocity.toArray(out, at + 7);
  SCALARS.forEach((k, i) => { out[at + 10 + i] = state[k]; });
  let o = at + 10 + SCALARS.length;
  for (const w of state.wheels) for (const k of ['travel', 'angle', 'steer', 'use']) out[o++] = w[k];
}

const [q0, q1, p1] = [new Quaternion(), new Quaternion(), new Vector3()];

/** Lê a mistura de dois quadros gravados. */
export function unpackState(state, data, a, b, t) {
  state.position.fromArray(data, a).lerp(p1.fromArray(data, b), t);
  state.quaternion.copy(q0.fromArray(data, a).slerp(q1.fromArray(data, b), t));
  state.velocity.fromArray(data, a + 7).lerp(p1.fromArray(data, b + 7), t);
  SCALARS.forEach((k, i) => {
    const [x, y] = [data[a + 10 + i], data[b + 10 + i]];
    state[k] = DISCRETE.has(k) ? (t < 0.5 ? x : y) : mix(x, y, t);
  });
  let o = 10 + SCALARS.length;
  for (const w of state.wheels) {
    for (const k of ['travel', 'angle', 'steer', 'use']) {
      w[k] = mix(data[a + o], data[b + o], t);
      o += 1;
    }
  }
  return state;
}
