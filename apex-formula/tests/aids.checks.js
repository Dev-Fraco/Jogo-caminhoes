import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS, airDensityAt } from '../src/config/physics.js';
import { DrivingAids } from '../src/input/DrivingAids.js';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { RacingLine } from '../src/track/racingLine.js';
import { TrackPhysics } from '../src/track/TrackPhysics.js';
import { AutoDriver } from '../src/vehicle/AutoDriver.js';
import { pilotProfile } from '../src/vehicle/pilotProfile.js';
import { Vehicle } from '../src/vehicle/Vehicle.js';
import { flatRun } from './support/flatRun.js';
import { readTrack } from './support/readTrack.js';

let [track, physics, line] = [];
const airDensity = airDensityAt(765, 22);

beforeAll(async () => {
  track = readTrack();
  physics = new PhysicsWorld();
  await physics.init();
  new TrackPhysics(physics, track).build();
  physics.fixedUpdate(PHYSICS.step, 0);
  line = new RacingLine(track);
  line.speedProfile(pilotProfile(airDensity));
});

/** Alguém que aponta o carro certo, mas nunca tira o pé do acelerador. `weak`: vira menos do que precisa. */
function flatOut(on, { seconds = 100, weak = 1 } = {}) {
  const car = new Vehicle(physics, { airDensity, surfaceAt: (x, z) => track.surfaceAt(x, z) });
  car.assists.automatic = true;
  const aids = new DrivingAids(line, (k) => on.includes(k));
  const hands = new AutoDriver(line);
  const wish = { steer: 0, throttle: 0, brake: 0 };
  const f = track.point(25, -4);
  car.place({ x: f.px, y: track.roadHeight(25, -4), z: f.pz, tx: f.tx, tz: f.tz });
  let [off, travelled, last] = [0, 0, 25];
  for (let t = 0; t < seconds && off < 2; t += PHYSICS.step) {
    hands.drive(PHYSICS.step, car, wish);
    Object.assign(car.controls, { steer: wish.steer * weak, throttle: 1, brake: 0 });
    aids.apply(PHYSICS.step, car);
    physics.fixedUpdate(PHYSICS.step, t);
    const p = car.body.translation();
    const here = track.project(p.x, p.z);
    if (!here?.inside) off += PHYSICS.step;
    if (!here) continue;
    const ds = track.wrap(here.s - last + track.length / 2) - track.length / 2;
    travelled += ds;
    last = here.s;
  }
  car.body.setTranslation({ x: 0, y: 500, z: 0 }, false);
  car.dispose?.();
  return { off, travelled };
}

describe('auxílios de pilotagem', () => {
  it('sem ajuda, pé embaixo termina fora da pista; com freada e curva, completa a volta', () => {
    expect(flatOut([], { seconds: 40 }).off).toBeGreaterThan(1);
    const helped = flatOut(['brakeAssist', 'cornerAssist']);
    expect(helped.off).toBeLessThan(1);
    expect(helped.travelled).toBeGreaterThan(track.length);
  });

  it('a ajuda na direção completa quem vira pouco', () => {
    const [alone, helped] = [[], ['steerAssist']].map((extra) => flatOut(['brakeAssist', 'cornerAssist', ...extra], { seconds: 45, weak: 0.6 }));
    expect(helped.off).toBeLessThanOrEqual(alone.off);
    expect(helped.travelled).toBeGreaterThan(1500);
  });
});

describe('anti-giro', () => {
  /** Uma pancada que joga o carro de lado a 160 km/h, como tocar o muro ou cair torto de uma zebra. */
  const hit = async (antiSpin, spin, surface) => {
    const r = await flatRun({ surface, assists: { antiSpin } });
    r.for(0.5).rolling(160, 4);
    r.car.body.setAngvel({ x: 0, y: spin, z: 0 }, true);
    let worst = 0;
    r.for(2.5, () => {
      r.car.controls.throttle = 1;
      const v = r.car.body.linvel();
      const q = r.car.body.rotation();
      const heading = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
      const off = Math.atan2(v.x, v.z) - heading;
      if (Math.hypot(v.x, v.z) > 5) worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))));
    });
    r.dispose();
    return (worst * 180) / Math.PI;
  };

  it.each([['asphalt', 5], ['asphalt', -5], ['grass', 5]])('segura uma pancada em %s (%i rad/s)', async (surface, spin) => {
    const [alone, helped] = [await hit(false, spin, surface), await hit(true, spin, surface)];
    expect(alone).toBeGreaterThan(40);
    expect(helped).toBeLessThan(30);
  });

  it('não mexe na ré nem no carro reto', async () => {
    const r = await flatRun({ assists: { antiSpin: true } });
    r.for(0.5).rolling(200, 5).for(1, () => { r.car.controls.throttle = 1; });
    expect(r.car.antiSpin.level).toBeLessThan(0.01);
    r.car.body.setLinvel({ x: 0, y: 0, z: -10 }, true);
    r.step();
    expect(r.car.antiSpin.update(1 / 120, true, 0.5, -10, 0.2, 0)).toBe(0);
    r.dispose();
  });
});
