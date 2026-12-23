import { airDensityAt } from '../../config/physics.js';
import { liveryOf, TEAMS } from '../../config/teams.js';
import { ADJUSTERS } from '../../config/wheelControls.js';
import { DriverInput } from '../../input/DriverInput.js';
import { GamepadInput } from '../../input/GamepadInput.js';
import { GyroSteering } from '../../input/GyroSteering.js';
import { allowMotion } from '../../input/hostPermission.js';
import { LapTimer } from '../../race/LapTimer.js';
import { LapTrace } from '../../race/LapTrace.js';
import { ReplayRecorder } from '../../race/ReplayRecorder.js';
import { CarView } from '../../render/CarView.js';
import { createCarState, readVehicle } from '../../render/carState.js';
import { RacingLine } from '../../track/racingLine.js';
import { AutoDriver } from '../../vehicle/AutoDriver.js';
import { pilotProfile } from '../../vehicle/pilotProfile.js';
import { Vehicle } from '../../vehicle/Vehicle.js';
import { TrackScene } from '../interlagos/TrackScene.js';

const AIR_TEMPERATURE = 22; // °C; o clima passa a mandar nisto na Etapa 6
const DETAIL = { low: 0.25, medium: 0.6, high: 1, ultra: 1 };

/** Interlagos com um carro para dirigir. */
export class DriveScene extends TrackScene {
  name = 'drive';
  cameraSetting = 'driveCamera';

  constructor({ settings, bus, clock, ...options }) {
    super(options);
    this.settings = settings;
    this.bus = bus;
    this.clock = clock;
    this.gyro = new GyroSteering({ authorize: allowMotion, onState: (state) => bus.emit('gyro:state', { state }) });
    this.retryGyro = () => this.settings.get('steerMode') === 'gyro' && this.gyro.enable();
    this.gamepad = new GamepadInput({ maps: () => settings.get('gamepads') });
    this.input = new DriverInput({ settings, gyro: this.gyro, gamepad: this.gamepad });
    this.autopilot = false;
    /** O que se vê e se ouve: o carro ao vivo ou o replay. */
    this.state = createCarState();
    this.recorder = new ReplayRecorder();
    this.replay = null;
  }

  async init() {
    await super.init();
    this.inspector.playing = false;
    const { track, physics, graphics } = this;
    const airDensity = airDensityAt(track.baseAltitude + 35, AIR_TEMPERATURE);
    this.line = new RacingLine(track);
    this.line.speedProfile(pilotProfile(airDensity));
    this.driver = new AutoDriver(this.line);
    this.timer = new LapTimer(track.length);
    this.trace = new LapTrace(track.length);

    // Os comandos são lidos antes de o carro calcular as forças do mesmo passo.
    this.offInput = physics.addForce((dt) => {
      if (this.autopilot) this.driver.drive(dt, this.vehicle);
      else this.input.step(dt, this.vehicle);
    });
    this.vehicle = new Vehicle(physics, { airDensity, surfaceAt: (x, z) => track.surfaceAt(x, z) });
    this.view = new CarView({ livery: liveryOf(TEAMS[0], TEAMS[0].drivers[1]), quality: graphics.quality, detail: DETAIL[graphics.level], cockpit: true });
    graphics.scene.add(this.view.object);
    this.offSettings = this.bus.on('settings:changed', () => this.#syncSettings());
    this.#syncSettings();
    this.toGrid();
  }

  #syncSettings() {
    for (const id of ['traction', 'abs', 'stability', 'automatic']) this.vehicle.assists[id] = this.settings.get(id);
    if (this.settings.get('steerMode') !== 'gyro') this.gyro.disable();
    else if (this.gyro.state === 'off') {
      // Ao abrir o jogo ainda não houve toque; onde a permissão exige um, tenta de novo no primeiro.
      this.gyro.enable().then((state) => { if (state === 'denied') addEventListener('click', this.retryGyro, { once: true }); });
    }
  }

  /** Primeira posição do grid. */
  toGrid() {
    this.timer.reset();
    // O bico, 2,8 m à frente do centro do carro, fica atrás da marca pintada.
    this.placeAt(this.track.grid.poleAt - 3.2, this.track.grid.poleLateral);
  }

