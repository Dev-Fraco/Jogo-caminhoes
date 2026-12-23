import { ROAD_HEAT, SKIES, VARIABLE_PHASE, WATER } from '../config/weather.js';
import { puddleAt } from './puddles.js';

/** Tempo da sessão: céu, chuva, temperaturas e a água acumulada na pista. Não desenha nada. */
export class Weather {
  /** @param {{ sky?: string, random?: () => number }} [options] sky: chave de WEATHER_OPTIONS */
  constructor({ sky = 'cloudy', random = Math.random } = {}) {
    this.random = random;
    this.start(sky);
  }

  /** Começa já no regime do céu escolhido: pista molhada se está chovendo. */
  start(option) {
    this.option = option;
    this.clock = 0;
    this.phases = this.#plan(option);
    this.phase = 0;
    const s = SKIES[this.phases[0].sky];
    Object.assign(this, { cloud: s.cloud, rain: s.rain, air: s.air });
    this.water = this.line = 0;
    if (s.rain) {
      this.water = Math.min(WATER.maximum, s.rain * WATER.perRain);
      this.line = this.water * WATER.lineShare;
    }
    this.road = this.#roadTarget();
  }

  #plan(option) {
    if (option !== 'variable') return [{ sky: option, until: Infinity }];
    const order = ['sun', 'cloudy', 'light', 'heavy'];
    let i = 1 + Math.floor(this.random() * 2);
    let t = 0;
    return Array.from({ length: 40 }, () => {
      t += VARIABLE_PHASE[0] + this.random() * (VARIABLE_PHASE[1] - VARIABLE_PHASE[0]);
      const phase = { sky: order[i], until: t };
      // O céu anda um passo por vez: de sol não se passa direto para temporal.
      const step = i === 0 ? 1 : i === 3 ? -1 : this.random() < 0.55 ? 1 : -1;
      i += step;
      return phase;
    });
  }

  get sky() {
    return this.phases[this.phase].sky;
  }

  /** Próxima mudança prevista: { sky, in: segundos } ou null. */
  get forecast() {
    const next = this.phases[this.phase + 1];
    return next ? { sky: next.sky, in: Math.max(0, this.phases[this.phase].until - this.clock) } : null;
  }

  /** Direção de prova declara pista molhada. */
  get wet() {
    return this.line > WATER.declared || this.rain > 1;
  }

  #roadTarget() {
    return this.air + (this.rain > 0.3 ? ROAD_HEAT.rain : ROAD_HEAT.sun * (1 - 0.8 * this.cloud));
  }

  step(dt) {
    this.clock += dt;
    while (this.phase < this.phases.length - 1 && this.clock > this.phases[this.phase].until) this.phase += 1;
    const target = SKIES[this.sky];
    const k = Math.min(1, dt / 18);
    this.cloud += (target.cloud - this.cloud) * k;
    this.rain += (target.rain - this.rain) * k;
    if (this.rain < 0.02 && target.rain === 0) this.rain = 0;
    this.air += (target.air - this.air) * Math.min(1, dt / 90);
    this.road += (this.#roadTarget() - this.road) * Math.min(1, dt / ROAD_HEAT.time);
    const equilibrium = Math.min(WATER.maximum, this.rain * WATER.perRain);
    const dry = WATER.drySun + (WATER.dryCloud - WATER.drySun) * this.cloud;
    const settle = (value, goal, speed) => {
      const next = value + ((goal - value) * dt) / (goal > value ? WATER.fill : dry / speed);
      return next < 0.002 && goal === 0 ? 0 : next;
    };
    this.water = settle(this.water, equilibrium, 1);
    this.line = Math.min(this.water, settle(this.line, equilibrium * WATER.lineShare, WATER.lineDry));
  }

  /** Lâmina de água (mm) sob um ponto. `offline`: 0 no trilho dos carros, 1 fora dele. */
  waterAt(offline, x, z) {
    if (this.water === 0) return 0;
    const film = this.line + (this.water - this.line) * offline;
    return film * (0.7 + WATER.puddle * puddleAt(x, z) * Math.min(1, film));
  }
}

/** Pista seca e nublada, para ensaios e para o que não tem clima próprio. */
export const DRY = Object.freeze({ water: 0, line: 0, rain: 0, cloud: 0.5, air: 22, road: 34, wet: false, forecast: null, sky: 'cloudy', waterAt: () => 0, step() {} });
