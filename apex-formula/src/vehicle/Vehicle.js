import { CAR, SETUP_LIMITS, sanitizeSetup } from '../config/car.js';
import { PHYSICS } from '../config/physics.js';
import { DAMAGE_EFFECT } from '../config/damage.js';
import { FUEL } from '../config/powertrain.js';
import { TYRE_MODEL } from '../config/tyres.js';
import { DRY } from '../weather/Weather.js';
import { Aero } from './aero.js';
import { AntiLock, AntiSpin, StabilityControl, TractionControl, automaticGear } from './assists.js';
import { createChassis } from './chassis.js';
import { Engine } from './Engine.js';
import { GroundProbe } from './GroundProbe.js';
import { BrakeState, Cooling } from './systems/Cooling.js';
import { Damage } from './systems/Damage.js';
import { EnergyStore } from './systems/EnergyStore.js';
import { TyreState } from './systems/TyreState.js';
import { Transmission } from './Transmission.js';
import { prepareTyre, tyreForce, tyreGrip } from './tyre.js';

/** Ajustes que o piloto muda pelo volante com o carro andando. */
export const LIVE_SETUP = Object.freeze(['brakeBias', 'brakePressure', 'diffPreload', 'diffPower', 'diffCoast']);
/** Subdivisões do passo de 1/120 s: rodas, molas e pneus respondem rápido demais para um passo só. */
const SUBSTEPS = 8;
const PRESSURES = ['pressureFL', 'pressureFR', 'pressureRL', 'pressureRR'];
/** Cantos mais baixos da carroceria [x, y, z], para saber quando ela está para tocar o chão. */
const CORNERS = [[0.94, 0.09, 2.95], [-0.94, 0.09, 2.95], [0.5, 0.45, -2.35], [-0.5, 0.45, -2.35]];

/**
 * Um monoposto completo. O Rapier cuida do corpo rígido e das batidas; aqui se calculam as forças que os pneus,
 * a suspensão e o ar fazem nele. Nada escreve velocidade ou posição do carro: ele só anda pelo que o pneu empurra.
 *
 * Em cada passo:
 *   1. lê pose e velocidade do corpo e mede o chão sob cada roda
 *   2. em 8 subpassos integra suspensão, giro das rodas, motor, câmbio e pneus, prevendo o movimento do chassi
 *   3. entrega ao Rapier a força e o torque médios
 */
