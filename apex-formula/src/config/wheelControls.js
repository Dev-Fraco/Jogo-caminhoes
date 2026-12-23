const percent = (v, digits = 0) => `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;

/** Seletores do volante. `key` é um item do acerto que a física lê a cada passo. */
export const ADJUSTERS = Object.freeze([
  { key: 'brakeBias', short: 'FREIO', label: 'Freio na dianteira', step: 0.005, format: (v) => `${percent(v, 1)} D / ${percent(1 - v, 1)} T`, brief: (v) => percent(v, 1), hint: 'Mais na frente: estável, mas a dianteira trava antes.' },
  { key: 'diffPower', short: 'DIF', label: 'Diferencial acelerando', step: 0.04, format: (v) => percent(v), brief: (v) => percent(v), hint: 'Mais travado: mais tração e menos giro na saída.' },
  { key: 'brakePressure', short: 'PRESS', label: 'Pressão de freio', step: 0.02, format: (v) => percent(v), brief: (v) => percent(v), hint: 'Menos pressão: mais difícil travar as rodas sem ABS.' },
]);

/** Botões do volante, no referencial do piloto (metros a partir do centro; x para a direita). `stage`: sistema ainda não simulado. */
export const WHEEL_BUTTONS = Object.freeze([
  { id: 'neutral', label: 'N', x: -0.079, y: 0.042, color: 0x2fae50 },
  { id: 'page', label: 'PÁG', x: -0.079, y: 0.014, color: 0xf0f0f0 },
  { id: 'drs', label: 'DRS', x: -0.079, y: -0.014, color: 0x3d7dff, stage: 6 },
  { id: 'radio', label: 'RÁDIO', x: -0.066, y: -0.04, color: 0xffc42e, stage: 7 },
  { id: 'plus', label: '+', x: 0.079, y: 0.042, color: 0xf0f0f0 },
  { id: 'minus', label: '−', x: 0.079, y: 0.014, color: 0xf0f0f0 },
  { id: 'energy', label: 'ENER', x: 0.079, y: -0.014, color: 0xff5a1f, stage: 6 },
  { id: 'box', label: 'BOX', x: 0.066, y: -0.04, color: 0xd9382c, stage: 7 },
]);
export const WHEEL_KNOBS = Object.freeze([
  { x: -0.036, y: -0.045 }, { x: 0, y: -0.052 }, { x: 0.036, y: -0.045 },
].map((p, i) => Object.freeze({ ...p, id: `knob${i}`, adjuster: i })));
