/**
 * Modela uma moto para jogo a partir da foto de lado: acha as rodas, encaixa a moto-base (peças separadas e limpas)
 * no contorno da foto e devolve onde cada ponto dela vai parar. A pintura fica em moto-cor.ts.
 * Medidas em metros: frente em +X, chão em Y = 0, a roda de trás em X = 0.
 */
export interface Wheel { x: number; y: number; r: number }
export interface Shape { w: number; h: number; mask: Uint8Array }
/** As rodas na foto. `stretch`: quanto alargar a foto para as rodas ficarem redondas (moto um pouco virada). `score` de 0 a 1. */
export interface Wheels { left: Wheel; right: Wheel; stretch: number; score: number }
export type Point = [number, number];
/** Prende um ponto da moto-base (metros) num ponto da foto. */
export interface Pin { from: Point; to: Point }

export const BASE = { wheel: 0.304, axles: 1.383 };

const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Tudo que não dá para alcançar a partir da borda: o contorno sem os buracos de dentro. */
export function solid(mask: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h).fill(1), st: number[] = [], go = (i: number) => { if (out[i] && !mask[i]) { out[i] = 0; st.push(i); } };
  for (let x = 0; x < w; x++) { go(x); go((h - 1) * w + x); } for (let y = 0; y < h; y++) { go(y * w); go(y * w + w - 1); }
  while (st.length) { const i = st.pop()!, x = i % w; if (x) go(i - 1); if (x < w - 1) go(i + 1); if (i >= w) go(i - w); if (i < w * (h - 1)) go(i + w); }
  return out;
}

/** Pontos da borda com a direção para fora, em coordenadas da grade: x, y, nx, ny. */
export function outline(m: Uint8Array, w: number, h: number, step = 1): Float32Array {
  const out: number[] = [], at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]); let k = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!m[y * w + x] || (at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1)) || k++ % step) continue;
    let gx = 0, gy = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (at(x + dx, y + dy)) { gx -= dx; gy -= dy; }
    const l = Math.hypot(gx, gy); if (l > 0) out.push(x, y, gx / l, gy / l);
  }
  return Float32Array.from(out);
}

