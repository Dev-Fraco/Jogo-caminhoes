import { DIFFICULTY, LAP_OPTIONS, OPPONENT_OPTIONS, QUALIFYING } from './race.js';
import { cleanHud } from './hud.js';
import { sanitizeSetup } from './car.js';
import { DAMAGE_LEVELS } from './damage.js';
import { WEAR_OPTIONS } from './rules.js';
import { setupChanges } from './setupGuide.js';
import { TEAMS } from './teams.js';
import { COMPOUNDS } from './tyres.js';
import { WEATHER_OPTIONS } from './weather.js';
/**
 * Definição das configurações do jogador: valor padrão e regra de validação de cada uma.
 * Tudo que vem do armazenamento passa por `sanitizeSettings`, então um save antigo ou corrompido nunca quebra o jogo.
 */
const oneOf = (def, options) => ({ def, options, clean: (v) => (options.includes(v) ? v : def) });
const range = (def, min, max, step = 0.05) => ({ def, min, max, step, clean: (v) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def) });
const bool = (def) => ({ def, clean: (v) => (typeof v === 'boolean' ? v : def) });

function numbers(source, min, max) {
  if (!source || typeof source !== 'object') return {};
  return Object.fromEntries(Object.entries(source).filter(([, v]) => Number.isFinite(v)).slice(0, 40).map(([k, v]) => [k, Math.min(max, Math.max(min, v))]));
}

function cleanGamepads(source) {
  if (!source || typeof source !== 'object') return {};
  const index = (v) => Number.isInteger(v) && v >= 0 && v < 64;
  const control = (c) => c && ((index(c.axis) && Number.isFinite(c.rest) && Number.isFinite(c.full) && Math.abs(c.full - c.rest) > 0.1) || index(c.button));
  return Object.fromEntries(Object.entries(source).filter(([, map]) => map && ['left', 'throttle', 'brake'].every((k) => control(map[k]))
    && ['up', 'down'].every((k) => map[k] === null || control(map[k]))).slice(0, 12));
}

/** Acerto guardado: só as diferenças do padrão, sempre dentro dos limites. */
const cleanSetup = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? setupChanges(sanitizeSetup(v)) : {});
const cleanSetups = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x.name === 'string' && x.name.trim()).slice(0, 20)
  .map((x) => ({ name: x.name.trim().slice(0, 24), setup: cleanSetup(x.setup) }));

export const SETTINGS_SCHEMA = Object.freeze({
  /** 'auto' escolhe pelo aparelho e continua se ajustando durante o jogo. */
  quality: oneOf('auto', ['auto', 'low', 'medium', 'high', 'ultra']),
  targetFps: oneOf(60, [30, 60]),
  /** Cenário aberto ao iniciar. */
  scene: oneOf('drive', ['drive', 'interlagos', 'provingGround']),
  camera: oneOf('orbit', ['orbit', 'chase', 'trackside', 'ground']),
  trackCamera: oneOf('driver', ['driver', 'above', 'helicopter', 'orbit']),
  driveCamera: oneOf('chase', ['chase', 'cockpit', 'helmet', 'roll', 'nose', 'ground', 'rear', 'trackside', 'cinematic']),
  /** Auxílios de pilotagem. */
  traction: bool(true),
  abs: bool(true),
  stability: bool(true),
  /** Gira o carro de volta quando ele vai rodar; não existe num carro real. */
  antiSpin: bool(true),
  automatic: bool(true),
  /** Abre o DRS sozinho quando a regra permite. */
  autoDrs: bool(true),
  /** Traçado ideal pontilhado: nada, só onde frear, ou inteiro. */
  racingLine: oneOf('off', ['off', 'braking', 'full']),
  brakeAssist: bool(false),
  cornerAssist: bool(false),
  steerAssist: bool(false),

  /** Condições: valem na pista livre e na corrida. */
  weather: oneOf('sun', Object.keys(WEATHER_OPTIONS)),
  tyreWear: oneOf(1, Object.keys(WEAR_OPTIONS).map(Number)),
  tyreChoice: oneOf('auto', ['auto', ...Object.keys(COMPOUNDS)]),
  fuelUse: bool(true),
  damage: oneOf('light', Object.keys(DAMAGE_LEVELS)),
  /** Bandeiras, limites de pista e punições. */
  raceRules: bool(true),
  /** Acerto em uso e os guardados pelo jogador. */
  setup: { def: {}, clean: cleanSetup },
  setups: { def: [], clean: cleanSetups },
  /** Última corrida escolhida. */
  raceLaps: oneOf(3, LAP_OPTIONS),
  raceDifficulty: oneOf('beginner', Object.keys(DIFFICULTY)),
  qualifying: oneOf('short', Object.keys(QUALIFYING)),
  raceStart: oneOf('middle', ['first', 'middle', 'last']),
  raceOpponents: oneOf(21, OPPONENT_OPTIONS),
  raceSeat: oneOf('solara:1', TEAMS.flatMap((t) => t.drivers.map((_, i) => `${t.id}:${i}`))),
  /** Segura o carro no freio até as luzes apagarem. */
  launchAssist: bool(true),
  showStats: bool(true),

  /** Direção no celular. Teclado, volante e controle USB funcionam em qualquer modo. */
  steerMode: oneOf('slide', ['buttons', 'slide', 'gyro']),
  /** 1 = volante todo com 40° de inclinação; 2 = com 20°. */
  gyroSensitivity: range(1, 0.5, 2.5),
  /** Graus em torno do centro sem efeito. */
  gyroDeadzone: range(1.5, 0, 8, 0.5),
  /** Expoente da resposta: acima de 1 é suave perto do centro; 1 é proporcional. */
  gyroResponse: range(1.2, 0.6, 2.2),
  gyroInvert: bool(false),
  /** Ângulo (graus) em que o jogador segura o aparelho reto. */
  gyroCenter: range(0, -180, 180, 0.1),
  /** Rapidez para virar e para voltar ao centro, com botões e teclado. */
  buttonSensitivity: range(1, 0.5, 2),
  buttonReturn: range(1, 0.5, 2),
  /** Acima de 1 o pedal responde mais no começo do curso; 0 e 100% não mudam. */
  throttleSensitivity: range(1, 0.5, 2),
  brakeSensitivity: range(1, 0.5, 2),
  /** Tamanho, lugar e transparência das partes da tela (config/hud.js). */
  hud: { def: {}, clean: cleanHud },
  /** Eixos e botões de cada volante ou controle USB, pelo nome do aparelho. */
  gamepads: { def: {}, clean: cleanGamepads },

  /** Correção do campo de visão (graus) de cada câmera. */
  cameraFov: { def: {}, clean: (v) => numbers(v, -15, 20) },
  /** Tremor da câmera, de 0 a 1. Vem da suspensão; 0 desliga. */
  shake: range(0.6, 0, 1),
  volume: range(0.7, 0, 1),
});

export function defaultSettings() {
  return Object.fromEntries(Object.entries(SETTINGS_SCHEMA).map(([k, rule]) => [k, rule.def]));
}

export function sanitizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(Object.entries(SETTINGS_SCHEMA).map(([k, rule]) => [k, rule.clean(source[k])]));
}
