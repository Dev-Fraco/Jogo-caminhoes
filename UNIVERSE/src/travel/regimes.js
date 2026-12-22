/**
 * Regimes de propulsão. São parâmetros de JOGO: a propulsão da nave é ficcional e o compensador
 * inercial é o que permite à tripulação suportar essas acelerações. O que segue a física real é
 * a cinemática (velocidade sempre < c, dilatação do tempo, gravidade, distâncias).
 *  vmax: velocidade com a alavanca em 100% (assistido); accel: aceleração própria máxima, m/s².
 */
import { C } from '../core/constants.js';

/**
 * Dobra: motor FICCIONAL que desloca a nave junto com o espaço ao redor, a 5, 50 ou 500 vezes a velocidade da luz.
 * Não passa pela cinemática relativística: a velocidade própria da nave segue < c e o tempo de bordo é o normal.
 */
export const WARP_FACTORS = Object.freeze([5, 50, 500]);
export const WARP_SPEED = WARP_FACTORS[0] * C;

export const REGIMES = Object.freeze([
  Object.freeze({ id: 'atmosferico', name: 'Atmosférico', vmax: 1_500, accel: 60 }),
  Object.freeze({ id: 'orbital', name: 'Orbital', vmax: 30_000, accel: 1_500 }),
  Object.freeze({ id: 'planetario', name: 'Interplanetário', vmax: 0.02 * C, accel: 4e5 }),
  Object.freeze({ id: 'relativistico', name: 'Relativístico', vmax: 0.9999 * C, accel: 3e7 }),
]);