/** Procura uma roda de cada lado: o círculo que mais acompanha a borda de baixo do recorte. */
export function findWheels({ w, h, mask }: Shape): Wheels | null {
  const full = solid(mask, w, h); let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (full[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const W = x1 - x0, H = y1 - y0; if (W < 60 || H < 40 || W < H * 1.05) return null; // de frente ou de costas não serve
  const all = outline(full, w, h), rnd = seeded(7), sides: number[][] = [[], []];
  for (let i = 0; i < all.length; i += 4) { if (all[i + 1] < y0 + H * 0.3) continue; const f = (all[i] - x0) / W; if (f < 0.48) sides[0].push(i); if (f > 0.52) sides[1].push(i); }
  if (sides.some((s) => s.length < 30)) return null;
  let best: Wheels | null = null;
  for (const k of [1, 1.05, 1.1, 1.16, 1.24, 1.33]) {
    const found = sides.map((side, which) => {
      let top: Wheel & { s: number } = { x: 0, y: 0, r: 0, s: 0 }; const X = side.map((i) => all[i] * k), Y = side.map((i) => all[i + 1]), NX = side.map((i) => all[i + 2] / k), NY = side.map((i) => all[i + 3]), n = side.length;
      const rate = (cx: number, cy: number, r: number) => {
        const bins = new Uint8Array(72), tol = Math.max(1.2, r * 0.018); let out = 0;
        for (let q = 0; q < n; q++) {
          const dx = X[q] - cx, dy = Y[q] - cy, d = Math.hypot(dx, dy); if (Math.abs(d - r) < tol && (dx * NX[q] + dy * NY[q]) / d > 0.8) bins[Math.floor((Math.atan2(dy, dx) / Math.PI + 1) * 36) % 72] = 1;
          else if (dy > 0 && d > r + tol * 2 && Math.abs(dx) < r) out++; // nada pode sobrar embaixo do pneu
        }
        // conta só o lado de fora e de baixo, que quase nada cobre: de "para fora" até passar do fundo
        let c = 0, t = 0; for (let b = 0; b < 72; b++) { const a = (b + 0.5) / 36 * Math.PI - Math.PI, s = Math.sin(a), o = which ? Math.cos(a) : -Math.cos(a); if (s > 0.12 ? o > -0.75 : o > 0.55 && s > -0.5) { t++; c += bins[b]; } }
        return c / t - Math.min(0.4, (out / r) * 0.25);
      };
      for (let it = 0; it < 900; it++) {
        const [a, b, c] = [0, 1, 2].map(() => Math.floor(rnd() * n)), ax = X[a], ay = Y[a], bx = X[b] - ax, by = Y[b] - ay, ex = X[c] - ax, ey = Y[c] - ay, D = 2 * (bx * ey - by * ex); if (Math.abs(D) < W) continue;
        const ux = (ey * (bx * bx + by * by) - by * (ex * ex + ey * ey)) / D, uy = (bx * (ex * ex + ey * ey) - ex * (bx * bx + by * by)) / D, r = Math.hypot(ux, uy);
        if (r < W * k * 0.09 || r > W * k * 0.24) continue; const s = rate(ax + ux, ay + uy, r); if (s > top.s) top = { x: ax + ux, y: ay + uy, r, s };
      }
      for (let st = top.r * 0.02; st > 0.12; st /= 2) for (let again = true; again;) { again = false; for (const [dx, dy, dr] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 1], [0, 1, -1]]) { const s = rate(top.x + dx * st, top.y + dy * st, top.r + dr * st); if (s > top.s + 1e-6) { top = { x: top.x + dx * st, y: top.y + dy * st, r: top.r + dr * st, s }; again = true; } } }
      return top;
    });
    const [a, b] = found; if (!a.r || !b.r) continue;
    const even = Math.max(a.r / b.r, b.r / a.r), apart = (b.x - a.x) / ((a.r + b.r) / 2), low = Math.abs(a.y + a.r - b.y - b.r) / (b.x - a.x);
    const score = Math.min(a.s, b.s) * 0.6 + ((a.s + b.s) / 2) * 0.4 - Math.max(0, even - 1.12) * 1.5 - Math.max(0, 3.7 - apart) - Math.max(0, apart - 5.7) - Math.max(0, low - 0.08) * 3 - (k - 1) * 0.15;
    if (!best || score > best.score) best = { left: { x: a.x / k, y: a.y, r: a.r }, right: { x: b.x / k, y: b.y, r: b.r }, stretch: k, score };
  }
  return best;
}

/** A foto no espaço da moto: `flip` quando a frente está à esquerda. */
export interface Frame { toPhoto: (x: number, y: number) => Point; toBike: (px: number, py: number) => Point; rear: number; front: number; axles: number; flip: boolean }
export function frameOf(wh: Wheels, flip: boolean): Frame {
  const k = wh.stretch, [a, b] = flip ? [wh.right, wh.left] : [wh.left, wh.right], s = BASE.wheel / ((a.r + b.r) / 2), sx = flip ? -1 : 1;
  // o chão passa embaixo dos dois pneus
  const ax = a.x * k * sx, bx = b.x * k * sx, ay = -(a.y + a.r), by = -(b.y + b.r), L = Math.hypot(bx - ax, by - ay), c = (bx - ax) / L, d = (by - ay) / L;
  return {
    flip, rear: a.r * s, front: b.r * s, axles: L * s,
    toBike: (px, py) => { const x = px * k * sx - ax, y = -py - ay; return [(x * c + y * d) * s, (-x * d + y * c) * s]; },
    toPhoto: (x, y) => { const X = x / s, Y = y / s; return [((X * c - Y * d + ax) * sx) / k, -(X * d + Y * c + ay)]; },
  };
}

