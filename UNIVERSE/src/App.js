/**
 * App — composição dos módulos e laço principal. Só aqui os módulos se encontram.
 * Ordem do quadro: entrada → relógio → voo → navegação → streaming → vistas → HUD.
 */
import * as THREE from 'three';
import { AU, C, PC } from './core/constants.js';
import { ICRF_TO_ECLIPTIC, GALACTIC_CENTER_FROM_SUN } from './core/astroFrames.js';
import { EventBus } from './core/EventBus.js';
import { scaleLevelFor } from './core/ReferenceFrames.js';
import { SimulationClock } from './core/SimulationClock.js';
import { StreamingManager } from './core/StreamingManager.js';
import { add, clamp, cross, dot, length, mulMV, normalize, quatConj, quatFromAxisAngle, quatLookAlong, quatMul, quatNormalize, quatRotate, scale, smoothstep, sub } from './core/vec3.js';
import { CelestialSystem } from './celestial/CelestialSystem.js';
import { WorldStreamer } from './celestial/WorldStreamer.js';
import { TerrainField } from './celestial/terrain/TerrainField.js';
import { DEFAULT_SITE } from './data/launchSites.js';
import { FlightModel } from './travel/FlightModel.js';
import { LaunchSequence, shake } from './travel/LaunchSequence.js';
import { Navigation } from './travel/Navigation.js';
import { orbitFromState } from './travel/orbits.js';
import { Mission } from './travel/Mission.js';
import { Journal } from './travel/Journal.js';
import { aberrate } from './travel/relativity.js';
import { DEPOT, STATION } from './data/places.js';
import { SYSTEM_BY_ID } from './data/starSystems.js';
import { REGIMES } from './travel/regimes.js';
import { RenderPipeline } from './graphics/RenderPipeline.js';
import { ReliefLoader } from './graphics/ReliefLoader.js';
import { loadTerrainIndex } from './graphics/assets.js';
import { PlanetView, hasDetailedView } from './graphics/PlanetView.js';
import { BallView, hasBallView } from './graphics/BallView.js';
import { SkyView, blackbodyColor } from './graphics/SkyView.js';
import { SunView } from './graphics/SunView.js';
import { TINT, WormholeView } from './graphics/WormholeView.js';
import { BlackHoleView } from './graphics/BlackHoleView.js';
import { StationView } from './graphics/StationView.js';
import { MarsSurface } from './graphics/MarsSurface.js';
import { TunnelView } from './graphics/TunnelView.js';
import { DynamicResolution, PROFILES, pickProfile } from './graphics/quality.js';
import { CockpitDisplay } from './spacecraft/CockpitDisplay.js';
import { LaunchPad, PAD_TOP } from './spacecraft/LaunchPad.js';
import { GEAR_HEIGHT, PILOT_EYE, ShipModel } from './spacecraft/ShipModel.js';
import { JOBS, ShipWork } from './spacecraft/ShipWork.js';
import { ROOMS, Walker } from './spacecraft/interior.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { Hud } from './ui/Hud.js';
import { InputManager } from './ui/InputManager.js';
import { TouchControls } from './ui/TouchControls.js';
import { formatDistance, formatLightYears } from './ui/format.js';
import { AsteroidField } from './celestial/AsteroidField.js';
import { Orion } from './orion/Orion.js';
import { OrionPanel } from './ui/OrionPanel.js';
import { SolarMap } from './ui/SolarMap.js';
import { VrSession } from './vr/VrSession.js';
import { Summaries } from './data/summaries.js';
import { SummaryPanel } from './ui/SummaryPanel.js';
import { StarsPanel } from './ui/StarsPanel.js';

const DISC_AXIS = normalize([0.35, -0.2, 0.92]);      // eixo do disco dos buracos negros: ilustrativo
const DASHBOARD_SLOPE = 0.24;   // tangente do ângulo, abaixo da linha de visada, em que começa o painel
const SUN_IRRADIANCE = 20;      // unidade de cena a 1 UA; a exposição é ajustada em torno dela
/** Luz de uma estrela numa cena a `d` metros dela. Cai com d^0,8, e não com o quadrado: é o olho adaptado à penumbra. */
const sunlight = (d, star) => SUN_IRRADIANCE * clamp((AU * Math.sqrt(star?.luminosity ?? 1) / d) ** 0.8, 0.1, 1.5);
const colors = new Map(), SOLAR = [1, 0.96, 0.90];
/** Cor do disco de uma estrela e, em `starTint`, a da luz dela em relação à do Sol (com parte da adaptação do olho). */
function starColor(b) {
  if (!b.temperature || b.id === 'sun') return SOLAR;
  if (!colors.has(b.id)) { const c = blackbodyColor(b.temperature); colors.set(b.id, [c.r, c.g, c.b]); }
  return colors.get(b.id);
}
function starTint(b) {
  if (b.id === 'sun') return [1, 1, 1];
  const c = starColor(b).map((x, i) => (0.35 + 0.65 * x) / (0.35 + 0.65 * SOLAR[i])), m = Math.max(...c);
  return c.map((x) => x / m);
}
const BODY_TINT = { mercury: [1, .93, .85], venus: [1, .97, .88], earth: [.72, .84, 1], moon: [1, .97, .92], mars: [1, .66, .42],
  jupiter: [1, .93, .82], saturn: [1, .92, .74], uranus: [.75, .95, 1], neptune: [.62, .78, 1], sun: [1, .96, .9], io: [1, .92, .62], titan: [1, .8, .45], pluto: [1, .88, .76] };

