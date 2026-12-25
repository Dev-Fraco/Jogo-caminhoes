import * as C from 'cannon-es';
import { WEDGE_FACES, WEDGE_POINTS, roadCurve } from './geometry';
import type { Input } from './input';
import { DEG, M4, Quat, Vec3, clamp } from './math';
import type { Component, GameObject, Scene } from './scene';

const STEP = 1 / 60;
const v3 = (v: C.Vec3) => new Vec3(v.x, v.y, v.z);
const cv = (v: Vec3) => new C.Vec3(v.x, v.y, v.z);
const cq = (q: Quat) => new C.Quaternion(q.x, q.y, q.z, q.w);

interface Link { go: GameObject; body: C.Body; rb?: Component; pos: Vec3; rot: Quat; vehicle?: VehicleState; joints: { c: Component; joint: C.Constraint; other: GameObject }[] }
interface VehicleState { c: Component; car: C.RaycastVehicle; wheels: { go: GameObject; c: Component; x: number; z: number; spin: number }[]; steer: number; braking: number }
export interface Hit { object: GameObject; point: Vec3; normal: Vec3; distance: number }
export interface Contact { a: GameObject; b: GameObject; trigger: boolean; begin: boolean }

/** Liga a cena ao cannon-es: cria corpos a partir dos componentes e devolve as poses a cada quadro. */
export class Physics {
  readonly world = new C.World();
  private links = new Map<GameObject, Link>();
  private contacts: Contact[] = [];

  constructor(private scene: Scene, private input: Input) {
    this.world.allowSleep = true;
    (this.world.solver as C.GSSolver).iterations = 20;
    this.world.defaultContactMaterial.contactEquationStiffness = 1e8;
    this.world.defaultContactMaterial.contactEquationRelaxation = 4;
    for (const type of ['beginContact', 'endContact']) this.world.addEventListener(type, (e: { bodyA?: C.Body; bodyB?: C.Body }) => {
      const a = e.bodyA && owner(e.bodyA), b = e.bodyB && owner(e.bodyB);
      if (a && b) this.contacts.push({ a, b, trigger: e.bodyA!.isTrigger || e.bodyB!.isTrigger, begin: type === 'beginContact' });
    });
    this.sync();
  }

  /** Cria os corpos que faltam e remove os de objetos destruídos ou desativados. */
  private sync() {
    const groups = new Map<GameObject, { rb?: Component; cols: Component[] }>();
    const visit = (g: GameObject, rbOwner: GameObject | null) => {
      if (!g.active) return;
      const rb = g.components.find((c) => c.type === 'Rigidbody' && c.enabled);
      if (rb) { rbOwner = g; groups.set(g, { rb, cols: [] }); }
      const cols = g.components.filter((c) => c.enabled && (c.type === 'Collider' || (c.type === 'Road' && c.props.collider)));
      if (cols.length) { const o = rbOwner ?? g; if (!groups.has(o)) groups.set(o, { cols: [] }); groups.get(o)!.cols.push(...cols); }
      g.children.forEach((c) => visit(c, rbOwner));
    };
    this.scene.roots.forEach((r) => visit(r, null));
    for (const [go, l] of this.links) if (!groups.has(go)) {
      for (const j of l.joints) this.world.removeConstraint(j.joint);
      for (const o of this.links.values()) o.joints = o.joints.filter((j) => { if (j.other === go) this.world.removeConstraint(j.joint); return j.other !== go; });
      l.vehicle?.car.removeFromWorld(this.world);
      this.world.removeBody(l.body);
      this.links.delete(go);
    }
    const fresh: Link[] = [];
    for (const [go, g] of groups) if (!this.links.has(go)) { const l = this.build(go, g.rb, g.cols); this.links.set(go, l); fresh.push(l); }
    for (const l of fresh) for (const c of l.go.components) if (c.type === 'Joint' && c.enabled) this.join(l, c);
  }