/** Grade onde os contornos são comparados. */
export const GRID = { x: -0.75, y: -0.06, step: 0.005, w: 580, h: 290 };
const gx = (x: number) => (x - GRID.x) / GRID.step, gy = (y: number) => (y - GRID.y) / GRID.step;

/** Desenha os triângulos vistos de lado. */
export function stamp(out: Uint8Array, p: Float32Array, tri: ArrayLike<number>) {
  const { w, h } = GRID;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ax = gx(p[a]), ay = gy(p[a + 1]), bx = gx(p[b]), by = gy(p[b + 1]), cx = gx(p[c]), cy = gy(p[c + 1]), D = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(D) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(h - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(w - 1, Math.max(ax, bx, cx)); x++) {
      const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / D, v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / D; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) out[y * w + x] = 1;
    }
  }
}

/** Deformação lisa: uma malha de controle com curvas cúbicas em cima do ajuste das rodas. */
const FFD = { x: -0.95, y: -0.35, step: 0.17, nx: 21, ny: 13 };
export class Warp {
  readonly d = new Float64Array(FFD.nx * FFD.ny * 2);
  constructor(readonly rear: number, readonly front: number, readonly axles: number) {}
  /** Só as rodas no lugar, sem deformar. */
  start(x: number, y: number): Point { const L = BASE.axles; return [x < 0 ? x : x > L ? this.axles + x - L : (x / L) * this.axles, y]; }
  static weights(x: number, y: number): [number[], number[]] {
    const u = Math.min(FFD.nx - 3.001, Math.max(1, (x - FFD.x) / FFD.step)), v = Math.min(FFD.ny - 3.001, Math.max(1, (y - FFD.y) / FFD.step)), i = Math.floor(u), j = Math.floor(v);
    const B = (t: number) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], bu = B(u - i), bv = B(v - j), id: number[] = [], wt: number[] = [];
    for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { id.push((j - 1 + b) * FFD.nx + i - 1 + a); wt.push(bu[a] * bv[b]); }
    return [id, wt];
  }
  move(x: number, y: number): Point { const [id, wt] = Warp.weights(x, y), p = this.start(x, y); for (let q = 0; q < 16; q++) { p[0] += this.d[id[q] * 2] * wt[q]; p[1] += this.d[id[q] * 2 + 1] * wt[q]; } return p; }
}

/** Resolve A x = b, com A simétrica positiva. Estraga A. */
function solve(A: Float64Array, b: Float64Array, n: number) {
  for (let j = 0; j < n; j++) {
    let s = A[j * n + j]; for (let k = 0; k < j; k++) s -= A[j * n + k] ** 2; const d = Math.sqrt(Math.max(s, 1e-12)); A[j * n + j] = d;
    for (let i = j + 1; i < n; i++) { let t = A[i * n + j]; if (t !== 0 || j) for (let k = 0; k < j; k++) t -= A[i * n + k] * A[j * n + k]; A[i * n + j] = t / d; }
  }
  for (let i = 0; i < n; i++) { let t = b[i]; for (let k = 0; k < i; k++) t -= A[i * n + k] * b[k]; b[i] = t / A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let t = b[i]; for (let k = i + 1; k < n; k++) t -= A[k * n + i] * b[k]; b[i] = t / A[i * n + i]; }
  return b;
}

export interface Fitted { warp: Warp; frame: Frame; /** quanto os contornos coincidem, de 0 a 1 */ match: number; /** o mesmo, antes de deformar */ before: number; photo: Uint8Array }

