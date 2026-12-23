import { airDensityAt } from '../../config/physics.js';
import { liveryOf } from '../../config/teams.js';
import { ADJUSTERS } from '../../config/wheelControls.js';
import { DrivingAids } from '../../input/DrivingAids.js';
import { DriverInput } from '../../input/DriverInput.js';
import { GamepadInput } from '../../input/GamepadInput.js';
import { GyroSteering } from '../../input/GyroSteering.js';
import { allowMotion } from '../../input/hostPermission.js';
import { LapTimer } from '../../race/LapTimer.js';
import { LapTrace } from '../../race/LapTrace.js';
import { ReplayRecorder } from '../../race/ReplayRecorder.js';
import { ParticleView } from '../../render/ParticleView.js';
import { RacingLineView } from '../../render/RacingLineView.js';
import { WeatherView } from '../../render/WeatherView.js';
import { CarView } from '../../render/CarView.js';
import { createCarState, readVehicle } from '../../render/carState.js';
import { RacingLine } from '../../track/racingLine.js';
import { chooseCompound } from '../../race/strategy.js';
import { garageOf, parkInPits, placeOnTrack } from '../../track/placeOnTrack.js';
import { AutoDriver } from '../../vehicle/AutoDriver.js';
import { pilotProfile } from '../../vehicle/pilotProfile.js';
import { Vehicle } from '../../vehicle/Vehicle.js';
import { Weather } from '../../weather/Weather.js';
import { RaceDirector, pickSeat } from './RaceDirector.js';
import { TrackScene } from '../interlagos/TrackScene.js';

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
    const { track, physics, graphics, settings } = this;
    this.weather = new Weather({ sky: settings.get('weather') });
    const airDensity = this.airDensity = airDensityAt(track.baseAltitude + 35, this.weather.air);
    this.line = new RacingLine(track);
    this.line.speedProfile(pilotProfile(airDensity));
    this.markGroove(this.line);
    this.driver = new AutoDriver(this.line);
    this.aids = new DrivingAids(this.line, (key) => settings.get(key));
    this.timer = new LapTimer(track.length);
    this.trace = new LapTrace(track.length);

    // Os comandos são lidos antes de o carro calcular as forças do mesmo passo.
    this.offInput = physics.addForce((dt) => {
      if (this.race.active) this.race.drive(dt);
      else if (this.autopilot) this.#autopilot(dt);
      else this.playerStep(dt);
    });
    this.vehicle = new Vehicle(physics, { airDensity, surfaceAt: (x, z) => track.surfaceAt(x, z), weather: this.weather, setup: settings.get('setup') });
    this.lineView = new RacingLineView(this.line);
    this.weatherView = new WeatherView({ graphics, materials: this.materials, weather: this.weather, level: graphics.level });
    this.particles = new ParticleView(graphics.level);
    graphics.scene.add(this.lineView.object, this.particles.object);
    this.race = new RaceDirector(this);
    this.setSeat(pickSeat(this.settings.get('raceSeat')));
    this.offSettings = [
      this.bus.on('settings:changed', ({ key }) => {
        this.#syncSettings();
        if (key === 'weather' && !this.race.active) this.changeWeather();
        if (['tyreChoice', 'damage', 'tyreWear', 'fuelUse'].includes(key) && !this.race.active) this.service();
      }),
      this.bus.on('physics:impact', ({ a, b, force }) => {
        if (![a?.car, b?.car].includes(this.vehicle) || force < 20000) return;
        const { state } = this;
        this.particles.sparks(state.position, state.velocity, Math.min(26, Math.round(force / 9000)));
      }),
    ];
    this.#syncSettings();
    this.service();
    this.toGrid();
  }

  /** Comandos do jogador: entrada, auxílios e, por fim, o que a física recebe. */
  playerStep(dt) {
    this.input.step(dt, this.vehicle);
    this.aids.apply(dt, this.vehicle);
    return this.vehicle.controls;
  }

  #autopilot(dt) {
    this.driver.pace = Math.sqrt(this.vehicle.gripAt(45));
    this.driver.drive(dt, this.vehicle);
  }

  /** Recomeça o tempo com o céu escolhido. */
  changeWeather() {
    this.weather.start(this.settings.get('weather'));
    this.airChanged();
    this.service();
  }

  /** Ar quente é mais fino: menos pressão aerodinâmica e menos arrasto. */
  airChanged() {
    this.airDensity = airDensityAt(this.track.baseAltitude + 35, this.weather.air);
    this.vehicle.airDensity = this.airDensity;
    this.weatherView.refresh();
  }

  /** Pista livre: pneus novos, tanque, bateria e reparos, conforme as escolhas da garagem. */
  service() {
    const { settings, vehicle, weather } = this;
    const choice = settings.get('tyreChoice');
    vehicle.wearRate = settings.get('tyreWear');
    vehicle.useFuel = settings.get('fuelUse');
    vehicle.damage.level = settings.get('damage');
    vehicle.service({ compound: choice === 'auto' ? chooseCompound({ laps: 5, wear: vehicle.wearRate, weather, random: () => 0.9 }) : choice, charge: 1 });
  }

  /** Acerto novo da garagem. Só fora de corrida ou parado nos boxes da classificação; na pista livre o carro volta ao ponto em que está, parado, com o serviço feito. */
  applySetup(setup) {
    const { weekend } = this.race;
    if (this.race.active && !weekend.inBox) return false;
    this.vehicle.applySetup(setup);
    if (weekend.inBox) {
      weekend.backToBox();
      return true;
    }
    this.service();
    this.recover();
    return true;
  }

  #syncSettings() {
    for (const id of ['traction', 'abs', 'stability', 'antiSpin', 'automatic']) this.vehicle.assists[id] = this.settings.get(id);
    this.race.control.enabled = this.settings.get('raceRules');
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
    const { weekend, me } = this.race;
    if (['grid', 'lights'].includes(weekend.phase)) return;
    if (weekend.phase === 'qualifying' && (weekend.inBox || me.pit !== null)) {
      weekend.backToBox();
      return;
    }
    const p = this.vehicle.body.translation();
    const here = this.track.project(p.x, p.z);
    this.timer.void();
    this.race.recovered(here?.s ?? this.lastS ?? 0);
    // Fora de corrida, voltar à pista também conserta. Na corrida o dano fica: os reparos chegam com os boxes.
    if (!this.race.active && (this.vehicle.damage.worst > 0 || this.vehicle.tyres.some((t) => t.flat))) this.service();
    if (here) this.placeAt(here.s, this.line.sample(this.line.offset, here.s) * 0.6);
    else this.placeAt(this.lastS ?? 0, 0);
  }

  placeAt(s, lateral) {
    placeOnTrack(this.vehicle, this.track, s, lateral);
    this.#replaced(s);
  }

  /** Diante da garagem, na diagonal. */
  park(slot) {
    const { pit } = this.track;
    parkInPits(this.vehicle, pit, slot);
    this.timer.void();
    this.#replaced(pit.trackS(garageOf(pit, slot).at));
  }

  #replaced(s) {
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
    this.weather.step(dt);
    this.recorder.step(dt, this.vehicle, this.race.cars);
    this.race.step(dt);
    const { here, pit, lapVoid } = this.race.me;
    this.here = here;
    if (!here) return;
    this.lastS = here.s;
    const speed = Math.abs(this.vehicle.telemetry.forward);
    if ((lapVoid || pit !== null) && this.timer.valid !== false) this.timer.void();
    const lap = this.timer.step(dt, here.s, speed);
    if (here.s < 30 && !this.race.active) this.race.solo.lapVoid = false;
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
    this.#effects(dt);
    const camera = this.settings.get(this.cameraSetting);
    this.view.cockpit.update(dt, { state, setup: this.vehicle.setup, timer: this.timer, trace: this.trace, vehicle: this.vehicle, race: this.race }, camera === 'cockpit' || camera === 'helmet');
  }

  #effects(dt) {
    const { replay, state, vehicle, race, graphics, weather } = this;
    const running = !replay || replay.playing;
    // A lista é a mesma entre quadros: cada carro guarda nela quantas partículas ainda deve soltar.
    if (this.effectCars?.length !== race.cars.length + 1 || this.effectCars[1] !== race.cars[0]) this.effectCars = [{ state }, ...race.cars];
    this.weatherView.update(dt, graphics.camera, running);
    this.particles.object.material.uniforms.height.value = graphics.renderer.domElement.height;
    this.particles.object.material.uniforms.light.value = 1 - 0.35 * weather.cloud;
    this.particles.update(Math.min(dt, 0.1), this.effectCars, graphics.camera, weather.water, running);
    if (running && !replay && vehicle.scraping > 9000 && state.forward > 25 && Math.random() < 0.5) this.particles.sparks(state.position, state.velocity, 2);
    this.lineView.update(replay ? 'off' : this.settings.get('racingLine'), this.here?.s, state.forward, Math.sqrt(vehicle.gripAt(45)));
  }

  dispose() {
    this.offInput();
    for (const off of this.offSettings) off();
    for (const view of [this.lineView, this.particles, this.weatherView]) view.dispose();
    this.graphics.scene.remove(this.lineView.object, this.particles.object);
    removeEventListener('click', this.retryGyro);
    this.gyro.disable();
    this.race.dispose();
    this.vehicle.dispose();
    this.graphics.scene.remove(this.view.object);
    this.view.dispose();
    super.dispose();
  }
}
