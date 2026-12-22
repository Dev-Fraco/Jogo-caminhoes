/**
 * FlightModel — estado e dinâmica da nave. Sem dependência de renderização.
 *
 * Estado canônico: referencial do astro dominante + deslocamento em ponto fixo. A posição universal
 * é derivada. Assim a nave acompanha a Terra a 30 km/s sem acumular erro, e a mudança de astro
 * dominante troca só a descrição: a posição universal é a mesma antes e depois.
 *
 * Dois modos:
 *  - Assistido: a alavanca define uma VELOCIDADE-alvo; os motores compensam a gravidade.
 *  - Inercial: a alavanca define EMPUXO; gravidade newtoniana do astro dominante (cônicas emendadas).
 *
 * Arrasto: densidade da atmosfera-padrão de 1976 e coeficiente balístico fixo (parâmetro da nave).
 * Aproximações declaradas: gravidade só do astro dominante; simultaneidade ignorada na troca de
 * referencial; sem sustentação nem vento.
 */
import { C } from '../core/constants.js';
import { UniversalPosition } from '../core/UniversalPosition.js';
import {
  add, addScaled, clamp, dot, length, mulMV, mulMtV, normalize, quatFromAxisAngle, quatFromBasis, quatIdentity,
  quatLookAlong, quatMul, quatNormalize, quatRotate, quatRotateTowards, scale, smoothstep, sub,
} from '../core/vec3.js';
import { STATION } from '../data/places.js';
import { CelestialSystem } from '../celestial/CelestialSystem.js';
import { celerity, gammaOf, velocityFromCelerity, velocityInFrame } from './relativity.js';
import { REGIMES, WARP_FACTORS } from './regimes.js';

const MAX_SUBSTEP = 1 / 60;
const TURN_RATE = 0.7;           // rad/s com o comando no máximo
const TURN_RESPONSE = 0.22;      // s, constante de tempo da rotação
const SPEED_RESPONSE = 0.8;      // s, constante de tempo do controle de velocidade
const LIFTOFF_CLIMB = 60;        // m, subida vertical automática antes de liberar avanço
const APPROACH_RATE = 0.2;       // 1/s, velocidade máxima por metro de altitude
const APPROACH_MIN = 60;         // m/s, velocidade permitida junto ao solo
const WARP_BRAKE = 0.7;          // 1/s, velocidade de dobra por metro até o ponto de parada
const WARP_MARGIN = 2.5;         // raios: a dobra para a esta distância do centro do astro à frente
const WARP_HOLE_MARGIN = 10;     // idem, para buracos de minhoca
const BALLISTIC = 6000;          // kg/m², massa ÷ (coeficiente de arrasto × área)
const DRAG_SHARE = 0.6;          // fração do empuxo que o modo assistido gasta contra o ar

/** Ponta do nariz, onde fica o anel de acoplagem (m, eixos da nave). */
export const DOCK_NOSE = Object.freeze([0, 0, -11.6]);

export const NEUTRAL_INPUT = Object.freeze({
  pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, throttleRate: 0, throttleSet: null, brake: false,
});

export class FlightModel {
  /** @param {CelestialSystem} system @param {import('../core/EventBus.js').EventBus} bus */
  constructor(system, bus) {
    this.system = system;
    this.bus = bus;
    this.frameId = 'earth';
    this.offset = new UniversalPosition();
    this.velocity = [0, 0, 0];           // m/s relativa ao astro de referência, ICRF
    this.orientation = quatIdentity();   // nave → ICRF
    this.angular = [0, 0, 0];            // rad/s nos eixos da nave
    this.throttle = 0;
    this.regime = 0;
    this.assist = true;
    this.landed = null;                  // { bodyId, fixed, basis } preso à superfície
    this.climbing = false;
    this.alignDirection = null;          // ICRF; alinhamento automático
    this.properAcceleration = 0;
    this.speedLimit = REGIMES[0].vmax;
    this.limitCause = 'regime';          // 'regime' | 'proximidade' | 'ar'
    this.dynamicPressure = 0;            // Pa
    this.airSpeed = 0;                   // m/s em relação ao ar
    this.turnRate = TURN_RATE;           // rad/s do alinhamento automático
    this.transit = null;                 // { from, to, t, duration } dentro de um buraco de minhoca (ficção)
    this.docked = null;                  // id da estação a que a nave está presa
    this.docking = null;                 // 'auto' | 'saida': aproximação ou saída automática
    this.warpTune = 1;                   // aceleração da dobra; cai enquanto o reator espera manutenção
    this.warpLevel = 0;                  // índice em WARP_FACTORS
    this.warp = null;                    // { speed } com a dobra ligada (ficção; ver regimes.js)
  }

