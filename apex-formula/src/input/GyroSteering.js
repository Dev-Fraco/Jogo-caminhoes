const DEG = Math.PI / 180;
const SILENCE = 1500; // ms sem leitura até concluir que o sensor não responde

/**
 * Direção "para cima" no referencial da tela (x direita, y topo), a partir dos ângulos do sensor.
 * A terceira linha da matriz Z-X'-Y'' da especificação é a vertical vista pelo aparelho; depois se compensa a rotação da tela.
 */
export function screenUp(beta, gamma, screenAngle) {
  const [b, g, a] = [beta * DEG, gamma * DEG, screenAngle * DEG];
  const x = -Math.cos(b) * Math.sin(g);
  const y = Math.sin(b);
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/**
 * Ângulo (graus) em que o aparelho está girado como um volante; esquerda positivo.
 * Com o celular quase deitado a vertical some do plano da tela; o piso de 0,45 passa a medir a inclinação lateral, sem salto.
 */
export function wheelTilt(beta, gamma, screenAngle) {
  const [x, y] = screenUp(beta, gamma, screenAngle);
  return Math.atan2(x, Math.max(0.45, y)) / DEG;
}

/** Sensor de orientação do celular. `state`: off, waiting, active, denied, unsupported ou silent. */
export class GyroSteering {
  constructor({ target = globalThis, onState = () => {}, authorize = null } = {}) {
    this.authorize = authorize;
    this.target = target;
    this.onState = onState;
    this.state = 'off';
    this.tilt = 0;
    this.smooth = null;
  }

  #set(state) {
    if (state === this.state) return;
    this.state = state;
    this.onState(state);
  }

  /** No iPhone precisa ser chamado dentro de um toque do usuário, por causa da permissão. */
  async enable() {
    if (this.state === 'active' || this.state === 'waiting') return this.state;
    const Sensor = this.target.DeviceOrientationEvent;
    if (!Sensor) {
      this.#set('unsupported');
      return this.state;
    }
    this.#set('waiting');
    if (this.authorize && !(await this.authorize())) {
      this.#set('silent');
      return this.state;
    }
    if (this.state !== 'waiting') return this.state; // desligado enquanto o jogador respondia
    if (typeof Sensor.requestPermission === 'function') {
      let answer = 'denied';
      try {
        answer = await Sensor.requestPermission();
      } catch { /* pedido fora de um toque: conta como negado e o jogador pode tentar de novo */ }
      if (answer !== 'granted') {
        this.#set('denied');
        return this.state;
      }
    }
    this.target.addEventListener('deviceorientation', this.#read);
    this.timer = setTimeout(() => this.state === 'waiting' && this.#set('silent'), SILENCE);
    return this.state;
  }

  disable() {
    clearTimeout(this.timer);
    this.target.removeEventListener?.('deviceorientation', this.#read);
    this.smooth = null;
    this.#set('off');
  }

  #read = (e) => {
    // Computadores sem sensor disparam um único evento vazio.
    if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
    this.tilt = wheelTilt(e.beta, e.gamma, this.target.screen?.orientation?.angle ?? 0);
    this.smooth ??= this.tilt;
    this.#set('active');
  };

  /** Inclinação filtrada em graus, descontado o centro. O filtro tira o tremor da mão com cerca de 40 ms de atraso. */
  read(dt, center) {
    if (this.smooth === null) return 0;
    this.smooth += (this.tilt - this.smooth) * Math.min(1, dt / 0.04);
    return this.smooth - center;
  }
}
