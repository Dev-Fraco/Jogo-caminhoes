import { ENGINE_BASES, SOUND_RATE, engineWeights } from './synth.js';

const SMOOTH = 0.02; // s: transição de cada valor, para não estalar

/** Sons de um carro, todos comandados pelo estado da simulação. Funciona em AudioContext e OfflineAudioContext. */
export class CarSound {
  constructor(context, output, sounds) {
    this.context = context;
    const gain = (value = 0, to = null) => {
      const node = context.createGain();
      node.gain.value = value;
      if (to) node.connect(to);
      return node;
    };
    const filter = (type, frequency, q, to) => {
      const node = context.createBiquadFilter();
      Object.assign(node, { type });
      node.frequency.value = frequency;
      node.Q.value = q;
      node.connect(to);
      return node;
    };
    const loop = (data, to, rate = 1) => {
      const buffer = context.createBuffer(1, data.length, SOUND_RATE);
      buffer.copyToChannel(data, 0);
      const source = context.createBufferSource();
      Object.assign(source, { buffer, loop: true });
      source.playbackRate.value = rate;
      source.connect(to);
      source.start();
      return source;
    };
    // De dentro do carro o ronco chega abafado pela estrutura; de fora, aberto.
    this.tone = filter('lowpass', 9000, 0.5, output);
    this.engine = gain(0, this.tone);
    this.layers = ['loaded', 'coasting'].map((kind) => {
      const mix = gain(0, this.engine);
      return { mix, loops: ENGINE_BASES.map((rpm, i) => {
        const level = gain(0, mix);
        return { rpm, level, source: loop(sounds[kind][i], level) };
      }) };
    });
    const noisy = (type, frequency, q, rate, data) => {
      const level = gain(0, output);
      const shape = filter(type, frequency, q, level);
      return { level, shape, source: loop(data, shape, rate) };
    };
    this.wind = noisy('lowpass', 500, 0.3, 1, sounds.noise);
    this.road = noisy('lowpass', 160, 0.6, 0.6, sounds.road);
    this.skid = noisy('bandpass', 950, 3.2, 1, sounds.skid);
    // Zebra: batida grave na frequência em que a roda cruza os dentes.
    this.kerbLevel = gain(0, output);
    this.kerb = context.createOscillator();
    this.kerb.type = 'square';
    this.kerb.connect(filter('lowpass', 240, 0.8, this.kerbLevel));
    this.kerb.start();
    // Gemido das engrenagens, ouvido de dentro.
    this.gearLevel = gain(0, output);
    this.gears = context.createOscillator();
    this.gears.type = 'triangle';
    this.gears.connect(this.gearLevel);
    this.gears.start();
    this.output = output;
    this.noise = sounds.noise;
    this.weights = new Float32Array(ENGINE_BASES.length);
  }

  #to(param, value, time = SMOOTH) {
    param.setTargetAtTime(value, this.context.currentTime, time);
  }

  /**
   * @param {object} state estado do carro (src/render/carState.js)
   * @param {{ onboard?: boolean, doppler?: number, muted?: boolean }} view
   */
  update(state, { onboard = true, doppler = 1, muted = false } = {}) {
    const k = muted ? 0 : 1;
    // O corte de giro e a troca de marcha tiram a carga de verdade; aqui só se ouve o resultado.
    const load = state.cut ? 0.1 : state.shift > 0 ? 0 : Math.min(1, state.load);
    const speed = state.velocity.length();
    engineWeights(state.rpm, this.weights);
    this.layers.forEach(({ mix, loops }, i) => {
      this.#to(mix.gain, i === 0 ? Math.sqrt(load) : Math.sqrt(1 - load) * 0.55, 0.012);
      loops.forEach((l, j) => {
        this.#to(l.level.gain, this.weights[j]);
        this.#to(l.source.playbackRate, (state.rpm / l.rpm) * doppler, 0.012);
      });
    });
    const revs = Math.min(1, state.rpm / 12500);
    this.#to(this.engine.gain, k * (0.12 + 0.3 * revs));
    this.#to(this.tone.frequency, onboard ? 2600 + 3800 * load : 10500);
    this.#to(this.wind.level.gain, k * (onboard ? 0.4 : 0.12) * Math.min(1, speed / 90) ** 2, 0.08);
    this.#to(this.wind.shape.frequency, 260 + speed * 13, 0.08);
    this.#to(this.road.level.gain, k * (onboard ? 0.22 : 0.05) * Math.min(1, speed / 50), 0.08);
    this.#to(this.skid.level.gain, k * 0.5 * Math.min(1, state.slide * 1.1) * Math.min(1, speed / 8), 0.03);
    this.#to(this.skid.shape.frequency, 780 + Math.min(500, state.slide * 260), 0.05);
    this.#to(this.kerb.frequency, Math.min(160, Math.max(12, speed / 0.5)));
    this.#to(this.kerbLevel.gain, k * 0.5 * Math.min(1, state.kerb * 1.6) * Math.min(1, speed / 10), 0.015);
    this.#to(this.gears.frequency, Math.max(60, Math.abs(state.forward) * 34));
    this.#to(this.gearLevel.gain, k * (onboard ? 0.016 : 0.002) * Math.min(1, speed / 25));
  }

  /** Batida: ruído grave curto, conforme a força do impacto (N). */
  hit(force) {
    const { context } = this;
    const size = Math.min(1, Math.max(0, Math.log10(force / 3000) / 2));
    if (size <= 0) return;
    const level = context.createGain();
    const now = context.currentTime;
    level.gain.setValueAtTime(size, now);
    level.gain.exponentialRampToValueAtTime(0.001, now + 0.25 + size * 0.4);
    const shape = context.createBiquadFilter();
    shape.type = 'lowpass';
    shape.frequency.value = 300 + size * 1400;
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, this.noise.length, SOUND_RATE);
    source.buffer.copyToChannel(this.noise, 0);
    source.connect(shape).connect(level).connect(this.output);
    source.start(now, Math.random());
    source.stop(now + 0.8);
  }
}
