/**
 * Lugares com posição própria: não são astros nem buracos de minhoca, mas valem como destino.
 * O que é real e o que é ficção está dito em `real` e `fiction`, mostrados nos resumos.
 */
import { DEG } from '../core/constants.js';

/** Tubos deixados pelo Perseverance em Three Forks, de 21/12/2022 a 28/01/2023 (NASA/JPL). Os nomes são os oficiais. */
const TUBES = [['Malay', 'rocha ígnea'], ['Mageik', 'rocha ígnea'], ['Crosswind Lake', 'areia e poeira'], ['Roubion', 'ar de Marte'], ['Coulettes', 'rocha ígnea'],
  ['Montdenier', 'rocha ígnea'], ['Bearwallow', 'rocha do delta'], ['Skyland', 'rocha do delta'], ['Atsah', 'rocha ígnea'], ['Amalik', 'tubo testemunha, sem amostra']];

/**
 * Depósito Three Forks, na cratera Jezero. O ponto é aproximado: a planície é a certa, o metro exato não.
 * `spots`: metros a leste e a norte. O ziguezague com 5 a 15 m entre tubos segue a descrição da NASA; a ordem é ilustrativa.
 */
export const DEPOT = Object.freeze({
  id: 'deposito', summary: 'missao:jezero', name: 'Robô e amostras em Jezero', short: 'Jezero', kind: 'missão', spot: true, anchor: 'mars', radius: 0,
  info: 'Robô Perseverance e dez tubos de amostras, na cratera Jezero. Paire por perto: o drone busca, a nave não pousa.', note: 'Lugar aproximado · missão fictícia',
  lat: 18.4528, lon: 77.4072, elevation: -2560, hover: 48,
  rover: Object.freeze({ at: [0, 0], heading: 300 }),
  tubes: Object.freeze(TUBES.map(([name, content], i) => Object.freeze({ name, content, at: [18 + i * 9, i % 2 ? 9 : -7] }))),
});

/** Estação Espacial Internacional: altitude, inclinação e forma reais; a posição dela na órbita hoje não é a verdadeira. */
export const STATION = Object.freeze({
  id: 'iss', summary: 'missao:estacao', name: 'Estação Espacial Internacional', short: 'Estação', kind: 'estação espacial', spot: true, station: true, anchor: 'earth', radius: 0,
  info: 'A 418 km de altitude, uma volta na Terra a cada 93 minutos. Chegue pela frente e peça a acoplagem.', note: 'Modelo da NASA · posição na órbita ilustrativa',
 
  altitude: 418e3, inclination: 51.64 * DEG, node: 40 * DEG, phase: 20 * DEG,
  /** Porta da frente do módulo Harmony, nos eixos do modelo: X para o lado, Y para longe da Terra, Z para a frente. */
  port: Object.freeze([0, 0, 21]), keepOut: 68, hold: 90,
});

export const PLACES = Object.freeze([STATION, DEPOT]);
