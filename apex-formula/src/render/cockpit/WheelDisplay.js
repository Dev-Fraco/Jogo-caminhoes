import { CanvasTexture, SRGBColorSpace } from 'three';
import { ADJUSTERS } from '../../config/wheelControls.js';
import { formatLap } from '../../race/LapTimer.js';

const [W, H] = [640, 358];
const FONT = '"Arial Narrow", Arial, sans-serif';
const number = (v, d = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Tela do volante. Só mostra o que a simulação calcula; sistemas de etapas futuras aparecem apagados, sem número. */
export class WheelDisplay {
  constructor() {
    this.canvas = document.createElement('canvas');
    [this.canvas.width, this.canvas.height] = [W, H];
    this.g = this.canvas.getContext('2d');
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.page = 0;
    this.selected = 0;
    this.notice = null;
    this.age = Infinity;
  }

  /** Aviso grande por alguns segundos. */
  say(title, detail = '') {
    this.notice = { title, detail, time: 1.8 };
    this.age = Infinity;
  }

  #text(value, x, y, size, { color = '#fff', align = 'left', weight = 700 } = {}) {
    const { g } = this;
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(value, x, y);
  }

  /** @param {{ state: object, setup: object, timer: object, trace: object }} data */
  update(dt, data, rate = 15) {
    if (this.notice && (this.notice.time -= dt) <= 0) this.notice = null;
    this.age += dt;
    if (this.age < 1 / rate) return;
    this.age = 0;
    const { g } = this;
    g.fillStyle = '#05070a';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    if (this.notice) this.#drawNotice();
    else if (this.page === 0) this.#race(data);
    else this.#car(data);
    this.texture.needsUpdate = true;
  }

  #cell(x, y, w, h, label, value, color = '#fff') {
    const { g } = this;
    g.fillStyle = '#12161c';
    g.fillRect(x, y, w, h);
    this.#text(label, x + 10, y + 24, 20, { color: '#8c97a3', weight: 600 });
    this.#text(value, x + w - 10, y + h - 12, 34, { align: 'right', color });
  }

  #race({ state, setup, timer, trace }) {
    const gear = state.gear < 0 ? 'R' : state.gear === 0 ? 'N' : String(state.gear);
    this.#text(gear, W / 2, 178, 215, { align: 'center', weight: 800, color: state.shift ? '#ffd23f' : '#fff' });
    this.#text(number(Math.abs(state.forward) * 3.6), W / 2, 282, 104, { align: 'center' });
    this.#text('km/h', W / 2, 310, 22, { align: 'center', color: '#8c97a3' });
    const delta = trace?.delta ?? null;
    this.#cell(8, 8, 206, 82, 'VOLTA', timer.valid === false ? 'ANULADA' : formatLap(timer.time));
    this.#cell(8, 98, 206, 82, 'MELHOR', formatLap(timer.best), '#c9a6ff');
    this.#cell(8, 188, 206, 82, 'DIFERENÇA', delta === null ? '–' : `${delta > 0 ? '+' : '−'}${number(Math.abs(delta), 2)}`, delta === null ? '#fff' : delta > 0 ? '#ffb020' : '#46e06c');
    ADJUSTERS.forEach((a, i) => this.#cell(W - 214, 8 + i * 90, 206, 82, a.short, a.brief(setup[a.key]), i === this.selected ? '#ffd23f' : '#fff'));
    this.#footer(state);
  }

  /** Faixa de baixo: rotação e indicadores. Bateria, DRS e temperaturas acendem quando esses sistemas existirem. */
  #footer(state) {
    const { g } = this;
    const from = 4000;
    const part = Math.min(1, Math.max(0, (state.rpm - from) / (12500 - from)));
    g.fillStyle = '#12161c';
    g.fillRect(8, 326, W - 16, 24);
    g.fillStyle = part > 0.93 ? '#4d8dff' : part > 0.8 ? '#ff4a3d' : '#46e06c';
    g.fillRect(8, 326, (W - 16) * part, 24);
    this.#text(number(Math.round(state.rpm / 50) * 50), W - 18, 345, 20, { align: 'right' });
    ['BAT', 'DRS', 'TEMP'].forEach((v, i) => this.#text(v, 14 + i * 66, 312, 22, { color: '#39424d' }));
    if (state.kerb) this.#text('ZEBRA', W - 14, 312, 22, { align: 'right', color: '#ffb020' });
  }

  #car({ state, setup, trace }) {
    this.#text('CARRO', 14, 36, 28, { color: '#8c97a3' });
    // Aderência em uso nos quatro pneus, na posição em que ficam no carro.
    const { g } = this;
    state.wheels.forEach((w, i) => {
      const [x, y] = [i % 2 ? 190 : 60, i < 2 ? 60 : 190];
      g.fillStyle = '#12161c';
      g.fillRect(x, y, 70, 104);
      const u = Math.min(1.5, w.use) / 1.5;
      g.fillStyle = w.use > 1.25 ? '#ff4a3d' : w.use > 0.85 ? '#ffc42e' : '#46e06c';
      g.fillRect(x, y + 104 * (1 - u), 70, 104 * u);
      this.#text(`${Math.round(w.use * 100)}`, x + 35, y + 62, 30, { align: 'center' });
    });
    const rows = [
      ['Velocidade máxima', `${number((trace?.topSpeed ?? 0) * 3.6)} km/h`],
      ['Força lateral', `${number(Math.abs(state.accelLat) / 9.81, 1)} g`],
      ['Força em reta', `${number(state.accelLong / 9.81, 1)} g`],
      ...ADJUSTERS.map((a) => [a.label, a.brief(setup[a.key])]),
    ];
    rows.forEach(([k, v], i) => {
      this.#text(k, 300, 60 + i * 44, 25, { color: i === this.selected + 3 ? '#ffd23f' : '#aab4bf', weight: 600 });
      this.#text(v, W - 14, 60 + i * 44, 30, { align: 'right' });
    });
    this.#footer(state);
  }

  #drawNotice() {
    this.g.fillStyle = '#ffd23f';
    this.g.fillRect(0, 0, W, H);
    this.#text(this.notice.title, W / 2, 130, 58, { align: 'center', color: '#0b0d10' });
    let size = 74;
    this.g.font = `800 ${size}px ${FONT}`;
    const width = this.g.measureText(this.notice.detail).width;
    if (width > W - 40) size *= (W - 40) / width;
    this.#text(this.notice.detail, W / 2, 240, size, { align: 'center', color: '#0b0d10', weight: 800 });
  }

  dispose() {
    this.texture.dispose();
  }
}
