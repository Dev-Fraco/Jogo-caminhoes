import { LAYER, PHYSICS, collisionGroups } from '../../src/config/physics.js';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld.js';
import { Vehicle } from '../../src/vehicle/Vehicle.js';

/** Um carro sobre um plano infinito de asfalto (ou do piso dado). */
export async function flatRun({ surface = 'asphalt', assists, ...options } = {}) {
  const physics = new PhysicsWorld();
  await physics.init();
  const { RAPIER } = physics;
  physics.createStatic(RAPIER.ColliderDesc.cuboid(9000, 1, 9000).setTranslation(0, -1, 0).setCollisionGroups(collisionGroups(LAYER.TRACK, 0xffff)), { surface });
  physics.fixedUpdate(PHYSICS.step, 0);
  const car = new Vehicle(physics, { airDensity: 1.1, ...options });
  Object.assign(car.assists, assists);
  car.place({ x: 0, y: 0, z: 0, tx: 0, tz: 1 });
  const run = {
    car,
    time: 0,
    get kmh() { return car.telemetry.forward * 3.6; },
    step(before) {
      before?.(run);
      physics.fixedUpdate(PHYSICS.step, run.time);
      run.time += PHYSICS.step;
    },
    for(seconds, before) {
      const n = Math.round(seconds / PHYSICS.step);
      for (let i = 0; i < n; i += 1) run.step(before);
      return run;
    },
    until(condition, limit, before) {
      const from = run.time;
      while (!condition(run)) {
        if (run.time - from > limit) throw new Error(`condição não atingida em ${limit} s (a ${run.kmh.toFixed(0)} km/h)`);
        run.step(before);
      }
      return run.time - from;
    },
    /** Começa já em movimento, com as rodas girando junto. */
    rolling(kmh, gear) {
      const v = kmh / 3.6;
      car.body.setLinvel({ x: 0, y: 0, z: v }, true);
      for (const w of car.wheels) w.spin = v / 0.355;
      car.transmission.gear = gear;
      run.step(); // a telemetria só muda depois de um passo
      return run;
    },
    dispose: () => physics.dispose(),
  };
  return run;
}

/** Maior aceleração lateral sustentada (g), aumentando o volante devagar em velocidade constante. */
export async function cornering(kmh, options = {}) {
  const run = await flatRun(options);
  const { car } = run;
  run.for(0.5).rolling(kmh, Math.max(1, Math.min(8, Math.round(kmh / 42))));
  let best = { g: 0 };
  run.for(9, () => {
    car.controls.throttle = Math.max(0, Math.min(1, 0.15 + (kmh / 3.6 - car.telemetry.forward) * 0.4));
    car.controls.steer = Math.min(1, (run.time / 9) * (kmh > 120 ? 0.5 : 1));
    const g = car.telemetry.accelLat / 9.81;
    const use = (i) => (car.wheels[i].use + car.wheels[i + 1].use) / 2;
    if (run.time > 1 && g > best.g) best = { g, front: use(0), rear: use(2) };
  });
  run.dispose();
  return best;
}
