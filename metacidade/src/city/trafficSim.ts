import { CITY, HALF } from '../config';
import { lineCoord, lineIsContinuous, type Axis } from './layout';
import { lightFor } from './signals';

export interface Car {
  axis: Axis;
  /** Índice da rua (0..BLOCKS). */
  k: number;
  /** +1 = sentido positivo do eixo (+z ou +x); -1 = negativo. */
  dir: 1 | -1;
  lane: 0 | 1;
  /** Posição do centro do carro ao longo da rua. */
  s: number;
  v: number;
  vmax: number;
  color: number;
}

export const CAR_LEN = 4.4;
const ACCEL = 3, DECEL = 7, WRAP = HALF + 40;

/** Deslocamento lateral do eixo da rua (mão inglesa? não: Brasil, mão direita). */
export function carLateral(c: Car): number {
  const off = CITY.LANES[c.lane];
  return c.axis === 'ns' ? -c.dir * off : c.dir * off;
}
export function carWorld(c: Car): { x: number; z: number; yaw: number } {
  const lat = carLateral(c), line = lineCoord(c.k);
  if (c.axis === 'ns') return { x: line + lat, z: c.s, yaw: c.dir > 0 ? 0 : Math.PI };
  return { x: c.s, z: line + lat, yaw: c.dir > 0 ? Math.PI / 2 : -Math.PI / 2 };
}

const PALETTE = [0xd32f2f, 0x1976d2, 0xfafafa, 0x212121, 0x9e9e9e, 0xfbc02d, 0x388e3c, 0x6d4c41, 0x7b1fa2, 0xf57c00];

export function spawnCars(count: number, rnd: () => number = Math.random): Car[] {
  const lanes: { axis: Axis; k: number; dir: 1 | -1; lane: 0 | 1 }[] = [];
  for (const axis of ['ns', 'ew'] as Axis[])
    for (let k = 0; k <= CITY.BLOCKS; k++) {
      if (!lineIsContinuous(axis, k)) continue;
      for (const dir of [1, -1] as const) for (const lane of [0, 1] as const) {
        // Nas ruas da borda da cidade só existe o lado de dentro para os carros fazerem sentido visualmente; mantemos as duas mãos.
        lanes.push({ axis, k, dir, lane });
      }
    }
  const cars: Car[] = [];
  for (let n = 0; n < count; n++) {
    const L = lanes[n % lanes.length];
    // Espalha os carros da mesma faixa ao longo da rua.
    const round = Math.floor(n / lanes.length);
    const s = -WRAP + ((round * 0.37 + rnd() * 0.3 + (n % 7) * 0.11) % 1) * 2 * WRAP;
    const vmax = 9 + rnd() * 5;
    cars.push({ ...L, s, v: vmax * 0.6, vmax, color: PALETTE[Math.floor(rnd() * PALETTE.length)] });
  }
  return cars;
}

/** Distância livre até onde o carro precisa parar (Infinity = nada à frente). */
function freeGap(c: Car, cars: Car[], t: number, obstacles: { x: number; z: number }[]): number {
  const front = c.s + c.dir * (CAR_LEN / 2);
  let gap = Infinity;
  // 1) Semáforo do próximo cruzamento.
  for (let m = 0; m <= CITY.BLOCKS; m++) {
    const stop = lineCoord(m) - c.dir * CITY.STOP_LINE;
    const g = (stop - front) * c.dir;
    if (g < -1.5 || g > 80) continue; // já passou da linha (segue) ou está longe demais para importar
    const light = c.axis === 'ns' ? lightFor('ns', c.k, m, t) : lightFor('ew', m, c.k, t);
    const cantStop = c.v * c.v / (2 * DECEL) > g; // no amarelo, se não dá para parar com segurança, segue
    if (light === 'red' || (light === 'yellow' && !cantStop)) gap = Math.min(gap, Math.max(0, g));
    break;
  }
  // 2) Carro da frente na mesma faixa.
  for (const o of cars) {
    if (o === c || o.axis !== c.axis || o.k !== c.k || o.dir !== c.dir || o.lane !== c.lane) continue;
    const d = (o.s - c.s) * c.dir;
    if (d > 0) gap = Math.min(gap, d - CAR_LEN - 2.5);
  }
  // 3) Pedestres / jogador na frente do carro.
  const p = carWorld(c);
  for (const ob of obstacles) {
    const along = c.axis === 'ns' ? (ob.z - p.z) * c.dir : (ob.x - p.x) * c.dir;
    const side = c.axis === 'ns' ? Math.abs(ob.x - p.x) : Math.abs(ob.z - p.z);
    if (side < 2.2 && along > 0 && along < 30) gap = Math.min(gap, along - CAR_LEN / 2 - 2.5);
  }
  return gap;
}

export function stepCars(cars: Car[], dt: number, t: number, obstacles: { x: number; z: number }[] = []) {
  for (const c of cars) {
    const gap = freeGap(c, cars, t, obstacles);
    const allowed = gap === Infinity ? c.vmax : Math.sqrt(2 * DECEL * 0.8 * Math.max(0, gap - 0.3));
    const target = Math.min(c.vmax, allowed);
    if (c.v < target) c.v = Math.min(target, c.v + ACCEL * dt);
    else c.v = Math.max(target, c.v - DECEL * 1.6 * dt);
    c.s += c.dir * c.v * dt;
    if (c.s * c.dir > WRAP) c.s = -c.dir * WRAP;
  }
}