  /** @param {number} height altura do centro da nave sobre o terreno do local (m) */
  placeOnPad(site, height, t) {
    const fixed = this.system.shapes[site.bodyId].surfaceVector(site.lat, site.lon, (site.elevation ?? 0) + height);
    this.climbing = false; this.throttle = 0; this.alignDirection = null; this.warp = null; this.transit = null; this.docked = null; this.docking = null;
    this.system.enter(this.system.systemOf(site.bodyId)); this.frameId = site.bodyId;
    const off = this.system.fixedToInertial(site.bodyId, fixed, t);
    const { up, east, north } = this.system.localTriad(site.bodyId, off, t);
    const h = (site.heading * Math.PI) / 180;
    const q = quatLookAlong(add(scale(north, Math.cos(h)), scale(east, Math.sin(h))), up);
    const axes = this.system.ephemeris.rotation(site.bodyId, t).axes;
    this.landed = { bodyId: site.bodyId, fixed,
      basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => mulMV(axes, quatRotate(q, e))) };
    this.#followSurface(t);
  }

  #followSurface(t) {
    const { bodyId, fixed, basis } = this.landed;
    const off = this.system.fixedToInertial(bodyId, fixed, t);
    const axes = this.system.ephemeris.rotation(bodyId, t).axes;
    this.offset = UniversalPosition.fromMeters(off);
    this.velocity = this.system.surfaceVelocity(bodyId, off, t);
    this.orientation = quatFromBasis(...basis.map((e) => mulMtV(axes, e)));
    this.angular = [0, 0, 0];
  }

  universal(t) { return this.system.state(this.frameId, t).position.plusPosition(this.offset); }
  /** Deslocamento do centro do astro até a nave (m, ICRF). Exato quando o astro é o de referência. */
  offsetFrom(id, t) {
    return id === this.frameId ? this.offset.toMeters() : this.universal(t).minus(this.system.state(id, t).position);
  }
  /** Altitude sobre o nível de referência (nível do mar). */
  altitude(t, id = this.frameId) { const o = this.offsetFrom(id, t); return length(o) - this.system.surfaceRadius(id, o, t); }
  /** Altura sobre o solo, com relevo. */
  groundAltitude(t, id = this.frameId) { const o = this.offsetFrom(id, t); return length(o) - this.system.groundRadius(id, o, t); }
  forward() { return quatRotate(this.orientation, [0, 0, -1]); }
  gamma() { return gammaOf(this.velocity); }
  velocityRelativeTo(id, t) {
    if (id === this.frameId) return this.velocity;
    return velocityInFrame(this.velocity, this.system.frames.relativeVelocity(id, this.frameId, t));
  }

  /**
   * Velocidade "parada" local: perto do solo é a do chão em rotação; bem acima, a do espaço
   * inercial do astro. A mistura entre 100 km e 2.000 km evita degrau.
   */
  referenceVelocity(t) {
    const b = this.system.body(this.frameId);
    if (b.shines) return [0, 0, 0];
    const off = this.offset.toMeters();
    // Perto da estação, parado é parado em relação a ela.
    if (b.id === STATION.anchor && length(off) > b.radius + 1.5e5) {
      const f = this.system.stationFrame(t), near = 1 - smoothstep(2e4, 1.5e5, length(sub(off, f.offset)));
      if (near > 0) return add(scale(this.#restVelocity(b, off, t), 1 - near), scale(f.velocity, near));
    }
    return this.#restVelocity(b, off, t);
  }
  #restVelocity(b, off, t) {
    const k = 1 - smoothstep(1e5, 2e6, length(off) - b.radius);
    return k > 0 ? scale(this.system.surfaceVelocity(this.frameId, off, t), k) : [0, 0, 0];
  }
  localSpeed(t) { return length(sub(this.velocity, this.referenceVelocity(t))); }

  setRegime(i) {
    const n = clamp(i, 0, REGIMES.length - 1);
    if (n === this.regime) return;
    // Mantém a velocidade-alvo ao trocar de regime, para não dar tranco.
    const target = this.throttle * REGIMES[this.regime].vmax;
    this.regime = n;
    if (this.assist) this.throttle = clamp(target / REGIMES[n].vmax, 0, 1);
    this.bus?.emit('flight:regime-changed', { regime: REGIMES[n] });
  }

  setAssist(on, t) {
    if (on === this.assist) return;
    this.assist = on;
    if (on) {
      const fwd = dot(sub(this.velocity, this.referenceVelocity(t)), this.forward());
      this.throttle = clamp(fwd / REGIMES[this.regime].vmax, 0, 1);
    } else this.throttle = 0;            // desligar assistência = motores cortados, voo livre
    this.bus?.emit('flight:assist-changed', { enabled: on });
  }

  /** Velocidade máxima da dobra escolhida (m/s). */
  get warpMax() { return WARP_FACTORS[this.warpLevel] * C; }
  setWarpLevel(i) {
    const n = clamp(i, 0, WARP_FACTORS.length - 1); if (n === this.warpLevel) return;
    this.warpLevel = n; this.bus?.emit('flight:warp-level', { factor: WARP_FACTORS[n] });
  }

  /** Deslocamento da dobra, em m/s no ICRF. Não é velocidade própria da nave. */
  warpVelocity() { return this.warp ? scale(this.forward(), this.warp.speed) : [0, 0, 0]; }

  /** Por que a dobra não pode ligar agora, ou null. */
  warpBlock(t) {
    if (this.transit) return 'travessia';
    if (this.docked || this.docking) return 'acoplada';
    if (this.landed || this.climbing) return 'pouso';
    const b = this.system.body(this.frameId), altitude = this.groundAltitude(t);
    if (altitude < (b.atmosphere ? 1.2e5 : 2e4)) return 'altitude';
    return this.#warpLimit(t).arrived ? 'obstaculo' : null;
  }
  /** @returns {string|null} motivo da recusa */
  setWarp(on, t) {
    if (on === !!this.warp) return null;
    if (!on) { this.#endWarp('desligada'); return null; }
    const block = this.warpBlock(t);
    if (block) return block;
    this.setAssist(true, t); this.setRegime(2); this.throttle = 0;
    this.warp = { speed: 0 };
    this.bus?.emit('flight:warp-changed', { active: true, reason: 'ligada' });
    return null;
  }
  #endWarp(reason) {
    if (!this.warp) return;
    this.warp = null; this.throttle = 0;
    this.bus?.emit('flight:warp-changed', { active: false, reason });
  }

  /** Velocidade máxima de dobra aqui, freando para parar antes do que estiver à frente. */
  #warpLimit(t) {
    const dir = this.forward(), here = this.universal(t);
    let limit = this.warpMax, arrived = false;
    for (const b of this.system.bodies) {
      const off = b.id === this.frameId ? this.offset.toMeters() : here.minus(this.system.state(b.id, t).position);
      const r = length(off), along = -dot(dir, off), miss = Math.sqrt(Math.max(0, r * r - along * along)), stop = (b.keep ?? WARP_MARGIN) * b.radius;
      if (along > 0 && miss < stop) {
        limit = Math.min(limit, WARP_BRAKE * Math.max(0, r - stop));
        if (r < stop + 0.1 * b.radius) arrived = true;
      } else limit = Math.min(limit, WARP_BRAKE * (r - b.radius) * (1 + 3 * smoothstep(0.1, 0.8, -along / r)));
    }
    for (const w of this.system.wormholes) {
      const off = here.minus(this.system.wormholePosition(w.id, t)), r = length(off), along = -dot(dir, off), stop = WARP_HOLE_MARGIN * w.radius;
      if (along <= 0 || r * r - along * along > (2 * w.radius) ** 2) continue;
      limit = Math.min(limit, WARP_BRAKE * Math.max(0, r - stop));
      if (r < stop + 0.2 * w.radius) arrived = true;
    }
    return { limit: Math.max(1e5, limit), arrived };
  }

  /** Um passo em dobra: a nave fica em repouso local enquanto o espaço a leva. */
  #warpStep(t, h, input) {
    if (input.brake || input.throttleRate < 0) { this.#endWarp('desligada'); return false; }
    const { limit, arrived } = this.#warpLimit(t);
    if (arrived) { this.#endWarp('chegada'); return false; }
    this.throttle = 0; this.properAcceleration = 0; this.airSpeed = this.dynamicPressure = 0;
    this.speedLimit = limit; this.limitCause = limit < this.warpMax ? 'proximidade' : 'regime';
    this.warp.speed = Math.min(limit, this.warp.speed * Math.exp(2.2 * this.warpTune * h) + 1e6 * h);
    const rest = this.referenceVelocity(t), k = 1 - Math.exp(-h / 0.5);
    this.velocity = add(this.velocity, scale(sub(rest, this.velocity), k));
    this.offset = this.offset.plus(scale(add(this.velocity, this.warpVelocity()), h));
    return true;
  }

  /**
   * Entrou numa boca de buraco de minhoca neste passo? A nave passa a existir junto da gêmea, parada em relação a ela, e só é solta
   * quando a travessia termina: enquanto isso o destino é carregado. Entre bocas do mesmo sistema o rumo se mantém;
   * numa boca estelar a saída aponta para a estrela, para a chegada mostrar aonde se chegou.
   */
  #wormholes(t, h, before) {
    const start = this.system.state(this.frameId, t).position.plusPosition(before), end = this.universal(t + h);
    for (const w of this.system.wormholes) {
      const p0 = start.minus(this.system.wormholePosition(w.id, t)), p1 = end.minus(this.system.wormholePosition(w.id, t + h));
      const d = sub(p1, p0), dd = dot(d, d);
      if (dd === 0 || length(p0) <= w.radius || dot(p0, d) >= 0) continue;
      const closest = addScaled(p0, d, clamp(-dot(p0, d) / dd, 0, 1));
      if (length(closest) > w.radius) continue;
      const out = this.system.place(w.twin), duration = this.system.crossingTime(w);
      let rel = this.velocityRelativeTo(w.anchor, t + h), way = scale(d, 1 / Math.sqrt(dd));
      this.#endWarp('travessia');
      const changed = this.system.enter(this.system.systemOf(out.anchor));
      if (w.gate) {
        const goal = normalize(this.system.state(this.system.star.id, t + h).position.minus(this.system.wormholePosition(out.id, t + h)));
        this.orientation = quatLookAlong(goal, Math.abs(goal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]); this.angular = [0, 0, 0];
        rel = scale(goal, Math.min(length(rel), 2e6)); way = goal;
      }
      this.throttle = Math.min(this.throttle, 0.5); this.alignDirection = null;
      this.#adoptFrame(out.anchor, t + h, UniversalPosition.fromMeters(addScaled(out.offset, way, out.radius * 1.02)), rel);
      this.transit = { from: w.id, to: out.id, t: 0, duration, distance: this.system.systemDistance(this.system.systemOf(w.anchor), this.system.active) };
      this.bus?.emit('flight:wormhole', { from: w.id, to: out.id, duration, system: changed ? this.system.active : null });
      return true;
    }
    return false;
  }

  /** Avança de t até t+dt. */
  step(t, dt, input = NEUTRAL_INPUT) {
    const n = Math.max(1, Math.ceil(dt / MAX_SUBSTEP - 1e-9)), h = dt / n;
    for (let i = 0; i < n; i++) this.#substep(t + i * h, h, input);
  }

  /** Dentro do túnel: só o tempo passa. A posição é a da saída, que acompanha o seu astro. */
  #cross(h) {
    const c = this.transit;
    this.properAcceleration = 0; this.airSpeed = this.dynamicPressure = 0; this.angular = [0, 0, 0];
    c.t += h;
    if (c.t < c.duration) return;
    this.transit = null;
    this.bus?.emit('flight:wormhole-exit', { from: c.from, to: c.to });
  }

  #substep(t, h, input) {
    if (this.transit) { this.#cross(h); return; }
    if (input.throttleSet !== null && input.throttleSet !== undefined) this.throttle = clamp(input.throttleSet, 0, 1);
    this.throttle = clamp(this.throttle + input.throttleRate * 0.45 * h, 0, 1);
    if (input.brake) this.throttle = 0;

    if (this.landed) {
      this.properAcceleration = 0; this.airSpeed = this.dynamicPressure = 0;
      if (this.throttle > 0.01 || input.lift > 0.1) {
        const { bodyId } = this.landed;
        this.#followSurface(t);
        this.landed = null;
        this.climbing = true;
        this.bus?.emit('flight:liftoff', { bodyId });
      } else { this.#followSurface(t + h); return; }
    }
    if (this.docked) { this.#followStation(t + h); return; }
    if (this.docking && this.#dockStep(t, h, input)) return;
    if (this.climbing && this.groundAltitude(t) > LIFTOFF_CLIMB) this.climbing = false;

    this.#rotate(h, input);
    const before = this.offset;
    if (this.warp && this.#warpStep(t, h, input)) {
      if (this.#wormholes(t, h, before)) return;
      this.#collide(t, h, before);
      this.#updateFrame(t + h);
      return;
    }
    const u0 = celerity(this.velocity);
    const u1 = this.assist ? this.#assisted(t, h, input, u0) : null;
    if (u1) {
      const v0 = this.velocity, ref0 = this.referenceVelocity(t);
      this.velocity = velocityFromCelerity(u1);
      this.properAcceleration = length(sub(u1, u0)) / h;
      this.offset = this.offset.plus(scale(add(v0, this.velocity), h / 2));
      // Acompanha a curva da superfície em rotação; sem isto a nave derivaria ao pairar.
      if (length(ref0) > 0) this.velocity = add(this.velocity, sub(this.referenceVelocity(t + h), ref0));
    } else this.#inertial(t, h, input, u0);

    if (this.#wormholes(t, h, before)) return;
    this.#collide(t, h, before);
    if (!this.landed) this.#stationContact(t + h);
    this.#updateFrame(t + h);
  }

  /** Nave nos eixos da estação: posição do bico e do centro, velocidade relativa e desalinho (rad). null = longe. */
  stationView(t) {
    if (this.frameId !== STATION.anchor || this.transit || this.landed) return null;
    const f = this.system.stationFrame(t), rel = sub(this.offset.toMeters(), f.offset); if (length(rel) > 2e5) return null;
    const local = (v) => [dot(v, f.x), dot(v, f.y), dot(v, f.z)], at = local(rel), nose = add(at, local(quatRotate(this.orientation, DOCK_NOSE)));
    const gap = sub(nose, STATION.port), aim = Math.acos(clamp(-dot(this.forward(), f.z), -1, 1));
    return { f, at, gap, distance: length(gap), lateral: Math.hypot(gap[0], gap[1]), velocity: local(sub(this.velocity, f.velocity)), aim };
  }
  /** Por que a acoplagem automática não pode começar, ou null. */
  dockBlock(t) {
    if (this.docked || this.docking || this.warp || this.climbing) return 'ocupada';
    const s = this.stationView(t); if (!s || s.distance > 3000) return 'longe';
    return length(s.velocity) > 80 ? 'rapida' : null;
  }
  dock(t) {
    const why = this.dockBlock(t); if (why) return why;
    this.docking = 'auto'; this.throttle = 0; this.alignDirection = null; this.setAssist(true, t); return null;
  }
  undock() {
    if (!this.docked) return false;
    this.docked = null; this.docking = 'saida'; this.throttle = 0; this.bus?.emit('flight:undocked', { id: STATION.id }); return true;
  }
  #dockAttitude(f) { return quatLookAlong(scale(f.z, -1), f.y); }
  #followStation(t) {
    const f = this.system.stationFrame(t), q = this.#dockAttitude(f), at = add(add(f.offset, add(add(scale(f.x, STATION.port[0]), scale(f.y, STATION.port[1])), scale(f.z, STATION.port[2]))), scale(quatRotate(q, DOCK_NOSE), -1));
    this.frameId = STATION.anchor; this.offset = UniversalPosition.fromMeters(at); this.velocity = f.velocity; this.orientation = q; this.angular = [0, 0, 0];
    this.throttle = 0; this.properAcceleration = 0; this.airSpeed = this.dynamicPressure = 0; this.speedLimit = 0; this.limitCause = 'estacao';
  }
  #dockNow(t) {
    this.docked = STATION.id; this.docking = null; this.#followStation(t);
    this.bus?.emit('flight:docked', { id: STATION.id });
  }
  /** Aproximação automática: contorna a estação se preciso, alinha na frente da porta e encosta devagar. */
  #dockStep(t, h, input) {
    const s = this.stationView(t), leaving = this.docking === 'saida';
    const manual = Math.abs(input.pitch) + Math.abs(input.yaw) + Math.abs(input.roll) + Math.abs(input.lift) + Math.abs(input.strafe) + Math.abs(input.throttleRate) > 0.3 || input.brake;
    if (!s || (manual && !leaving)) { this.docking = null; this.bus?.emit('flight:dock-cancelled', {}); return false; }
    const { f, gap, at } = s, q = this.#dockAttitude(f);
    if (!leaving) this.orientation = quatRotateTowards(this.orientation, q, 0.35 * h).q;
    this.angular = [0, 0, 0];
    let goal;                                                      // aonde o bico deve ir, em relação à porta
    const side = Math.hypot(at[0], at[1]), round = 1.8 * STATION.keepOut;
    if (leaving) goal = [0, 0, STATION.hold];
    else if (gap[2] > 0 && s.lateral < 2.5 + 0.45 * gap[2]) goal = [0, 0, s.lateral < 0.4 && s.aim < 0.05 ? -0.5 : Math.max(3, gap[2])];
    else if (at[2] > STATION.keepOut + 5) goal = [0, 0, STATION.hold];
    else if (side < round - 2) { const w = side > 1 ? [at[0] / side, at[1] / side] : [0, 1]; goal = [gap[0] + w[0] * (round - side), gap[1] + w[1] * (round - side), gap[2]]; }
    else goal = [gap[0], gap[1], STATION.hold];
    const d = sub(goal, gap), far = length(d), limit = leaving ? 3 : gap[2] > 0 && gap[2] < 8 && s.lateral < 3 ? 0.45 : gap[2] > 0 && gap[2] < 45 && s.lateral < 6 ? 2.5 : 40, speed = Math.min(limit, 0.05 + 0.3 * far);
    const want = scale(d, speed / Math.max(1e-6, far)), v = s.velocity.map((c, i) => c + (want[i] - c) * (1 - Math.exp(-h / 0.6)));
    const world = (p) => add(add(scale(f.x, p[0]), scale(f.y, p[1])), scale(f.z, p[2])), g = this.system.stationFrame(t + h);
    // A estação gira com a órbita: anda-se nos eixos dela, para a mira não derivar.
    const next = add(at, scale(v, h)), turn = (p) => add(add(scale(g.x, p[0]), scale(g.y, p[1])), scale(g.z, p[2]));
    this.offset = UniversalPosition.fromMeters(add(g.offset, turn(next))); this.velocity = add(g.velocity, world(v));
    this.throttle = 0; this.properAcceleration = 0; this.airSpeed = this.dynamicPressure = 0; this.speedLimit = limit; this.limitCause = 'estacao';
    if (leaving && far < 4) { this.docking = null; return true; }
    if (!leaving && gap[2] < 0.12 && s.lateral < 0.3 && s.aim < 0.05) this.#dockNow(t + h);
    return true;
  }
  /** À mão: encostar o bico na porta, alinhado e devagar, prende a nave. Fora do corredor da porta, a estação tem uma zona de proteção. */
  #stationContact(t) {
    if (this.warp) return;
    const s = this.stationView(t); if (!s || length(s.at) > 400) return;
    const { f, gap, at, velocity } = s;
    if (gap[2] < 0.6 && gap[2] > -0.5 && s.lateral < 0.7 && s.aim < 0.2 && length(velocity) < 1.2) { this.#dockNow(t); return; }
    const corridor = gap[2] > -0.3 && s.lateral < 2.5 + 0.45 * Math.max(0, gap[2]), r = length(at);
    if (corridor ? gap[2] > 0.3 || s.lateral < 0.7 : r > STATION.keepOut) return;
    const out = corridor ? [0, 0, 1] : scale(at, 1 / r), push = corridor ? 0.3 - gap[2] : STATION.keepOut - r, inward = Math.min(0, dot(velocity, out)), world = (p) => add(add(scale(f.x, p[0]), scale(f.y, p[1])), scale(f.z, p[2]));
    this.offset = this.offset.plus(world(scale(out, Math.min(push, 0.5)))); this.velocity = sub(this.velocity, world(scale(out, inward)));
    if (inward < -3) { this.throttle = 0; this.bus?.emit('flight:station-guard', {}); }
  }

  #rotate(h, input) {
    let target = [input.pitch * TURN_RATE, -input.yaw * TURN_RATE, -input.roll * TURN_RATE * 1.3];
    const manual = Math.abs(input.pitch) + Math.abs(input.yaw) + Math.abs(input.roll) > 0.15;
    if (manual) this.alignDirection = null;
    if (this.alignDirection) {
      const up = quatRotate(this.orientation, [0, 1, 0]);
      const goal = quatLookAlong(this.alignDirection, up);
      this.orientation = quatRotateTowards(this.orientation, goal, this.turnRate * h).q;
      target = [0, 0, 0];
    }
    const k = 1 - Math.exp(-h / TURN_RESPONSE);
    this.angular = this.angular.map((w, i) => w + (target[i] - w) * k);
    const w = length(this.angular);
    if (w > 1e-9) this.orientation = quatNormalize(quatMul(this.orientation, quatFromAxisAngle(scale(this.angular, 1 / w), w * h)));
  }

  /**
   * Limite de velocidade por proximidade, para que toda aproximação seja contínua e controlável:
   * proporcional à altitude e compatível com a distância de frenagem do regime.
   */
  #proximityLimit(t, direction) {
    const { vmax, accel } = REGIMES[this.regime];
    let limit = vmax;
    const here = this.universal(t);
    for (const b of this.system.bodies) {
      const off = b.id === this.frameId ? this.offset.toMeters() : here.minus(this.system.state(b.id, t).position);
      const r = length(off), clear = r - b.radius;
      // Relevo só perto: longe, o raio médio basta e poupa a consulta ao terreno.
      const alt = Math.max(0, (clear < 2e5 + 0.1 * b.radius * (b.flattening ? 1 : 0) ? r - this.system.groundRadius(b.id, off, t) : clear) - b.floor);
      // Distância de frenagem relativística a aceleração própria constante: γ−1 = a·d/c² (60% de margem).
      const g = 0.6 * accel * (alt + 50) / (C * C);
      const near = Math.min(APPROACH_MIN + APPROACH_RATE * alt, C * Math.sqrt(g * (2 + g)) / (1 + g));
      if (near >= limit) continue;
      const receding = dot(direction, off) / r;            // +1 afastando, −1 aproximando
      limit = Math.min(limit, near * (1 + 3 * smoothstep(0.1, 0.8, receding)));
    }
    // Aproximação controlável das bocas de buraco de minhoca.
    for (const w of this.system.wormholes) {
      const off = here.minus(this.system.wormholePosition(w.id, t)), r = length(off);
      if (r > 1e10 || dot(direction, off) > 0) continue;
      limit = Math.min(limit, 5e4 + 0.5 * Math.max(0, r - w.radius));
    }
    return this.#spotLimit(t, direction, limit);
  }

  /** Chegada suave à estação e ao depósito, para quem voa na direção deles. */
  #spotLimit(t, direction, limit) {
    for (const p of this.system.spots) {
      if (p.anchor !== this.frameId) continue;
      const { offset, up } = this.system.spot(p, t), own = this.offset.toMeters(), hold = p.station ? add(offset, scale(this.system.stationFrame(t).z, p.port[2])) : addScaled(offset, up, p.hover);
      const to = sub(hold, own), d = length(to), along = dot(direction, to) / Math.max(1e-6, d);
      if (d > 3e6) continue;
      if (p.station && d < 400) limit = Math.min(limit, 0.8 + 0.25 * Math.max(0, d - 8));      // junto da estação, devagar em qualquer direção
      else if (along > 0.9) limit = Math.min(limit, 4 + 0.3 * d);
    }
    return limit;
  }

  #assisted(t, h, input, u0) {
    const { accel } = REGIMES[this.regime];
    const ref = this.referenceVelocity(t);
    const rel = sub(this.velocity, ref);
    const heading = length(rel) > 1 ? normalize(rel) : this.forward();
    const limitFwd = this.#proximityLimit(t, this.forward());
    this.speedLimit = Math.min(limitFwd, this.#proximityLimit(t, heading));
    this.limitCause = this.speedLimit < REGIMES[this.regime].vmax ? 'proximidade' : 'regime';
    // Velocidade em que o arrasto consome a fração combinada do empuxo.
    const density = this.#air(t);
    const airLimit = density > 0 ? Math.sqrt((2 * DRAG_SHARE * accel * BALLISTIC) / density) : Infinity;
    if (airLimit < this.speedLimit) { this.speedLimit = airLimit; this.limitCause = 'ar'; }
    // A alavanca escala o regime; o limite de proximidade corta por cima.
    const fwd = Math.min(this.throttle * REGIMES[this.regime].vmax, this.speedLimit);
    const side = Math.min(0.1 * REGIMES[this.regime].vmax, 0.5 * this.speedLimit);
    const local = [input.strafe * side, input.lift * side, -(this.climbing ? 0 : fwd)];
    let want = add(ref, quatRotate(this.orientation, local));
    if (this.climbing) want = add(want, scale(normalize(this.offset.toMeters()), 12));
    else want = add(want, this.#terrainAvoidance(t, sub(want, ref)));
    const speed = length(want), cap = REGIMES.at(-1).vmax;
    if (speed > cap) want = scale(want, cap / speed);

    const du = sub(celerity(want), u0);
    const k = (1 - Math.exp(-h / (input.brake ? SPEED_RESPONSE / 2 : SPEED_RESPONSE)));
    // Ao desacelerar, o ar ajuda os motores.
    const need = length(du) * k, max = (accel + this.dynamicPressure / BALLISTIC) * h;
    return addScaled(u0, du, need > max ? (max / need) * k : k);
  }

  /** Densidade do ar aqui; atualiza velocidade em relação ao ar e pressão dinâmica. */
  #air(t) {
    const altitude = this.altitude(t), { density } = this.system.air(this.frameId, altitude);
    this.airSpeed = density > 0 ? length(sub(this.velocity, this.system.surfaceVelocity(this.frameId, this.offset.toMeters(), t))) : 0;
    this.dynamicPressure = 0.5 * density * this.airSpeed ** 2;
    return density;
  }

  /** Modo assistido: ganha altura antes de um morro à frente, olhando 7 s adiante. */
  #terrainAvoidance(t, rel) {
    const b = this.system.body(this.frameId), off = this.offset.toMeters(), r = length(off);
    if (!this.system.terrain.has(b.id) || r - b.radius > 4e4 || length(rel) < 5) return [0, 0, 0];
    let climb = 0;
    for (const s of [0.5, 1, 2, 4, 7]) {
      const p = addScaled(off, rel, s), need = this.system.groundRadius(b.id, p, t) + b.floor * 1.5 - length(p);
      if (need > 0) climb = Math.max(climb, need / s);
    }
    return scale(off, Math.min(climb, 0.8 * this.speedLimit) / r);
  }

  /** Velocity-Verlet (simplético): órbitas não ganham nem perdem energia de forma sistemática. */
  #inertial(t, h, input, u0) {
    const { accel } = REGIMES[this.regime];
    const gm = this.system.body(this.frameId).gm;
    const thrustLocal = [input.strafe * accel * 0.2, input.lift * accel * 0.2, -this.throttle * accel];
    let thrust = quatRotate(this.orientation, thrustLocal);
    if (input.brake) thrust = scale(normalize(sub(this.velocity, this.referenceVelocity(t))), -Math.min(accel, length(this.velocity) / h));
    this.properAcceleration = length(thrust);
    const gravity = (off) => { const r = length(off); return scale(off, -gm / (r * r * r)); };
    const uHalf = addScaled(u0, add(gravity(this.offset.toMeters()), thrust), h / 2);
    this.offset = this.offset.plus(scale(velocityFromCelerity(uHalf), h));
    this.velocity = velocityFromCelerity(addScaled(uHalf, add(gravity(this.offset.toMeters()), thrust), h / 2));
    this.speedLimit = 0.9999 * C; this.limitCause = 'regime';
    // Arrasto implícito: estável para qualquer velocidade de entrada.
    const density = this.#air(t);
    if (density > 0) {
      const air = this.system.surfaceVelocity(this.frameId, this.offset.toMeters(), t);
      this.velocity = add(air, scale(sub(this.velocity, air), 1 / (1 + (density * this.airSpeed * h) / (2 * BALLISTIC))));
    }
  }

  /**
   * Piso de voo com varredura: testa o SEGMENTO percorrido contra cada astro, então nem a 0,9999c
   * (5.000 km por passo) a nave atravessa um planeta.
   */
  #collide(t, h, before) {
    const p0u = this.system.state(this.frameId, t).position.plusPosition(before);
    const p1u = this.universal(t + h);
    for (const b of this.system.bodies) {
      const own = b.id === this.frameId;
      const p0 = own ? before.toMeters() : p0u.minus(this.system.state(b.id, t).position);
      const p1 = own ? this.offset.toMeters() : p1u.minus(this.system.state(b.id, t + h).position);
      // Com relevo, a esfera interna só impede atravessar o astro; o solo real é tratado em #ground.
      const floor = this.system.hasGround(b.id) ? this.system.shapes[b.id].b + (b.minHeight ?? -500) : b.radius + (this.climbing ? 0 : b.floor);
      const d = sub(p1, p0), dd = dot(d, d);
      const s = dd > 0 ? clamp(-dot(p0, d) / dd, 0, 1) : 1;
      const closest = addScaled(p0, d, s);
      if (length(closest) >= floor) continue;
      // Ponto de entrada na esfera do piso; se já começou abaixo, projeta para fora.
      let hit = p1;
      if (length(p0) > floor && dd > 0) {
        const B = dot(p0, d), Q = dot(p0, p0) - floor * floor;
        hit = addScaled(p0, d, clamp((-B - Math.sqrt(Math.max(0, B * B - dd * Q))) / dd, 0, 1));
      }
      const up = normalize(hit);
      const rel = this.velocityRelativeTo(b.id, t + h);
      const inward = Math.min(0, dot(rel, up));
      this.#adoptFrame(b.id, t + h, UniversalPosition.fromMeters(scale(up, floor)), addScaled(rel, up, -inward));
      if (inward < -20) {
        this.throttle = 0;
        this.bus?.emit('flight:floor-contact', { bodyId: b.id, impactSpeed: -inward });
      }
      break;
    }
    this.#ground(t + h, h);
  }

  /** Mantém a nave acima do solo real, acompanhando a encosta sem tranco. */
  #ground(t, h) {
    const b = this.system.body(this.frameId);
    if (!this.system.hasGround(b.id)) return;
    const off = this.offset.toMeters(), r = length(off);
    if (r - this.system.shapes[b.id].a > 4e4 + b.floor) return;
    const ground = this.system.groundRadius(b.id, off, t), limit = ground + (this.climbing ? 0 : b.floor);
    if (r >= limit) return;
    const up = scale(off, 1 / r);
    const soft = r > ground + 4 ? r + (limit - r) * (1 - Math.exp(-h / 0.25)) : Math.max(ground + 4, Math.min(limit, r + 40 * h));
    this.offset = UniversalPosition.fromMeters(scale(up, soft));
    const inward = Math.min(0, dot(this.velocity, up));
    this.velocity = addScaled(this.velocity, up, -inward);
    if (inward < -20) {
      this.throttle = 0;
      this.bus?.emit('flight:floor-contact', { bodyId: b.id, impactSpeed: -inward });
    }
  }

  #adoptFrame(id, t, offset, velocity) {
    const from = this.frameId;
    this.frameId = id;
    this.offset = offset;
    this.velocity = velocity;
    if (from !== id) this.bus?.emit('flight:frame-changed', { from, to: id });
  }

  #updateFrame(t) {
    const here = this.universal(t);
    const id = this.system.dominantBody(here, t, this.frameId);
    if (id === this.frameId) return;
    this.#adoptFrame(id, t, here.minusPosition(this.system.state(id, t).position), this.velocityRelativeTo(id, t));
  }
}