  /** Recoloca o carro parado na pista, no ponto mais próximo de onde está. */
  recover() {
    const p = this.vehicle.body.translation();
    const here = this.track.project(p.x, p.z);
    this.timer.void();
    if (here) this.placeAt(here.s, this.line.sample(this.line.offset, here.s) * 0.6);
    else this.placeAt(this.lastS ?? 0, 0);
  }

  placeAt(s, lateral) {
    const { track } = this;
    const f = track.point(s, lateral);
    const across = (track.roadHeight(s, lateral + 0.8) - track.roadHeight(s, lateral - 0.8)) / 1.6;
    const along = (track.roadHeight(s + 1.7, lateral) - track.roadHeight(s - 1.7, lateral)) / 3.4;
    // Normal do piso: perpendicular às direções "frente" e "esquerda" (tz, -tx).
    const n = [-(f.tx * along + f.tz * across), 1, -(f.tz * along - f.tx * across)];
    const k = 1 / Math.hypot(...n);
    this.vehicle.place({ x: f.px, y: track.roadHeight(s, lateral), z: f.pz, tx: f.tx, tz: f.tz, up: { x: n[0] * k, y: n[1] * k, z: n[2] * k } });
    this.driver.reset();
    this.trace.restart(false);
    this.trace.previous = s;
    this.recorder.clear();
    this.endReplay();
    this.bus.emit('drive:placed', {});
  }

  /** Seletor do volante: muda a física na hora. @returns {string} valor para mostrar */
  adjust(index, direction) {
    const a = ADJUSTERS[index];
    const { vehicle } = this;
    const before = vehicle.setup[a.key];
    const value = vehicle.adjust(a.key, Math.round((before + direction * a.step) / a.step) * a.step);
    if (Math.abs(value - before) > 1e-9) this.view.cockpit.turnKnob(index, direction);
    this.view.cockpit.display.selected = index;
    this.view.cockpit.display.say(a.label.toUpperCase(), a.format(value));
    return a.format(value);
  }

  /** Mostra o que foi gravado; a simulação fica parada até sair. */
  startReplay() {
    if (this.recorder.duration < 1) return false;
    this.replay = { time: 0, playing: true, speed: 1 };
    this.input.release();
    this.clock.paused = true;
    this.bus.emit('drive:replay', { active: true });
    return true;
  }

  endReplay() {
    if (!this.replay) return;
    this.replay = null;
    this.input.release();
    this.clock.paused = false;
    this.bus.emit('drive:replay', { active: false });
  }

  fixedUpdate(dt) {
    this.recorder.step(dt, this.vehicle);
    const p = this.vehicle.body.translation();
    const here = this.track.project(p.x, p.z);
    this.here = here;
    if (!here) return;
    this.lastS = here.s;
    const speed = Math.abs(this.vehicle.telemetry.forward);
    const lap = this.timer.step(dt, here.s, speed);
    if (lap !== null) this.bus.emit('drive:lap', { time: lap, valid: true });
    const sector = this.trace.step(here.s, this.timer.time, speed, lap, this.timer.valid !== false);
    if (sector) this.bus.emit('drive:sector', sector);
  }

  update(dt, alpha) {
    super.update(dt, alpha);
    const { replay, state } = this;
    if (replay) {
      if (replay.playing) replay.time = Math.min(this.recorder.duration, replay.time + dt * replay.speed);
      if (replay.time >= this.recorder.duration) replay.playing = false;
      this.recorder.read(state, replay.time);
      this.lastS = this.track.project(state.position.x, state.position.z)?.s ?? this.lastS;
    } else readVehicle(state, this.vehicle, alpha);
    this.view.sync(state);
    const camera = this.settings.get(this.cameraSetting);
    this.view.cockpit.update(dt, { state, setup: this.vehicle.setup, timer: this.timer, trace: this.trace }, camera === 'cockpit' || camera === 'helmet');
  }

  dispose() {
    this.offInput();
    this.offSettings();
    removeEventListener('click', this.retryGyro);
    this.gyro.disable();
    this.vehicle.dispose();
    this.graphics.scene.remove(this.view.object);
    this.view.dispose();
    super.dispose();
  }
}
