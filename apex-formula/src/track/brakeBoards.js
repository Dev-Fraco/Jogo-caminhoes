import { RacingLine } from './racingLine.js';
import { pilotProfile } from '../vehicle/pilotProfile.js';

/** Distâncias avisadas antes de cada curva de freada (m). */
export const BOARD_DISTANCES = Object.freeze([150, 100, 50]);
const TURN = 0.0055; // 1/m: curva de menos de ~180 m de raio
const DROP = 11; // m/s: só avisa curvas que pedem freio de verdade

/**
 * Curvas que pedem freada, na ordem da volta: `at` é onde a curva começa, `side` 1 para a esquerda e -1 para a direita.
 * Saem do perfil de velocidade da linha de corrida, não de uma lista escrita à mão.
 */
export function brakingCorners(line) {
  const { count: n, step, speed, curvature } = line;
  const corners = [];
  for (let i = 0; i < n; i += 1) {
    if (speed[i] > speed[(i + n - 1) % n] || speed[i] >= speed[(i + 1) % n]) continue; // mínimos locais
    // Topo de velocidade antes desta curva.
    let k = i;
    while (speed[(k + n - 1) % n] >= speed[k] - 0.05 && i - k < n / 2 && (k = (k + n - 1) % n) !== i);
    if (speed[k] - speed[i] < DROP) continue;
    const side = Math.sign(curvature[i]);
    let a = i;
    while (curvature[(a + n - 1) % n] * side > TURN && a !== k) a = (a + n - 1) % n;
    corners.push({ at: a * step, apex: i * step, side });
  }
  return corners.sort((p, q) => p.at - q.at);
}

/**
 * Posição das placas: as de distância dos dois lados da pista e uma seta grande por fora da curva.
 * @param {(s: number, side: number) => number} room espaço livre além da borda, até o muro
 * @returns {{ x: number, y: number, z: number, lift: number, tx: number, tz: number, distance: number, side: number, width: number }[]}
 *   `distance` 0 é a seta; `lift` ergue a placa acima do muro quando não cabe na frente dele. (tx, tz) é o sentido da corrida: a placa olha para trás.
 */
export function layoutBoards(track, line, room) {
  const boards = [];
  const corners = brakingCorners(line);
  const half = track.length / 2;
  corners.forEach((corner, index) => {
    const before = corners[(index + corners.length - 1) % corners.length];
    const put = (s, side, offset, distance, width) => {
      const f = track.at(s, {});
      const edge = side > 0 ? f.left : f.right;
      const free = room(s, side);
      const fits = free > width / 2 + 1.4;
      const lateral = side * (edge + (fits ? Math.min(offset, free - width / 2 - 0.4) : free - 0.25));
      const p = track.point(s, lateral);
      const y = Math.max(track.terrainHeight(p.px, p.pz), track.roadHeight(s, lateral));
      boards.push({ x: p.px, y, z: p.pz, lift: fits ? 0 : 0.7, tx: f.tx, tz: f.tz, distance, side: corner.side, width });
    };
    for (const distance of BOARD_DISTANCES) {
      const s = corner.at - distance;
      // Dentro da curva anterior a placa confundiria.
      const gap = track.wrap(s - before.apex + half) - half;
      if (corners.length > 1 && gap < 15 && gap > -170) continue;
      for (const side of [1, -1]) put(track.wrap(s), side, 2.6, distance, 2.4);
    }
    put(track.wrap(corner.at + 32), -corner.side, 7, 0, 12);
  });
  return boards;
}

/** Curvas de freada e placas do circuito, desviando dos muros. */
export function brakeBoardsOf(track, walls) {
  const line = new RacingLine(track);
  line.speedProfile(pilotProfile(1.08));
  const CELL = 4;
  const cells = Math.ceil(track.length / CELL);
  const free = { 1: new Float32Array(cells).fill(99), [-1]: new Float32Array(cells).fill(99) };
  for (const wall of walls) {
    for (const p of wall.line) {
      const here = track.project(p.x, p.z);
      if (!here) continue;
      const side = here.lateral > 0 ? 1 : -1;
      const f = track.at(here.s, {});
      const gap = Math.abs(here.lateral) - (side > 0 ? f.left : f.right) - wall.thickness / 2;
      const c = Math.floor(here.s / CELL) % cells;
      free[side][c] = Math.min(free[side][c], gap);
    }
  }
  const room = (s, side) => {
    const c = Math.floor(s / CELL);
    return Math.min(...[-2, -1, 0, 1, 2].map((d) => free[side][(c + d + cells) % cells]));
  };
  return { corners: brakingCorners(line), boards: layoutBoards(track, line, room) };
}
