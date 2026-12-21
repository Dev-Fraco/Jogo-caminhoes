import { CITY, HALF, PITCH, PRICES } from '../config';

export type Axis = 'ns' | 'ew';
/** Direção de um braço do cruzamento: n = -z, s = +z, e = +x, w = -x. */
export type Arm = 'n' | 's' | 'e' | 'w';

export interface Lot {
  id: string;
  /** Código curto mostrado ao jogador, ex.: Q37-T2. */
  label: string;
  block: { i: number; j: number };
  x0: number; z0: number; x1: number; z1: number;
  cx: number; cz: number;
  w: number; d: number;
  price: number;
  mega: boolean;
}

export interface Block { i: number; j: number; x0: number; z0: number; x1: number; z1: number; mega: boolean }

export interface Intersection { k: number; l: number; x: number; z: number; arms: Record<Arm, boolean> }

export const ARM_VEC: Record<Arm, { x: number; z: number }> = {
  n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 },
};
export const armAxis = (a: Arm): Axis => (a === 'n' || a === 's' ? 'ns' : 'ew');

/** Coordenada do eixo da rua de índice k (0..BLOCKS). */
export const lineCoord = (k: number) => k * PITCH - HALF;

const N = CITY.BLOCKS;
export const isMegaBlock = (i: number, j: number) =>
  i >= CITY.MEGA.from && i <= CITY.MEGA.to && j >= CITY.MEGA.from && j <= CITY.MEGA.to;
const inGrid = (i: number, j: number) => i >= 0 && j >= 0 && i < N && j < N;

/** Trecho da rua vertical k entre as ruas horizontais l e l+1 existe? */
export function vSegment(k: number, l: number): boolean {
  if (l < 0 || l >= N || k < 0 || k > N) return false;
  if (k === 0 || k === N) return true;
  return !(isMegaBlock(k - 1, l) && isMegaBlock(k, l));
}
/** Trecho da rua horizontal l entre as ruas verticais k e k+1 existe? */
export function hSegment(k: number, l: number): boolean {
  if (k < 0 || k >= N || l < 0 || l > N) return false;
  if (l === 0 || l === N) return true;
  return !(isMegaBlock(k, l - 1) && isMegaBlock(k, l));
}

/** Uma rua inteira (de ponta a ponta) sem interrupção: é onde os carros circulam. */
export function lineIsContinuous(axis: Axis, k: number): boolean {
  for (let m = 0; m < N; m++) if (!(axis === 'ns' ? vSegment(k, m) : hSegment(m, k))) return false;
  return true;
}

function lotPrice(cx: number, cz: number): number {
  const maxD = Math.hypot(HALF, HALF);
  const t = Math.max(0, 1 - Math.hypot(cx, cz) / maxD);
  const p = PRICES.LOT_MIN + (PRICES.LOT_MAX - PRICES.LOT_MIN) * t * t;
  return Math.round(p / 100) * 100;
}

export interface CityLayout {
  blocks: Block[];
  lots: Lot[];
  intersections: Intersection[];
  mega: Lot;
  lotById: Map<string, Lot>;
}