export class Vehicle {
  /**
   * @param {import('../physics/PhysicsWorld.js').PhysicsWorld} physics
   * @param {{ setup?: object, airDensity?: number, surfaceAt?: (x: number, z: number) => string,
   *   power?: number, downforce?: number, rays?: 1 | 2, weather?: import('../weather/Weather.js').Weather, random?: () => number }} [options]
   *   power e downforce: diferença entre equipes, 1 = referência
   */
  constructor(physics, { setup, airDensity = PHYSICS.airDensity, surfaceAt, power = 1, downforce = 1, rays = 2, weather = DRY, random = Math.random } = {}) {
    this.power = power;
    this.downforce = downforce;
    this.active = true;
    this.physics = physics;
    this.airDensity = airDensity;
    /** Comandos do piloto. Só isto é escrito de fora: esterço -1 (direita) a 1 (esquerda), pedais 0 a 1. */
    this.controls = { steer: 0, throttle: 0, brake: 0 };
    this.assists = { traction: true, abs: true, stability: true, antiSpin: false, automatic: true };
    /** Flap traseiro: `drs` é a abertura (0 a 1) e `drsOpen`, o pedido. Quem decide se pode é a corrida. */
    this.drs = 0;
    this.drsOpen = false;
    this.weather = weather;
    /** Distância ao trilho seco da pista: 0 em cima dele, 1 fora. Escrito por quem conhece o traçado. */
    this.offline = 0;
    /** Esteira do carro da frente, 0 a 1. */
    this.wake = 0;
    /** Multiplicador do desgaste de pneus e freios (0 desliga). */
    this.wearRate = 1;
    this.tyres = [0, 1, 2, 3].map((i) => new TyreState(i < 2));
    this.discs = [0, 1, 2, 3].map(() => new BrakeState());
    this.energy = new EnergyStore();
    this.cooling = new Cooling();
    this.damage = new Damage(random);
    this.fuel = FUEL.reference;
    this.mass = CAR.mass;
    this.blows = new Map();
    this.compound = 'medium';
    this.probe = new GroundProbe(physics, surfaceAt, rays);
    const { body, track, touchGround, info } = createChassis(physics, CAR);
    /** Quem é este carro nos eventos de batida. */
    info.car = this;
    info.onImpact = (hull, force, other) => this.#impact(hull, force, other);
    this.touchGround = touchGround;
    this.body = body;
    this.track = track;
    this.applySetup(setup);
    this.off = physics.addForce((dt) => this.active && this.#step(dt));
  }

  /** Tira o carro do mundo (garagem, abandono) ou devolve. Fora, não custa nem colide. */
  setActive(active) {
    this.active = active;
    this.body.setEnabled(active);
  }

  /** Troca o acerto do carro. Pode ser chamado a qualquer momento com o carro parado. */
  applySetup(raw) {
    const setup = sanitizeSetup(raw);
    this.setup = setup;
    const g = PHYSICS.gravity;
    const b = CAR.wheelbase * CAR.frontWeight;
    this.aero = new Aero(CAR, setup, this.downforce, this.damage);
    this.engine = new Engine(CAR.engine);
    this.transmission = new Transmission(CAR, setup);
    this.tc = new TractionControl();
    this.abs = new AntiLock();
    this.esc = new StabilityControl();
    this.antiSpin = new AntiSpin();
    this.wheels = [0, 1, 2, 3].map((i) => {
      const front = i < 2;
      const side = i % 2 === 0 ? 1 : -1; // +1 esquerda
      const axle = front ? CAR.front : CAR.rear;
      const load = (CAR.mass * g * (front ? CAR.frontWeight : 1 - CAR.frontWeight)) / 2;
      const ride = front ? setup.rideHeightFront : setup.rideHeightRear;
      const wheel = {
        front, side, axle,
        tyre: prepareTyre(axle.tyre),
        x: (side * axle.track) / 2,
        z: front ? CAR.wheelbase - b : -b,
        staticLoad: load,
        /** Altura do cubo com o carro parado, no referencial do carro. Subir a altura do carro é baixar o cubo. */
        restY: axle.radius - load / axle.tyre.stiffness + CAR.floorY - ride,
        spring: front ? setup.springFront : setup.springRear,
        bump: front ? setup.bumpFront : setup.bumpRear,
        rebound: front ? setup.reboundFront : setup.reboundRear,
        // A cambagem é simétrica: negativa inclina o topo de cada roda para dentro do carro.
        camber: side * (front ? setup.camberFront : setup.camberRear),
        toe: -side * (front ? setup.toeFront : setup.toeRear),
        ground: { hit: false, distance: 0, nx: 0, ny: 1, nz: 0, grip: 1, rolling: 0, surface: 'asphalt' },
        // estado
        travel: 0, travelRate: 0, spin: 0, angle: 0, steer: 0, slip: 0, slipAngle: 0,
        load, fx: 0, fy: 0, use: 0, brakeTorque: 0, work: 0, mu: 1, radius: axle.radius,
        previous: { travel: 0, angle: 0, steer: 0 },
      };
      return wheel;
    });
    this.tyres.forEach((t, i) => t.setPressure(setup[PRESSURES[i]]));
    this.electric = 0;
    this.damageSeen = -1;
    this.steer = 0;
    this.telemetry = { speed: 0, forward: 0, accelLong: 0, accelLat: 0, rideFront: setup.rideHeightFront, rideRear: setup.rideHeightRear, yawRate: 0, slide: 0 };
  }

  /**
   * Serviço completo: pneus novos, tanque, bateria, temperaturas e reparos. Só com o carro fora da disputa.
   * @param {{ compound?: string, fuel?: number, charge?: number }} [options] fuel em kg
   */
  service({ compound = this.compound, fuel = FUEL.reference, charge = 0.8 } = {}) {
    this.compound = compound;
    this.tyres.forEach((t, i) => t.fit(compound, this.setup[PRESSURES[i]]));
    for (const d of this.discs) d.reset();
    this.cooling.reset();
    this.energy.reset(charge);
    this.damage.repair();
    this.blows.clear();
    this.fuel = Math.min(FUEL.capacity, Math.max(0, fuel));
    this.#weigh();
  }

  /** O tanque esvazia e o carro fica mais leve: atualiza a massa no Rapier. */
  #weigh() {
    this.mass = CAR.mass - FUEL.reference + this.fuel;
    this.body.setAdditionalMassProperties(this.mass, { x: 0, y: CAR.cgHeight, z: 0 }, CAR.inertia, { x: 0, y: 0, z: 0, w: 1 }, true);
  }

