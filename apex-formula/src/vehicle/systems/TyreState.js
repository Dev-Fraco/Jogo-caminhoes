import { COMPOUNDS, TYRE_MODEL, WET_SURFACE } from '../../config/tyres.js';
import { lookup } from './curves.js';

const KELVIN = 273.15;

/**
 * Estado de um pneu: temperatura da banda e da carcaça, pressão, desgaste e furo. Lê o trabalho que a física já
 * calculou (força × escorregamento) e devolve um multiplicador de aderência.
 */
export class TyreState {
  constructor(front) {
    this.front = front;
    this.fit('medium', 1.5);
  }

  /** Monta um pneu novo, saindo da manta. `pressure`: bar com o pneu na temperatura da manta. */
  fit(compound, pressure) {
    this.compound = compound;
    this.spec = COMPOUNDS[compound];
    this.rain = compound === 'intermediate' || compound === 'wet';
    this.blanket = TYRE_MODEL.blanket[this.rain ? 'rain' : 'slick'];
    this.surface = this.core = this.blanket;
    this.setting = pressure;
    this.wear = 0;
    this.flat = false;
    this.#evaluate();
  }

  setPressure(pressure) {
    this.setting = pressure;
    this.#evaluate();
  }

  puncture() {
    this.flat = true;
    this.#evaluate();
  }

  /**
   * @param {number} power potência do escorregamento (W)
   * @param {number} disc temperatura do disco de freio
   * @param {number} rate multiplicador de desgaste escolhido pelo jogador
   */
  update(dt, power, load, speed, water, air, road, disc, rate) {
    const m = TYRE_MODEL;
    const { spec } = this;
    const wet = 1 + m.waterCooling * Math.min(1, water);
    const heat = m.slipShare * spec.heat * power;
    const toAir = (m.air + m.airPerSpeed * speed) * wet * (this.surface - air);
    const toRoad = m.road * load * wet * (this.surface - (water > 0.05 ? air : road));
    const inside = m.conduction * (this.surface - this.core);
    this.surface += ((heat - toAir - toRoad - inside) * dt) / m.tread;
    this.core += ((m.flex * load * speed + inside + m.brake * (disc - this.core) - m.rim * (this.core - air) * (8 + speed)) * dt) / m.carcass;
    if (rate > 0) {
      const hot = Math.max(0, this.temperature - spec.window[1]);
      this.wear = Math.min(1, this.wear + ((power * dt * rate) / (spec.life * 1e6)) * (1 + m.hotWear * hot));
    }
    this.#evaluate();
  }

  get temperature() {
    const k = TYRE_MODEL.surfaceWeight;
    return this.surface * k + this.core * (1 - k);
  }

  #evaluate() {
    const m = TYRE_MODEL;
    const { spec } = this;
    this.pressure = this.flat ? 0 : (this.setting * (this.core + KELVIN)) / (this.blanket + KELVIN);
    const t = this.temperature;
    const [cold, hot] = spec.window;
    const off = t < cold ? (cold - t) / m.coldScale : t > hot ? (t - hot) / m.hotScale : 0;
    const ideal = m.idealPressure[this.front ? 'front' : 'rear'];
    const error = this.flat ? 0 : (this.pressure - ideal) / ideal;
    const worn = m.wearLoss * this.wear + m.cliffLoss * Math.max(0, (this.wear - m.cliff) / (1 - m.cliff));
    this.condition = spec.grip * Math.max(m.minimum, 1 - off * off) * (1 - m.pressureLoss * error * error) * (1 - worn) * (this.flat ? m.flat.grip : 1);
  }

  /** Aderência com `water` mm de água neste piso, relativa ao pneu de referência em asfalto seco. */
  grip(water, speed, surface) {
    if (water < 0.004) return this.condition * (this.rain ? this.spec.water[0][1] : 1);
    const film = lookup(this.spec.water, water);
    // Aquaplanagem: a velocidade em que o pneu flutua cai com a raiz da lâmina de água.
    const limit = this.spec.plane / Math.sqrt(Math.max(0.05, water));
    const floating = Math.min(1, Math.max(0, (speed - limit) / 30));
    const slippery = 1 + (WET_SURFACE[surface] - 1) * Math.min(1, water * 5);
    return this.condition * film * (1 - 0.55 * floating) * slippery;
  }
}
