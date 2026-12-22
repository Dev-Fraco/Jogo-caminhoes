/**
 * App — composição dos módulos e laço principal. Só aqui os módulos se encontram.
 * Ordem do quadro: entrada → relógio → voo → navegação → streaming → vistas → HUD.
 */
import * as THREE from 'three';
import { AU } from './core/constants.js';
import { ICRF_TO_ECLIPTIC, GALACTIC_CENTER_FROM_SUN } from './core/astroFrames.js';
import { EventBus } from './core/EventBus.js';
import { scaleLevelFor } from './core/ReferenceFrames.js';
import { SimulationClock } from './core/SimulationClock.js';
import { StreamingManager } from './core/StreamingManager.js';
import { add, clamp, dot, length, mulMV, normalize, quatConj, quatFromAxisAngle, quatMul, quatRotate, scale, sub } from './core/vec3.js';
import { CelestialSystem } from './celestial/CelestialSystem.js';
import { WorldStreamer } from './celestial/WorldStreamer.js';
import { DEFAULT_SITE } from './data/launchSites.js';
import { FlightModel } from './travel/FlightModel.js';
import { Navigation } from './travel/Navigation.js';
import { orbitFromState } from './travel/orbits.js';
import { REGIMES } from './travel/regimes.js';
import { RenderPipeline } from './graphics/RenderPipeline.js';
import { PlanetView, hasDetailedView } from './graphics/PlanetView.js';
import { SkyView } from './graphics/SkyView.js';
import { SunView } from './graphics/SunView.js';
import { DynamicResolution, PROFILES, pickProfile } from './graphics/quality.js';
import { CockpitDisplay } from './spacecraft/CockpitDisplay.js';
import { LaunchPad } from './spacecraft/LaunchPad.js';
import { GEAR_HEIGHT, PILOT_EYE, ShipModel } from './spacecraft/ShipModel.js';
import { Hud } from './ui/Hud.js';
import { InputManager } from './ui/InputManager.js';
import { TouchControls } from './ui/TouchControls.js';
import { formatDistance } from './ui/format.js';

const SUN_IRRADIANCE = 20;      // unidade de cena a 1 UA; a exposição é ajustada em torno dela
const BODY_TINT = { mercury: [1, .93, .85], venus: [1, .97, .88], earth: [.72, .84, 1], moon: [1, .97, .92], mars: [1, .66, .42],
  jupiter: [1, .93, .82], saturn: [1, .92, .74], uranus: [.75, .95, 1], neptune: [.62, .78, 1], sun: [1, .96, .9] };

export class App {
  constructor(canvas, caps, options = {}) {
    this.caps = caps;
    this.bus = new EventBus();
    this.clock = new SimulationClock(options.epochMs);
    this.system = new CelestialSystem(options.epochMs);
    this.flight = new FlightModel(this.system, this.bus);
    this.navigation = new Navigation(this.system, this.bus);
    this.worldStreamer = new WorldStreamer(this.system);
    this.streaming = new StreamingManager({
      maxConcurrent: caps.mobile ? 2 : 4,
      onReady: (e) => this.bus.emit('stream:ready', e), onError: (e) => this.bus.emit('stream:error', e),
    });
    this.site = options.site ?? DEFAULT_SITE;
    this.flight.placeOnPad(this.site, GEAR_HEIGHT, 0);
    this.navigation.setTarget('moon');

    this.pipeline = new RenderPipeline(canvas);
    this.ship = new ShipModel();
    this.ship.setEnvironment(this.pipeline.renderer);
    this.display = new CockpitDisplay(this.ship);
    this.pad = new LaunchPad(this.site, this.system.body(this.site.bodyId).radius);
    this.sunView = new SunView();
    this.planetScene = new THREE.Scene();
    this.planets = new Map();
    this.shipCamera = new THREE.PerspectiveCamera();
    this.input = new InputManager(canvas, this.bus);
    this.touch = new TouchControls(this.input, this.bus, canvas);
    this.touch.enable(caps.touch);
    this.hud = new Hud(this.bus, this.system);
    this.view = 'cockpit';
    this.level = 1;
    this.aligning = false;
    this.playing = false;
    this.showPerf = options.perf;
    this.orbit = { yaw: 0.6, pitch: 0.16 };
    const profile = PROFILES[options.quality] ? options.quality : pickProfile({ ...caps });
    this.sky = new SkyView(PROFILES[profile], this.system.bodies.length);
    this.setQuality(profile, options.quality ? '' : 'automático');
    this.#commands();
    addEventListener('resize', () => this.pipeline.resize());
  }

