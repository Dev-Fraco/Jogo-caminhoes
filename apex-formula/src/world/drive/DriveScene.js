import { airDensityAt } from '../../config/physics.js';
import { LIVERIES } from '../../config/teams.js';
import { DriverInput } from '../../input/DriverInput.js';
import { LapTimer } from '../../race/LapTimer.js';
import { CarView } from '../../render/CarView.js';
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

  constructor({ settings, bus, ...options }) {
    super(options);
    this.settings = settings;
    this.bus = bus;
    this.input = new DriverInput();
    this.autopilot = false;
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

    // Os comandos são lidos antes de o carro calcular as forças do mesmo passo.
    this.offInput = physics.addForce((dt) => {
      if (this.autopilot) this.driver.drive(dt, this.vehicle);
      else this.input.step(dt, this.vehicle);
    });
    this.vehicle = new Vehicle(physics, { airDensity, surfaceAt: (x, z) => track.surfaceAt(x, z) });
    this.view = new CarView({ livery: LIVERIES.solara, quality: graphics.quality, detail: DETAIL[graphics.level] });
    graphics.scene.add(this.view.object);
    this.offSettings = this.bus.on('settings:changed', () => this.#syncAssists());
    this.#syncAssists();
    this.toGrid();
  }

  #syncAssists() {
    for (const id of ['traction', 'abs', 'automatic']) this.vehicle.assists[id] = this.settings.get(id);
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
    this.bus.emit('drive:placed', {});
  }

  fixedUpdate(dt) {
    const p = this.vehicle.body.translation();
    const here = this.track.project(p.x, p.z);
    this.here = here;
    if (!here) return;
    this.lastS = here.s;
    this.timer.step(dt, here.s, Math.abs(this.vehicle.telemetry.forward));
  }

  update(dt, alpha) {
    super.update(dt, alpha);
    this.view.sync(this.vehicle, alpha);
  }

  dispose() {
    this.offInput();
    this.offSettings();
    this.vehicle.dispose();
    this.graphics.scene.remove(this.view.object);
    this.view.dispose();
    super.dispose();
  }
}
