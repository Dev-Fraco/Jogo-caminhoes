import { racingPaths, RaceDriver } from '../../src/ai/RaceDriver.js';
import { PHYSICS, airDensityAt } from '../../src/config/physics.js';
import { DIFFICULTY } from '../../src/config/race.js';
import { TEAMS } from '../../src/config/teams.js';
import { EventBus } from '../../src/core/EventBus.js';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld.js';
import { Entrant } from '../../src/race/Entrant.js';
import { RaceWeekend } from '../../src/race/RaceWeekend.js';
import { placeOnTrack } from '../../src/track/placeOnTrack.js';
import { TrackPhysics } from '../../src/track/TrackPhysics.js';
import { Vehicle } from '../../src/vehicle/Vehicle.js';
import { readTrack } from './readTrack.js';
import { seededRandom } from '../../src/render/textures.js';

/** Corrida completa sem navegador: 22 carros, a mesma física e as mesmas regras do jogo. */
export async function fullField({ format, cars = 22, seed = 3 } = {}) {
  const track = readTrack();
  const bus = new EventBus();
  const physics = new PhysicsWorld({ bus });
  await physics.init();
  new TrackPhysics(physics, track).build();
  physics.fixedUpdate(PHYSICS.step, 0);
  const airDensity = airDensityAt(765, 22);
  const paths = racingPaths(track);
  const level = DIFFICULTY[format.difficulty];
  const field = TEAMS.flatMap((team) => team.drivers.map((driver) => ({ team, driver }))).slice(0, cars);
  const entrants = field.map(({ team, driver }, i) => new Entrant({
    team, driver, player: false,
    vehicle: new Vehicle(physics, { airDensity, surfaceAt: (x, z) => track.surfaceAt(x, z), power: team.power, downforce: team.downforce, rays: 1 }),
    ai: new RaceDriver(paths, { skill: driver.skill, grip: level.grip, lapses: level.lapses, airDensity, seed: seed * 100 + i }),
  }));
  const weekend = new RaceWeekend({ track, bus, random: seededRandom(seed), place: (e, s, lateral) => placeOnTrack(e.vehicle, track, s, lateral) });
  let time = 0;
  return {
    track, bus, physics, entrants, weekend,
    get time() { return time; },
    step() {
      const dt = PHYSICS.step;
      for (const e of entrants) {
        if (e.out) continue;
        if (weekend.holds(e)) Object.assign(e.vehicle.controls, { steer: 0, throttle: 0, brake: 1 });
        else {
          e.ai.think(dt, e, entrants, weekend.phase === 'race', weekend.caution);
          e.ai.drive(dt, e.vehicle, e.here);
        }
      }
      physics.fixedUpdate(dt, time);
      weekend.step(dt);
      time += dt;
    },
  };
}
