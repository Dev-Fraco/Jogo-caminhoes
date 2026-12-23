import { beforeEach, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { LAYER, PHYSICS, collisionGroups } from '../src/config/physics.js';
import { EventBus } from '../src/core/EventBus.js';
import { FixedClock } from '../src/core/FixedClock.js';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { ProvingGroundSim } from '../src/world/provingGround/ProvingGroundSim.js';
import { LAYOUT } from '../src/world/provingGround/layout.js';

const G = PHYSICS.gravity;
const DT = PHYSICS.step;

/** @type {PhysicsWorld} */
let physics;
let bus;
let time;
const run = (seconds, each) => {
  for (let i = 0; i < Math.round(seconds / DT); i += 1) {
    physics.fixedUpdate(DT, time);
    time += DT;
    each?.();
  }
};

beforeEach(async () => {
  bus = new EventBus();
  physics = new PhysicsWorld({ bus });
  await physics.init();
  time = 0;
});

describe('Física básica contra a solução analítica', () => {
  it('queda livre: h = g·t²/2', () => {
    const { body } = physics.createBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 100, 0), [RAPIER.ColliderDesc.ball(0.5)]);
    run(2);
    expect(100 - body.translation().y).toBeCloseTo((G * 4) / 2, 0);
    expect(-body.linvel().y).toBeCloseTo(G * 2, 1);
  });

  it('frenagem por atrito: d = v²/(2·µ·g)', () => {
    const mu = 0.8;
    physics.createStatic(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0).setFriction(mu));
    const { body } = physics.createBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.25, 0).setLinvel(20, 0, 0),
      [RAPIER.ColliderDesc.cuboid(1, 0.25, 2).setFriction(mu).setMass(800)],
    );
    run(5);
    const expected = 400 / (2 * mu * G);
    expect(Math.abs(body.translation().x / expected - 1)).toBeLessThan(0.03);
  });

  it('força externa: a = F/m', () => {
    const { body } = physics.createBody(RAPIER.RigidBodyDesc.dynamic().setGravityScale(0), [RAPIER.ColliderDesc.ball(0.5).setMass(800)]);
    physics.addForce(() => {
      body.resetForces(false);
      body.addForce({ x: 8000, y: 0, z: 0 }, true);
    });
    run(1);
    expect(body.linvel().x).toBeCloseTo(10, 1);
  });

  it('recusa superfície inexistente', () => {
    expect(() => physics.withSurface(RAPIER.ColliderDesc.ball(1), 'gelo')).toThrow(/gelo/);
  });

  it('grupos de colisão filtram os dois lados', () => {
    const car = collisionGroups(LAYER.CAR, LAYER.TRACK);
    const track = collisionGroups(LAYER.TRACK, 0xffff);
    const prop = collisionGroups(LAYER.PROP, 0xffff);
    const interacts = (a, b) => (((a >>> 16) & b & 0xffff) !== 0) && (((b >>> 16) & a & 0xffff) !== 0);
    expect(interacts(car, track)).toBe(true);
    expect(interacts(car, prop)).toBe(false);
  });

  it('interpola a pose entre dois passos', () => {
    const { body, track } = physics.createBody(
      RAPIER.RigidBodyDesc.dynamic().setGravityScale(0).setLinvel(120, 0, 0),
      [RAPIER.ColliderDesc.ball(0.5)],
    );
    run(DT);
    const p = new Vector3();
    track.interpolate(0.5, p, new Quaternion());
    expect(p.x).toBeCloseTo(body.translation().x / 2, 4);
  });
});

describe('Campo de provas', () => {
  /** @type {ProvingGroundSim} */
  let sim;
  beforeEach(() => {
    sim = new ProvingGroundSim(physics);
    sim.build();
  });
  const simulate = (seconds, each) => run(seconds, () => { sim.afterStep(DT); each?.(); });

  it('a barreira de pneus empilhada fica parada', () => {
    simulate(3);
    for (const t of sim.tyres) {
      const p = t.body.translation();
      expect(Math.hypot(p.x - t.home.x, p.y - t.home.y, p.z - t.home.z)).toBeLessThan(0.03);
    }
  });

  it('as rodas ficam presas até serem soltas', () => {
    simulate(1);
    expect(sim.wheels[0].body.translation().z).toBeCloseTo(sim.wheels[0].home.z, 5);
  });

  it('rampa: a aceleração medida bate com g·sen(θ)/(1+k)', () => {
    sim.releaseWheels();
    simulate(8);
    const { state, measured, theory } = sim.readings.ramp;
    console.log(`rampa: medido ${measured.toFixed(3)} m/s², teórico ${theory.toFixed(3)} m/s²`);
    expect(state).toBe('done');
    expect(Math.abs(measured / theory - 1)).toBeLessThan(0.03);
  });

  it.each([100, 200, 300])('trenó a %i km/h atinge a velocidade e nunca atravessa o muro', (kmh) => {
    let forward = Infinity;
    let impacts = 0;
    bus.on('physics:impact', () => { impacts += 1; });
    sim.launchSled(kmh / 3.6);
    simulate(8, () => { forward = Math.min(forward, sim.sled.body.translation().z); });
    const { topSpeed, impactSpeed } = sim.readings.sled;
    console.log(`trenó ${kmh}: máx ${(topSpeed * 3.6).toFixed(1)} km/h, impacto ${(impactSpeed * 3.6).toFixed(1)} km/h, avanço até z=${forward.toFixed(2)}`);
    expect(Math.abs(topSpeed * 3.6 - kmh)).toBeLessThan(4);
    expect(impactSpeed).toBeGreaterThan(0.75 * topSpeed);
    expect(forward).toBeGreaterThan(LAYOUT.wall.z);
    for (const t of sim.tyres) expect(t.body.translation().y).toBeGreaterThan(-0.5);
  });

  it('reiniciar devolve tudo ao lugar e permite repetir o ensaio', () => {
    sim.launchSled(200 / 3.6);
    sim.releaseWheels();
    simulate(4);
    sim.reset();
    simulate(1);
    expect(sim.sled.body.translation().z).toBeCloseTo(LAYOUT.sled.startZ, 1);
    expect(sim.readings.ramp.state).toBe('ready');
    expect(sim.launchSled(20)).toBe(true);
    expect(sim.releaseWheels()).toBe(true);
  });

  it('o resultado é idêntico a 30, 60 ou 144 FPS', async () => {
    const results = [];
    for (const fps of [30, 60, 144]) {
      const world = new PhysicsWorld();
      await world.init();
      const s = new ProvingGroundSim(world);
      s.build();
      s.launchSled(200 / 3.6);
      s.releaseWheels();
      const clock = new FixedClock({ step: DT, maxStepsPerFrame: 8 });
      while (clock.tick < 600) {
        clock.advance(1 / fps, (dt, t) => {
          if (clock.tick >= 600) return;
          world.fixedUpdate(dt, t);
          s.afterStep(dt);
        });
      }
      results.push([s.sled, ...s.wheels, ...s.tyres].map((o) => Object.values(o.body.translation())));
      world.dispose();
    }
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  });
});
