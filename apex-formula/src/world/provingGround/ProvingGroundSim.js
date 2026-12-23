import RAPIER from '@dimforge/rapier3d-compat';
import { LAYER, PHYSICS, collisionGroups } from '../../config/physics.js';
import { buildKerb } from '../../geometry/kerb.js';
import { rollingAcceleration, wheelMassProperties } from '../../physics/wheelInertia.js';
import { LAYOUT, RAMP_WHEELS, WHEELS } from './layout.js';

const STATIC = collisionGroups(LAYER.TRACK, 0xffff);
const BARRIER = collisionGroups(LAYER.BARRIER, 0xffff);
const PROP = collisionGroups(LAYER.PROP, 0xffff);
const HALF_TURN = Math.SQRT1_2;
/** Rotação que deita o eixo Y do cilindro sobre o eixo X do mundo (roda em pé, rolando em Z). */
const AXLE_ALONG_X = { x: 0, y: 0, z: HALF_TURN, w: HALF_TURN };

/**
 * Parte física do campo de provas, sem nenhum desenho (roda também no Node, nos testes).
 *
 * Dois ensaios com resposta conhecida validam o motor de física antes de existir um carro:
 *  - rampa: rodas soltas do repouso devem acelerar a g·sen(θ)/(1+k)
 *  - trenó: 800 kg empurrados por uma força até a velocidade escolhida, contra pneus e concreto
 */
export class ProvingGroundSim {
  /** @param {import('../../physics/PhysicsWorld.js').PhysicsWorld} physics */
  constructor(physics) {
    this.physics = physics;
    this.wheels = [];
    this.tyres = [];
    this.sled = null;
    this.readings = {
      ramp: { state: 'ready', measured: 0, theory: rollingAcceleration(PHYSICS.gravity, LAYOUT.ramp.angle, WHEELS.front.axleFactor) },
      sled: { state: 'ready', speed: 0, topSpeed: 0, impactSpeed: 0 },
    };
  }

