import test from 'node:test';
import assert from 'node:assert/strict';
import { C } from '../src/core/constants.js';
import { EventBus } from '../src/core/EventBus.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { FlightModel, NEUTRAL_INPUT } from '../src/travel/FlightModel.js';
import { circularSpeed } from '../src/travel/orbits.js';
import { length, quatLookAlong } from '../src/core/vec3.js';

const EPOCH = Date.UTC(2026, 11, 22, 13);
const system = new CelestialSystem(EPOCH);
const make = () => { const bus = new EventBus(); const f = new FlightModel(system, bus); return { bus, f }; };
const input = (o) => ({ ...NEUTRAL_INPUT, ...o });

/** Coloca a nave em órbita circular equatorial, sem assistência. */
function orbiting(alt = 4e5, body = 'earth') {
  const { f, bus } = make();
  const b = system.body(body), r = b.radius + alt;
  f.frameId = body; f.offset = UniversalPosition.fromMeters([r, 0, 0]);
  f.velocity = [0, circularSpeed(b.gm, r), 0]; f.assist = false;
  return { f, bus, r, gm: b.gm };
}

test('regime relativístico: nunca alcança c e a dilatação aparece', () => {
  const { f } = make();
  f.frameId = 'sun'; f.offset = UniversalPosition.fromMeters([0, 0, 3e13]);
  f.velocity = [0, 0, 0]; f.orientation = quatLookAlong([0, 0, 1], [0, 1, 0]);
  f.setRegime(3); f.throttle = 1;
  let v = 0;
  for (let t = 0; t < 1500; t += 1 / 30) { f.step(t, 1 / 30); assert.ok(length(f.velocity) < C); v = length(f.velocity); }
  assert.ok(v > 0.999 * C, `${v / C} c`); assert.ok(f.gamma() > 20);
  // Volta a parar em relação ao Sol.
  for (let t = 1500; t < 4000; t += 1 / 30) f.step(t, 1 / 30, input({ brake: true }));
  assert.ok(f.localSpeed(4000) < 1, `${f.localSpeed(4000)}`);
});
