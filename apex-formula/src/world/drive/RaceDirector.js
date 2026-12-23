import { racingPaths, RaceDriver } from '../../ai/RaceDriver.js';
import { DIFFICULTY } from '../../config/race.js';
import { TEAMS, liveryOf } from '../../config/teams.js';
import { RaceControl } from '../../race/RaceControl.js';
import { planFailures } from '../../race/reliability.js';
import { chooseCompound, fuelFor } from '../../race/strategy.js';
import { Entrant } from '../../race/Entrant.js';
import { RaceWeekend } from '../../race/RaceWeekend.js';
import { FieldView } from '../../render/FieldView.js';
import { createCarState, readVehicle } from '../../render/carState.js';
import { pilot } from '../../ai/pilot.js';
import { parkInPits, placeOnTrack, setRolling } from '../../track/placeOnTrack.js';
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
    this.control = new RaceControl({ track, bus, weather: scene.weather });
    /** O carro do jogador na pista livre, para vácuo, DRS e limites valerem também fora de corrida. */
    this.solo = Object.assign(new Entrant({ vehicle: scene.vehicle, player: true, driver: {}, team: {}, ai: null }), { progress: 0 });
    this.weekend = new RaceWeekend({
      track, bus, random: Math.random,
      park: (e, slot) => (e.player ? scene.park(slot) : parkInPits(e.vehicle, track.pit, slot)),
      place: (e, s, lateral, speed = 0) => {
        if (!e.player) {
          placeOnTrack(e.vehicle, track, s, lateral);
          if (speed) setRolling(e.vehicle, speed);
        } else {
          scene.placeAt(s, lateral);
          scene.timer.reset();
        }
      },
      prepare: (e, session) => this.#prepare(e, session),
    });
  }

  get active() {
    return this.weekend.phase !== 'idle';
  }

  get player() {
    return this.weekend.player;
  }

  /** Pneus, tanque e bateria antes de cada sessão. O jogador pode ter escolhido os seus. */
  #prepare(e, session) {
    const { scene, format } = this;
    const { settings, weather } = scene;
    const get = (key) => settings.get(key);
    const laps = session === 'race' ? format.laps : 4;
    const auto = chooseCompound({ laps, wear: get('tyreWear'), weather, session, random: e.player ? () => 0.1 : Math.random });
    e.vehicle.wearRate = get('tyreWear');
    e.vehicle.useFuel = get('fuelUse');
    e.vehicle.damage.level = get('damage');
    e.vehicle.service({ compound: e.player && get('tyreChoice') !== 'auto' ? get('tyreChoice') : auto, fuel: get('fuelUse') ? fuelFor(laps) : undefined, charge: 1 });
  }

  /** @param {{ laps: number, difficulty: string, qualifying: string, start: string, opponents: number, seat: string }} options */
  start({ opponents, seat, ...format }) {
    const { scene } = this;
    this.#clear();
    this.format = format;
    scene.weather.start(scene.settings.get('weather'));
    scene.airChanged();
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
      vehicle: new Vehicle(physics, { airDensity, surfaceAt, power: team.power, downforce: team.downforce, rays: 1, weather: scene.weather }),
      ai: new RaceDriver(this.paths, { skill: driver.skill, grip, lapses, airDensity, seed: seed + i * 7919 }),
    }));
    scene.setSeat(mine);
    const player = new Entrant({ ...mine, vehicle: scene.vehicle, player: true, ai: new RaceDriver(this.paths, { skill: 0.9, grip, airDensity, seed }) });
    line.speed = own;
    this.view = new FieldView({ liveries: this.rivals.map((e) => liveryOf(e.team, e.driver)), quality: scene.graphics.quality });
    scene.graphics.scene.add(this.view.object);
    this.cars = this.rivals.map((entrant) => ({ entrant, state: createCarState(), hidden: false }));
    scene.autopilot = false;
    this.control.reset();
    this.control.enabled = scene.settings.get('raceRules');
    planFailures([...this.rivals, player], { laps: format.laps, damage: scene.settings.get('damage') });
    this.weekend.begin([...this.rivals, player], format);
  }

  /** Comandos de todos, antes de a física calcular as forças do passo. */
  drive(dt) {
    const { weekend, scene } = this;
    for (const e of weekend.entrants) {
      if (e.out) {
        if (e.player) Object.assign(e.vehicle.controls, { steer: 0, throttle: 0, brake: 1 });
        continue;
      }
      const { controls } = e.vehicle;
      const held = weekend.holds(e);
      if (e.player) {
        if (held && scene.settings.get('launchAssist')) Object.assign(scene.playerStep(dt), { throttle: 0, brake: 1 });
        else if (!this.#guided(e)) scene.playerStep(dt);
        else if (held) Object.assign(controls, { steer: 0, throttle: 0, brake: 1 });
        else this.#robot(dt, e);
      } else if (held) Object.assign(controls, { steer: 0, throttle: 0, brake: 1 });
      else this.#robot(dt, e);
    }
  }

  /** Depois da bandeirada, na faixa de boxes ou com o piloto automático ligado, o carro do jogador anda sozinho. */
  #guided(e) {
    return this.scene.autopilot || e.finished || Boolean(e.run?.pit.mode) || this.weekend.phase === 'over';
  }

  #robot(dt, e) {
    pilot(dt, e, this.weekend);
    if (e.finished) {
      e.vehicle.controls.throttle = Math.min(e.vehicle.controls.throttle, e.speed > 45 ? 0 : 0.6); // volta de desaceleração
    }
  }

  /** Adianta a classificação, tempo e pista incluídos, com o jogador parado na garagem. */
  skipTime(seconds) {
    const { weather } = this.scene;
    const skipped = this.weekend.skipTime(seconds);
    for (let t = 0; t < skipped; t += 0.5) weather.step(0.5);
    return skipped;
  }

  step(dt) {
    const { weekend, scene, solo } = this;
    weekend.step(dt);
    if (this.active) this.control.step(dt, weekend.entrants, weekend);
    else {
      solo.vehicle = scene.vehicle;
      solo.observe(dt, scene.track, 0);
      this.control.step(dt, [solo]);
    }
    const { line } = scene;
    if (this.me.drs) this.me.drs.automatic = scene.settings.get('autoDrs') || this.#guided(this.me);
    for (const e of this.active ? weekend.entrants : [solo]) {
      // O trilho seco tem cerca de 2,5 m de meia largura em torno da linha de corrida.
      if (!e.out && e.here && e.pit === null) e.vehicle.offline = Math.min(1, Math.max(0, (Math.abs(e.here.lateral - line.sample(line.offset, e.here.s)) - 1.2) / 2.3));
    }
  }

  /** Quem o jogador é agora, em corrida ou na pista livre. */
  get me() {
    return this.player ?? this.solo;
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
    if (!this.active) this.solo.s = null;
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
    this.control.dispose();
    this.#clear();
  }
}
