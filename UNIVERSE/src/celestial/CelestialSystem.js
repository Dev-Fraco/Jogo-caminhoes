/**
 * Junta catálogo + efemérides e registra os referenciais dos cinco níveis.
 * É a única porta de acesso à posição de um astro.
 */
import { BODIES, BODY_BY_ID } from '../data/bodies.js';
import { SOLAR_GATE, WORMHOLES, starGate } from '../data/wormholes.js';
import { STAR_BODIES, STAR_BODY_BY_ID, STAR_SYSTEMS, SYSTEM_BY_ID } from '../data/starSystems.js';
import { PLACES, STATION } from '../data/places.js';
import { crossingSeconds } from '../travel/crossing.js';
import { AU, DEG, PC } from '../core/constants.js';
import {
  ICRF_TO_ECLIPTIC, ICRF_TO_GALACTIC, ICRF_TO_SUPERGALACTIC, GALACTIC_CENTER_FROM_SUN,
} from '../core/astroFrames.js';
import { ReferenceFrames, ScaleLevel } from '../core/ReferenceFrames.js';
import { UniversalPosition } from '../core/UniversalPosition.js';
import { clamp, cross, dot, length, mulMV, mulMtV, normalize, scale, sub } from '../core/vec3.js';
import { Ephemeris } from './Ephemeris.js';
import { airDensity, soundSpeed } from './airDensity.js';
import { makeShape } from './shape.js';

const ALL = Object.freeze([...BODIES, ...STAR_BODIES]), SUN_ABSOLUTE_V = 4.83;

