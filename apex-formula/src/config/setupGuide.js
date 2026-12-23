import { DEFAULT_SETUP } from './car.js';

const deg = 180 / Math.PI;
const n = (v, d = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const percent = (v) => `${n(v * 100)}%`;
const clicks = (v) => n(v);
const mm = (v) => `${n(v * 1000)} mm`;
const degrees = (v) => `${n(v * deg, 2)}°`;
const kilo = (v) => `${n(v / 1000)} kN/m`;
const damper = (v) => `${n(v / 1000, 1)} kN·s/m`;
const bar = (v) => `${n(v, 2)} bar`;

/**
 * Garagem: o que cada ajuste se chama, como aparece e o que muda na pilotagem. Os limites são os de SETUP_LIMITS e cada
 * item altera a física diretamente (config/car.js). `gears` é tratado à parte, marcha por marcha.
 */
export const SETUP_GROUPS = Object.freeze([
  {
    id: 'aero', label: 'Aerodinâmica',
    // Números medidos com a física do jogo; ver docs/PARAMETROS.md
    note: 'Não é enfeite: muda a física do carro. Medido no jogo: as duas asas em 5 dão 342 km/h de máxima e 1.318 kg de pressão a 250 km/h; em 45, 314 km/h e 1.571 kg. Baixar o carro 12 mm dá mais 71 kg de pressão.',
    items: [
      { key: 'frontWing', label: 'Asa dianteira', step: 1, format: clicks, hint: 'Mais asa: a frente segura mais em curva rápida e o carro anda um pouco menos em reta. Demais, a traseira solta.' },
      { key: 'rearWing', label: 'Asa traseira', step: 1, format: clicks, hint: 'Mais asa: traseira presa e freada mais segura, com menos velocidade em reta.' },
      { key: 'rideHeightFront', label: 'Altura dianteira', step: 0.001, format: mm, hint: 'Mais baixo: mais pressão no assoalho, até a prancha raspar no chão.' },
      { key: 'rideHeightRear', label: 'Altura traseira', step: 0.001, format: mm, hint: 'Mais alta que a dianteira põe o carro de bico para baixo e solta a traseira.' },
      { key: 'radiator', label: 'Abertura dos radiadores', step: 0.05, format: percent, hint: 'Mais aberto esfria motor, câmbio e bateria, com mais arrasto. Feche em dia frio.' },
    ],
  },
  {
    id: 'suspension', label: 'Suspensão',
    items: [
      { key: 'springFront', label: 'Mola dianteira', step: 10e3, format: kilo, hint: 'Mais dura: resposta rápida e altura estável, com menos aderência em zebra e ondulação.' },
      { key: 'springRear', label: 'Mola traseira', step: 10e3, format: kilo, hint: 'Mais macia: mais tração na saída de curva; mais dura: carro mais ágil e mais solto.' },
      { key: 'antiRollFront', label: 'Barra dianteira', step: 10e3, format: kilo, hint: 'Mais dura: menos rolagem e mais saída de frente.' },
      { key: 'antiRollRear', label: 'Barra traseira', step: 10e3, format: kilo, hint: 'Mais dura: a traseira gira com mais facilidade.' },
      { key: 'bumpFront', label: 'Amortecedor diant., compressão', step: 250, format: damper, hint: 'Mais duro: a frente afunda mais devagar na freada.' },
      { key: 'bumpRear', label: 'Amortecedor tras., compressão', step: 250, format: damper, hint: 'Mais duro: a traseira afunda mais devagar na aceleração.' },
      { key: 'reboundFront', label: 'Amortecedor diant., retorno', step: 250, format: damper, hint: 'Mais duro: a frente demora mais a subir ao acelerar.' },
      { key: 'reboundRear', label: 'Amortecedor tras., retorno', step: 250, format: damper, hint: 'Mais duro: a traseira demora mais a subir na freada.' },
      { key: 'camberFront', label: 'Cambagem dianteira', step: 0.1 / deg, format: degrees, hint: 'Mais negativa ajuda na curva e tira contato na freada.' },
      { key: 'camberRear', label: 'Cambagem traseira', step: 0.1 / deg, format: degrees, hint: 'Mais negativa ajuda na curva e tira tração na saída.' },
      { key: 'toeFront', label: 'Convergência dianteira', step: 0.05 / deg, format: degrees, hint: 'Negativa (rodas abertas): entra na curva mais rápido, porém fica nervoso em reta.' },
      { key: 'toeRear', label: 'Convergência traseira', step: 0.05 / deg, format: degrees, hint: 'Positiva (rodas fechadas): traseira mais estável, com mais desgaste.' },
    ],
  },
  {
    id: 'brakes', label: 'Freios e diferencial',
    items: [
      { key: 'brakeBias', label: 'Distribuição de freio', step: 0.005, format: (v) => `${n(v * 100, 1)}% D / ${n((1 - v) * 100, 1)}% T`, hint: 'Mais na frente: freada estável, mas as rodas dianteiras travam antes. Muda também durante a corrida.' },
      { key: 'brakePressure', label: 'Pressão de freio', step: 0.02, format: percent, hint: 'Menos pressão: mais difícil travar as rodas sem ABS, e freada mais longa.' },
      { key: 'diffPower', label: 'Diferencial acelerando', step: 0.04, format: percent, hint: 'Mais travado: mais tração reta, e o carro abre a curva ou escapa de traseira na saída.' },
      { key: 'diffCoast', label: 'Diferencial sem acelerar', step: 0.04, format: percent, hint: 'Mais travado: entrada de curva mais estável e menos ágil.' },
      { key: 'diffPreload', label: 'Pré-carga do diferencial', step: 10, format: (v) => `${n(v)} N·m`, hint: 'Trava mínima, com ou sem acelerador.' },
    ],
  },
  {
    id: 'gears', label: 'Câmbio',
    items: [
      { key: 'finalDrive', label: 'Relação final', step: 0.01, format: (v) => n(v, 2), hint: 'Maior: acelera mais forte e bate no limite de giro antes. Menor: mais velocidade final.' },
    ],
  },
  {
    id: 'tyres', label: 'Pneus',
    items: [
      { key: 'pressureFL', label: 'Pressão, dianteiro esquerdo', step: 0.02, format: bar, hint: 'Medida com o pneu aquecido. O ideal é chegar perto de 1,62 bar andando.' },
      { key: 'pressureFR', label: 'Pressão, dianteiro direito', step: 0.02, format: bar, hint: 'O ideal é chegar perto de 1,62 bar andando.' },
      { key: 'pressureRL', label: 'Pressão, traseiro esquerdo', step: 0.02, format: bar, hint: 'O ideal é chegar perto de 1,45 bar andando.' },
      { key: 'pressureRR', label: 'Pressão, traseiro direito', step: 0.02, format: bar, hint: 'O ideal é chegar perto de 1,45 bar andando. Interlagos gira para a esquerda e esquenta mais o lado direito.' },
    ],
  },
]);

/** Pontos de partida. Só o que muda em relação ao acerto padrão. */
export const SETUP_PRESETS = Object.freeze([
  { name: 'Equilibrado', setup: {} },
  { name: 'Reta (pouca asa)', setup: { frontWing: 12, rearWing: 10, radiator: 0.3, finalDrive: 0.97 } },
  { name: 'Curva (muita asa)', setup: { frontWing: 38, rearWing: 41, radiator: 0.45 } },
  { name: 'Chuva', setup: { frontWing: 40, rearWing: 46, rideHeightFront: 0.058, rideHeightRear: 0.086, springFront: 250e3, springRear: 210e3, antiRollFront: 40e3, antiRollRear: 30e3, brakeBias: 0.545, brakePressure: 0.86, diffPower: 0.24 } },
  { name: 'Classificação', setup: { frontWing: 28, rearWing: 26, rideHeightFront: 0.049, rideHeightRear: 0.075, radiator: 0.15, pressureFL: 1.58, pressureFR: 1.58, pressureRL: 1.42, pressureRR: 1.42 } },
]);

/** Só o que difere do padrão, para guardar pouco e acompanhar melhorias futuras do acerto de fábrica. */
export function setupChanges(setup) {
  return Object.fromEntries(Object.entries(DEFAULT_SETUP).filter(([k, v]) => (Array.isArray(v) ? v.some((r, i) => Math.abs(r - setup[k][i]) > 1e-9) : Math.abs(v - setup[k]) > 1e-9)).map(([k]) => [k, setup[k]]));
}