  private build(go: GameObject, rb: Component | undefined, cols: Component[]): Link {
    const pos = go.worldPosition, rot = M4.rotationOf(go.worldMatrix()), dynamic = !!rb && !rb.props.kinematic;
    const body = new C.Body({ mass: dynamic ? rb!.props.mass : 0, type: dynamic ? C.Body.DYNAMIC : rb ? C.Body.KINEMATIC : C.Body.STATIC, position: cv(pos), quaternion: cq(rot) });
    (body as any).go = go;
    if (rb) {
      body.linearDamping = rb.props.drag; body.angularDamping = rb.props.angularDrag; body.fixedRotation = rb.props.freezeRotation;
      body.allowSleep = !go.getComponent('Vehicle') && !go.getComponent('Joint'); body.sleepSpeedLimit = 0.15; body.sleepTimeLimit = 1;
    }
    const inv = M4.invert(M4.compose(pos, rot, new Vec3(1, 1, 1)));
    for (const c of cols) {
      const m = M4.mul(inv, c.gameObject.worldMatrix()), q = M4.rotationOf(m), s = M4.scaleOf(m);
      if (c.type === 'Road') { this.roadShapes(body, c, m, q); continue; }
      const [sx, sy, sz] = [c.props.size[0] * s.x, c.props.size[1] * s.y, c.props.size[2] * s.z].map((v) => Math.max(1e-3, Math.abs(v)));
      let center = Vec3.from(c.props.center), shape: C.Shape;
      if (c.props.shape === 'Esfera') shape = new C.Sphere(Math.max(sx, sy, sz) / 2);
      else if (c.props.shape === 'Cilindro') shape = new C.Cylinder(sx / 2, sx / 2, sy, 14);
      else if (c.props.shape === 'Rampa') shape = new C.ConvexPolyhedron({ vertices: WEDGE_POINTS.map((p) => new C.Vec3(p[0] * sx, p[1] * sy, p[2] * sz)), faces: WEDGE_FACES.map((f) => [...f]) });
      else if (c.props.shape === 'Plano') { shape = new C.Box(new C.Vec3(sx * 5, 0.5, sz * 5)); center = center.add(new Vec3(0, -0.5 / (s.y || 1), 0)); }
      else shape = new C.Box(new C.Vec3(sx / 2, sy / 2, sz / 2));
      const mat = new C.Material(); mat.friction = c.props.friction; mat.restitution = c.props.bounce;
      shape.material = mat;
      if (c.props.trigger) body.isTrigger = true;
      body.addShape(shape, cv(M4.point(m, center)), cq(q));
    }
    body.updateMassProperties(); body.aabbNeedsUpdate = true;
    this.world.addBody(body);
    const link: Link = { go, body, rb, pos: go.position.clone(), rot: go.rotation.clone(), joints: [] };
    if (rb) this.exposeBody(rb, body);
    const veh = go.components.find((c) => c.type === 'Vehicle' && c.enabled);
    if (veh && dynamic) link.vehicle = this.buildVehicle(go, veh, body);
    return link;
  }

  /** Métodos que os scripts usam no Corpo rígido. */
  private exposeBody(rb: Component, body: C.Body) {
    rb.rt = body;
    Object.defineProperties(rb, {
      velocity: { configurable: true, get: () => v3(body.velocity), set: (v: Vec3) => { body.wakeUp(); body.velocity.set(v.x, v.y, v.z); } },
      angularVelocity: { configurable: true, get: () => v3(body.angularVelocity), set: (v: Vec3) => { body.wakeUp(); body.angularVelocity.set(v.x, v.y, v.z); } },
      addForce: { configurable: true, value: (v: Vec3) => { body.wakeUp(); body.applyForce(cv(v)); } },
      addImpulse: { configurable: true, value: (v: Vec3) => { body.wakeUp(); body.applyImpulse(cv(v)); } },
      addTorque: { configurable: true, value: (v: Vec3) => { body.wakeUp(); body.applyTorque(cv(v)); } },
    });
  }