const overlap = (a: Uint8Array, b: Uint8Array) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { i += a[k] & b[k]; u += a[k] | b[k]; } return i / Math.max(1, u); };
export function moved(p: Float32Array, wheel: Uint8Array, warp: Warp): Float32Array {
  const o = p.slice(), near = BASE.wheel;
  for (let i = 0, v = 0; i < p.length; i += 3, v++) {
    if (wheel[v]) { const f = wheel[v] === 2, r = f ? warp.front : warp.rear, k = r / near; o[i] = (f ? warp.axles : 0) + (p[i] - (f ? BASE.axles : 0)) * k; o[i + 1] = r + (p[i + 1] - near) * k; }
    else { const q = warp.move(p[i], p[i + 1]); o[i] = q[0]; o[i + 1] = q[1]; }
  }
  return o;
}

/** Encaixa a moto-base no contorno. `wheel`: por vértice, 1 = roda de trás, 2 = roda da frente, 0 = resto. */
export function fitBike(pos: Float32Array, tri: Uint32Array, wheel: Uint8Array, view: Shape, wheels: Wheels, flip: boolean, pins: Pin[] = [], loose = 1): Fitted {
  const frame = frameOf(wheels, flip), warp = new Warp(frame.rear, frame.front, frame.axles), { w, h } = GRID, full = solid(view.mask, view.w, view.h), photo = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [a, b] = frame.toPhoto(GRID.x + x * GRID.step, GRID.y + y * GRID.step), i = Math.round(a), j = Math.round(b); if (i >= 0 && j >= 0 && i < view.w && j < view.h) photo[y * w + x] = full[j * view.w + i]; }
  const draw = () => { const m = new Uint8Array(w * h); stamp(m, moved(pos, wheel, warp), tri); return solid(m, w, h); };
  const rest = new Uint8Array(w * h); stamp(rest, pos, tri); const baseMask = solid(rest, w, h), before = overlap(draw(), photo);
  const inWheel = (x: number, y: number, k: number) => Math.hypot(x, y - BASE.wheel) < BASE.wheel * k || Math.hypot(x - BASE.axles, y - BASE.wheel) < BASE.wheel * k;
  const inNew = (x: number, y: number, k: number) => Math.hypot(x, y - warp.rear) < warp.rear * k || Math.hypot(x - warp.axles, y - warp.front) < warp.front * k;
  const pts = (m: Uint8Array, skip: (x: number, y: number, k: number) => boolean) => { const o = outline(m, w, h, 2), r: number[] = []; for (let i = 0; i < o.length; i += 4) { const x = GRID.x + o[i] * GRID.step, y = GRID.y + o[i + 1] * GRID.step; if (!skip(x, y, 1.05)) r.push(x, y, o[i + 2], o[i + 3]); } return Float64Array.from(r); };
  const T = pts(baseMask, inWheel), P = pts(photo, inNew), N = FFD.nx * FFD.ny, n = N * 2, rows = Array.from({ length: T.length / 4 }, (_, i) => Warp.weights(T[i * 4], T[i * 4 + 1]));
  if (P.length < 40) return { warp, frame, match: before, before, photo };
  const ROUNDS = 14;
  for (let it = 0; it < ROUNDS; it++) {
    const f = it / (ROUNDS - 1), reach = 0.3 * (1 - f) + 0.05 * f, stiff = (3 * 0.012 ** f) / loose, A = new Float64Array(n * n), b = new Float64Array(n), cur = new Float64Array(T.length / 2);
    /** Peso de um par: puxa forte na direção da borda e fraco ao longo dela. */
    const pull = (id: number[], wt: number[], tx: number, ty: number, nx: number, ny: number, k: number) => {
      const s = 0.12, xx = k * (nx * nx * (1 - s) + s), yy = k * (ny * ny * (1 - s) + s), xy = k * nx * ny * (1 - s);
      for (let p = 0; p < 16; p++) { const i = id[p] * 2, a = wt[p]; b[i] += a * (xx * tx + xy * ty); b[i + 1] += a * (xy * tx + yy * ty); for (let q = 0; q < 16; q++) { const j = id[q] * 2, c = a * wt[q]; A[i * n + j] += c * xx; A[i * n + j + 1] += c * xy; A[(i + 1) * n + j] += c * xy; A[(i + 1) * n + j + 1] += c * yy; } }
    };
    for (let i = 0; i < rows.length; i++) { const q = warp.move(T[i * 4], T[i * 4 + 1]); cur[i * 2] = q[0]; cur[i * 2 + 1] = q[1]; }
    const pair = (i: number, j: number, k: number) => { const s = warp.start(T[i * 4], T[i * 4 + 1]); pull(rows[i][0], rows[i][1], P[j * 4] - s[0], P[j * 4 + 1] - s[1], P[j * 4 + 2], P[j * 4 + 3], k); };
    const near = (x: number, y: number, nx: number, ny: number, X: Float64Array, st: number, D: Float64Array, ds: number) => { let best = -1, d = reach * reach; for (let j = 0, m = X.length / st; j < m; j++) { const a = X[j * st] - x, c = X[j * st + 1] - y, e = a * a + c * c; if (e < d && D[j * ds + 2] * nx + D[j * ds + 3] * ny > 0.55) { d = e; best = j; } } return [best, Math.sqrt(d)]; };
    const soft = (d: number) => 1 / (1 + (d / (reach * 0.5)) ** 2);
    for (let i = 0; i < rows.length; i++) { const [j, d] = near(cur[i * 2], cur[i * 2 + 1], T[i * 4 + 2], T[i * 4 + 3], P, 4, P, 4); if (j >= 0) pair(i, j, soft(d)); }
    for (let j = 0; j < P.length / 4; j++) { const [i, d] = near(P[j * 4], P[j * 4 + 1], P[j * 4 + 2], P[j * 4 + 3], cur, 2, T, 4); if (i >= 0) pair(i, j, soft(d)); }
    // perto dos eixos nada sai do lugar: é onde o garfo e a balança seguram as rodas
    for (const [cx, r, r1] of [[0, BASE.wheel, warp.rear], [BASE.axles, BASE.wheel, warp.front]]) for (const [dx, dy, k] of [[0, 0, 400], [0.06, 0, 60], [-0.06, 0, 60], [0, 0.08, 60], [0, -0.08, 60]]) { const [id, wt] = Warp.weights(cx + dx, r + dy); pull(id, wt, 0, r1 - r, 0, 0, k / 0.12); }
    for (const { from, to } of pins) { const [id, wt] = Warp.weights(...from), s = warp.start(...from); pull(id, wt, to[0] - s[0], to[1] - s[1], 0, 0, 500 / 0.12); }
    const reg = (ids: number[], c: number[], k: number) => { for (let p = 0; p < ids.length; p++) for (let q = 0; q < ids.length; q++) for (let a = 0; a < 2; a++) A[(ids[p] * 2 + a) * n + ids[q] * 2 + a] += k * c[p] * c[q]; }, K = stiff * 60;
    for (let y = 0; y < FFD.ny; y++) for (let x = 0; x < FFD.nx; x++) {
      const i = y * FFD.nx + x; if (x > 0 && x < FFD.nx - 1) reg([i - 1, i, i + 1], [1, -2, 1], K); if (y > 0 && y < FFD.ny - 1) reg([i - FFD.nx, i, i + FFD.nx], [1, -2, 1], K);
      if (x < FFD.nx - 1 && y < FFD.ny - 1) reg([i, i + 1, i + FFD.nx, i + FFD.nx + 1], [1, -1, -1, 1], K * 2);
      if (x < FFD.nx - 1) reg([i, i + 1], [1, -1], K * 0.06); if (y < FFD.ny - 1) reg([i, i + FFD.nx], [1, -1], K * 0.06); reg([i], [1], 1e-4);
    }
    warp.d.set(solve(A, b, n));
  }
  return { warp, frame, match: overlap(draw(), photo), before, photo };
}
