/**
 * Junta catálogo + efemérides e registra os referenciais dos cinco níveis.
 * É a única porta de acesso à posição de um astro.
 */
import { BODIES, BODY_BY_ID } from '../data/bodies.js';
import { WORMHOLES, WORMHOLE_BY_ID } from '../data/wormholes.js';
import { AU, DEG } from '../core/constants.js';
import {
  ICRF_TO_ECLIPTIC, ICRF_TO_GALACTIC, ICRF_TO_SUPERGALACTIC, GALACTIC_CENTER_FROM_SUN,
} from '../core/astroFrames.js';
import { ReferenceFrames, ScaleLevel } from '../core/ReferenceFrames.js';
import { UniversalPosition } from '../core/UniversalPosition.js';
import { clamp, cross, dot, length, mulMV, mulMtV, normalize, scale, sub } from '../core/vec3.js';
import { Ephemeris } from './Ephemeris.js';
import { airDensity, soundSpeed } from './airDensity.js';
import { makeShape } from './shape.js';

export class CelestialSystem {
  constructor(epochMs) {
    this.ephemeris = new Ephemeris(epochMs);
    this.bodies = BODIES;
    this.wormholes = WORMHOLES;           // ficção; ver data/wormholes.js
    this.shapes = Object.fromEntries(BODIES.map((b) => [b.id, makeShape(b)]));
    this.terrain = new Map();             // id → TerrainField, quando há relevo
    this.frames = new ReferenceFrames();
    this.soi = Object.fromEntries(BODIES.map((b) => [b.id, this.#influenceRadius(b)]));
    this.#registerFrames();
  }

  body(id) {
    const b = BODY_BY_ID[id];
    if (!b) throw new Error(`Astro desconhecido: ${id}`);
    return b;
  }

  /** Qualquer destino: astro ou buraco de minhoca. */
  place(id) { return WORMHOLE_BY_ID[id] ?? this.body(id); }
  wormholePosition(id, t) { const w = WORMHOLE_BY_ID[id]; return this.state(w.anchor, t).position.plus(w.offset); }

  /** @returns {import('../core/contracts.js').BodyState} */
  state(id, t) {
    const s = this.ephemeris.state(id, t);
    return { position: UniversalPosition.fromMeters(s.position), velocity: s.velocity };
  }

  /** Raio da esfera de influência de Laplace: a·(m/M)^(2/5), com a = distância na época inicial. */
  #influenceRadius(b) {
    if (!b.parent) return Infinity;
    const a = length(sub(this.ephemeris.state(b.id, 0).position, this.ephemeris.state(b.parent, 0).position));
    // Em luas minúsculas a esfera de influência fica dentro do próprio corpo: vale então a vizinhança, só para referência.
    return Math.max(3 * b.radius, a * (b.gm / BODY_BY_ID[b.parent].gm) ** 0.4);
  }

  /**
   * Astro cuja gravidade domina em `position` (o mais interno da hierarquia).
   * Histerese de 2% em torno do atual evita alternância na fronteira.
   */
  dominantBody(position, t, currentId = 'sun') {
    let best = 'sun', bestSoi = Infinity;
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
   * Magnitude aparente de um astro iluminado pelo Sol, vista de `observer`: esfera de Lambert com
   * o albedo geométrico do catálogo. Aproximação (anéis de Saturno e retroespalhamento ficam fora).
   */
  apparentMagnitude(id, observer, t) {
    const b = this.body(id);
    const p = this.state(id, t).position, sun = this.state('sun', t).position;
    const toObs = observer.minus(p), toSun = sun.minus(p);
    const d = length(toObs), r = length(toSun);
    const SUN_V = -26.74;
    if (id === 'sun') return SUN_V + 5 * Math.log10(d / AU);
    const a = Math.acos(Math.max(-1, Math.min(1, dot(toObs, toSun) / (d * r))));
    const phase = Math.max(1e-6, (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI);
    return SUN_V - 2.5 * Math.log10(b.albedo * phase * (b.radius / d) ** 2 * (AU / r) ** 2);
  }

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
    for (const b of this.bodies) {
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
