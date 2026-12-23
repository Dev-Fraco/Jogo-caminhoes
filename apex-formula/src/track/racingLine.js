/**
 * Linha de corrida e perfil de velocidade calculados a partir das medidas da pista.
 *
 * Linha: minimiza a variação de direção (curvatura ao quadrado) dentro das bordas, por relaxação em várias escalas.
 * Velocidade: em cada ponto, a maior que os pneus sustentam na curva (contando pressão aerodinâmica, rampa e
 * inclinação), depois limitada pelo que dá para frear antes e acelerar depois.
 */
/** Largura (m) da faixa das linhas laterais. */
const STRIP = 2.4;

export class RacingLine {
  /**
   * @param {import('./TrackData.js').TrackData} track
   * @param {{ margin?: number, spacing?: number, strip?: 'left' | 'right' }} [options] margin: distância do eixo do carro até a borda (m);
   *   strip: usa só uma faixa junto a uma das bordas, para disputar posição lado a lado
   */
  constructor(track, { margin = 1.15, spacing = 4, strip = null } = {}) {
    this.track = track;
    this.count = Math.round(track.length / spacing);
    this.step = track.length / this.count;
    const n = this.count;
    this.offset = new Float64Array(n);
    this.max = new Float64Array(n);
    this.min = new Float64Array(n);
    this.cx = new Float64Array(n);
    this.cz = new Float64Array(n);
    this.nx = new Float64Array(n);
    this.nz = new Float64Array(n);
    const f = {};
    for (let i = 0; i < n; i += 1) {
      track.at(i * this.step, f);
      this.cx[i] = f.x;
      this.cz[i] = f.z;
      this.nx[i] = f.tz; // esquerda
      this.nz[i] = -f.tx;
      // O alargamento da saída dos boxes é asfalto, mas não é pista: a linha usa no máximo 9 m do eixo.
      this.max[i] = Math.min(f.left, 9) - margin;
      this.min[i] = -Math.min(f.right, 9) + margin;
    }
    this.#limitToPitExit(margin);
    for (let i = 0; i < n; i += 1) {
      const width = Math.min(STRIP, (this.max[i] - this.min[i]) * 0.45);
      if (strip === 'left') this.min[i] = this.max[i] - width;
      if (strip === 'right') this.max[i] = this.min[i] + width;
    }
    for (const stride of [32, 16, 8, 4, 2, 1]) this.#relax(stride, stride === 1 ? 300 : 400);
    this.#measure();
  }

