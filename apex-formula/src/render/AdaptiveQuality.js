import { QUALITY_ORDER } from '../config/quality.js';

const SCALE_STEP = 0.15;
const MIN_SCALE = 0.55;
const SLOW_WINDOW_MS = 1000;
const FAST_WINDOW_MS = 5000;
const MAX_BACKOFF = 32;

/**
 * Decide resolução interna e perfil gráfico pelo tempo de quadro medido. Lógica pura, sem Three.js.
 *
 * Primeiro reduz a resolução (quase imperceptível), só depois troca de perfil. Ao recuperar, sobe só a resolução:
 * trocar de perfil para cima no meio da corrida causaria engasgo. Cada subida que não se sustenta dobra a espera pela próxima.
 */
export class AdaptiveQuality {
  constructor({ level, targetFps, maxLevel = level }) {
    this.level = level;
    this.maxLevel = maxLevel;
    this.scale = 1;
    this.targetMs = 1000 / targetFps;
    this.backoff = 1;
    this.lastRaiseAge = Infinity;
    this.onChange = null;
    this.#clearWindow();
  }

  #clearWindow() {
    this.sum = 0;
    this.count = 0;
    this.goodTime = 0;
  }

  sample(frameMs) {
    // Troca de aba, carregamento ou coleta de lixo: não representa o custo normal do quadro.
    if (frameMs > 250) return;
    this.lastRaiseAge += frameMs;
    this.sum += frameMs;
    this.count += 1;
    if (this.sum < SLOW_WINDOW_MS) return;

    const average = this.sum / this.count;
    this.sum = 0;
    this.count = 0;
    if (average > this.targetMs * 1.18) {
      this.goodTime = 0;
      this.#lower();
    } else if (average < this.targetMs * 1.06) {
      this.goodTime += SLOW_WINDOW_MS;
      if (this.goodTime >= FAST_WINDOW_MS * this.backoff) this.#raise();
    } else {
      this.goodTime = 0;
    }
  }

  #lower() {
    if (this.lastRaiseAge < 8000) this.backoff = Math.min(MAX_BACKOFF, this.backoff * 2);
    if (this.scale > MIN_SCALE + 1e-6) {
      this.scale = Math.max(MIN_SCALE, this.scale - SCALE_STEP);
    } else {
      const i = QUALITY_ORDER.indexOf(this.level);
      if (i === 0) return;
      this.level = QUALITY_ORDER[i - 1];
      this.scale = 0.85;
    }
    this.onChange?.(this);
  }

  #raise() {
    this.goodTime = 0;
    if (this.scale >= 1) return;
    this.scale = Math.min(1, this.scale + SCALE_STEP);
    this.lastRaiseAge = 0;
    this.onChange?.(this);
  }
}