  /** Uma batida dura vários passos: soma a variação de velocidade e avalia o dano quando o contato termina. */
  #impact(hull, force, other) {
    if (!this.active || other?.surface === 'cone') return;
    const blow = this.blows.get(hull) ?? { speed: 0, quiet: 0 };
    blow.speed += (force * PHYSICS.step) / this.mass;
    blow.quiet = 0;
    this.blows.set(hull, blow);
  }

  #settleBlows(dt) {
    for (const [hull, blow] of this.blows) {
      blow.quiet += dt;
      if (blow.quiet < 0.08 && blow.speed < 12) continue;
      this.blows.delete(hull);
      const result = this.damage.hit(hull, blow.speed);
      if (!result) continue;
      if (result.puncture !== null) this.tyres[result.puncture].puncture();
      this.physics.bus?.emit('car:damage', { car: this, ...result });
    }
  }

  /** Aderência dos pneus agora em relação a pneus de referência em pista seca (média dos eixos). */
  get condition() {
    const [a, b, c, d] = this.wheels;
    return (a.mu + b.mu + c.mu + d.mu) / 4;
  }

  /** Aderência média dos pneus no asfalto a uma velocidade (m/s), do jeito que a pista está sob o carro. */
  gripAt(speed) {
    const { weather, tyres, damage } = this;
    const film = weather.water ? (weather.line + (weather.water - weather.line) * this.offline) * 1.15 : 0;
    let sum = 0;
    for (let i = 0; i < 4; i += 1) sum += tyres[i].grip(film, speed, 'asphalt') * (1 - DAMAGE_EFFECT.suspensionGrip * damage.suspension[i]);
    // Um eixo ruim limita o carro inteiro: a média pesa mais o pior pneu.
    const worst = Math.min(tyres[0].condition, tyres[1].condition, tyres[2].condition, tyres[3].condition);
    return Math.min(sum / 4, (sum / 4) * (0.5 + (0.5 * worst * 4) / (tyres[0].condition + tyres[1].condition + tyres[2].condition + tyres[3].condition)));
  }

  /** Coloca o carro parado no mundo. `heading`: direção horizontal da frente; `up`: normal do piso. */
  place({ x, y, z, tx, tz, up = { x: 0, y: 1, z: 0 } }) {
    // Base ortonormal: esquerda = cima × frente.
    const dot = tx * up.x + tz * up.z;
    let f = [tx - up.x * dot, -up.y * dot, tz - up.z * dot];
    const n = Math.hypot(...f);
    f = f.map((v) => v / n);
    const l = [up.y * f[2] - up.z * f[1], up.z * f[0] - up.x * f[2], up.x * f[1] - up.y * f[0]];
    const lift = 0.01;
    this.body.setTranslation({ x: x + up.x * lift, y: y + up.y * lift, z: z + up.z * lift }, true);
    this.body.setRotation(quaternion(l, [up.x, up.y, up.z], f), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.applySetup(this.setup);
    this.track.teleport();
  }

  /** Troca de marcha pedida pelo piloto: +1 ou -1. Parado, descer da primeira engata a ré. */
  shift(direction) {
    const { transmission: t } = this;
    const speed = (this.wheels[2].spin + this.wheels[3].spin) / 2;
    let gear = t.gear + direction;
    if (gear === 0) gear = this.assists.automatic ? direction : 0; // no automático o neutro não serve para nada
    return t.request(gear, speed);
  }

  /** Engata o neutro. */
  neutral() {
    return this.transmission.request(0, (this.wheels[2].spin + this.wheels[3].spin) / 2);
  }

  /** Ajuste feito no volante, com o carro andando. Vale já no próximo passo. Devolve o valor aceito. */
  adjust(key, value) {
    if (!LIVE_SETUP.includes(key)) throw new Error(`"${key}" não pode mudar com o carro andando`);
    const [min, max] = SETUP_LIMITS[key];
    this.setup[key] = clamp(value, min, max);
    return this.setup[key];
  }

  get rpm() {
    return this.engine.rpm;
  }

  get gear() {
    return this.transmission.gear;
  }

  /** Acelerador que levaria os pneus traseiros ao limite em asfalto seco, estimado pela carga medida neles. */
  #gripThrottle() {
    const { engine, transmission, wheels } = this;
    const full = Math.abs(transmission.ratio) * (engine.fullTorque(engine.speed) * this.power + this.electric) * CAR.transmission.efficiency;
    return full > 0 ? ((wheels[2].load * wheels[2].mu * tyreGrip(CAR.rear.tyre, wheels[2].load) + wheels[3].load * wheels[3].mu * tyreGrip(CAR.rear.tyre, wheels[3].load)) * CAR.rear.radius) / full : 1;
  }

  /** Parte da aderência traseira que sobra para acelerar: o pneu que segura a curva não empurra com tudo. */
  #straightness() {
    const { wheels } = this;
    const lateral = Math.min(1, Math.abs(wheels[2].slipAngle + wheels[3].slipAngle) / (2 * CAR.rear.tyre.peakAngle));
    return Math.sqrt(1 - 0.92 * lateral * lateral);
  }

  /** Liga o contato carroceria–chão quando algum canto está para atravessar o plano das rodas, ou quando uma roda não acha chão. */
  #guardBody() {
    const [a, b, c, d] = this.wheels;
    let near = !(a.ground.hit && b.ground.hit && c.ground.hit && d.ground.hit) || this.body.rotation().x ** 2 + this.body.rotation().z ** 2 > 0.12;
    for (let i = 0; i < 4 && !near; i += 1) {
      const [x, y, z] = CORNERS[i];
      const along = (z - c.z) / CAR.wheelbase;
      const across = 0.5 - x / CAR.front.track;
      const ground = (a.groundY * (1 - across) + b.groundY * across) * along + (c.groundY * (1 - across) + d.groundY * across) * (1 - along);
      near = ground > y - 0.004;
    }
    this.touchGround(near);
  }

  #step(dt) {
    const { body, wheels, controls, setup, transmission, engine, telemetry } = this;
    const h = dt / SUBSTEPS;
    const p = body.translation();
    const q = body.rotation();
    const c = body.worldCom();
    const v0 = body.linvel();
    const w0 = body.angvel();

    // Eixos do carro no mundo: l esquerda, u cima, f frente.
    const lx = 1 - 2 * (q.y * q.y + q.z * q.z); const ly = 2 * (q.x * q.y + q.w * q.z); const lz = 2 * (q.x * q.z - q.w * q.y);
    const ux = 2 * (q.x * q.y - q.w * q.z); const uy = 1 - 2 * (q.x * q.x + q.z * q.z); const uz = 2 * (q.y * q.z + q.w * q.x);
    const fx = 2 * (q.x * q.z + q.w * q.y); const fy = 2 * (q.y * q.z - q.w * q.x); const fz = 1 - 2 * (q.x * q.x + q.y * q.y);

    // Velocidades no referencial do carro: x esquerda, y cima, z frente.
    let vx = v0.x * lx + v0.y * ly + v0.z * lz;
    let vy = v0.x * ux + v0.y * uy + v0.z * uz;
    let vz = v0.x * fx + v0.y * fy + v0.z * fz;
    let wx = w0.x * lx + w0.y * ly + w0.z * lz;
    let wy = w0.x * ux + w0.y * uy + w0.z * uz;
    let wz = w0.x * fx + w0.y * fy + w0.z * fz;
    const g = PHYSICS.gravity;
    const [gx, gy, gz] = [-g * ly, -g * uy, -g * fy];

    // Direção: a cremalheira tem velocidade limitada.
    const target = clamp(controls.steer, -1, 1) * CAR.steering.maxAngle;
    this.steer += clamp(target - this.steer, -CAR.steering.maxRate * dt, CAR.steering.maxRate * dt);

    for (const wheel of wheels) {
      wheel.previous.travel = wheel.travel;
      wheel.previous.angle = wheel.angle;
      wheel.previous.steer = wheel.steer;
      const oy = 0.7;
      const ox = p.x + lx * wheel.x + ux * oy + fx * wheel.z;
      const oyw = p.y + ly * wheel.x + uy * oy + fy * wheel.z;
      const oz = p.z + lz * wheel.x + uz * oy + fz * wheel.z;
      const ground = this.probe.read(wheel.ground, ox, oyw, oz, lx, ly, lz, ux, uy, uz, wheel.axle.width / 2);
      // Altura do chão no referencial do carro e normal idem.
      wheel.groundY = ground.hit ? oy - ground.distance : -10;
      wheel.gx = ground.nx * lx + ground.ny * ly + ground.nz * lz;
      wheel.gy = Math.max(0.3, ground.nx * ux + ground.ny * uy + ground.nz * uz);
      wheel.gz = ground.nx * fx + ground.ny * fy + ground.nz * fz;
      const i = wheels.indexOf(wheel);
      const tyre = this.tyres[i];
      const water = this.weather.waterAt(this.offline, ox, oz);
      wheel.water = water;
      wheel.mu = tyre.grip(water, Math.abs(vz), ground.surface) * (1 - DAMAGE_EFFECT.suspensionGrip * this.damage.suspension[i]);
      wheel.radius = tyre.flat ? wheel.axle.radius - TYRE_MODEL.flat.radius : wheel.axle.radius;
      wheel.rolling = ground.rolling + (tyre.flat ? TYRE_MODEL.flat.rolling : 0) + water * 0.004;
      wheel.steer = wheel.toe - wheel.side * DAMAGE_EFFECT.toe * this.damage.suspension[i];
      if (wheel.front) {
        // Ackermann: a roda de dentro esterça mais.
        const s = this.steer;
        wheel.steer += s * (1 + CAR.steering.ackermann * wheel.side * Math.tan(s) * (CAR.front.track / 2 / CAR.wheelbase));
      }
      wheel.sin = Math.sin(wheel.steer);
      wheel.cos = Math.cos(wheel.steer);
    }

    const rideFront = CAR.floorY - (wheels[0].groundY + wheels[1].groundY) / 2;
    const rideRear = CAR.floorY - (wheels[2].groundY + wheels[3].groundY) / 2;
    this.#guardBody();
    const flap = dt / CAR.aero.drs.time;
    this.drs = clamp(this.drs + (this.drsOpen ? flap : -flap), 0, 1);
    const air = this.aero.compute(dt, vx, vz, this.airDensity, clamp((rideFront + rideRear) / 2, 0, 0.3), this.drs, this.wake);

    const rearSpeed = (wheels[2].spin + wheels[3].spin) / 2;
    const forward = vz;
    if (this.assists.automatic && !transmission.shifting) {
      const next = automaticGear({
        gear: transmission.gear, engineSpeed: engine.speed, groundSpeed: Math.max(0, forward) / CAR.rear.radius,
        ratioOf: (n) => transmission.ratioOf(n), braking: controls.brake > 0.1, limiter: CAR.engine.limiter,
      });
      if (next !== transmission.gear) transmission.request(next, rearSpeed);
    }
    const brake = clamp(controls.brake, 0, 1) * CAR.brakes.maxTorque * setup.brakePressure;
    const spinPush = this.antiSpin.update(dt, this.assists.antiSpin, vx, vz, wy, telemetry.accelLat ?? 0);
    const loose = this.esc.update(dt, this.assists.stability, wheels, forward);
    const rearUse = Math.max(wheels[2].use * (wheels[2].slip > 0.02 ? 1 : 0), wheels[3].use * (wheels[3].slip > 0.02 ? 1 : 0));
    const throttle = clamp(controls.throttle, 0, 1) * this.tc.update(dt, this.assists.traction, controls.throttle, rearUse, this.#gripThrottle() * this.#straightness()) * (1 - Math.max(loose, 0.8 * this.antiSpin.level));
    for (let i = 0; i < 4; i += 1) {
      const w = wheels[i];
      const share = ((w.front ? setup.brakeBias : 1 - setup.brakeBias) / 2) * this.discs[i].friction;
      let torque = brake * share;
      if (loose > 0) {
        if (!w.front) torque *= 1 - 0.85 * loose;
        else if (w.side === -this.esc.side) torque += CAR.brakes.stability * loose;
        else torque *= 1 - 0.6 * loose;
      }
      w.brakeTorque = this.abs.update(dt, this.assists.abs || loose > 0, i, w, torque, Math.abs(forward));
    }

    this.#powertrain(dt, throttle, forward);
    const invMass = 1 / this.mass;
    const { inertia, cgHeight } = CAR;
    let [sumX, sumY, sumZ, sumMx, sumMy, sumMz] = [0, 0, 0, 0, 0, 0];
    const driveOut = this.driveOut ??= { left: 0, right: 0 };
    const tyreOut = this.tyreOut ??= { fx: 0, fy: 0, use: 0 };

    for (let step = 0; step < SUBSTEPS; step += 1) {
      const demand = transmission.shiftThrottle(h, throttle, engine, (wheels[2].spin + wheels[3].spin) / 2);
      const engineTorque = engine.update(h, demand) * this.power + (transmission.shifting ? 0 : this.electric * demand);
      transmission.solve(h, driveOut, engine, engineTorque, wheels[2].spin, wheels[3].spin);

      // Diferença entre as rodas do eixo no início do subpasso, para os dois lados receberem forças iguais e opostas.
      const twistFront = wheels[0].travel - wheels[1].travel;
      const twistRear = wheels[2].travel - wheels[3].travel;
      let [tx, ty, tz, mx, my, mz] = [air.fx, air.fy, air.fz, air.mx, air.my, 0];
      for (let i = 0; i < 4; i += 1) {
        const w = wheels[i];
        const { axle, tyre } = w;
        const antiRoll = w.side * (w.front ? setup.antiRollFront * twistFront : setup.antiRollRear * twistRear);

        // Velocidade do chassi na linha da roda e no ponto de contato (centro de gravidade como referência).
        const contactY = w.groundY - cgHeight;
        const mountVy = vy + wz * w.x - wx * w.z;
        const cvx = vx + wy * w.z - wz * contactY;
        const cvz = vz + wx * contactY - wy * w.x;

        // Suspensão: `travel` positivo = roda subindo em relação ao chassi.
        let spring = w.staticLoad + w.spring * w.travel + antiRoll;
        spring += (w.travelRate > 0 ? w.bump : w.rebound) * w.travelRate;
        const { bump, droop, stopStiffness } = CAR.suspension;
        if (w.travel > bump) spring += stopStiffness * (w.travel - bump);
        else if (w.travel < -droop) spring += stopStiffness * (w.travel + droop);

        // Pneu na vertical. O chão se afasta ou se aproxima conforme o contato se move em relação ao plano dele.
        const compression = (w.radius - (w.restY + w.travel - w.groundY)) * w.gy;
        const groundRate = -(cvx * w.gx + mountVy * w.gy + cvz * w.gz) / w.gy;
        let load = 0;
        if (compression > 0) load = Math.max(0, tyre.stiffness * compression + tyre.damping * (groundRate - w.travelRate) * w.gy);
        w.load = load;
        // Aceleração da roda em relação ao chassi = a dela menos a do ponto de fixação.
        const mountAcc = this.mountAcc?.[i] ?? 0;
        w.travelRate += h * ((load * w.gy - spring) / axle.unsprungMass - mountAcc);
        w.travel += h * w.travelRate;
        w.groundY += h * groundRate;

        // Escorregamentos, com o comprimento de relaxação: o pneu precisa rolar um pouco até deformar.
        const speedLong = cvz * w.cos + cvx * w.sin;
        const speedLat = cvx * w.cos - cvz * w.sin;
        const radius = w.radius - Math.max(0, compression) / 3;
        const slipSpeed = w.spin * radius - speedLong;
        const rolling = Math.abs(speedLong);
        w.slip = clamp((w.slip + (h * slipSpeed) / tyre.relaxationLong) / (1 + (h * rolling) / tyre.relaxationLong), -1.2, 1.2);
        w.slipAngle = clamp((w.slipAngle - (h * speedLat) / tyre.relaxationLat) / (1 + (h * rolling) / tyre.relaxationLat), -1.5, 1.5);
        // Quase parado o pneu é só uma mola; sem amortecimento o carro ficaria balançando.
        const settle = 0.03 / (1 + rolling * 0.5);
        tyreForce(tyreOut, tyre, w.slip + (settle * slipSpeed) / tyre.relaxationLong, w.slipAngle - (settle * speedLat) / tyre.relaxationLat, load, w.camber - w.gx * 0.6, w.ground.grip * w.mu);
        w.fx = tyreOut.fx;
        w.fy = tyreOut.fy;
        w.use = tyreOut.use;
        w.work += Math.abs(w.fx * slipSpeed) + Math.abs(w.fy * speedLat);

        // Giro da roda: motor, pneu, rolamento e, por último, o freio, que pode parar a roda mas não invertê-la.
        const drive = i === 2 ? driveOut.left : i === 3 ? driveOut.right : 0;
        const drag = w.rolling * load * radius * clamp(w.spin, -1, 1);
        w.spin += (h * (drive - w.fx * radius - drag)) / axle.wheelInertia;
        const stop = (h * w.brakeTorque) / axle.wheelInertia;
        w.spin = Math.abs(w.spin) <= stop ? 0 : w.spin - Math.sign(w.spin) * stop;
        w.angle += h * w.spin;

        // Forças no chassi, no referencial do carro.
        const px = w.fx * w.sin + w.fy * w.cos + load * w.gx;
        const pz = w.fx * w.cos - w.fy * w.sin + load * w.gz;
        tx += px;
        ty += spring;
        tz += pz;
        mx += contactY * pz - w.z * spring;
        my += w.z * px - w.x * pz;
        mz += w.x * spring - contactY * px;
      }

      // Prancha: quatro pontos de apoio, com a altura do chão interpolada entre as rodas.
      const { plank } = CAR;
      this.scraping = 0;
      for (let i = 0; i < 4; i += 1) {
        const x = i % 2 === 0 ? plank.halfWidth : -plank.halfWidth;
        const z = plank.z[i >> 1];
        const along = (z - wheels[2].z) / CAR.wheelbase;
        const across = 0.5 - x / CAR.front.track;
        const ground = (wheels[0].groundY * (1 - across) + wheels[1].groundY * across) * along
          + (wheels[2].groundY * (1 - across) + wheels[3].groundY * across) * (1 - along);
        const depth = ground - CAR.floorY;
        if (depth <= 0 || depth > 0.3) continue;
        const sink = -(vy + wz * x - wx * z);
        const push = Math.max(0, plank.stiffness * depth + plank.damping * sink);
        const arm = CAR.floorY - cgHeight;
        const sx = vx + wy * z - wz * arm;
        const sz = vz + wx * arm - wy * x;
        const grip = (-plank.friction * push) / Math.max(0.5, Math.hypot(sx, sz));
        tx += sx * grip; ty += push; tz += sz * grip;
        mx += arm * sz * grip - z * push;
        my += z * sx * grip - x * sz * grip;
        mz += x * push - arm * sx * grip;
        this.scraping += push;
      }

      sumX += tx; sumY += ty; sumZ += tz;
      sumMx += mx; sumMy += my; sumMz += mz;
      // Prevê a velocidade do chassi para o próximo subpasso (o Rapier refaz a conta com a média, sem este atalho).
      const ax = tx * invMass + gx;
      const ay = ty * invMass + gy;
      const az = tz * invMass + gz;
      const alphaX = mx / inertia.x;
      const alphaY = my / inertia.y;
      const alphaZ = mz / inertia.z;
      vx += h * ax; vy += h * ay; vz += h * az;
      wx += h * alphaX; wy += h * alphaY; wz += h * alphaZ;
      this.mountAcc ??= [0, 0, 0, 0];
      for (let i = 0; i < 4; i += 1) this.mountAcc[i] = ay + alphaZ * wheels[i].x - alphaX * wheels[i].z;
    }

    const k = 1 / SUBSTEPS;
    const [X, Y, Z, MX, MY, MZ] = [sumX * k, sumY * k, sumZ * k, sumMx * k, sumMy * k + spinPush * CAR.inertia.y, sumMz * k];
    body.resetForces(true);
    body.resetTorques(true);
    body.addForce({ x: X * lx + Y * ux + Z * fx, y: X * ly + Y * uy + Z * fy, z: X * lz + Y * uz + Z * fz }, true);
    body.addTorque({ x: MX * lx + MY * ux + MZ * fx, y: MX * ly + MY * uy + MZ * fy, z: MX * lz + MY * uz + MZ * fz }, true);

    this.#condition(dt, forward);
    telemetry.speed = Math.hypot(v0.x, v0.y, v0.z);
    telemetry.forward = forward;
    telemetry.accelLat = X * invMass;
    telemetry.accelLong = Z * invMass;
    telemetry.rideFront = rideFront;
    telemetry.rideRear = rideRear;
    telemetry.yawRate = wy;
    telemetry.slide = Math.abs(forward) > 3 ? Math.atan2(vx, Math.abs(vz)) : 0;
    telemetry.position = c;
  }

  /** Motor elétrico, combustível e rendimento por temperatura e dano, uma vez por passo. */
  #powertrain(dt, throttle, forward) {
    const { engine, energy, cooling, damage, wheels } = this;
    const rearBrake = wheels[2].brakeTorque * Math.abs(wheels[2].spin) + wheels[3].brakeTorque * Math.abs(wheels[3].spin);
    this.rearBrake = rearBrake;
    const torque = energy.update(dt, throttle, rearBrake, engine.speed, Math.abs(forward), cooling.factor('battery'));
    // Guardado por unidade de acelerador: os subpassos multiplicam pelo pedal já cortado pelo câmbio.
    this.electric = throttle > 0.05 ? torque / throttle : 0;
    engine.supply = this.fuel > 0 ? cooling.factor('engine') * damage.power : 0;
    const burnt = Math.max(0, engine.burn) * engine.speed;
    if (this.fuel > 0 && this.useFuel !== false) this.fuel = Math.max(0, this.fuel - (burnt * dt) / (FUEL.energy * FUEL.efficiency));
    this.powers ??= { engine: 0, gearbox: 0, battery: 0 };
    this.powers.engine = burnt;
    this.powers.gearbox = Math.abs(engine.torque * engine.speed);
    this.powers.battery = Math.abs(energy.power);
  }

  /** Temperaturas, desgaste e danos: mudam devagar, então bastam uma vez por passo. */
  #condition(dt, forward) {
    const { wheels, tyres, discs, weather, wearRate, energy } = this;
    const speed = Math.abs(forward);
    const front = 1 - 0.35 * this.wake;
    const harvested = this.rearBrake > 1 ? Math.max(0, -energy.power) / this.rearBrake : 0;
    for (let i = 0; i < 4; i += 1) {
      const w = wheels[i];
      const braking = w.brakeTorque * Math.abs(w.spin) * (w.front ? 1 : Math.max(0, 1 - harvested));
      discs[i].update(dt, braking, speed * front, weather.air, w.water, wearRate);
      tyres[i].update(dt, w.work / SUBSTEPS, w.load, speed, w.water, weather.air, weather.road, discs[i].temperature, wearRate);
      w.work = 0;
    }
    this.cooling.update(dt, this.powers, speed, weather.air, front * (0.7 + 0.5 * this.setup.radiator) * (1 - 0.5 * this.damage.engine));
    if (this.blows.size) this.#settleBlows(dt);
    this.weighIn = (this.weighIn ?? 0) + dt;
    if (this.weighIn > 1) {
      this.weighIn = 0;
      // Superaquecido, o motor se estraga aos poucos.
      if (this.damage.level === 'full' && this.cooling.excess('engine') > 0.3) this.damage.engine = Math.min(1, this.damage.engine + 0.012 * this.cooling.excess('engine'));
      if (Math.abs(this.mass - (CAR.mass - FUEL.reference + this.fuel)) > 0.2) this.#weigh();
    }
  }

  dispose() {
    this.off();
    this.physics.removeBody(this.body);
  }
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/** Quaternion da base ortonormal (esquerda, cima, frente). */
function quaternion(l, u, f) {
  const trace = l[0] + u[1] + f[2];
  let [x, y, z, w] = [0, 0, 0, 1];
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    [w, x, y, z] = [s / 4, (u[2] - f[1]) / s, (f[0] - l[2]) / s, (l[1] - u[0]) / s];
  } else if (l[0] > u[1] && l[0] > f[2]) {
    const s = Math.sqrt(1 + l[0] - u[1] - f[2]) * 2;
    [w, x, y, z] = [(u[2] - f[1]) / s, s / 4, (u[0] + l[1]) / s, (f[0] + l[2]) / s];
  } else if (u[1] > f[2]) {
    const s = Math.sqrt(1 + u[1] - l[0] - f[2]) * 2;
    [w, x, y, z] = [(f[0] - l[2]) / s, (u[0] + l[1]) / s, s / 4, (f[1] + u[2]) / s];
  } else {
    const s = Math.sqrt(1 + f[2] - l[0] - u[1]) * 2;
    [w, x, y, z] = [(l[1] - u[0]) / s, (f[0] + l[2]) / s, (f[1] + u[2]) / s, s / 4];
  }
  return { x, y, z, w };
}