export function buildLayout(): CityLayout {
  const blocks: Block[] = [];
  const lots: Lot[] = [];
  const half = CITY.ROAD / 2;
  let blockNo = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x0 = lineCoord(i) + half, x1 = lineCoord(i + 1) - half;
      const z0 = lineCoord(j) + half, z1 = lineCoord(j + 1) - half;
      const mega = isMegaBlock(i, j);
      blocks.push({ i, j, x0, z0, x1, z1, mega });
      if (mega) continue;
      blockNo++;
      const s = CITY.SIDEWALK, n = CITY.LOTS_PER_SIDE, g = CITY.LOT_GAP / 2;
      const w = (x1 - x0 - 2 * s) / n, d = (z1 - z0 - 2 * s) / n;
      for (let b = 0; b < n; b++) {
        for (let a = 0; a < n; a++) {
          const lx0 = x0 + s + a * w + g, lz0 = z0 + s + b * d + g;
          const lx1 = lx0 + w - 2 * g, lz1 = lz0 + d - 2 * g;
          const cx = (lx0 + lx1) / 2, cz = (lz0 + lz1) / 2;
          const no = b * n + a + 1;
          lots.push({
            id: `L-${i}-${j}-${no}`, label: `Q${blockNo}-T${no}`, block: { i, j },
            x0: lx0, z0: lz0, x1: lx1, z1: lz1, cx, cz, w: lx1 - lx0, d: lz1 - lz0,
            price: lotPrice(cx, cz), mega: false,
          });
        }
      }
    }
  }
  // Lote Central: os quarteirões fundidos + as ruas que existiam entre eles, menos a calçada externa.
  const f = CITY.MEGA.from, t = CITY.MEGA.to, s = CITY.SIDEWALK;
  const mx0 = lineCoord(f) + half + s, mx1 = lineCoord(t + 1) - half - s;
  const mz0 = lineCoord(f) + half + s, mz1 = lineCoord(t + 1) - half - s;
  const mega: Lot = {
    id: 'MEGA', label: 'LOTE CENTRAL', block: { i: f, j: f },
    x0: mx0, z0: mz0, x1: mx1, z1: mz1, cx: (mx0 + mx1) / 2, cz: (mz0 + mz1) / 2,
    w: mx1 - mx0, d: mz1 - mz0, price: PRICES.MEGA, mega: true,
  };
  lots.push(mega);

  const intersections: Intersection[] = [];
  for (let l = 0; l <= N; l++) {
    for (let k = 0; k <= N; k++) {
      const arms = { n: vSegment(k, l - 1), s: vSegment(k, l), w: hSegment(k - 1, l), e: hSegment(k, l) };
      if (arms.n || arms.s || arms.e || arms.w) intersections.push({ k, l, x: lineCoord(k), z: lineCoord(l), arms });
    }
  }
  return { blocks, lots, intersections, mega, lotById: new Map(lots.map((x) => [x.id, x])) };
}

/** Bloco elevado (calçada) em (x, z) — inclui o retângulo inteiro do Lote Central. */
export function blockRectAt(x: number, z: number): { x0: number; z0: number; x1: number; z1: number } | null {
  const half = CITY.ROAD / 2;
  const i = Math.floor((x + HALF) / PITCH), j = Math.floor((z + HALF) / PITCH);
  if (!inGrid(i, j)) return null;
  if (isMegaBlock(i, j)) {
    return { x0: lineCoord(CITY.MEGA.from) + half, z0: lineCoord(CITY.MEGA.from) + half, x1: lineCoord(CITY.MEGA.to + 1) - half, z1: lineCoord(CITY.MEGA.to + 1) - half };
  }
  return { x0: lineCoord(i) + half, z0: lineCoord(j) + half, x1: lineCoord(i + 1) - half, z1: lineCoord(j + 1) - half };
}

/** Terreno que contém o ponto (x, z), ou null (rua, calçada, divisa). */
export function lotAt(layout: CityLayout, x: number, z: number): Lot | null {
  const m = layout.mega;
  if (x >= m.x0 && x <= m.x1 && z >= m.z0 && z <= m.z1) return m;
  const i = Math.floor((x + HALF) / PITCH), j = Math.floor((z + HALF) / PITCH);
  if (!inGrid(i, j) || isMegaBlock(i, j)) return null;
  const n = CITY.LOTS_PER_SIDE;
  for (let no = 1; no <= n * n; no++) {
    const lot = layout.lotById.get(`L-${i}-${j}-${no}`);
    if (lot && x >= lot.x0 && x <= lot.x1 && z >= lot.z0 && z <= lot.z1) return lot;
  }
  return null;
}

export const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
