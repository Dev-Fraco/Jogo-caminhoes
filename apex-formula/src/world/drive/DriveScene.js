import { airDensityAt } from '../../config/physics.js';
import { liveryOf } from '../../config/teams.js';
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
import { placeOnTrack } from '../../track/placeOnTrack.js';
import { AutoDriver } from '../../vehicle/AutoDriver.js';
import { pilotProfile } from '../../vehicle/pilotProfile.js';
import { Vehicle } from '../../vehicle/Vehicle.js';
import { RaceDirector, pickSeat } from './RaceDirector.js';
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
    const airDensity = this.airDensity = airDensityAt(track.baseAltitude + 35, AIR_TEMPERATURE);
    this.line = new RacingLine(track);
    this.line.speedProfile(pilotProfile(airDensity));
    this.driver = new AutoDriver(this.line);
    this.timer = new LapTimer(track.length);
    this.trace = new LapTrace(track.length);

    // Os comandos são lidos antes de o carro calcular as forças do mesmo passo.
    this.offInput = physics.addForce((dt) => {
      if (this.race.active) this.race.drive(dt);
      else if (this.autopilot) this.driver.drive(dt, this.vehicle);
      else this.input.step(dt, this.vehicle);
    });
    this.vehicle = new Vehicle(physics, { airDensity, surfaceAt: (x, z) => track.surfaceAt(x, z) });
    this.race = new RaceDirector(this);
    this.setSeat(pickSeat(this.settings.get('raceSeat')));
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

  /** Equipe e piloto do jogador: pintura do carro e a pequena diferença de motor e aerodinâmica da equipe. */
  setSeat(seat) {
    const { team, driver } = seat;
    this.vehicle.power = team.power;
    this.vehicle.downforce = team.downforce;
    this.vehicle.applySetup(this.vehicle.setup);
    if (this.seat?.driver === driver) return;
    this.seat = seat;
    if (this.view) {
      this.graphics.scene.remove(this.view.object);
      this.view.dispose();
    }
    const { graphics } = this;
    this.view = new CarView({ livery: liveryOf(team, driver), quality: graphics.quality, detail: DETAIL[graphics.level], cockpit: true });
    graphics.scene.add(this.view.object);
  }

  /** Primeira posição do grid. */
  toGrid() {
    this.timer.reset();
    // O bico, 2,8 m à frente do centro do carro, fica atrás da marca pintada.
    this.placeAt(this.track.grid.poleAt - 3.2, this.track.grid.poleLateral);
  }

  /** Recoloca o carro parado na pista, no ponto mais próximo de onde está. */
  recover() {
    if (['grid', 'lights'].includes(this.race.weekend.phase)) return;
    const p = this.vehicle.body.translation();
    const here = this.track.project(p.x, p.z);
    this.timer.void();
    this.race.recovered(here?.s ?? this.lastS ?? 0);
    if (here) this.placeAt(here.s, this.line.sample(this.line.offset, here.s) * 0.6);
    else this.placeAt(this.lastS ?? 0, 0);
  }

  placeAt(s, lateral) {
    placeOnTrack(this.vehicle, this.track, s, lateral);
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
    this.recorder.step(dt, this.vehicle, this.race.cars);
    this.race.step(dt);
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
      this.recorder.read(state, replay.time, this.race.cars);
      this.lastS = this.track.project(state.position.x, state.position.z)?.s ?? this.lastS;
    } else {
      readVehicle(state, this.vehicle, alpha);
      this.race.read(alpha);
    }
    this.view.sync(state);
    this.race.sync();
    const camera = this.settings.get(this.cameraSetting);
    this.view.cockpit.update(dt, { state, setup: this.vehicle.setup, timer: this.timer, trace: this.trace }, camera === 'cockpit' || camera === 'helmet');
  }

  dispose() {
    this.offInput();
    this.offSettings();
    removeEventListener('click', this.retryGyro);
    this.gyro.disable();
    this.race.dispose();
    this.vehicle.dispose();
    this.graphics.scene.remove(this.view.object);
    this.view.dispose();
    super.dispose();
  }
}