  #limitToPitExit(margin) {
    const { start, offsets, step } = this.track.pitExitLine;
    for (let i = 0; i < this.count; i += 1) {
      const k = (i * this.step - start) / step;
      if (k < 0 || k > offsets.length - 1) continue;
      const j = Math.min(offsets.length - 2, Math.floor(k));
      this.max[i] = Math.min(this.max[i], offsets[j] + (offsets[j + 1] - offsets[j]) * (k - j) - margin);
    }
  }

  /** Aproxima cada ponto da reta entre os vizinhos a `stride` pontos de distância, ponderando pela segunda vizinhança. */
  #relax(stride, passes) {
    const { count: n, offset, nx, nz, cx, cz } = this;
    const x = (i) => cx[i] + nx[i] * offset[i];
    const z = (i) => cz[i] + nz[i] * offset[i];
    for (let pass = 0; pass < passes; pass += 1) {
      for (let i = 0; i < n; i += 1) {
        const [a, b, c, d] = [(i + n - 2 * stride) % n, (i + n - stride) % n, (i + stride) % n, (i + 2 * stride) % n];
        // Mínimo local da soma dos quadrados da segunda diferença nos três pontos que envolvem i.
        const tx = (4 * (x(b) + x(c)) - x(a) - x(d)) / 6;
        const tz = (4 * (z(b) + z(c)) - z(a) - z(d)) / 6;
        const want = (tx - cx[i]) * nx[i] + (tz - cz[i]) * nz[i];
        offset[i] = Math.min(this.max[i], Math.max(this.min[i], offset[i] + (want - offset[i]) * 0.8));
      }
    }
  }

  #measure() {
    const { count: n } = this;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    this.y = new Float64Array(n);
    this.curvature = new Float64Array(n); // positiva = curva para a esquerda
    this.camber = new Float64Array(n);
    this.segment = new Float64Array(n);
    const f = {};
    for (let i = 0; i < n; i += 1) {
      this.x[i] = this.cx[i] + this.nx[i] * this.offset[i];
      this.z[i] = this.cz[i] + this.nz[i] * this.offset[i];
      this.y[i] = this.track.roadHeight(i * this.step, this.offset[i]);
      this.camber[i] = this.track.at(i * this.step, f).camber;
    }
    for (let i = 0; i < n; i += 1) {
      const [a, b] = [(i + n - 1) % n, (i + 1) % n];
      const [ux, uz] = [this.x[i] - this.x[a], this.z[i] - this.z[a]];
      const [vx, vz] = [this.x[b] - this.x[i], this.z[b] - this.z[i]];
      const [lu, lv] = [Math.hypot(ux, uz), Math.hypot(vx, vz)];
      this.segment[i] = lv;
      this.curvature[i] = (uz * vx - ux * vz) / (lu * lv * ((lu + lv) / 2)); // cima × ... : esquerda positiva
    }
    // A segunda derivada amplifica o ruído da medição: média móvel curta.
    const raw = this.curvature.slice();
    for (let i = 0; i < n; i += 1) {
      let sum = 0;
      for (let k = -2; k <= 2; k += 1) sum += raw[(i + k + n) % n] * (3 - Math.abs(k));
      this.curvature[i] = sum / 9;
    }
  }

  /**
   * Perfil de velocidade para um carro com este desempenho.
   * @param {{ grip: number, downforce: number, drag: number, power: number, mass: number, top: number }} car
   *   downforce e drag em N por (m/s)²; power em W na roda
   */
  speedProfile({ grip, brakeGrip = grip, downforce, drag, power, mass, top }) {
    const { count: n } = this;
    const v = new Float64Array(n);
    const g = 9.81;
    for (let i = 0; i < n; i += 1) {
      const k = Math.abs(this.curvature[i]);
      const bank = Math.sin(this.camber[i]) * Math.sign(this.curvature[i]); // ajuda quando o lado de fora é mais alto
      const vertical = this.#crest(i);
      // m·v²·k = grip·(m·g + m·v²·vertical + downforce·v²) + m·g·bank
      const denominator = k - grip * (downforce / mass + vertical);
      v[i] = denominator <= 1e-5 ? top : Math.min(top, Math.sqrt((grip * g + g * bank) / denominator));
    }
    const slope = (i) => (this.y[(i + 1) % n] - this.y[i]) / this.segment[i];
    // Aderência que sobra para frear ou acelerar com a curva já usando parte dela.
    const spare = (i, speed, mu) => {
      const limit = mu * (g + (downforce * speed * speed) / mass);
      const lateral = speed * speed * Math.abs(this.curvature[i]);
      return Math.sqrt(Math.max(0, limit * limit - lateral * lateral));
    };
    for (let i = 2 * n - 1; i >= 0; i -= 1) {
      const [a, b] = [i % n, (i + 1) % n];
      const decel = spare(b, v[b], brakeGrip) + (drag * v[b] * v[b]) / mass + g * slope(a);
      v[a] = Math.min(v[a], Math.sqrt(v[b] ** 2 + 2 * Math.max(1, decel) * this.segment[a]));
    }
    for (let i = 0; i < 2 * n; i += 1) {
      const [a, b] = [i % n, (i + 1) % n];
      const push = Math.min(power / Math.max(8, v[a]) / mass, spare(a, v[a], grip) * 0.6);
      const accel = push - (drag * v[a] * v[a]) / mass - g * slope(a);
      v[b] = Math.min(v[b], Math.sqrt(Math.max(25, v[a] ** 2 + 2 * accel * this.segment[a])));
    }
    this.speed = v;
    return v; // vetor novo a cada chamada: cada piloto pode guardar o seu
  }

  /** Curvatura vertical: positiva em depressões (aperta o carro no chão), negativa em lombadas. */
  #crest(i) {
    const { count: n, y, step } = this;
    const k = Math.round(16 / step);
    return (y[(i + k) % n] + y[(i + n - k) % n] - 2 * y[i]) / (k * step) ** 2;
  }

  /** Tempo teórico do perfil atual (s). */
  get lapTime() {
    let t = 0;
    for (let i = 0; i < this.count; i += 1) t += (2 * this.segment[i]) / (this.speed[i] + this.speed[(i + 1) % this.count]);
    return t;
  }

  /** Valor interpolado de um vetor da linha na distância `s`. */
  sample(array, s) {
    const f = this.track.wrap(s) / this.step;
    const i = Math.floor(f) % this.count;
    return array[i] + (array[(i + 1) % this.count] - array[i]) * (f - Math.floor(f));
  }
}
