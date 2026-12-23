/**
 * Definição das configurações do jogador: valor padrão e regra de validação de cada uma.
 * Tudo que vem do armazenamento passa por `sanitizeSettings`, então um save antigo ou corrompido nunca quebra o jogo.
 */
const oneOf = (def, options) => ({ def, options, clean: (v) => (options.includes(v) ? v : def) });
const bool = (def) => ({ def, clean: (v) => (typeof v === 'boolean' ? v : def) });

export const SETTINGS_SCHEMA = Object.freeze({
  /** 'auto' escolhe pelo aparelho e continua se ajustando durante o jogo. */
  quality: oneOf('auto', ['auto', 'low', 'medium', 'high', 'ultra']),
  targetFps: oneOf(60, [30, 60]),
  /** Cenário aberto ao iniciar. */
  scene: oneOf('drive', ['drive', 'interlagos', 'provingGround']),
  camera: oneOf('orbit', ['orbit', 'chase', 'trackside', 'ground']),
  trackCamera: oneOf('driver', ['driver', 'above', 'helicopter', 'orbit']),
  driveCamera: oneOf('chase', ['chase', 'roll', 'helmet', 'trackside']),
  /** Auxílios de pilotagem. */
  traction: bool(true),
  abs: bool(true),
  automatic: bool(true),
  showStats: bool(true),
});

export function defaultSettings() {
  return Object.fromEntries(Object.entries(SETTINGS_SCHEMA).map(([k, rule]) => [k, rule.def]));
}

export function sanitizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(Object.entries(SETTINGS_SCHEMA).map(([k, rule]) => [k, rule.clean(source[k])]));
}
