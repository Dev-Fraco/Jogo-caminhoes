import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { FlightModel, NEUTRAL_INPUT } from '../src/travel/FlightModel.js';
import { circularSpeed, orbitFromState } from '../src/travel/orbits.js';
import { distance } from '../src/core/vec3.js';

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

test('inercial: órbita circular lunar (sem ar) conserva energia e fecha no período previsto', () => {
  const { f, r, gm } = orbiting(1e5, 'moon');
  const e0 = orbitFromState(f.offset.toMeters(), f.velocity, gm);
  assert.ok(Math.abs(e0.period - 7067) < 15, `período ${e0.period}`);
  const start = f.offset.toMeters(), dt = 1 / 30;
  const n = Math.round(e0.period / dt);
  for (let i = 0; i < n; i++) f.step(i * dt, dt);
  const e1 = orbitFromState(f.offset.toMeters(), f.velocity, gm);
  assert.ok(Math.abs(e1.a / e0.a - 1) < 1e-9, `Δa/a ${e1.a / e0.a - 1}`);
  assert.ok(e1.e < 1e-6);
  assert.ok(distance(f.offset.toMeters(), start) < 200, `fechou a ${distance(f.offset.toMeters(), start)} m de ${r}`);
});
