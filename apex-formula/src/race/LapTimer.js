/**
 * Cronômetro de volta. Só fecha a volta de quem passou por todos os pontos de controle em ordem,
 * então cruzar a linha de ré ou cortar o circuito não marca tempo.
 */
export class LapTimer {
  constructor(length, { checkpoints = 24 } = {}) {
    this.length = length;
    this.gates = checkpoints;
    this.reset();
  }

  /** Volta a zero; o tempo começa a contar quando o carro andar. */
  reset() {
    this.running = false;
    this.time = 0;
    this.next = null;
    this.last = null;
    this.laps = 0;
    this.previous = null;
  }

  /** Abandona a volta atual (carro recolocado na pista) sem perder o melhor tempo. */
  void() {
    this.next = null;
    this.previous = null;
    this.valid = false;
  }

  /** @returns {number | null} tempo da volta, no passo em que ela fecha */
  step(dt, s, speed) {
    if (!this.running) {
      if (speed < 0.5) return null;
      this.running = true;
      // Quem parte do meio do circuito ou de trás da linha só marca tempo a partir dela.
      this.valid = s < this.length / this.gates;
    }
    this.time += dt;
    const gate = Math.floor((s / this.length) * this.gates) % this.gates;
    this.next ??= gate;
    const { previous } = this;
    this.previous = s;
    if (previous === null || gate !== (this.next + 1) % this.gates) return null;
    this.next = gate;
    if (gate !== 0) return null;
    // Instante exato em que a linha foi cruzada, dentro do passo.
    const travelled = s + this.length - previous;
    const after = travelled > 0 ? (s / travelled) * dt : 0;
    const lap = this.time - after;
    this.time = after;
    const { valid } = this;
    this.valid = true;
    if (!valid) return null;
    this.last = lap;
    this.laps += 1;
    if (!(this.best <= lap)) this.best = lap;
    return lap;
  }
}

export function formatLap(seconds) {
  if (!Number.isFinite(seconds)) return '–:––,–––';
  const ms = Math.round(seconds * 1000);
  return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
}