  setQuality(id, reason = '') {
    if (this.profile?.id === id) return;
    this.profile = PROFILES[id];
    for (const p of this.planets.values()) { this.planetScene.remove(p.group); p.dispose(); }
    this.planets.clear();
    this.streaming.memoryBudget = this.profile.memoryBudget;
    this.pipeline.scale = 1;
    this.pipeline.configure(this.profile);
    this.resolution = new DynamicResolution({ min: this.profile.minScale });
    this.sky.setProfile(this.profile);
    this.bus.emit('quality:changed', { profile: this.profile.name, reason });
  }

  #commands() {
    const on = (e, f) => this.bus.on(e, f), { flight, navigation } = this;
    on('command:throttle-zero', () => { flight.throttle = 0; });
    on('command:assist-toggle', () => flight.setAssist(!flight.assist, this.clock.t));
    on('command:regime', ({ index, delta }) => flight.setRegime(index ?? flight.regime + delta));
    on('command:target-next', () => navigation.cycle());
    on('command:target-set', ({ id }) => navigation.setTarget(id));
    on('command:align-target', () => {
      if (flight.landed) { this.hud.notice('Decole antes de alinhar'); return; }
      this.aligning = !this.aligning; flight.alignDirection = null;
      this.hud.notice(this.aligning ? 'Alinhando ao destino' : 'Alinhamento desligado');
    });
    on('command:view-toggle', () => { this.view = this.view === 'cockpit' ? 'externa' : 'cockpit'; this.ship.setView(this.view); });
    on('command:quality', ({ profile }) => this.setQuality(profile));
  }

  /** Carrega o mínimo para o primeiro quadro; o resto chega por streaming. */
  async prepare(onStatus) {
    onStatus('Lendo o catálogo de estrelas…');
    await this.sky.load();
    onStatus('Montando a Terra…');
    const limit = performance.now() + 45_000;
    while (performance.now() < limit) {
      this.frame(1 / 60);
      const earth = this.planets.get('earth');
      if (earth?.basicTexturesReady() && this.streaming.stats().queued < 4) break;
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  start() {
    this.playing = true; this.input.enabled = true;
    this.hud.show(true);
  }

  run() {
    let last = performance.now();
    const loop = (now) => {
      requestAnimationFrame(loop);
      const ms = now - last; last = now;
      // Aba oculta: o mundo espera. Não há salto de tempo ao voltar.
      this.frame(Math.min(0.1, ms / 1000));
      if (this.playing && this.resolution.sample(ms)) this.pipeline.setScale(this.resolution.scale);
      this.fps = (this.fps ?? 60) * 0.95 + (1000 / Math.max(1, ms)) * 0.05;
    };
    requestAnimationFrame(loop);
  }

  frame(dt) {
    const { clock, flight, navigation } = this;
    const input = this.lastInput = this.input.sample(dt, flight.throttle);
    if (this.playing) {
      if (this.aligning) {
        const s = navigation.solution(flight, clock.t);
        if (Math.abs(input.pitch) + Math.abs(input.yaw) + Math.abs(input.roll) > 0.15 || !s) { this.aligning = false; flight.alignDirection = null; }
        else flight.alignDirection = s.direction;
      }
      const t0 = clock.t;
      flight.step(t0, dt, input);
      clock.advance(dt, flight.gamma());
      if (!Number.isFinite(clock.t)) throw new Error('relógio inválido');
    }
    this.#render(dt, input);
  }

  #cameraPose() {
    const { flight } = this, look = this.input.look;
    if (this.view === 'cockpit') {
      const q = quatMul(quatFromAxisAngle([0, 1, 0], look[0]), quatFromAxisAngle([1, 0, 0], look[1]));
      return { local: PILOT_EYE, localQ: q };
    }
    // Vista externa: orbita a nave; o olhar livre move a câmera.
    const yaw = this.orbit.yaw + look[0], pitch = clamp(this.orbit.pitch - look[1], flight.landed ? 0.0 : -1.4, 1.4);
    const q = quatMul(quatFromAxisAngle([0, 1, 0], yaw), quatFromAxisAngle([1, 0, 0], -pitch));
    return { local: add([0, 0.8, 0], quatRotate(q, [0, 0, 34])), localQ: q };
  }

  #render(dt, input) {
    const { clock, flight, system, pipeline, streaming } = this, t = clock.t;
    const { camera } = pipeline;
    const pose = this.#cameraPose(), Q = flight.orientation;
    const eye = quatRotate(Q, pose.local);
    camera.position.set(0, 0, 0);
    camera.quaternion.set(...quatMul(Q, pose.localQ));
    camera.updateMatrixWorld(true);

    // Deslocamentos câmera–astro: calculados em ponto fixo, uma vez, e só então viram float.
    const offsets = new Map(system.bodies.map((b) => [b.id, add(flight.offsetFrom(b.id, t), eye)]));
    const sunOff = offsets.get('sun'), sunDist = length(sunOff), sunDir = scale(sunOff, -1 / sunDist);
    const sunE = SUN_IRRADIANCE * clamp((AU / sunDist) ** 2, 0.02, 3);

    // Streaming: níveis previstos à frente da nave.
    const wanted = this.worldStreamer.update(flight, t, pipeline.pixelsPerRadian);
    const layers = [], points = [];
    for (const w of wanted) {
      const b = system.body(w.id), off = offsets.get(w.id), d = length(off);
      const detailed = hasDetailedView(w.id);
      let view = this.planets.get(w.id);
      if (detailed && w.tier > 0 && !view) {
        view = new PlanetView(b, { renderer: pipeline.renderer, streaming, profile: this.profile });
        this.planets.set(w.id, view); view.group.visible = false; this.planetScene.add(view.group);
      } else if (view && w.tier === 0) { this.planetScene.remove(view.group); view.dispose(); this.planets.delete(w.id); view = null; }
      let drawn = false;
      if (view) {
        view.requestTextures(w.tier, w.priority);
        view.update({ camOffset: off, axes: system.ephemeris.rotation(w.id, t).axes, sunDirection: this.#sunDirectionAt(w.id, t), sunE });
        drawn = view.meshes.size > 0 && view.basicTexturesReady();
        if (drawn) layers.push({ d, view });
      }
      if (w.id !== 'sun' && !drawn) points.push({ direction: scale(off, -1 / d), magnitude: system.apparentMagnitude(w.id, flight.universal(t), t), color: BODY_TINT[w.id] });
    }
    streaming.update(performance.now() / 1000, this.playing ? (this.caps.mobile ? 3 : 5) : 24);
    for (const p of this.planets.values()) p.bindTextures();
    this.sky.updateBodies(points, Math.max(1, pipeline.renderHeight / 900));

    const light = this.#lighting(t, eye, sunDir, sunE);
    this.#exposure(dt, light);

    this.sky.uniforms.uVisible.value = 1 - 0.985 * light.veil;
    pipeline.begin();
    pipeline.layer(this.sky.scene, 1, 2000);
    layers.push({ d: sunDist, sun: true });
    layers.sort((a, b) => b.d - a.d);
    for (const l of layers) {
      if (l.sun) {
        this.sunView.update(sunDir, sunDist, system.body('sun').radius, light.transmittance, camera);
        pipeline.layer(this.sunView.scene, 1, 5000);
      } else {
        for (const p of this.planets.values()) p.group.visible = p === l.view;
        pipeline.layer(this.planetScene, ...l.view.depthRange());
      }
    }
    if (this.pad.update({ system, camOffset: offsets.get(this.site.bodyId), t, sunDirection: sunDir, sunColor: light.sun, skyLight: light.sky })) {
      pipeline.layer(this.pad.scene, 0.5, 70_000);
    }
    this.#renderShip(pose, light, sunDir, input);
    pipeline.end();
    this.#updateHud(t, input);
  }

  #sunDirectionAt(id, t) { return normalize(this.system.state('sun', t).position.minus(this.system.state(id, t).position)); }

  /** Luz solar que chega à nave: atmosfera e sombra do astro de referência. */
  #lighting(t, eye, sunDir, sunE) {
    const { flight, system } = this, b = system.body(flight.frameId), view = this.planets.get(b.id);
    const off = add(flight.offset.toMeters(), eye), r = length(off), up = scale(off, 1 / r), h = r - b.radius;
    const mu = dot(up, sunDir);
    let tr = [1, 1, 1];
    if (b.kind !== 'estrela') {
      if (view?.transmittance) tr = view.transmittance.sample(Math.max(0, h) / 1e3, mu);
      else if (mu < 0 && r * r * (1 - mu * mu) < b.radius ** 2) tr = [0, 0, 0];
    }
    // Fração do céu ocupada pelo astro × albedo: luz refletida pela superfície iluminada.
    const day = clamp(mu * 1.5 + 0.2, 0, 1), cover = b.kind === 'estrela' ? 0 : (b.radius / r) ** 2;
    const air = b.atmosphere ? Math.exp(-Math.max(0, h) / 12_000) : 0;
    return { up, h, mu, transmittance: tr, sun: tr.map((c) => (c * sunE) / SUN_IRRADIANCE), veil: day * air, sky: day * (air * 1.5 + cover * b.albedo * 1.2) };
  }

  /** Adaptação do olho: lenta, entre superfície clara e espaço. */
  #exposure(dt, light) {
    const bright = clamp(light.sky / 1.6 + 0.25 * light.sun[1], 0, 1);
    const target = 0.85 - 0.45 * bright;
    this.pipeline.exposure += (target - this.pipeline.exposure) * (this.playing ? 1 - Math.exp(-dt * 1.2) : 1);
  }

  #renderShip(pose, light, sunDir, input) {
    const { flight, ship, pipeline } = this, inv = quatConj(flight.orientation);
    const cam = this.shipCamera, c = pipeline.camera;
    cam.fov = c.fov; cam.aspect = c.aspect;
    cam.position.set(...pose.local); cam.quaternion.set(...pose.localQ);
    const thrusting = flight.landed ? 0 : flight.assist ? clamp(0.18 + flight.throttle + Math.abs(input.lift) * 0.3, 0, 1) : flight.throttle > 0 ? 1 : 0;
    ship.update({ sunDirection: quatRotate(inv, sunDir), sunColor: light.sun, upDirection: quatRotate(inv, light.up), skyLight: light.sky,
      throttle: flight.throttle, input, landed: !!flight.landed || flight.climbing, thrusting, time: this.clock.t });
    pipeline.layer(ship.scene, this.view === 'cockpit' ? 0.05 : 1, 200, cam);
  }

  /** Projeta uma direção ICRF na tela (fração 0–1). */
  #project(dir) {
    const v = new THREE.Vector3(...dir).applyQuaternion(this.pipeline.camera.quaternion.clone().invert());
    const f = 1 / Math.tan((this.pipeline.camera.fov * Math.PI) / 360), a = this.pipeline.camera.aspect;
    const x = (v.x * f) / a / Math.max(1e-6, -v.z), y = (v.y * f) / Math.max(1e-6, -v.z);
    return { x: 0.5 + x / 2, y: 0.5 - y / 2, visible: v.z < 0 && Math.abs(x) < 0.95 && Math.abs(y) < 0.9, angle: Math.atan2(v.y, v.x) };
  }

  #updateHud(t, input) {
    const { flight, system, clock, streaming, pipeline } = this, b = system.body(flight.frameId);
    const target = this.navigation.solution(flight, t);
    const rel = sub(flight.velocity, flight.referenceVelocity(t)), speed = length(rel);
    this.hud.markers({
      target: target ? this.#project(target.direction) : null,
      prograde: speed > 2 ? this.#project(scale(rel, 1 / speed)) : null, stick: this.input.stick,
    });
    const off = flight.offset.toMeters(), altitude = length(off) - b.radius, up = normalize(off), fwd = flight.forward();
    const right = quatRotate(flight.orientation, [1, 0, 0]), shipUp = quatRotate(flight.orientation, [0, 1, 0]);
    const isPlanet = b.kind !== 'estrela';
    const { east, north } = system.localTriad(b.id, off, t);
    const universal = flight.universal(t);
    const sun = system.state('sun', t).position;
    const level = scaleLevelFor({ insidePlanetaryInfluence: isPlanet, distanceToSun: universal.distanceTo(sun),
      distanceToGalacticCenter: length(sub(universal.minus(sun), GALACTIC_CENTER_FROM_SUN)) });
    if (level !== this.level) { this.bus.emit('scale:level-changed', { from: this.level, to: level }); this.level = level; }
    const now = performance.now() / 1000;
    const snapshot = {
      speed, altitude, assist: flight.assist, speedLimit: flight.speedLimit, gamma: flight.gamma(), throttle: flight.throttle,
      regime: REGIMES[flight.regime].name, bodyName: b.name, nearGround: isPlanet && altitude < 1e5, target, level,
      pitch: Math.asin(clamp(dot(fwd, up), -1, 1)), roll: Math.atan2(-dot(right, up), dot(shipUp, up)),
      heading: (Math.atan2(dot(fwd, east), dot(fwd, north)) * 180 / Math.PI + 360) % 360,
      latLon: isPlanet ? system.latLon(b.id, off, t) : null, ecliptic: mulMV(ICRF_TO_ECLIPTIC, universal.toMeters()),
      date: clock.date(), state: this.#stateText(flight, input), orbit: this.#orbitText(flight, b, altitude),
      perf: this.showPerf ? this.#perfText(streaming, pipeline) : undefined,
    };
    this.display.update(now, snapshot);
    this.touch.update(flight.throttle);
    if (this.playing) this.hud.update(now, snapshot);
    this.snapshot = snapshot;
  }
  #stateText(f, input) {
    if (f.landed) return 'Na plataforma';
    if (f.climbing) return 'Decolando';
    if (this.aligning) return 'Alinhando ao destino';
    if (input.brake) return 'Freando';
    return f.assist ? `Limite ${Math.round(f.speedLimit) < REGIMES[f.regime].vmax ? 'por proximidade' : 'do regime'}` : f.throttle > 0 ? 'Empuxo' : 'Queda livre';
  }
  #orbitText(f, b, altitude) {
    if (f.assist || f.landed || b.kind === 'estrela') return '';
    const o = orbitFromState(f.offset.toMeters(), f.velocity, b.gm);
    if (altitude > this.system.soi[b.id]) return '';
    if (!o.bound) return 'Trajetória de escape';
    const pe = o.periapsis - b.radius;
    return `${pe > (b.atmosphere ? 1e5 : b.floor) ? 'Em órbita' : 'Suborbital'} · ${formatDistance(pe)} × ${formatDistance(o.apoapsis - b.radius)}`;
  }
  #perfText(streaming, p) {
    const s = streaming.stats(), i = p.renderer.info.render;
    return `${Math.round(this.fps ?? 0)} qps · ${i.calls} chamadas · ${Math.round(i.triangles / 1e3)} mil tri · ${Math.round(s.bytes / 1e6)} MB · escala ${p.scale.toFixed(2)}`;
  }
}
