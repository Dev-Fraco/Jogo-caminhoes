import { racingPaths, RaceDriver } from '../../ai/RaceDriver.js';
import { DIFFICULTY } from '../../config/race.js';
import { TEAMS, liveryOf } from '../../config/teams.js';
import { Entrant } from '../../race/Entrant.js';
import { RaceWeekend } from '../../race/RaceWeekend.js';
import { FieldView } from '../../render/FieldView.js';
import { createCarState, readVehicle } from '../../render/carState.js';
import { placeOnTrack } from '../../track/placeOnTrack.js';
import { Vehicle } from '../../vehicle/Vehicle.js';

/** "equipe:piloto" → equipe e piloto. */
export function pickSeat(id) {
  const [team, index] = id.split(':');
  const found = TEAMS.find((t) => t.id === team) ?? TEAMS[0];
  return { team: found, driver: found.drivers[Number(index)] ?? found.drivers[0] };
}

/** Liga as regras de corrida ao cenário: cria os adversários, dá comandos a cada um e desenha todos. */
export class RaceDirector {
  constructor(scene) {
    this.scene = scene;
    const { track, bus } = scene;
    this.rivals = [];
    /** Um por adversário: `state` para desenho e som, `hidden` quando está fora da pista. */
    this.cars = [];
    this.weekend = new RaceWeekend({
      track, bus, random: Math.random,
      place: (e, s, lateral) => {
        if (!e.player) placeOnTrack(e.vehicle, track, s, lateral);
        else {
          scene.placeAt(s, lateral);
          scene.timer.reset();
        }
      },
    });
  }

  get active() {
    return this.weekend.phase !== 'idle';
  }

  get player() {
    return this.weekend.player;
  }

  /** @param {{ laps: number, difficulty: string, qualifying: boolean, start: string, opponents: number, seat: string }} options */
  start({ opponents, seat, ...format }) {
    const { scene } = this;
    this.#clear();
    const mine = pickSeat(seat);
    const { grip, lapses } = DIFFICULTY[format.difficulty];
    const { airDensity, track, physics, line } = scene;
    this.paths ??= racingPaths(track, line);
    const own = line.speed; // os pilotos recalculam velocidades sobre a mesma linha
    const seats = TEAMS.flatMap((team) => team.drivers.map((driver) => ({ team, driver }))).filter(({ driver }) => driver !== mine.driver);
    // Com menos carros, saem pilotos espalhados pelo grid, não só os últimos.
    const chosen = seats.filter((_, i) => Math.floor(((i + 1) * opponents) / seats.length) > Math.floor((i * opponents) / seats.length));
    const surfaceAt = (x, z) => track.surfaceAt(x, z);
    const seed = Math.floor(Math.random() * 1e6);
    this.rivals = chosen.map(({ team, driver }, i) => new Entrant({
      team, driver,
      vehicle: new Vehicle(physics, { airDensity, surfaceAt, power: team.power, downforce: team.downforce, rays: 1 }),
      ai: new RaceDriver(this.paths, { skill: driver.skill, grip, lapses, airDensity, seed: seed + i * 7919 }),
    }));
    scene.setSeat(mine);
    const player = new Entrant({ ...mine, vehicle: scene.vehicle, player: true, ai: new RaceDriver(this.paths, { skill: 0.9, grip, airDensity, seed }) });
    line.speed = own;
    this.view = new FieldView({ liveries: this.rivals.map((e) => liveryOf(e.team, e.driver)), quality: scene.graphics.quality });
    scene.graphics.scene.add(this.view.object);
    this.cars = this.rivals.map((entrant) => ({ entrant, state: createCarState(), hidden: false }));
    scene.autopilot = false;
    this.weekend.begin([...this.rivals, player], format);
  }

  /** Comandos de todos, antes de a física calcular as forças do passo. */
  drive(dt) {
    const { weekend, scene } = this;
    const racing = weekend.phase === 'race';
    for (const e of weekend.entrants) {
      if (e.out) continue;
      const { controls } = e.vehicle;
      const held = weekend.holds(e);
      if (e.player) {
        if (held && scene.settings.get('launchAssist')) Object.assign(scene.input.step(dt, e.vehicle), { throttle: 0, brake: 1 });
        else if (!this.#guided(e)) scene.input.step(dt, e.vehicle);
        else if (held) Object.assign(controls, { steer: 0, throttle: 0, brake: 1 });
        else this.#robot(dt, e, racing);
      } else if (held) Object.assign(controls, { steer: 0, throttle: 0, brake: 1 });
      else this.#robot(dt, e, racing);
    }
  }

  /** Depois da bandeirada, ou com o piloto automático ligado, o carro do jogador anda sozinho. */
  #guided(e) {
    return this.scene.autopilot || e.finished || this.weekend.phase === 'over';
  }

  #robot(dt, e, racing) {
    e.ai.think(dt, e, this.weekend.entrants, racing && !e.finished, this.weekend.caution);
    e.ai.drive(dt, e.vehicle, e.here);
    if (e.finished) {
      e.vehicle.controls.throttle = Math.min(e.vehicle.controls.throttle, e.speed > 45 ? 0 : 0.6); // volta de desaceleração
    }
  }

  step(dt) {
    this.weekend.step(dt);
  }

  /** Estados para desenho, ao vivo. No replay quem preenche é o gravador. */
  read(alpha) {
    for (const car of this.cars) {
      car.hidden = car.entrant.out;
      if (!car.hidden) readVehicle(car.state, car.entrant.vehicle, alpha);
    }
  }

  sync() {
    this.view?.sync(this.cars, this.scene.graphics.camera);
  }

  /** O jogador voltou à pista pelo botão. */
  recovered(s) {
    this.player?.replaced(s, this.scene.track);
  }

  stop() {
    this.weekend.abandon();
    this.#clear();
  }

  #clear() {
    for (const e of this.rivals) e.vehicle.dispose();
    this.view?.dispose();
    this.view = null;
    this.rivals = [];
    this.cars = [];
    this.scene.recorder.clear();
  }

  dispose() {
    this.#clear();
  }
}