  build() {
    this.#buildGround();
    this.#buildRamp();
    this.#buildBarriers();
    this.#buildTyreWall();
    this.#buildWheels();
    this.#buildSled();
    this.removeForce = this.physics.addForce(() => this.#driveSled());
  }

  #buildGround() {
    const { asphalt, grass, kerb } = LAYOUT;
    const p = this.physics;
    p.createStatic(
      p.withSurface(RAPIER.ColliderDesc.cuboid(asphalt.width / 2, asphalt.thickness / 2, asphalt.length / 2), 'asphalt')
        .setTranslation(0, -asphalt.thickness / 2, asphalt.centerZ)
        .setCollisionGroups(STATIC),
      { surface: 'asphalt' },
    );
    p.createStatic(
      p.withSurface(RAPIER.ColliderDesc.cuboid(grass.size / 2, 0.5, grass.size / 2), 'grass')
        .setTranslation(0, -grass.drop - 0.5, 0)
        .setCollisionGroups(STATIC),
      { surface: 'grass' },
    );
    const mesh = buildKerb(kerb);
    p.createStatic(
      p.withSurface(RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices), 'kerb')
        .setTranslation(kerb.x, 0, kerb.z)
        .setCollisionGroups(STATIC),
      { surface: 'kerb' },
    );
  }

  #buildRamp() {
    const { ramp } = LAYOUT;
    const top = ramp.bottomZ + ramp.length * Math.cos(ramp.angle);
    const height = ramp.length * Math.sin(ramp.angle);
    const [x0, x1] = [ramp.x - ramp.width / 2, ramp.x + ramp.width / 2];
    const points = new Float32Array([x0, x1].flatMap((x) => [x, 0, ramp.bottomZ, x, 0, top, x, height, top]));
    this.physics.createStatic(
      this.physics.withSurface(RAPIER.ColliderDesc.convexHull(points), 'concrete').setCollisionGroups(STATIC),
      { surface: 'concrete' },
    );
  }

  #buildBarriers() {
    const { wall } = LAYOUT;
    const half = [(wall.blocks * wall.blockLength) / 2, wall.height, wall.baseThickness / 2, wall.topThickness / 2];
    const points = new Float32Array(
      [-half[0], half[0]].flatMap((x) => [x, 0, -half[2], x, 0, half[2], x, half[1], -half[3], x, half[1], half[3]]),
    );
    this.physics.createStatic(
      this.physics.withSurface(RAPIER.ColliderDesc.convexHull(points), 'concrete')
        .setTranslation(0, 0, wall.z)
        .setCollisionGroups(BARRIER),
      { surface: 'concrete', kind: 'wall' },
    );
  }

  #buildTyreWall() {
    const t = LAYOUT.tyreWall;
    const pitch = t.radius * 2 + 0.01;
    for (let row = 0; row < t.rows; row += 1) {
      for (let c = 0; c < t.columns; c += 1) {
        for (let layer = 0; layer < t.layers; layer += 1) {
          const home = {
            x: (c - (t.columns - 1) / 2) * pitch,
            y: t.width * (layer + 0.5) + 0.002 * (layer + 1),
            z: t.z + row * pitch,
          };
          const { body, track } = this.physics.createBody(
            RAPIER.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z).setLinearDamping(0.05).setAngularDamping(0.2),
            [
              this.physics
                .withSurface(RAPIER.ColliderDesc.cylinder(t.width / 2, t.radius), 'rubber')
                .setMass(t.mass)
                .setCollisionGroups(PROP),
            ],
            { surface: 'rubber', kind: 'tyre' },
          );
          this.tyres.push({ body, track, home, rotation: { x: 0, y: 0, z: 0, w: 1 } });
        }
      }
    }
  }

  #buildWheels() {
    const { ramp } = LAYOUT;
    const along = ramp.length - 1.2;
    for (const { kind, x } of RAMP_WHEELS) {
      const w = WHEELS[kind];
      const home = {
        x,
        y: along * Math.sin(ramp.angle) + w.radius * Math.cos(ramp.angle),
        z: ramp.bottomZ + along * Math.cos(ramp.angle) - w.radius * Math.sin(ramp.angle),
      };
      const mp = wheelMassProperties(w);
      const { body, track } = this.physics.createBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(home.x, home.y, home.z)
          .setRotation(AXLE_ALONG_X)
          .setCcdEnabled(true),
        [
          this.physics
            .withSurface(RAPIER.ColliderDesc.cylinder(w.width / 2, w.radius), 'rubber')
            .setMassProperties(mp.mass, { x: 0, y: 0, z: 0 }, mp.inertia, { x: 0, y: 0, z: 0, w: 1 })
            .setCollisionGroups(PROP),
        ],
        { surface: 'rubber', kind: 'wheel' },
      );
      this.wheels.push({ body, track, home, rotation: AXLE_ALONG_X, kind });
    }
  }

  #buildSled() {
    const { startZ, size, mass } = LAYOUT.sled;
    const [w, h, l] = size;
    const home = { x: 0, y: h / 2 + 0.002, z: startZ };
    const { body, track } = this.physics.createBody(
      // CCD: a 300 km/h o trenó anda 0,69 m por passo, mais que a espessura do muro.
      RAPIER.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z).setCcdEnabled(true),
      [
        this.physics
          .withSurface(RAPIER.ColliderDesc.roundCuboid(w / 2 - 0.05, h / 2 - 0.05, l / 2 - 0.05, 0.05), 'steel')
          .setMass(mass)
          .setCollisionGroups(PROP),
      ],
      { surface: 'steel', kind: 'sled' },
    );
    this.sled = { body, track, home, rotation: { x: 0, y: 0, z: 0, w: 1 }, targetSpeed: 0, previousSpeed: 0 };
  }

  releaseWheels() {
    if (this.readings.ramp.state !== 'ready') return false;
    for (const w of this.wheels) w.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.readings.ramp.state = 'rolling';
    this.rampSteps = 0;
    return true;
  }

  /** @param {number} speed velocidade alvo em m/s */
  launchSled(speed) {
    if (this.readings.sled.state !== 'ready') return false;
    this.sled.targetSpeed = speed;
    this.readings.sled.state = 'thrust';
    this.sled.body.wakeUp();
    return true;
  }

  /** Motor-foguete e arrasto. São forças de verdade: a velocidade resulta delas, nunca é escrita no corpo. */
  #driveSled() {
    const { sled, readings } = this;
    const { body } = sled;
    body.resetForces(false);
    const v = body.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    if (speed > 0.5) {
      const k = 0.5 * PHYSICS.airDensity * LAYOUT.sled.dragArea * speed;
      body.addForce({ x: -k * v.x, y: -k * v.y, z: -k * v.z }, true);
    }
    if (readings.sled.state !== 'thrust') return;
    if (this.#distanceToTyres() < LAYOUT.sled.cutoffDistance) {
      readings.sled.state = 'coasting';
      return;
    }
    // O empuxo é modulado para sustentar a velocidade contra atrito e arrasto, dentro do limite do foguete.
    const wanted = LAYOUT.sled.mass * LAYOUT.sled.throttleGain * (sled.targetSpeed - speed);
    body.addForce({ x: 0, y: 0, z: -Math.min(LAYOUT.sled.thrust, Math.max(0, wanted)) }, true);
  }

  /** Lê os resultados depois do passo da física. */
  afterStep(dt) {
    this.#readRamp(dt);
    this.#readSled();
  }

  #readRamp(dt) {
    const r = this.readings.ramp;
    if (r.state !== 'rolling') return;
    this.rampSteps += 1;
    const { body } = this.wheels[1];
    if (body.translation().z < LAYOUT.ramp.bottomZ + 0.5) {
      r.state = 'done';
      return;
    }
    const v = body.linvel();
    // Partindo do repouso com aceleração constante, a = v / t.
    r.measured = Math.hypot(v.y, v.z) / (this.rampSteps * dt);
  }

  /** Distância (m) entre o bico do trenó e a face da barreira de pneus intacta. */
  #distanceToTyres() {
    const t = LAYOUT.tyreWall;
    const face = t.z + (t.rows - 1) * (t.radius * 2 + 0.01) + t.radius;
    return this.sled.body.translation().z - LAYOUT.sled.size[2] / 2 - face;
  }

  #readSled() {
    const r = this.readings.sled;
    const v = this.sled.body.linvel();
    r.speed = Math.hypot(v.x, v.y, v.z);
    if (r.state === 'thrust' || r.state === 'coasting') {
      r.topSpeed = Math.max(r.topSpeed, r.speed);
      if (this.#distanceToTyres() <= 0.05) {
        r.impactSpeed = this.sled.previousSpeed;
        r.state = 'impact';
      } else if (r.state === 'coasting' && r.speed < 0.05) {
        r.state = 'stopped';
      }
    } else if (r.state === 'impact' && r.speed < 0.05) {
      r.state = 'stopped';
    }
    this.sled.previousSpeed = r.speed;
  }

  reset() {
    for (const w of this.wheels) w.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    for (const item of [...this.wheels, ...this.tyres, this.sled]) {
      item.body.setTranslation(item.home, true);
      item.body.setRotation(item.rotation, true);
      item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      item.track.teleport();
    }
    this.sled.previousSpeed = 0;
    Object.assign(this.readings.ramp, { state: 'ready', measured: 0 });
    Object.assign(this.readings.sled, { state: 'ready', speed: 0, topSpeed: 0, impactSpeed: 0 });
  }

  dispose() {
    this.removeForce?.();
  }
}
