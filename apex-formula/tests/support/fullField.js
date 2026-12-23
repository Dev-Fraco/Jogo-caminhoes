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
import { RaceControl } from '../../src/race/RaceControl.js';
import { planFailures } from '../../src/race/reliability.js';
import { chooseCompound, fuelFor } from '../../src/race/strategy.js';
import { Weather } from '../../src/weather/Weather.js';
import { Vehicle } from '../../src/vehicle/Vehicle.js';
import { readTrack } from './readTrack.js';
import { seededRandom } from '../../src/render/textures.js';

/** Corrida completa sem navegador: 22 carros, a mesma física e as mesmas regras do jogo. */
export async function fullField({ format, cars = 22, seed = 3, sky = 'cloudy', damage = 'full', wear = 1, rules = true } = {}) {
  const track = readTrack();
  const bus = new EventBus();
  const physics = new PhysicsWorld({ bus });
  await physics.init();
  new TrackPhysics(physics, track).build();
  physics.fixedUpdate(PHYSICS.step, 0);
  const weather = new Weather({ sky, random: seededRandom(seed + 50) });
  const airDensity = airDensityAt(765, 22);
  const paths = racingPaths(track);
  const level = DIFFICULTY[format.difficulty];
  const field = TEAMS.flatMap((team) => team.drivers.map((driver) => ({ team, driver }))).slice(0, cars);
  const entrants = field.map(({ team, driver }, i) => new Entrant({
    team, driver, player: false,
    vehicle: new Vehicle(physics, { airDensity, surfaceAt: (x, z) => track.surfaceAt(x, z), power: team.power, downforce: team.downforce, rays: 1, weather, random: seededRandom(seed * 10 + i) }),
    ai: new RaceDriver(paths, { skill: driver.skill, grip: level.grip, lapses: level.lapses, airDensity, seed: seed * 100 + i }),
  }));
  const strategic = seededRandom(seed + 31);
  const weekend = new RaceWeekend({ track, bus, random: seededRandom(seed), place: (e, s, lateral) => placeOnTrack(e.vehicle, track, s, lateral),
    prepare: (e, session) => {
      e.vehicle.damage.level = damage;
      e.vehicle.wearRate = wear;
      e.vehicle.service({ compound: chooseCompound({ laps: format.laps, wear, weather, session, random: strategic }), fuel: fuelFor(format.laps), charge: 1 });
    } });
  const control = new RaceControl({ track, bus, weather, random: seededRandom(seed + 9) });
  control.enabled = rules;
  planFailures(entrants, { laps: format.laps, damage, random: seededRandom(seed + 12) });
  let time = 0;
  return {
    track, bus, physics, entrants, weekend, weather, control,
    get time() { return time; },
    step() {
      const dt = PHYSICS.step;
      for (const e of entrants) {
        if (e.out) continue;
        if (weekend.holds(e)) Object.assign(e.vehicle.controls, { steer: 0, throttle: 0, brake: 1 });
        else {
          e.ai.adapt(dt, e.vehicle);
          e.vehicle.energy.mode = e.ai.energyMode(e.vehicle.energy.level, e.ai.straight, e.ai.near);
          e.ai.think(dt, e, entrants, weekend.phase === 'race', weekend.caution);
          e.ai.drive(dt, e.vehicle, e.here);
        }
      }
      physics.fixedUpdate(dt, time);
      weather.step(dt);
      weekend.step(dt);
      control.step(dt, entrants, weekend);
      const { ideal } = paths;
      for (const e of entrants) if (e.here) e.vehicle.offline = Math.min(1, Math.max(0, (Math.abs(e.here.lateral - ideal.sample(ideal.offset, e.here.s)) - 1.2) / 2.3));
      time += dt;
    },
  };
}