export class CelestialSystem {
  constructor(epochMs) {
    this.ephemeris = new Ephemeris(epochMs);
    this.recent = new Map();
    this.shapes = Object.fromEntries(ALL.map((b) => [b.id, makeShape(b)]));
    this.terrain = new Map();             // id → TerrainField, quando há relevo
    this.frames = new ReferenceFrames();
    this.soi = Object.fromEntries(ALL.map((b) => [b.id, this.#influenceRadius(b)]));
    // Bocas estelares: uma em cada sistema. A gêmea é a do destino escolhido, por isso é lida na hora.
    const origin = new UniversalPosition(), self = this;
    this.origins = { sol: origin, ...Object.fromEntries(STAR_SYSTEMS.map((s) => [s.id, UniversalPosition.fromMeters(scale(s.direction, s.distance))])) };
    this.destinations = { sol: 'alfacen', ...Object.fromEntries(STAR_SYSTEMS.map((s) => [s.id, 'sol'])) };
    this.gates = Object.fromEntries([['sol', SOLAR_GATE], ...STAR_SYSTEMS.map((s) => [s.id, starGate(s)])].map(([id, g]) => [id, Object.freeze({ ...g,
      get twin() { return self.gates[self.destinations[id]].id; }, get name() { return `Boca estelar para ${self.destinations[id] === 'sol' ? 'o Sistema Solar' : self.systemName(self.destinations[id])}`; } })]));
    this.places = Object.fromEntries(PLACES.map((p) => [p.id, p]));
    this.holes = Object.fromEntries([...WORMHOLES, ...Object.values(this.gates)].map((w) => [w.id, w]));
    this.enter('sol');
    this.#registerFrames();
  }

  /**
   * Sistema estelar em que a nave está. `bodies` e `wormholes` são só os dele: os outros ficam a anos-luz.
   * @returns {boolean} mudou de sistema?
   */
  enter(id) {
    if (this.active === id) return false;
    this.active = id;
    this.bodies = id === 'sol' ? BODIES : SYSTEM_BY_ID[id].bodies;
    this.star = this.bodies[0];                                     // a principal
    this.wormholes = id === 'sol' ? [...WORMHOLES, this.gates.sol] : [this.gates[id]];     // ficção; ver data/wormholes.js
    this.spots = id === 'sol' ? PLACES : [];                         // estação e depósito: ver data/places.js
    return true;
  }
  systemOf(bodyId) { return STAR_BODY_BY_ID[bodyId]?.system ?? 'sol'; }
  systemName(id) { return id === 'sol' ? 'Sistema Solar' : SYSTEM_BY_ID[id].name; }
  /** Distância entre dois sistemas (m) e duração da travessia da boca estelar entre eles (s). */
  systemDistance(a, b) { return this.origins[a].distanceTo(this.origins[b]); }
  crossingTime(w) { return crossingSeconds(this.systemDistance(this.systemOf(w.anchor), this.systemOf(this.holes[w.twin].anchor))); }
  /** Escolhe aonde leva a boca estelar do sistema `from`. */
  setDestination(id, from = this.active) {
    if (!(id in this.origins)) throw new Error(`Sistema desconhecido: ${id}`);
    if (id === from) return false;
    this.destinations[from] = id; return true;
  }

  body(id) {
    const b = BODY_BY_ID[id] ?? STAR_BODY_BY_ID[id];
    if (!b) throw new Error(`Astro desconhecido: ${id}`);
    return b;
  }

  /** Qualquer destino: astro, buraco de minhoca, estação ou depósito. */
  place(id) { return this.holes[id] ?? this.places[id] ?? this.body(id); }
  positionOf(id, t) {
    if (this.holes[id]) return this.wormholePosition(id, t);
    const p = this.places[id];
    return p ? this.state(p.anchor, t).position.plus(this.spot(p, t).offset) : this.state(id, t).position;
  }
  /** Lugar em relação ao centro do seu astro (ICRF): deslocamento (m), velocidade (m/s) e zênite. */
  spot(p, t) {
    if (p.station) { const f = this.stationFrame(t); return { offset: f.offset, velocity: f.velocity, up: f.y }; }
    const shape = this.shapes[p.anchor], field = this.terrain.get(p.anchor), d = normalize(shape.surfaceVector(p.lat, p.lon));
    const h = field ? (field.tiles.size ? field.height(d, 4) : p.elevation) : 0, offset = this.fixedToInertial(p.anchor, shape.surfaceVector(p.lat, p.lon, h), t);
    return { offset, velocity: this.surfaceVelocity(p.anchor, offset, t), up: this.localTriad(p.anchor, offset, t).up };
  }
  /** Estação em órbita circular, sempre com a mesma face para a Terra. Eixos do modelo no ICRF. */
  stationFrame(t) {
    if (this.stationAt === t) return this.stationNow;
    const { altitude, inclination: i, node, phase } = STATION, { gm, equatorialRadius, radius } = this.body('earth'), r = (equatorialRadius ?? radius) + altitude, n = Math.sqrt(gm / r ** 3), a = phase + n * t;
    const p = [Math.cos(node), Math.sin(node), 0], q = [-Math.sin(node) * Math.cos(i), Math.cos(node) * Math.cos(i), Math.sin(i)], mix = (x, y) => p.map((c, k) => c * x + q[k] * y);
    const y = mix(Math.cos(a), Math.sin(a)), z = mix(-Math.sin(a), Math.cos(a));
    this.stationAt = t;
    return (this.stationNow = { offset: scale(y, r), velocity: scale(z, r * n), x: cross(y, z), y, z, rate: n });
  }
  wormholePosition(id, t) { const w = this.holes[id]; return this.state(w.anchor, t).position.plus(w.offset); }

  /**
   * Um passo de voo pergunta o mesmo estado várias vezes, no início e no fim do passo: guarda os dois últimos instantes de cada astro.
   * @returns {import('../core/contracts.js').BodyState} não modificar
   */
  state(id, t) {
    let m = this.recent.get(id);
    if (!m) this.recent.set(id, m = { t0: NaN, s0: null, t1: NaN, s1: null });
    if (m.t0 === t) return m.s0;
    if (m.t1 === t) return m.s1;
    const s = this.ephemeris.state(id, t), far = STAR_BODY_BY_ID[id];
    m.t1 = m.t0; m.s1 = m.s0; m.t0 = t;
    return (m.s0 = { position: far ? this.origins[far.system].plus(s.position) : UniversalPosition.fromMeters(s.position), velocity: s.velocity });
  }

  /** Raio da esfera de influência de Laplace: a·(m/M)^(2/5), com a = distância na época inicial. */
  #influenceRadius(b) {
    if (!b.parent) return Infinity;
    const a = length(sub(this.ephemeris.state(b.id, 0).position, this.ephemeris.state(b.parent, 0).position));
    // Em luas minúsculas a esfera de influência fica dentro do próprio corpo: vale então a vizinhança, só para referência.
    return Math.max(3 * b.radius, a * (b.gm / this.body(b.parent).gm) ** 0.4);
  }

  /**
   * Astro cuja gravidade domina em `position` (o mais interno da hierarquia).
   * Histerese de 2% em torno do atual evita alternância na fronteira.
   */
  dominantBody(position, t, currentId = this.star.id) {
    let best = this.star.id, bestSoi = Infinity;
    for (const b of this.bodies) {
      if (!b.parent) continue;
      const limit = this.soi[b.id] * (b.id === currentId ? 1.02 : 1);
      if (limit < bestSoi && position.distanceTo(this.state(b.id, t).position) < limit) { best = b.id; bestSoi = limit; }
    }
    return best;
  }

  /** O solo é tratado ponto a ponto (elipsoide ou relevo), e não como esfera de raio médio? */
  hasGround(id) { return this.terrain.has(id) || this.shapes[id].f !== 0; }
  setTerrain(id, field) { this.terrain.set(id, field); }

  /** Raio do nível de referência (elipsoide: o "nível do mar") sob o deslocamento ICRF. */
  surfaceRadius(id, offset, t) {
    const s = this.shapes[id];
    return s.f === 0 ? s.a : s.radiusAt(dot(offset, this.ephemeris.rotation(id, t).pole) / length(offset));
  }
  /** Raio do solo, com relevo, sob o deslocamento ICRF. Sem dados de relevo, é o elipsoide. */
  groundRadius(id, offset, t) {
    const field = this.terrain.get(id);
    if (!field) return this.surfaceRadius(id, offset, t);
    const d = normalize(mulMV(this.ephemeris.rotation(id, t).axes, offset));
    return field.shape.radiusAt(d[2]) + field.height(d);
  }
  /** Densidade do ar (kg/m³) e velocidade do som (m/s) na altitude dada. */
  air(id, altitude) {
    const { air } = this.body(id);
    if (!air) return { density: 0, sound: NaN };
    if (id === 'earth') return { density: airDensity(altitude), sound: soundSpeed(altitude) };
    return { density: altitude < 20 * air.scale ? air.density * Math.exp(-altitude / air.scale) : 0, sound: air.sound };     // isotérmica
  }

  /** Latitude geodésica e longitude de um deslocamento ICRF a partir do centro do astro. */
  latLon(id, offset, t) {
    const [x, y, z] = this.shapes[id].normal(normalize(mulMV(this.ephemeris.rotation(id, t).axes, offset)));
    return { lat: Math.asin(clamp(z, -1, 1)) / DEG, lon: Math.atan2(y, x) / DEG };
  }
  /** Velocidade da superfície em rotação no ponto `offset` (m/s, ICRF). */
  surfaceVelocity(id, offset, t) {
    const r = this.ephemeris.rotation(id, t);
    return cross(scale(r.pole, r.rate), offset);
  }
  /** Leste, norte e zênite (vertical do elipsoide) locais no ICRF. */
  localTriad(id, offset, t) {
    const s = this.shapes[id];
    let up = normalize(offset);
    if (s.f !== 0) { const { axes } = this.ephemeris.rotation(id, t); up = mulMtV(axes, s.normal(mulMV(axes, up))); }
    const east = normalize(cross(this.ephemeris.rotation(id, t).pole, up));
    return { up, east, north: cross(up, east) };
  }

  /**
   * Magnitude aparente de uma estrela ou de um astro iluminado por ela, vista de `observer`: esfera de Lambert com
   * o albedo geométrico do catálogo. Aproximação (anéis de Saturno e retroespalhamento ficam fora).
   */
  apparentMagnitude(id, observer, t) {
    const b = this.body(id);
    const p = this.state(id, t).position, star = this.starFor(b), d = length(observer.minus(p));
    const SUN_V = (star.absoluteV ?? SUN_ABSOLUTE_V) - 31.572;       // da estrela, a 1 UA
    if (b.shines) return SUN_V + 5 * Math.log10(d / AU);
    const toObs = observer.minus(p), toSun = this.state(star.id, t).position.minus(p), r = length(toSun);
    const a = Math.acos(Math.max(-1, Math.min(1, dot(toObs, toSun) / (d * r))));
    const phase = Math.max(1e-6, (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI);
    return SUN_V - 2.5 * Math.log10(b.albedo * phase * (b.radius / d) ** 2 * (AU / r) ** 2);
  }

  /** Estrela que ilumina o astro: a principal do sistema dele. */
  starFor(b) { return b.system ? SYSTEM_BY_ID[b.system].bodies[0] : BODIES[0]; }
  /** Estrela que mais ilumina o ponto `position`: a de maior fluxo entre as do sistema ativo. */
  lightAt(position, t) {
    let best = null;
    for (const b of this.bodies) {
      if (!b.shines) continue;
      const offset = position.minus(this.state(b.id, t).position), distance = length(offset), flux = (b.luminosity ?? 1) / distance ** 2;
      if (!best || flux > best.flux) best = { star: b, offset, distance, flux };
    }
    return best;
  }
  /** Magnitude do Sol visto de outro sistema. */
  sunMagnitude(distance) { return SUN_ABSOLUTE_V + 5 * Math.log10(distance / (10 * PC)); }

  #registerFrames() {
    const f = this.frames, origin = new UniversalPosition();
    const sunPos = (t) => this.state('sun', t).position;
    const centre = (t) => sunPos(t).plus(GALACTIC_CENTER_FROM_SUN);
    f.register({ id: 'supergalactic', parentId: null, level: ScaleLevel.INTERGALACTIC, name: 'Intergaláctico (eixos supergalácticos, origem no centro galáctico)',
      origin: centre, axes: () => ICRF_TO_SUPERGALACTIC });
    f.register({ id: 'galactic', parentId: 'supergalactic', level: ScaleLevel.GALACTIC, name: 'Galactocêntrico (eixos IAU 1958)',
      origin: centre, axes: () => ICRF_TO_GALACTIC });
    f.register({ id: 'interstellar', parentId: 'galactic', level: ScaleLevel.INTERSTELLAR, name: 'Heliocêntrico ICRS',
      origin: sunPos, velocity: (t) => this.state('sun', t).velocity });
    f.register({ id: 'ssb', parentId: 'interstellar', level: ScaleLevel.STELLAR_SYSTEM, name: 'Baricêntrico ICRF', origin: () => origin });
    f.register({ id: 'ecliptic', parentId: 'ssb', level: ScaleLevel.STELLAR_SYSTEM, name: 'Eclíptica J2000 baricêntrica',
      origin: () => origin, axes: () => ICRF_TO_ECLIPTIC });
    for (const b of ALL) {
      const base = { level: ScaleLevel.PLANETARY, origin: (t) => this.state(b.id, t).position, velocity: (t) => this.state(b.id, t).velocity };
      f.register({ ...base, id: b.id, parentId: b.parent ?? 'ssb', name: `${b.name} — centrado, sem rotação` });
      f.register({ ...base, id: `${b.id}-fixed`, parentId: b.id, name: `${b.name} — fixo à superfície`,
        axes: (t) => this.ephemeris.rotation(b.id, t).axes });
    }
  }

  /** Ponto da superfície → deslocamento ICRF a partir do centro do astro. */
  fixedToInertial(id, fixed, t) { return mulMtV(this.ephemeris.rotation(id, t).axes, fixed); }
  inertialToFixed(id, offset, t) { return mulMV(this.ephemeris.rotation(id, t).axes, offset); }
}
