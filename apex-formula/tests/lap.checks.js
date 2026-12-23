import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS, airDensityAt } from '../src/config/physics.js';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { LapTrace } from '../src/race/LapTrace.js';
import { LapTimer, formatLap } from '../src/race/LapTimer.js';
import { TrackPhysics } from '../src/track/TrackPhysics.js';
import { RacingLine } from '../src/track/racingLine.js';
import { AutoDriver } from '../src/vehicle/AutoDriver.js';
import { pilotProfile } from '../src/vehicle/pilotProfile.js';
import { Vehicle } from '../src/vehicle/Vehicle.js';
import { readTrack } from './support/readTrack.js';

let track;
let physics;
let line;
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

describe('volta em Interlagos', () => {
  it('a linha de corrida fica dentro da pista', () => {
    const f = {};
    for (let i = 0; i < line.count; i += 1) {
      track.at(i * line.step, f);
      expect(line.offset[i]).toBeLessThanOrEqual(f.left - 1);
      expect(line.offset[i]).toBeGreaterThanOrEqual(-f.right + 1);
    }
  });

  it('o piloto automático completa duas voltas só com volante e pedais', () => {
    const car = new Vehicle(physics, { airDensity, surfaceAt: (x, z) => track.surfaceAt(x, z) });
    const driver = new AutoDriver(line);
    const timer = new LapTimer(track.length);
    const trace = new LapTrace(track.length);
    trace.previous = 25;
    const f = track.point(25, -4);
    car.place({ x: f.px, y: track.roadHeight(25, -4), z: f.pz, tx: f.tx, tz: f.tz });
    const laps = [];
    let [off, airborne, top, lateral, time] = [0, 0, 0, 0, 0];
    while (laps.length < 2 && time < 190) {
      driver.drive(PHYSICS.step, car);
      physics.fixedUpdate(PHYSICS.step, time);
      time += PHYSICS.step;
      const p = car.body.translation();
      const here = track.project(p.x, p.z);
      expect(here, `carro longe da pista aos ${time.toFixed(1)} s`).not.toBeNull();
      if (!here.inside) off += 1;
      if (car.wheels.every((w) => w.load < 1)) airborne += 1;
      top = Math.max(top, car.telemetry.forward * 3.6);
      lateral = Math.max(lateral, Math.abs(car.telemetry.accelLat) / 9.81);
      const lap = timer.step(PHYSICS.step, here.s, car.telemetry.forward);
      trace.step(here.s, timer.time, car.telemetry.forward, lap, timer.valid);
      if (lap) laps.push(lap);
    }
    console.log(`voltas ${laps.map(formatLap).join(' e ')}; máxima ${top.toFixed(0)} km/h, lateral ${lateral.toFixed(1)} g, no ar ${(airborne / 120).toFixed(2)} s`);
    expect(laps).toHaveLength(2);
    expect(trace.lastSectors.reduce((a, b) => a + b)).toBeCloseTo(laps[1], 1);
    expect(trace.bestLap).toBeCloseTo(laps[1], 6);
    expect(off).toBe(0);
    expect(airborne).toBeLessThan(12);
    // Pole real de 2018: 1:07,3, com motor elétrico e piloto no limite.
    expect(laps[1]).toBeGreaterThan(68);
    expect(laps[1]).toBeLessThan(80);
    car.dispose();
  }, 60000);
});
