/**
 * Contagem regressiva e subida automática até ~9 km. Lógica pura: diz o que a nave recebe, que fala
 * tocar e de onde a câmera vê; quem executa é o App. Qualquer comando do jogador assume o voo na hora.
 */
import { add, clamp, normalize, scale, smoothstep } from '../core/vec3.js';
import { NEUTRAL_INPUT } from './FlightModel.js';

const T_START = -16, IGNITION = -3, LIFTOFF = 0.6, PITCH_OVER = 9, HANDOVER_ALTITUDE = 9000, HANDOVER_TIME = 75;
const CLIMB_ANGLE = (74 * Math.PI) / 180;

/** Planos de câmera por tempo T. pos/look no eixo da plataforma (−Z à frente, +Y acima); null = cabine. */
const SHOTS = [
  { from: -Infinity, pos: [-46, 9, -52], drift: [1.1, 0.12, 0.7], zoom: 1.25 },
  { from: -10.2, pos: [-11, 0.7, 12.5], drift: [0.28, 0.05, -0.2], zoom: 1.0 },
  { from: -5.6, pos: null },
  { from: -1.2, pos: [30, 1.7, -27], drift: [0.3, 0.02, 0], zoom: 1.0, handheld: true },
  { from: 6.0, pos: null },
  { from: 10.5, pos: [-52, 71, -34], drift: [0, 0, 0], zoom: 1.35, handheld: true },
  { from: 19.5, pos: null },
];

export class LaunchSequence {
  constructor(bus, site) { this.bus = bus; this.site = site; this.phase = 'parada'; this.T = T_START; this.cinematic = true; }
  get active() { return this.phase === 'contagem' || this.phase === 'subida'; }

  start(flight) {
    if (this.active || !flight.landed) return false;
    Object.assign(this, { phase: 'contagem', T: T_START, said: new Set(), cinematic: true, pitch: 0 });
    flight.setAssist(true, 0); flight.setRegime(0);
    this.#say(this.site.id === 'alcantara' ? 'pronta' : 'pronta-kennedy');
    this.bus?.emit('launch:phase', { phase: 'contagem' });
    return true;
  }
  abort(flight) {
    if (this.phase !== 'contagem') return;
    this.phase = 'parada'; this.T = T_START; flight.throttle = 0;
    this.#say('cancelada'); this.bus?.emit('launch:phase', { phase: 'interrompida' });
  }
  /** O jogador assume: a nave fica como está. */
  #handover(flight, spoken) {
    this.phase = 'concluida'; flight.alignDirection = null; flight.turnRate = 0.7;
    if (spoken) this.#say('comandos');
    this.bus?.emit('launch:phase', { phase: 'concluida' });
  }
  #say(clip) { if (this.said?.has(clip)) return; this.said?.add(clip); this.bus?.emit('audio:voice', { clip }); }

  /** Potência dos jatos de sustentação, 0–1 (imagem e som). */
  liftPower() {
    if (this.phase === 'contagem') return this.T < IGNITION ? 0 : 0.18 + 0.82 * smoothstep(-1.0, LIFTOFF, this.T);
    if (this.phase === 'subida') return 1 - smoothstep(PITCH_OVER + 3, PITCH_OVER + 11, this.T);
    return 0;
  }
  /** 0 = braços de serviço ligados; 1 = recolhidos. */
  armRetraction() { return this.phase === 'parada' ? 0 : this.phase === 'contagem' ? smoothstep(-9.5, -5.8, this.T) : 1; }

  /**
   * @param {object} player entrada do jogador
   * @returns {object} entrada a aplicar neste quadro
   */
  update(dt, flight, t, player) {
    if (!this.active) return player;
    const touched = Math.max(...['pitch', 'yaw', 'roll', 'lift', 'strafe', 'throttleRate'].map((k) => Math.abs(player[k])));
    if (touched > 0.3 || player.brake || (player.throttleSet ?? null) !== null) { this.#handover(flight, false); return player; }
    this.T += dt;
    const { T } = this;
    if (this.phase === 'contagem') {
      const n = Math.ceil(-T);
      if (T >= -10 && n >= 1 && n <= 10) this.#say(`n${n}`);
      if (T < 0) return NEUTRAL_INPUT;
      this.#say('ignicao');
      if (T < LIFTOFF) return NEUTRAL_INPUT;
      this.phase = 'subida'; this.#say('decolagem');
      this.bus?.emit('launch:phase', { phase: 'subida' });
    }
    const altitude = flight.altitude(t);
    if (altitude > HANDOVER_ALTITUDE || T > HANDOVER_TIME) { this.#handover(flight, true); return player; }
    const lift = 0.10 + 0.55 * smoothstep(LIFTOFF, PITCH_OVER, T);
    if (T < PITCH_OVER) return { ...NEUTRAL_INPUT, lift };
    if (T > PITCH_OVER + 7) this.#say('subida');
    // Nariz sobe no rumo da plataforma; a potência entra quando ele já aponta para o alto.
    const { up, east, north } = flight.system.localTriad(flight.frameId, flight.offset.toMeters(), t), h = (this.site.heading * Math.PI) / 180;
    const ahead = add(scale(north, Math.cos(h)), scale(east, Math.sin(h)));
    const angle = CLIMB_ANGLE * smoothstep(PITCH_OVER, PITCH_OVER + 11, T);
    flight.turnRate = 0.6;
    flight.alignDirection = normalize(add(scale(ahead, Math.cos(angle)), scale(up, Math.sin(angle))));
    flight.throttle = 0.42 * smoothstep(PITCH_OVER + 4, PITCH_OVER + 22, T);
    return { ...NEUTRAL_INPUT, lift: lift * (1 - smoothstep(PITCH_OVER + 3, PITCH_OVER + 11, T)) };
  }

  /** Plano atual, ou null para a cabine. */
  shot() {
    if (!this.active || !this.cinematic) return null;
    const i = SHOTS.findLastIndex((s) => this.T >= s.from), s = SHOTS[i];
    if (!s.pos) return null;
    const since = this.T - (Number.isFinite(s.from) ? s.from : T_START);
    return { index: i, pos: s.pos.map((p, k) => p + s.drift[k] * since), zoom: s.zoom, handheld: !!s.handheld };
  }
}

/** Tremor da câmera (rad): motores perto do chão e pressão do ar. Determinístico em t. */
export function shake(t, { lift, power, pressure, near }) {
  const a = 0.0011 * lift * near + 0.0007 * power + 0.0022 * clamp(pressure / 60_000, 0, 1);
  const w = (f, p) => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 1.73 + p * 2.1) * 0.4;
  return [a * w(71, 0.3), a * w(83, 1.9), a * 0.7 * w(59, 4.2)];
}