/** O armazenamento pode estar bloqueado (janela anônima, iframe). */
function savedStorage() { try { return globalThis.localStorage ?? null; } catch { return null; } }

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
      maxConcurrent: caps.mobile ? 4 : 8,
      onReady: (e) => this.bus.emit('stream:ready', e), onError: (e) => this.bus.emit('stream:error', e),
    });
    this.site = options.site ?? DEFAULT_SITE;
    this.relief = new ReliefLoader();
    this.flight.placeOnPad(this.site, GEAR_HEIGHT + PAD_TOP, 0);
    this.navigation.setTarget('moon');
    this.launch = new LaunchSequence(this.bus, this.site);
    this.audio = new AudioEngine(this.bus);
    this.shakeScale = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;

    this.pipeline = new RenderPipeline(canvas);
    this.ship = new ShipModel();
    this.ship.setEnvironment(this.pipeline.renderer);
    this.display = new CockpitDisplay(this.ship);
    this.sunView = new SunView();
    this.holeView = new WormholeView(); this.tunnel = new TunnelView(); this.flash = 0;
    this.planetScene = new THREE.Scene();
    this.planets = new Map();           // relevo em blocos
    this.balls = new Map();             // esferas exatas
    this.shipCamera = new THREE.PerspectiveCamera();
    this.input = new InputManager(canvas, this.bus);
    this.touch = new TouchControls(this.input, this.bus, canvas);
    this.touch.enable(caps.touch);
    this.hud = new Hud(this.bus, this.system);
    this.journal = new Journal(this.bus, this.system, savedStorage());
    this.mission = new Mission(this.bus, savedStorage()); this.work = new ShipWork(this.bus, savedStorage()); this.station = new StationView(); this.station.setEnvironment(this.ship.scene.environment);
    this.starsPanel = new StarsPanel(this.bus, this.system, this.journal);
    this.map = new SolarMap(this.bus, this.system, () => ({ t: this.clock.t, epochMs: this.system.ephemeris.epochMs, ship: this.flight.universal(this.clock.t), forward: this.flight.forward(), target: this.navigation.targetId }));
    this.summaries = new Summaries({ system: this.system, flight: this.flight, navigation: this.navigation, clock: this.clock, mission: this.mission, work: this.work });
    this.summaryPanel = new SummaryPanel(this.bus, this.system, this.summaries);
    this.orion = new Orion({ summaries: this.summaries, journal: this.journal, system: this.system, flight: this.flight, navigation: this.navigation, clock: this.clock, mission: this.mission, work: this.work, act: () => this.act(), bus: this.bus, aligning: () => this.aligning, walking: () => this.walker.active, launching: () => this.launch.active });
    this.orionPanel = new OrionPanel(this.bus, this.orion);
    this.walker = new Walker(); this.vr = new VrSession(this);
    this.view = 'cockpit';
    this.level = 1;
    this.aligning = false;
    this.playing = false;
    this.showPerf = options.perf;
    this.orbit = { yaw: 0.6, pitch: 0.16 };
    const profile = PROFILES[options.quality] ? options.quality : pickProfile({ ...caps });
    this.sky = new SkyView(PROFILES[profile], this.system.bodies.length + 40);
    this.pad = new LaunchPad(this.site, this.system.shapes[this.site.bodyId], PROFILES[profile]);
    this.blackHole = new BlackHoleView(this.sky.deep.milky);
    this.setQuality(profile, options.quality ? '' : 'automático');
    this.#commands();
    addEventListener('resize', () => this.pipeline.resize());
  }

  setQuality(id, reason = '') {
    if (this.profile?.id === id) return;
    this.profile = PROFILES[id];
    this.#clearViews();
    this.streaming.memoryBudget = this.profile.memoryBudget;
    this.pipeline.scale = 1;
    this.pipeline.configure(this.profile);
    this.resolution = new DynamicResolution({ min: this.profile.minScale, targetMs: this.profile.targetMs });
    this.sky.setProfile(this.profile); this.blackHole.setSteps(id.startsWith('vr') || id === 'economico' ? 36 : 64);
    this.pad.setProfile(this.profile);
    this.bus.emit('quality:changed', { profile: this.profile.name, reason });
  }

  #clearViews() {
    this.surface?.dispose(); this.surface = null;
    for (const p of this.planets.values()) { this.planetScene.remove(p.group); p.dispose(); }
    this.planets.clear();
    for (const v of this.balls.values()) v.dispose();
    this.balls.clear();
  }

  #commands() {
    const on = (e, f) => this.bus.on(e, f), { flight, navigation } = this;
    on('command:throttle-zero', () => { flight.throttle = 0; });
    on('command:assist-toggle', () => flight.setAssist(!flight.assist, this.clock.t));
    on('command:regime', ({ index, delta }) => flight.setRegime(index ?? flight.regime + delta));
    on('command:target-next', () => navigation.cycle(1, flight.frameId));
    on('command:target-set', ({ id }) => navigation.setTarget(id));
    on('command:align-target', () => {
      if (flight.landed) { this.hud.notice('Decole antes de alinhar'); return; }
      this.aligning = !this.aligning; flight.alignDirection = null;
      this.hud.notice(this.aligning ? 'Alinhando ao destino' : 'Alinhamento desligado');
    });
    on('command:warp-set', ({ index }) => {
      const same = flight.warpLevel === index; flight.setWarpLevel(index);
      if (!flight.warp || same) this.bus.emit('command:warp-toggle');
    });
    on('command:warp-toggle', () => {
      const why = this.launch.active ? 'pouso' : flight.setWarp(!flight.warp, this.clock.t);
      if (why) this.hud.notice({ acoplada: 'Desacople da estação antes de ligar a dobra', pouso: 'Decole antes de ligar a dobra', altitude: 'Suba mais: a dobra só liga acima de 120 km (20 km na Lua)', obstaculo: 'Há um astro à frente: aponte para o espaço livre', travessia: 'Espere a travessia terminar' }[why]);
    });
    this.bus.on('flight:wormhole', ({ system }) => {
      this.flash = this.shakeScale ? 1 : 0.25; this.aligning = false;
      if (system) this.#arrive(system);
    });
    this.bus.on('flight:wormhole-exit', () => { this.flash = this.shakeScale ? 0.35 : 0; });
    on('command:action', () => this.act());
    on('command:mission-restart', () => { this.mission.restart(); this.hud.notice('Missão recomeçada: os tubos voltaram ao chão'); });
    this.#events();
    on('command:gate-set', ({ system }) => { if (this.system.setDestination(system)) this.bus.emit('gate:changed', { system }); });
    on('command:view-toggle', () => {
      // Durante o lançamento, a tecla escolhe entre os planos externos e a cabine.
      if (this.launch.active) { this.launch.cinematic = !this.launch.cinematic; this.view = 'cockpit'; return; }
      this.view = this.view === 'cockpit' ? 'externa' : 'cockpit';
    });
    on('command:stand-toggle', () => {
      if (this.launch.active) { this.hud.notice('Espere a decolagem terminar'); return; }
      if (!this.walker.active) this.#walk(true);
      else if (this.walker.canSit) this.#walk(false);
      else this.hud.notice('Volte à cabine para se sentar');
    });
    on('command:launch', () => {
      this.#walk(false); if (this.launch.phase === 'contagem') this.launch.abort(flight); else if (this.launch.start(flight)) { this.view = 'cockpit'; this.aligning = false; } });
    on('command:return-to-pad', () => {
      this.#walk(false);
      this.launch.phase = 'parada'; this.aligning = false; this.view = 'cockpit';
      const away = this.system.active !== 'sol';
      flight.placeOnPad(this.site, GEAR_HEIGHT + PAD_TOP, this.clock.t); flight.setAssist(true, this.clock.t); flight.setRegime(0); flight.throttle = 0;
      if (away) this.#arrive('sol');
    });
    this.bus.on('launch:phase', ({ phase }) => { if (phase === 'concluida') this.view = 'cockpit'; });
    on('command:quality', ({ profile }) => this.setQuality(profile));
  }

  /** Outro sistema estelar: sai da memória o que ficou para trás, e o céu passa a ser o de lá. */
  #arrive(id) {
    this.#clearViews();
    this.sky.hide(SYSTEM_BY_ID[id]?.hr ?? []); this.sky.enter(SYSTEM_BY_ID[id] ?? null, scale(this.system.origins[id].minus(this.system.origins.sol), 1 / PC));
    this.navigation.setTarget(SYSTEM_BY_ID[id]?.first ?? 'earth');
    this.bus.emit('system:changed', { id });
  }

  /** Levantar ou sentar. De pé, a nave mantém rumo e velocidade; a gravidade a bordo é ficção. */
  #walk(on) {
    const { walker, input } = this;
    if (on === walker.active) return;
    if (on) { walker.stand(); this.view = 'cockpit'; } else walker.sit();
    input.walking = on; input.stick = [0, 0]; input.look = [0, 0]; input.turn = [0, 0];
    this.room = ROOMS[0].id;
    this.bus.emit('walk:changed', { active: on });
  }

  /** Carrega o mínimo para o primeiro quadro; o resto chega por streaming. */
  async prepare(onStatus) {
    onStatus('Lendo o catálogo de estrelas e o índice do relevo…');
    const [index] = await Promise.all([loadTerrainIndex(), this.sky.load()]);
    for (const id of Object.keys(index)) this.system.setTerrain(id, new TerrainField(this.system.body(id), index[id]));
    // Não bloqueia a entrada: sem o arquivo, só faltam os pontos do cinturão.
    AsteroidField.load(new URL('data/asteroids.bin', document.baseURI).href).then((f) => { this.asteroids = this.map.asteroids = f; }, (e) => console.warn(e.message));
    const { shape } = this.system.terrain.get(this.site.bodyId);
    this.system.terrain.get(this.site.bodyId).setPad(shape.surfaceVector(this.site.lat, this.site.lon), this.site.elevation);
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
    this.audio.start();
    this.playing = true; this.input.enabled = true;
    this.hud.show(true);
  }

  run() {
    let last = performance.now();
    const loop = (now) => {
      requestAnimationFrame(loop);
      const ms = now - last; last = now;
      if (this.vr.active) return;                          // no modo VR quem dita o ritmo é o visor
      // Aba oculta: o mundo espera. Não há salto de tempo ao voltar.
      this.frame(Math.min(0.1, ms / 1000));
      this.sampleFrame(ms);
    };
    requestAnimationFrame(loop);
  }
  sampleFrame(ms) {
    if (this.playing && this.resolution.sample(ms)) this.pipeline.setScale(this.resolution.scale);
    this.fps = (this.fps ?? 60) * 0.95 + (1000 / Math.max(1, ms)) * 0.05;
  }
  /** Chamado pelo modo VR ao entrar e ao sair. */
  vrChanged(on, profile = 'vr') {
    this.view = 'cockpit'; this.input.keys.clear(); this.input.stick = [0, 0]; this.input.look = [0, 0];
    this.map.toggle(false); this.starsPanel.toggle(false); this.orionPanel.toggle(false); this.summaryPanel.toggle(false);
    if (on && !this.playing) this.start();
    this.setQuality(profile);
  }

  frame(dt) {
    const { clock, flight, navigation } = this;
    const { walker } = this, vr = this.vr.active ? this.vr : null;
    vr?.buttons();
    const input = this.lastInput = walker.active ? InputManager.idle() : vr ? vr.sampleFlight() : this.input.sample(dt, flight.throttle);
    if (walker.update(this.playing ? dt : 0, !walker.active ? null : vr ? vr.sampleWalk() : this.input.sampleWalk(dt))) this.audio.step(Math.hypot(walker.vx, walker.vz) > 2);
    if (walker.active && walker.room.id !== this.room) { this.room = walker.room.id; this.bus.emit('walk:room', { id: walker.room.id, name: walker.room.name }); }
    if (this.playing) {
      if (this.aligning) {
        const s = navigation.solution(flight, clock.t);
        if (Math.abs(input.pitch) + Math.abs(input.yaw) + Math.abs(input.roll) > 0.15 || !s) { this.aligning = false; flight.alignDirection = null; }
        else flight.alignDirection = s.direction;
      }
      const t0 = clock.t;
      flight.step(t0, dt, this.launch.update(dt, flight, t0, input));
      clock.advance(dt, flight.gamma());
      this.mission.update(dt, this.#nearDepot(clock.t)); this.work.update(dt, walker.active ? walker : null, !!flight.warp); flight.warpTune = this.work.warpTune;
      if (!Number.isFinite(clock.t)) throw new Error('relógio inválido');
    }
    this.#offer();
    this.#render(dt, input);
  }

  /** Nave em relação ao depósito de Jezero: metros a leste, para cima e ao norte. null = longe. */
  #nearDepot(t) {
    const { flight, system } = this; if (flight.frameId !== DEPOT.anchor || flight.warp || flight.altitude(t) > 5000) return null;
    const { offset, up } = system.spot(DEPOT, t), rel = sub(flight.offset.toMeters(), offset); if (length(rel) > 5000) return null;
    const { east, north } = system.localTriad(DEPOT.anchor, offset, t); return { at: [dot(rel, east), dot(rel, up), dot(rel, north)], speed: flight.localSpeed(t) };
  }
  /** A ação do momento, a mesma para tecla, botão, controle do visor e ORION. */
  #action() {
    const { flight, mission, work, walker, clock } = this; if (!this.playing || flight.transit || this.launch.active) return null;
    if (walker.active) return work.action(walker, mission);
    if (flight.docked) return mission.cargo ? { label: 'Entregar as amostras e o robô', run: () => mission.deliver() } : { label: 'Desacoplar', run: () => flight.undock() };
    if (flight.docking) return { label: flight.docking === 'auto' ? 'Acoplagem automática' : 'Saindo da estação', why: 'Em andamento' };
    if (!flight.dockBlock(clock.t)) return { label: 'Acoplar à estação', run: () => flight.dock(clock.t) };
    return mission.action();
  }
  #offer() {
    const a = this.action = this.#action(), key = a ? `${a.label}|${a.why ?? ''}` : ''; if (key === this.offered) return; this.offered = key;
    this.bus.emit('action:changed', { label: a?.label ?? null, why: a?.why ?? null, ready: !!a?.run });
  }
  /** @returns {boolean} havia o que fazer? */
  act() { const a = this.#action(); if (!a?.run) { if (a?.why) this.hud.notice(`${a.label}: ${a.why.toLowerCase()}`); return false; } a.run(); this.#offer(); return true; }

  #events() {
    const { bus, mission } = this, say = (text) => bus.emit('orion:say', { text }), note = (t) => this.hud.notice(t);
    bus.on('flight:docked', () => { this.aligning = false; say(mission.cargo ? 'Acoplagem confirmada. Podemos entregar as amostras e o robô à equipe da estação.' : 'Acoplagem confirmada. Bem-vindo à Estação Espacial Internacional.'); });
    bus.on('flight:undocked', () => note('Desacoplado: a nave se afasta sozinha')); bus.on('flight:dock-cancelled', () => note('Acoplagem automática cancelada: os comandos são seus')); bus.on('flight:station-guard', () => note('Muito perto da estação: aproxime-se pela frente'));
    bus.on('mission:operation', ({ kind, index, state }) => {
      const tube = DEPOT.tubes[index];
      if (state === 'comeco') note(kind === 'tubo' ? `Drone a caminho: ${tube.name}` : 'Descendo o cabo');
      else if (state === 'perdida') say('Nos afastamos demais e recolhi o equipamento. Volte para perto e tente de novo.');
      else if (kind === 'tubo') { const n = mission.tubes.size, all = DEPOT.tubes.length; say(n === all ? 'Os dez tubos estão a bordo. Falta o robô: paire sobre ele para içar.' : `${tube.name} a bordo: ${tube.content}. ${n} de ${all}.`); } else say('Robô a bordo. Agora é levar tudo à Estação Espacial.');
    });
    bus.on('mission:changed', ({ stage }) => { if (stage === 'entregar') bus.emit('command:target-set', { id: STATION.id }); if (stage === 'concluida') say('Entrega feita. As primeiras amostras de Marte chegaram à órbita da Terra: missão cumprida.'); });
    bus.on('ship:work', ({ id, state, text }) => { if (state === 'pendente') say(`${JOBS.find((j) => j.id === id).name}: hora da manutenção. ${id === 'filtro' ? 'Fica na sala comum.' : 'Fica no laboratório.'}`); else if (state === 'foto' || state === 'exame' || state === 'feito') say(text); else if (state === 'erro') note('Fora do ponto'); else if (state === 'acerto') note('Certo'); });
  }

  /** Potência dos jatos de sustentação: a da sequência ou a do comando do jogador. */
  #liftPower(input) {
    if (this.launch.active) return this.launch.liftPower();
    const { flight } = this;
    if (flight.landed) return 0;
    const agl = this.agl ?? 0;
    return clamp((flight.climbing ? 0.75 : 0) + Math.abs(input.lift) * 0.6 + (flight.assist && agl < 400 ? 0.35 : 0), 0, 1);
  }

  /** Câmera fixa no chão ou na torre, em coordenadas da plataforma, sempre voltada para a nave. */
  #padPose(shot, t) {
    const { flight, system } = this, b = this.pad.basis(system, t), at = flight.offset.toMeters(), inv = quatConj(flight.orientation);
    const eye = sub(add(b.pos, add(add(scale(b.r, shot.pos[0]), scale(b.up, shot.pos[1])), scale(b.f, -shot.pos[2]))), at);
    const distance = length(eye);
    let q = quatLookAlong(scale(eye, -1), b.up);
    if (shot.handheld) { const w = 0.0016 * this.shakeScale; q = quatMul(q, quatNormalize([w * Math.sin(t * 1.3) + w * 0.5 * Math.sin(t * 3.1), w * Math.sin(t * 0.9 + 2), 0, 1])); }
    // A objetiva fecha conforme a nave se afasta.
    return { local: quatRotate(inv, eye), localQ: quatMul(inv, q), zoom: shot.zoom * clamp(distance / 45, 1, 11), distance, external: true };
  }

  #cameraPose(t) {
    // No visor a vista é sempre a dos olhos do piloto: sem planos externos nem tremor.
    if (this.vr.active) { this.view = 'cockpit'; return this.vr.pose(this.walker.active ? { eye: this.walker.eye(0), yaw: this.walker.yaw } : null); }
    const shot = this.launch.shot();
    if (shot && this.system.terrain.size) return this.#padPose(shot, t);
    const { flight } = this, look = this.input.look;
    if (this.walker.active && this.view === 'cockpit') {
      const w = this.walker, [x, y] = this.tremor ?? [0, 0];
      return { local: w.eye(this.shakeScale), localQ: quatMul(quatFromAxisAngle([0, 1, 0], w.yaw), quatFromAxisAngle([1, 0, 0], w.pitch + x / 2 + y / 4)), zoom: 1, distance: 0, external: false, walking: true };
    }
    if (this.view === 'cockpit') {
      const q = quatMul(quatFromAxisAngle([0, 1, 0], look[0]), quatFromAxisAngle([1, 0, 0], look[1]));
      const [x, y, z] = this.tremor ?? [0, 0, 0];
      return { local: PILOT_EYE, localQ: quatMul(q, quatNormalize([x / 2, y / 2, z / 2, 1])), zoom: 1, distance: 0, external: false };
    }
    // Vista externa: orbita a nave; o olhar livre move a câmera.
    const yaw = this.orbit.yaw + look[0], pitch = clamp(this.orbit.pitch - look[1], flight.landed ? 0.0 : -1.4, 1.4);
    const q = quatMul(quatFromAxisAngle([0, 1, 0], yaw), quatFromAxisAngle([1, 0, 0], -pitch));
    return { local: add([0, 0.8, 0], quatRotate(q, [0, 0, 34])), localQ: q, zoom: 1, distance: 34, external: true };
  }

  /**
   * Quadro em duas partes: o que se calcula uma vez (posições, luz, texturas) e o que se desenha por câmera.
   * Na tela há uma câmera; no modo VR, uma por olho.
   */
  #render(dt, input) {
    const { clock, flight, system, pipeline, streaming } = this, t = clock.t, { transit } = flight;
    const { camera } = pipeline;
    const lift = this.lift = this.#liftPower(input);
    this.agl = flight.groundAltitude(t);
    this.tremor = shake(performance.now() / 1000, { lift, power: flight.landed ? 0 : flight.throttle, pressure: flight.dynamicPressure, near: 1 - smoothstep(20, 400, this.agl) }).map((a) => a * this.shakeScale);
    const pose = this.pose = this.#cameraPose(t), Q = flight.orientation;
    this.ship.setView(pose.external ? 'externa' : pose.walking ? 'andando' : 'cockpit');
    const eye = quatRotate(Q, pose.local);
    camera.fov = (2 * Math.atan(Math.tan((pipeline.baseFov * Math.PI) / 360) / pose.zoom) * 180) / Math.PI;
    camera.position.set(0, 0, 0);
    camera.quaternion.set(...quatMul(Q, pose.localQ));
    camera.updateMatrixWorld(true); if (this.vr.active) camera.updateProjectionMatrix();

    // Deslocamentos câmera–astro: calculados em ponto fixo, uma vez, e só então viram float.
    const offsets = new Map(system.bodies.map((b) => [b.id, add(flight.offsetFrom(b.id, t), eye)])), here = flight.universal(t);
    const beta = this.beta = transit ? [0, 0, 0] : scale(flight.velocityRelativeTo('ssb', t), 1 / C);
    const main = system.lightAt(here.plus(eye), t), tint = starTint(main.star), sunDir = scale(main.offset, -1 / main.distance), sunE = sunlight(main.distance, main.star);
    this.sky.deep.update(dt); this.sky.observe(scale(here.minus(system.origins.sol), 1 / PC), beta);

    // Streaming: níveis previstos à frente da nave.
    const wanted = this.worldStreamer.update(flight, t, pipeline.pixelsPerRadian);
    const layers = [], points = [];
    for (const w of wanted) {
      const b = system.body(w.id), off = offsets.get(w.id), d = length(off);
      if (b.shines) { layers.push({ d, star: b, direction: aberrate(scale(off, -1 / d), beta) }); continue; }
      const detailed = system.terrain.has(w.id) && hasDetailedView(w.id);
      let view = this.planets.get(w.id);
      if (detailed && w.tier > 0 && !view) {
        view = new PlanetView(b, { renderer: pipeline.renderer, streaming, profile: this.profile, field: system.terrain.get(w.id), relief: this.relief });
        this.planets.set(w.id, view); view.group.visible = false; this.planetScene.add(view.group);
      } else if (view && w.tier === 0) { if (w.id === 'mars') { this.surface?.dispose(); this.surface = null; } this.planetScene.remove(view.group); view.dispose(); this.planets.delete(w.id); view = null; }
      let drawn = false;
      if (view) {
        const seen = this.#seen(off, system.ephemeris.rotation(w.id, t).axes, this.#sunDirectionAt(w.id, t));
        view.requestTextures(w.tier, w.priority);
        view.update({ ...seen, sunE });
        drawn = view.meshes.size > 0 && view.basicTexturesReady();
        if (w.id === 'mars') this.#mars(view, t);
        if (drawn) layers.push({ d, view });
      }
      if (hasBallView(b)) drawn = this.#ball(b, w, off, d, t, layers);
      if (!drawn) points.push({ direction: aberrate(scale(off, -1 / d), beta), magnitude: system.apparentMagnitude(w.id, here, t), color: BODY_TINT[w.id] ?? [1, .97, .93] });
    }
    if (system.active === 'sol') points.push(...this.#asteroids(t, eye));
    else { const to = system.origins.sol.minus(here), d = length(to); points.push({ direction: aberrate(scale(to, 1 / d), beta), magnitude: system.sunMagnitude(d), color: BODY_TINT.sun }); }
    streaming.update(performance.now() / 1000, this.playing ? (this.caps.mobile ? 3 : 5) : 24);
    for (const p of this.planets.values()) p.bindTextures();
    for (const v of this.balls.values()) v.bindTextures();
    this.sky.updateBodies(points, Math.max(1, pipeline.renderHeight / 900));

    let light = this.light = this.#lighting(t, eye, sunDir, sunE, tint);
    if (transit) {   // dentro do túnel, a cabine recebe a luz dele
      const glow = this.#holeTint(system.place(transit.to)), pulse = 0.75 + 0.25 * Math.sin(transit.t * 2.1) * this.shakeScale;
      light = { ...light, sun: glow.map((c) => (0.08 + 0.3 * c) * pulse), sky: 0.35, veil: 0 };
    }
    this.#exposure(dt, light, transit ? null : this.#brightest(wanted, offsets, t));
    this.sky.uniforms.uVisible.value = 1 - 0.985 * light.veil;
    for (const w of system.wormholes) {
      const off = add(here.minus(system.wormholePosition(w.id, t)), eye), d = length(off);
      if (d < 3e9 && !transit) layers.push({ d, hole: w, direction: aberrate(scale(off, -1 / d), beta) });
    }
    this.#stationLayer(t, eye, sunDir, light, transit, layers);
    layers.sort((a, b) => b.d - a.d);
    if (transit) this.tunnel.update(flight.forward(), transit, this.#holeTint(system.place(transit.from)), this.#holeTint(system.place(transit.to), true), !this.shakeScale);
    const home = offsets.get(this.site.bodyId);
    this.pad.retract(this.launch.armRetraction() || (flight.landed ? 0 : 1));
    const padSeen = !!home && !transit && this.pad.update({ system, camOffset: home, t, sunDirection: sunDir, sunColor: light.sun, skyLight: light.sky,
      ship: { offset: flight.offsetFrom(this.site.bodyId, t), orientation: Q }, dt: this.playing ? dt : 0, lift });
    if (this.playing) this.flash *= Math.exp(-dt * 2.5);
    this.#updateShip(light, transit ? flight.forward() : sunDir, input);

    const scene = { t, layers, light, pose, padSeen, together: padSeen && pose.external, smoke: padSeen && this.pad.smoke.active };
    if (this.vr.active) this.vr.draw((c, ship, near, output) => this.#draw(scene, c, ship, near, output), pose, Q);
    else {
      const cam = this.shipCamera; cam.fov = camera.fov; cam.aspect = camera.aspect;
      cam.position.set(...pose.local); cam.quaternion.set(...pose.localQ);
      this.#draw(scene, camera, cam, camera, null);
    }
    this.#updateHud(t, input);
  }

  /**
   * Desenha o quadro por uma câmera.
   * @param {THREE.Camera} camera na origem, eixos ICRF @param {THREE.Camera} shipCamera nos eixos da nave
   * @param {THREE.Camera} near como `camera`, mas com a separação entre os olhos: só importa a poucos metros
   */
  #draw({ t, layers, light, pose, padSeen, together, smoke }, camera, shipCamera, near, output) {
    const { pipeline, flight, system } = this, now = performance.now() / 1000, { transit } = flight;
    const outside = !transit || this.tunnel.open;
    if (outside) for (const l of layers) l.view?.prepass(camera, [pipeline.renderWidth, pipeline.renderHeight]);
    pipeline.begin();
    if (outside) {
      pipeline.layer(this.sky.scene, 1, 2000, camera);
      for (const l of layers) {
        if (l.star?.hole && l.d < 4000 * l.star.radius) {
          this.blackHole.update(l.direction, l.d / l.star.radius, l.star.hole, DISC_AXIS, starColor(l.star), [0, 0, 1], now, this.sky.uniforms.uVisible.value);
          pipeline.layer(this.blackHole.scene, 1, 60_000, camera);
        } else if (l.star?.hole && !l.star.hole.disc) continue;                    // sem gás e de longe: invisível
        else if (l.star) {
          this.sunView.update(l.direction, l.d, l.star.radius * (l.star.hole ? 6 : 1), light.transmittance, camera, starColor(l.star), now);
          pipeline.layer(this.sunView.scene, 1, 5000, camera);
        } else if (l.hole) {
          this.holeView.update(l.direction, l.d, l.hole.radius, this.#holeTint(l.hole), camera, now);
          pipeline.layer(this.holeView.scene, 1, 60_000, camera);
        } else if (l.station) pipeline.layer(l.station.scene, ...l.station.depthRange(), near);
        else if (l.ball) {
          l.ball.face(camera);
          pipeline.layer(l.ball.scene, ...l.ball.depthRange(), camera);
        } else {
          for (const p of this.planets.values()) p.group.visible = p === l.view;
          pipeline.layer(this.planetScene, ...l.view.depthRange(), camera);
        }
      }
    }
    if (transit) pipeline.layer(this.tunnel.scene, 1, 300, camera);
    if (padSeen) pipeline.layer(this.pad.scene, 0.5, 70_000, near);
    this.#reentryGlow(t, camera);
    pipeline.drawWarp(flight.warp && this.shakeScale ? smoothstep(1e6, 1e9, flight.warp.speed) : 0, this.flash, now, this.#project(flight.forward(), camera));
    this.vr.drawLabels(pipeline, camera);
    // Por fora, nave, torre e fumaça dividem a mesma profundidade; por dentro, a cabine vem na frente de tudo.
    if (smoke && !together) pipeline.layer(this.pad.smoke.scene, 0.5, 70_000, near, false);
    if (together) pipeline.layer(this.ship.scene, 0.5, 70_000, shipCamera, false);
    else if (pose.external) pipeline.layer(this.ship.scene, 1, Math.max(200, pose.distance * 2), shipCamera);
    else pipeline.layer(this.ship.scene, 0.05, 200, shipCamera);
    if (smoke && together) pipeline.layer(this.pad.smoke.scene, 0.5, 70_000, near, false);
    pipeline.end(output);
  }

  #mars(view, t) {
    const { flight, system } = this; if (this.surface && this.surface.view !== view) { this.surface.dispose(); this.surface = null; }
    if (flight.frameId !== 'mars' || this.agl > 2e4) return;
    this.surface ??= new MarsSurface(view, this.profile, this.ship.scene.environment);
    this.surface.update({ light: this.light ?? { sun: [0.4, 0.4, 0.4], sky: 0.5 }, irradiance: SUN_IRRADIANCE, height: this.agl, ship: system.inertialToFixed('mars', flight.offset.toMeters(), t), mission: this.mission, time: performance.now() / 1000, renderer: this.pipeline.renderer });
  }
  /** Estação: só perto dela, e se a Terra não estiver no meio. */
  #stationLayer(t, eye, sunDirection, light, transit, layers) {
    const { flight, system } = this; if (flight.frameId !== STATION.anchor || transit) return;
    const frame = system.stationFrame(t), rel = sub(frame.offset, add(flight.offset.toMeters(), eye)), d = length(rel); if (d > 2e5) return;
    if (this.station.update({ rel, frame, sunDirection, light, guide: !flight.docked && this.hud.showLabels })) layers.push({ d, station: this.station });
  }

  /** Como o astro é visto da nave: a alta velocidade a imagem dele se desloca para a frente e gira junto (aberração). */
  #seen(off, axes, sunDirection) {
    const n = scale(off, -1 / length(off)), m = aberrate(n, this.beta), axis = cross(n, m), s = length(axis);
    if (s < 1e-7) return { camOffset: off, axes, sunDirection };
    const q = quatFromAxisAngle(scale(axis, 1 / s), Math.atan2(s, dot(n, m))), turn = (v) => quatRotate(q, v);
    return { camOffset: turn(off), axes: axes.map(turn), sunDirection: turn(sunDirection) };
  }

  /** Cor da luz do outro lado de uma boca. `own` = do lugar em que ela está. */
  #holeTint(w, own = false) {
    const { system } = this, anchor = own ? w.anchor : system.place(w.twin).anchor;
    if (w.gate && system.systemOf(anchor) === 'sol') return TINT.sol;
    return TINT[anchor] ?? starColor(system.starFor(system.body(anchor)));
  }

  /** Atualiza o astro desenhado como esfera; devolve se já cobre o ponto de luz. */
  #ball(b, w, off, d, t, layers) {
    let view = this.balls.get(b.id);
    if (w.tier === 0) { if (view) { view.dispose(); this.balls.delete(b.id); } return false; }
    if (!view) { view = new BallView(b, { renderer: this.pipeline.renderer, streaming: this.streaming, profile: this.profile }); this.balls.set(b.id, view); }
    view.requestTextures(w.tier, w.priority);
    const { system } = this, here = system.state(b.id, t).position, star = system.starFor(b), toSun = system.state(star.id, t).position.minus(here), sunDistance = length(toSun);
    // Eclipses: o planeta sobre a lua, as luas sobre o planeta e uma lua sobre a outra. Ficam os mais próximos da linha da estrela.
    const dir = scale(toSun, 1 / sunDistance), around = b.parent === star.id;
    const shaders = w.pixels < 4 ? [] : system.bodies.filter((o) => o.id !== b.id && !o.shines && (o.id === b.parent || o.parent === b.id || ((!around || b.system) && o.parent === b.parent)))
      .map((o) => { const offset = system.state(o.id, t).position.minus(here), along = dot(offset, dir); return { offset, radius: o.radius, along, miss: length(sub(offset, scale(dir, along))) - o.radius - b.radius }; })
      .filter((s) => s.along > 0 && s.along < sunDistance && s.miss < b.radius * 0.2).sort((x, y) => x.miss - y.miss);
    const seen = this.#seen(off, system.ephemeris.rotation(b.id, t).axes, dir);
    if (seen.camOffset !== off) shaders.length = 0;      // em alta velocidade o astro é pequeno na vista: as sombras não aparecem
    view.update({ ...seen, sunDistance, sunE: sunlight(sunDistance, star), starRadius: star.radius, tint: starTint(star), shaders });
    if (!view.ready()) return false;
    layers.push({ d, ball: view });
    return true;
  }

  /** Asteroides com brilho para serem vistos daqui; refeito uma vez por segundo. */
  #asteroids(t, eye) {
    const f = this.asteroids; if (!f) return [];
    const at = add(this.flight.universal(t).minus(this.system.state('sun', t).position), eye), now = performance.now();
    if (now > (this.asteroidsAt ?? 0)) { this.asteroidsAt = now + 1000; f.update(SimulationClock.daysJ2000(this.system.ephemeris.epochMs, t)); f.list = f.visible(at); }
    return f.list.map((a) => ({ direction: aberrate(normalize(sub(a.position, at)), this.beta), magnitude: a.magnitude, color: [1, 0.95, 0.88] }));
  }

  /** Do astro para a estrela que o ilumina. */
  #sunDirectionAt(id, t) { const { system } = this; return normalize(system.state(system.starFor(system.body(id)).id, t).position.minus(system.state(id, t).position)); }

  /** Luz solar que chega à nave: atmosfera e sombra do astro de referência. */
  #lighting(t, eye, sunDir, sunE, tint) {
    const { flight, system } = this, b = system.body(flight.frameId), view = this.planets.get(b.id);
    const off = add(flight.offset.toMeters(), eye), r = length(off), up = scale(off, 1 / r), h = r - system.surfaceRadius(b.id, off, t);
    const mu = dot(up, sunDir);
    let tr = [1, 1, 1];
    if (!b.shines) {
      if (view?.transmittance) tr = view.transmittance.sample(Math.max(0, h) / 1e3, mu);
      else if (mu < 0 && r * r * (1 - mu * mu) < b.radius ** 2) tr = [0, 0, 0];
    }
    // Fração do céu ocupada pelo astro × albedo: luz refletida pela superfície iluminada.
    const day = clamp(mu * 1.5 + 0.2, 0, 1), cover = b.shines ? 0 : (b.radius / r) ** 2;
    const air = b.atmosphere ? Math.exp(-Math.max(0, h) / 12_000) : 0;
    return { up, h, mu, transmittance: tr, sun: tr.map((c, i) => (c * tint[i] * sunE) / SUN_IRRADIANCE), veil: day * air, sky: day * (air * 1.5 + cover * b.albedo * 1.2) };
  }

  /** A lua `b` está inteira na sombra do seu planeta? */
  #eclipsed(b, t) {
    if (b.kind !== 'satélite natural') return false;
    const { system } = this, host = system.body(b.parent), at = system.state(host.id, t).position, back = system.state(b.id, t).position.minus(at), toSun = normalize(system.state('sun', t).position.minus(at)), along = dot(back, toSun);
    return along < 0 && length(sub(back, scale(toSun, along))) < host.radius - b.radius * 0.5;
  }

  /** Astro iluminado que mais ofusca, dos que ocupam boa parte da vista (a Terra já é tratada por #lighting). */
  #brightest(wanted, offsets, t) {
    const here = this.system.body(this.flight.frameId), dark = this.#eclipsed(here, t);
    if (dark && !this.dark) this.bus.emit('orion:say', { text: `${here.name} está na sombra de ${this.system.body(here.parent).name}: um eclipse. ${this.system.active === 'sol' ? 'O Sol' : 'A estrela'} volta quando a lua sair do outro lado.` });
    this.dark = dark;
    let best = null;
    for (const w of wanted) {
      const b = this.system.body(w.id);
      if (w.pixels < 30 || b.shines || w.id === 'earth') continue;
      const off = offsets.get(w.id), d = length(off), size = Math.asin(Math.min(1, b.radius / d));
      if (this.#eclipsed(b, t)) continue;                                    // na sombra do planeta: o olho se adapta ao escuro
      const facing = clamp(0.5 + 0.5 * dot(scale(off, 1 / d), this.#sunDirectionAt(w.id, t)) + 0.15, 0, 1);
      const radiance = Math.min(0.95, b.albedo) * 0.35 * facing * sunlight(this.system.state(this.system.starFor(b).id, t).position.distanceTo(this.system.state(w.id, t).position), this.system.starFor(b));
      if (!best || radiance * size > best.radiance * best.size) best = { radiance, size };
    }
    return best;
  }

  /** Adaptação do olho: lenta, entre superfície clara e espaço. `view` = {radiance, size} do astro mais claro à vista. */
  #exposure(dt, light, view) {
    const bright = clamp(light.sky / 1.6 + 0.65 * light.sun[1], 0, 1);
    let target = 0.85 - 0.45 * bright;
    if (view) target += (Math.min(target, clamp(0.8 / view.radiance, 0.12, 1)) - target) * smoothstep(0.03, 0.35, view.size);
    this.pipeline.exposure += (target - this.pipeline.exposure) * (this.playing ? 1 - Math.exp(-dt * 1.2) : 1);
  }

  /** Calor de reentrada ∝ √ρ·v³ (Sutton–Graves), só para a imagem. */
  #reentryGlow(t, camera) {
    const { flight, system } = this, b = system.body(flight.frameId);
    if (!b.atmosphere || flight.airSpeed < 1500) return;
    const flux = Math.sqrt(system.air(b.id, flight.altitude(t)).density) * flight.airSpeed ** 3;
    const dir = sub(flight.velocity, system.surfaceVelocity(b.id, flight.offset.toMeters(), t));
    this.pipeline.drawHeat(smoothstep(2.5e8, 5e9, flux), performance.now() / 1000, this.#project(normalize(dir), camera));
  }

  #updateShip(light, sunDir, input) {
    const { flight, ship } = this, inv = quatConj(flight.orientation);
    const thrusting = flight.transit ? 0.5 : flight.warp ? 1 : flight.landed ? 0 : flight.assist ? clamp((this.launch.active ? 0 : 0.18) + flight.throttle * (this.launch.active ? 2 : 1), 0, 1) : flight.throttle > 0 ? 1 : 0;
    ship.update({ sunDirection: quatRotate(inv, sunDir), sunColor: light.sun, upDirection: quatRotate(inv, light.up), skyLight: light.sky,
      throttle: flight.throttle, input, landed: !!flight.landed || flight.climbing, thrusting, lift: this.lift, time: this.clock.t, walker: this.walker, work: this.work, mission: this.mission });
  }

  /** Projeta uma direção ICRF na tela (fração 0–1). */
  #project(dir, camera = this.pipeline.camera) {
    const v = new THREE.Vector3(...dir).applyQuaternion(camera.quaternion.clone().invert()), e = camera.projectionMatrix.elements, w = Math.max(1e-6, -v.z);
    const x = (v.x * e[0] + v.z * e[8]) / w, y = (v.y * e[5] + v.z * e[9]) / w;
    return { x: 0.5 + x / 2, y: 0.5 - y / 2, visible: v.z < 0 && Math.abs(x) < 0.95 && Math.abs(y) < 0.9, angle: Math.atan2(v.y, v.x) };
  }

  /** Astros e buracos de minhoca no campo de visão, para as etiquetas de nome. */
  #names(t) {
    const { flight, system } = this, here = flight.universal(t), own = flight.offset.toMeters(), R = system.body(flight.frameId).radius, r = length(own);
    const out = [], inv = quatConj(flight.orientation);
    if (flight.transit) return out;
    const home = system.active === 'sol' ? [] : [{ id: 'sol', name: 'Sol', radius: 0, sun: true }];
    const spots = system.spots.filter((p) => flight.offsetFrom(p.anchor, t).reduce((m, c) => Math.max(m, Math.abs(c)), 0) < 3e7);
    for (const p of [...system.bodies, ...system.wormholes, ...spots, ...home]) {
      if (p.id === this.navigation.targetId) continue;                  // já tem o marcador de destino
      const to = p.sun ? system.origins.sol.minus(here) : p.twin || p.spot ? system.positionOf(p.id, t).minus(here) : scale(flight.offsetFrom(p.id, t), -1), d = length(to);
      if (p.id === flight.frameId && d < p.radius * 3) continue;        // é o chão ou enche a janela
      const dir = aberrate(scale(to, 1 / d), this.beta), s = this.#project(dir);
      if (!s.visible) continue;
      if (!this.pose.external) { const [, y, z] = quatRotate(inv, dir); if (y < -DASHBOARD_SLOPE * Math.abs(z)) continue; }   // atrás do painel
      // Escondido pelo astro de referência (abaixo do horizonte ou atrás dele)?
      const along = -dot(own, to) / d, behind = p.id !== flight.frameId && !(p.spot && d < 3e4) && along > 0 && d > along && r * r - along * along < R * R;
      out.push({ id: p.id, name: p.name, distance: Math.max(0, d - p.radius), near: p.twin || p.spot ? p.anchor : p.parent, hole: !!p.twin, direction: dir, x: s.x, y: s.y, behind });
    }
    // Buracos negros, nebulosas e galáxias: nome e distância na direção certa.
    if (!this.pose.external || flight.altitude(t) > 1e5) for (const d of this.sky.deep.shown ?? []) {
      const dir = aberrate(d.direction, this.beta), s = this.#project(dir); if (!s.visible || this.sky.uniforms.uVisible.value < 0.3) continue;
      if (!this.pose.external) { const [, y, z] = quatRotate(inv, dir); if (y < -DASHBOARD_SLOPE * Math.abs(z)) continue; }
      const along = -dot(own, dir), behind = along > 0 && r * r - along * along < R * R;
      out.push({ id: `ceu-${d.key}`, name: d.name, distance: d.meters, far: formatLightYears(d.meters), direction: dir, x: s.x, y: s.y, behind, deep: true });
    }
    return out;
  }

  #updateHud(t, input) {
    const { flight, system, clock, streaming, pipeline } = this, b = system.body(flight.frameId);
    const target = this.navigation.solution(flight, t);
    const rel = add(sub(flight.velocity, flight.referenceVelocity(t)), flight.warpVelocity()), speed = length(rel);
    const { walking } = this.pose;                         // as paredes tapam o que está lá fora
    const names = walking ? [] : this.#names(t);
    if (this.vr.active) {
      const inside = walking || flight.transit;
      this.vr.labels.update(inside || !this.hud.showLabels ? [] : names, inside || !target ? null : { name: system.place(target.id).name, direction: aberrate(target.direction, this.beta), distance: target.surfaceDistance }, walking ? null : flight.forward(), quatRotate(flight.orientation, [0, 1, 0]), pipeline.exposure);
    } else this.hud.names(names);
    this.hud.walk(walking ? { room: this.walker.room.name, canSit: this.walker.canSit } : null);
    this.hud.markers({
      target: walking || flight.transit ? null : target ? this.#project(aberrate(target.direction, this.beta)) : null,
      prograde: speed > 2 && !walking && !flight.transit ? this.#project(scale(rel, 1 / speed)) : null, stick: this.input.stick,
    });
    const off = flight.offset.toMeters(), altitude = flight.altitude(t), fwd = flight.forward();
    const right = quatRotate(flight.orientation, [1, 0, 0]), shipUp = quatRotate(flight.orientation, [0, 1, 0]);
    const isPlanet = !b.shines;
    const { up, east, north } = system.localTriad(b.id, off, t);
    const universal = flight.universal(t);
    const sun = system.origins.sol, star = system.state(system.star.id, t).position;
    const level = scaleLevelFor({ insidePlanetaryInfluence: isPlanet, distanceToSun: universal.distanceTo(star),
      distanceToGalacticCenter: length(sub(universal.minus(sun), GALACTIC_CENTER_FROM_SUN)) });
    if (level !== this.level) { this.bus.emit('scale:level-changed', { from: this.level, to: level }); this.level = level; }
    this.map.draw();
    const now = performance.now() / 1000, air = system.air(b.id, altitude);
    const snapshot = {
      ground: isPlanet ? this.agl : null, density: air.density, mach: flight.airSpeed / air.sound, launch: { phase: this.launch.phase, T: this.launch.T }, landed: !!flight.landed, cinema: this.launch.active && this.launch.shot() !== null,
      mission: this.mission.stage === 'tubos' && !this.mission.tubes.size && flight.frameId !== 'mars' && this.navigation.targetId !== DEPOT.id ? '' : this.mission.line,
      speed, altitude, assist: flight.assist, speedLimit: flight.speedLimit, gamma: flight.gamma(), throttle: flight.warp ? flight.warp.speed / flight.warpMax : flight.throttle,
      warp: !!flight.warp, regime: REGIMES[flight.regime].name, bodyName: b.name, nearGround: isPlanet && altitude < 1e5, target, level,
      pitch: Math.asin(clamp(dot(fwd, up), -1, 1)), roll: Math.atan2(-dot(right, up), dot(shipUp, up)),
      heading: (Math.atan2(dot(fwd, east), dot(fwd, north)) * 180 / Math.PI + 360) % 360,
      latLon: isPlanet ? system.latLon(b.id, off, t) : null, ecliptic: mulMV(ICRF_TO_ECLIPTIC, universal.minus(system.origins[system.active])), system: system.active === 'sol' ? null : { name: system.systemName(system.active), distance: universal.distanceTo(sun) }, transit: flight.transit,
      date: clock.date(), state: this.#stateText(flight, input), orbit: this.#orbitText(flight, b, altitude),
      perf: this.showPerf ? this.#perfText(streaming, pipeline) : undefined,
    };
    this.audio.update({ interior: !this.pose.external, crossing: !!flight.transit, power: flight.transit ? 0.35 : flight.warp ? 1 : flight.landed ? 0 : flight.assist ? Math.max(0.12, flight.throttle) : flight.throttle, lift: this.lift,
      density: snapshot.density, pressure: flight.dynamicPressure, airSpeed: flight.airSpeed, distance: this.pose.distance });
    this.display.update(now, snapshot);
    this.touch.update(flight.throttle);
    if (this.playing) { this.hud.update(now, snapshot); if (!this.vr.active) this.summaryPanel.update(now); }
    this.snapshot = snapshot;
  }
  #stateText(f, input) {
    if (f.transit) return `Travessia: saída em ${Math.max(1, Math.ceil(f.transit.duration - f.transit.t))} s`;
    if (this.walker.active) return 'Piloto fora do assento: rumo mantido';
    if (this.launch.phase === 'contagem') return 'Contagem regressiva';
    if (this.launch.active) return 'Subida automática';
    if (f.docked) return 'Acoplada à estação';
    if (f.docking) return 'Acoplagem automática';
    if (f.landed) return 'Na plataforma';
    if (f.climbing) return 'Decolando';
    if (f.warp) return f.limitCause === 'proximidade' ? 'Dobra: freando perto de um astro' : 'Em dobra';
    if (this.aligning) return 'Alinhando ao destino';
    if (input.brake) return 'Freando';
    return f.assist ? `Limite ${{ regime: 'do regime', proximidade: 'por proximidade', ar: 'pela resistência do ar', estacao: 'perto da estação' }[f.limitCause]}` : f.throttle > 0 ? 'Empuxo' : 'Queda livre';
  }
  #orbitText(f, b, altitude) {
    if (f.assist || f.landed || b.shines) return '';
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