  private roadShapes(body: C.Body, c: Component, m: Float32Array, q: Quat) {
    const pts = roadCurve(c.gameObject, c.props.closed, Math.max(2, Math.round(c.props.detail / 2))), mat = new C.Material();
    mat.friction = 0.8; mat.restitution = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = M4.point(m, pts[i - 1]), b = M4.point(m, pts[i]), d = b.sub(a), len = d.length();
      if (len < 0.01) continue;
      const r = Quat.look(d, q.rotate(new Vec3(0, 1, 0))), box = new C.Box(new C.Vec3(c.props.width / 2, 0.25, len / 2 + 0.3));
      box.material = mat;
      body.addShape(box, cv(a.add(b).scale(0.5).sub(r.rotate(new Vec3(0, 0.25, 0)))), cq(r));
    }
  }

  private buildVehicle(go: GameObject, c: Component, body: C.Body): VehicleState | undefined {
    const p = c.props, wheels: VehicleState['wheels'] = [];
    const list = go.children.filter((w) => w.active && w.components.some((k) => k.type === 'Wheel' && k.enabled));
    if (!list.length) return undefined;
    const car = new C.RaycastVehicle({ chassisBody: body, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    const n = list.length, k = p.stiffness, crit = 2 * Math.sqrt(k / n), sag = Math.min(p.travel * 0.8, this.scene.env.gravity / (n * k));
    for (const w of list) {
      const wc = w.getComponent('Wheel')!;
      car.addWheel({
        radius: wc.props.radius, directionLocal: new C.Vec3(0, -1, 0), axleLocal: new C.Vec3(1, 0, 0),
        chassisConnectionPointLocal: new C.Vec3(w.position.x, w.position.y + p.travel - sag, w.position.z),
        suspensionRestLength: p.travel, maxSuspensionTravel: p.travel, suspensionStiffness: k, dampingRelaxation: crit * 0.6, dampingCompression: crit * 0.45,
        maxSuspensionForce: body.mass * 200, frictionSlip: p.grip, rollInfluence: 0.08, useCustomSlidingRotationalSpeed: true, customSlidingRotationalSpeed: -30,
      });
      wheels.push({ go: w, c: wc, x: w.position.x, z: w.position.z, spin: 0 });
    }
    car.addToWorld(this.world);
    const st: VehicleState = { c, car, wheels, steer: 0, braking: 0 };
    Object.defineProperty(c, 'speed', { configurable: true, get: () => this.forwardSpeed(st) * 3.6 });
    c.throttle ??= 0; c.steering ??= 0; c.brakeInput ??= 0;
    return st;
  }
  private forwardSpeed(s: VehicleState) {
    const b = s.car.chassisBody;
    return v3(b.velocity).dot(new Quat(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).rotate(new Vec3(0, 0, -1)));
  }

  private join(l: Link, c: Component) {
    const other = this.links.get(this.scene.byId(c.props.target)!);
    if (!other || other === l) return;
    const a = Vec3.from(c.props.anchor), world = M4.point(l.go.worldMatrix(), a), pivotA = l.body.pointToLocalFrame(cv(world)), pivotB = other.body.pointToLocalFrame(cv(world));
    const joint = new C.PointToPointConstraint(l.body, pivotA, other.body, pivotB, 1e7);
    joint.collideConnected = false;
    this.world.addConstraint(joint);
    l.joints.push({ c, joint, other: other.go });
  }

  private drive(l: Link, dt: number) {
    const s = l.vehicle!, p = s.c.props, v = this.forwardSpeed(s), mass = l.body.mass, n = s.wheels.length;
    let gas = s.c.throttle, steer = s.c.steering, brake = s.c.brakeInput;
    if (p.control === 'Jogador') {
      gas = this.input.axis('vertical'); steer = this.input.axis('horizontal'); brake = this.input.key('space') ? 1 : 0;
      if (gas * v < 0 && Math.abs(v) > 1) { brake = Math.max(brake, Math.abs(gas)); gas = 0; } // ré só depois de parar
      if (!gas && Math.abs(v) < 0.6) brake = 1; // segura parado na ladeira
    } else if (p.control === 'Rebocado') {
      const tractor = l.joints.map((j) => this.links.get(j.other)?.vehicle).find(Boolean);
      gas = steer = 0; brake = tractor ? tractor.braking : 0;
    }
    s.braking = brake;
    // O ângulo máximo cai com a velocidade para a aceleração lateral não passar do que derruba um caminhão
    const zs = s.wheels.map((w) => w.z), base = Math.max(1, Math.max(...zs) - Math.min(...zs));
    const limit = Math.min(p.maxSteer * DEG, Math.atan((base * MAX_LATERAL) / Math.max(v * v, 0.1)));
    const target = clamp(-steer, -1, 1) * limit;
    s.steer += clamp(target - s.steer, -1.6 * dt, 1.6 * dt);
    const top = gas < 0 ? 20 / 3.6 : p.topSpeed / 3.6, power = Math.max(0, 1 - (v / top) ** 2) * clamp(gas, -1, 1) * p.engine;
    const motors = s.wheels.filter((w) => w.c.props.motor).length || 1;
    s.wheels.forEach((w, i) => {
      s.car.applyEngineForce(w.c.props.motor && brake < 0.05 ? FORWARD * (power / motors) : 0, i);
      s.car.setSteeringValue(w.c.props.steer ? s.steer : 0, i);
      s.car.setBrake((mass * STEP * (brake * p.brake + (gas ? 0 : 0.25))) / n, i);
      w.spin -= (v / w.c.props.radius) * dt;
    });
    // Freio de estacionamento: parado e freado, o atrito das rodas segura de vez
    const b = l.body;
    if (brake >= 1 && b.velocity.length() < 0.35 && s.car.wheelInfos.some((w) => w.isInContact)) { b.velocity.x = b.velocity.z = 0; b.angularVelocity.y = 0; }
  }

  /** Avança a simulação e devolve os contatos que começaram ou terminaram. */
  update(dt: number): Contact[] {
    this.sync();
    this.world.gravity.set(0, -this.scene.env.gravity, 0);
    // Um script moveu o objeto? Leva a nova pose para o corpo.
    for (const l of this.links.values()) {
      const g = l.go;
      if (g.position.distance(l.pos) > 1e-5 || Math.abs(g.rotation.x - l.rot.x) + Math.abs(g.rotation.y - l.rot.y) + Math.abs(g.rotation.z - l.rot.z) + Math.abs(g.rotation.w - l.rot.w) > 1e-5) {
        const p = cv(g.worldPosition), q = cq(M4.rotationOf(g.worldMatrix()));
        l.body.position.copy(p); l.body.previousPosition.copy(p); l.body.interpolatedPosition.copy(p);
        l.body.quaternion.copy(q); l.body.previousQuaternion.copy(q); l.body.interpolatedQuaternion.copy(q);
        l.body.aabbNeedsUpdate = true; l.body.wakeUp();
        l.pos = g.position.clone(); l.rot = g.rotation.clone();
      }
      if (l.vehicle) this.drive(l, dt);
    }
    this.world.step(STEP, dt, 5);
    for (const l of this.links.values()) {
      if (l.body.type !== C.Body.DYNAMIC) continue;
      const p = l.body.interpolatedPosition, q = l.body.interpolatedQuaternion;
      l.go.worldPosition = v3(p);
      l.go.worldRotation = new Quat(q.x, q.y, q.z, q.w).normalize();
      l.pos = l.go.position.clone(); l.rot = l.go.rotation.clone();
      l.vehicle?.wheels.forEach((w, i) => {
        const info = l.vehicle!.car.wheelInfos[i];
        w.go.position = new Vec3(w.x, info.chassisConnectionPointLocal.y - info.suspensionLength, w.z);
        w.go.rotation = Quat.axisAngle(new Vec3(0, 1, 0), info.steering).mul(Quat.axisAngle(new Vec3(1, 0, 0), w.spin));
      });
    }
    return this.contacts.splice(0);
  }

  raycast(from: Vec3, dir: Vec3, max = 1000, ignore?: GameObject): Hit | null {
    const d = dir.normalize(), hits: Hit[] = [];
    this.world.raycastAll(cv(from), cv(from.add(d.scale(max))), { skipBackfaces: true }, (r) => {
      const go = r.body && owner(r.body);
      if (go && !r.body!.isTrigger && !(ignore && go.isInside(ignore))) hits.push({ object: go, point: v3(r.hitPointWorld), normal: v3(r.hitNormalWorld), distance: r.distance });
    });
    return hits.sort((a, b) => a.distance - b.distance)[0] ?? null;
  }
}
/** Sinal da força do motor no RaycastVehicle para que o positivo empurre na direção -Z. */
const FORWARD = 1;
/** Aceleração lateral máxima nas curvas, em m/s². */
const MAX_LATERAL = 3.2;
const owner = (b: C.Body) => (b as any).go as GameObject | undefined;
