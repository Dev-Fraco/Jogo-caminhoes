/**
 * Duração da travessia de um buraco de minhoca. Regra do jogo, decidida pelo jogador (ADR-26): de 15 s a 1 min, conforme a distância.
 * Até outra estrela o tempo cresce com o logaritmo da distância; dentro do Sistema Solar é o mínimo, e para fora da galáxia, o máximo.
 */
import { LY } from '../core/constants.js';
import { clamp } from '../core/vec3.js';

export const CROSSING_MIN = 15, CROSSING_MAX = 60;
/** Distância da borda mais longe da Via Láctea, vista do Sol: dali em diante a viagem sai da galáxia. */
export const GALAXY_EDGE = 75_000 * LY;
const UNIT = 4.25 * LY;            // a estrela mais próxima

/** @param {number} distance m entre as duas bocas @returns {number} segundos */
export function crossingSeconds(distance) {
  return clamp(CROSSING_MIN + (CROSSING_MAX - CROSSING_MIN) * (Math.log1p(distance / UNIT) / Math.log1p(GALAXY_EDGE / UNIT)), CROSSING_MIN, CROSSING_MAX);
}
