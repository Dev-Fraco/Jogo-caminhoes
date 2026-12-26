import { distanceTo } from './mask';

/**
 * Encaixa nas fotos uma malha feita por IA. A IA inventa proporções e pode entregar o objeto virado:
 * 1. testa todas as orientações (6 lados para cima, 24 giros) numa malha bem simplificada;
 * 2. refina giro, tamanho por eixo e posição, puxando o contorno da malha para o contorno das fotos;
 * 3. deforma de leve com uma gaiola suave, para fechar o que sobrou.
 * Contas puras, sem DOM. Só vê contornos: um relevo no meio da peça fica como a IA fez.
 */
/** A câmera que o reconstruct descobre para cada foto. `sd`: distância com sinal até o contorno, em pixels, positiva dentro. */
export interface FitCam { w: number; h: number; sd: Float32Array; box: [number, number, number, number]; R: number[]; U: number[]; F: number[]; cx: number; cy: number; s: number; d: number }
export interface FitOptions {
  /** Concordância média mínima para aceitar, de 0 a 1. Padrão 0,8: nos testes, objeto errado ficou até 0,74 e o certo, mesmo com câmera e peças erradas, acima de 0,84. */
  accept?: number;
  /** 0: só gira, estica e move. 1: deformação leve normal. Maior: mais solta. */
  bend?: number;
  onProgress?: (fraction: number, step: string) => void | Promise<void>;
}
export interface FitResult {
  /** No espaço das câmeras (altura perto de 1, origem no eixo da volta), na mesma ordem de vértices da entrada. */
  positions: Float32Array;
  /** Área em comum dividida pela área total (IoU) entre a malha e o recorte de cada foto, de 0 a 1. */
  each: number[];
  agreement: number;
  /** O mesmo, antes da deformação. */
  rigid: number;
  /** Quanto cada eixo da malha original foi esticado. */
  scale: [number, number, number];
  /** Deslocamento da deformação, em alturas do objeto: o maior e o médio. */
  moved: { max: number; mean: number };
}

type M3 = number[]; // por linhas
interface Pose { R: M3; s: number[]; t: number[] }
interface Mesh { p: Float32Array; tri: Uint32Array }
/** Uma foto vista por uma grade grossa de G células, com folga em volta do objeto. */
interface Grid { c: FitCam; nx: number; ny: number; x0: number; y0: number; q: number; sd: Float32Array; gx: Float32Array; gy: Float32Array; edge: number[]; area: number; id: Int32Array }
/** Uma cobrança do contorno: o ponto (x, y, z) deve andar r na direção g. */
interface Rows { n: number; x: Float64Array; g: Float64Array; r: Float64Array; w: Float64Array }

const mul = (a: M3, b: M3): M3 => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]));
const turnY = (a: number): M3 => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
/** Giros que põem cada um dos seis lados da malha para cima. */
const UPS: M3[] = [[1, 0, 0, 0, 1, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, -1, 0], [1, 0, 0, 0, 0, -1, 0, 1, 0], [1, 0, 0, 0, -1, 0, 0, 0, -1], [0, -1, 0, 1, 0, 0, 0, 0, 1], [0, 1, 0, -1, 0, 0, 0, 0, 1]];

function grid(c: FitCam, G: number): Grid {
  const bw = c.box[1] - c.box[0], bh = c.box[3] - c.box[2], pad = Math.max(bw, bh) * 0.15, q = (Math.max(bw, bh) + pad * 2) / G, nx = Math.ceil((bw + pad * 2) / q), ny = Math.ceil((bh + pad * 2) / q), x0 = c.box[0] - pad, y0 = c.box[2] - pad;
  const n = nx * ny, sd = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n), edge: number[] = []; let area = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * q, y = y0 + (j + 0.5) * q, X = Math.min(c.w - 1.001, Math.max(0, x)), Y = Math.min(c.h - 1.001, Math.max(0, y)), a = X | 0, b = Y | 0, fx = X - a, fy = Y - b, o = b * c.w + a;
    sd[j * nx + i] = ((c.sd[o] * (1 - fx) + c.sd[o + 1] * fx) * (1 - fy) + (c.sd[o + c.w] * (1 - fx) + c.sd[o + c.w + 1] * fx) * fy - Math.hypot(X - x, Y - y)) / c.s;
  }
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = j * nx + i, a = sd[o + 1] - sd[o - 1], b = sd[o + nx] - sd[o - nx], l = Math.hypot(a, b) || 1; gx[o] = a / l; gy[o] = b / l;
    if (sd[o] > 0) { area++; if (sd[o - 1] <= 0 || sd[o + 1] <= 0 || sd[o - nx] <= 0 || sd[o + nx] <= 0) edge.push(o); }
  }
  return { c, nx, ny, x0, y0, q, sd, gx, gy, edge, area, id: new Int32Array(n) };
}

let flat = new Float32Array(0);
/** Pinta a silhueta da malha na grade: cada célula guarda um triângulo que a cobre (número + 1). Devolve o IoU com a foto. */
function draw(g: Grid, m: Mesh): number {
  const { c, nx, ny, id } = g, { p, tri } = m, n = p.length / 3, mx = c.w / 2, my = c.h / 2, R = c.R, U = c.U, F = c.F;
  if (flat.length < n * 2) flat = new Float32Array(n * 2);
  const f = flat; id.fill(0);
  for (let i = 0, o = 0; o < n * 3; i += 2, o += 3) {
    const x = p[o], y = p[o + 1], z = p[o + 2], k = c.d / Math.max(0.3, c.d - (F[0] * x + F[1] * y + F[2] * z));
    f[i] = (mx + (c.cx - mx + (R[0] * x + R[2] * z) * c.s) * k - g.x0) / g.q - 0.5; f[i + 1] = (my + (c.cy - my - (U[0] * x + U[1] * y + U[2] * z) * c.s) * k - g.y0) / g.q - 0.5;
  }
  let lost = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 2, b = tri[t + 1] * 2, d = tri[t + 2] * 2, ax = f[a], ay = f[a + 1], bx = f[b], by = f[b + 1], dx = f[d], dy = f[d + 1];
    // Peça mais fina que a célula também aparece: marca a célula do primeiro vértice
    const ix = Math.round(ax), iy = Math.round(ay);
    if (ix >= 0 && iy >= 0 && ix < nx && iy < ny) id[iy * nx + ix] = t / 3 + 1; else lost++;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, dx))), x1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, dx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, dy))), y1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, dy)));
    if (x0 > x1 || y0 > y1) continue;
    const ar = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax); if (!ar) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (id[y * nx + x]) continue; // para a silhueta, qualquer triângulo serve
      const u = ((x - ax) * (dy - ay) - (y - ay) * (dx - ax)) / ar, v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / ar;
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) id[y * nx + x] = t / 3 + 1;
    }
  }
  let both = 0, mine = 0; for (let i = 0; i < id.length; i++) if (id[i]) { mine++; if (g.sd[i] > 0) both++; }
  return (both / (mine + g.area - both || 1)) * (1 - lost / (tri.length / 3 || 1));
}
const score = (gs: Grid[], m: Mesh) => gs.map((g) => draw(g, m));
const mean = (a: number[]) => a.reduce((t, v) => t + v, 0) / a.length;

/** Compara os contornos nos dois sentidos (malha -> foto e foto -> malha). Além de `cut` não é a mesma borda: ignora. */
function contour(gs: Grid[], m: Mesh, cut: number): { rows: Rows; iou: number } {
  const X: number[] = [], Gr: number[] = [], Re: number[] = [], W: number[] = []; let iou = 0;
  for (const g of gs) {
    iou += draw(g, m) / gs.length;
    const { nx, ny, id, c } = g, cell = g.q / c.s, mx = c.w / 2, my = c.h / 2, on = new Uint8Array(nx * ny);
    let any = false;
    for (let j = 2; j < ny - 2; j++) for (let i = 2; i < nx - 2; i++) { const o = j * nx + i; if (id[o] && (!id[o - 1] || !id[o + 1] || !id[o - nx] || !id[o + nx])) { on[o] = 1; any = true; } }
    if (!any) continue;
    const { p, tri } = m, base = 1 / Math.sqrt(g.edge.length || 1) / Math.sqrt(gs.length); // todas as fotos pesam igual
    const add = (o: number, nX: number, nY: number, r: number) => {
      // Para que lado fica o cheio da malha; bordas de lados opostos de uma peça fina não se casam
      let a = 0, b = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (id[o + v * nx + u]) { a += u; b += v; }
      const l = Math.hypot(a, b), facing = l ? (a * nX + b * nY) / l : 0; if (facing < 0.3) return;
      const t = (id[o] - 1) * 3, A = tri[t] * 3, B = tri[t + 1] * 3, C = tri[t + 2] * 3, x = o % nx, y = (o / nx) | 0; // `flat` é desta foto
      const ax = flat[tri[t] * 2], ay = flat[tri[t] * 2 + 1], bx = flat[tri[t + 1] * 2] - ax, by = flat[tri[t + 1] * 2 + 1] - ay, dx = flat[tri[t + 2] * 2] - ax, dy = flat[tri[t + 2] * 2 + 1] - ay, ar = bx * dy - by * dx;
      let u = ar ? ((x - ax) * dy - (y - ay) * dx) / ar : 0, v = ar ? (bx * (y - ay) - by * (x - ax)) / ar : 0; u = Math.min(1, Math.max(0, u)); v = Math.min(1 - u, Math.max(0, v));
      const P = [0, 1, 2].map((k) => p[A + k] * (1 - u - v) + p[B + k] * u + p[C + k] * v);
      const Z = c.d - (c.F[0] * P[0] + c.F[1] * P[1] + c.F[2] * P[2]), k = c.d / Math.max(0.3, Z), sx = (g.x0 + (x + 0.5) * g.q - mx) / Z / c.s, sy = (g.y0 + (y + 0.5) * g.q - my) / Z / c.s;
      X.push(...P); for (let e = 0; e < 3; e++) Gr.push(nX * (k * c.R[e] + sx * c.F[e]) + nY * (-k * c.U[e] + sy * c.F[e]));
      Re.push(r); W.push(((1 - (r / cut) ** 2) * base) ** 2 * facing);
    };
    for (let o = 0; o < on.length; o++) if (on[o]) { const r = cell / 2 - g.sd[o]; if (Math.abs(r) < cut) add(o, g.gx[o], g.gy[o], r); }
    const { dist, src } = distanceTo((i) => !!on[i], nx, ny);
    for (const o of g.edge) if (dist[o] * cell < cut) { const q = src[o], r = (((o % nx) - (q % nx)) * g.gx[o] + (((o / nx) | 0) - ((q / nx) | 0)) * g.gy[o]) * cell; add(q, g.gx[o], g.gy[o], r); }
  }
  return { rows: { n: Re.length, x: Float64Array.from(X), g: Float64Array.from(Gr), r: Float64Array.from(Re), w: Float64Array.from(W) }, iou };
}

/** Junta os vértices que caem na mesma célula: a malha de 150 mil triângulos vira alguns milhares com a mesma silhueta. */
function simplify(p: Float32Array, tri: Uint32Array, lo: number[], size: number, N: number): Mesh {
  const n = p.length / 3, to = new Int32Array(n), ids = new Map<number, number>(), sum: number[] = [], cnt: number[] = [], out: number[] = [], seen = new Set<number>(), L = N + 1;
  for (let i = 0; i < n; i++) {
    const k = (Math.floor(((p[i * 3] - lo[0]) / size) * N) * L + Math.floor(((p[i * 3 + 1] - lo[1]) / size) * N)) * L + Math.floor(((p[i * 3 + 2] - lo[2]) / size) * N); let v = ids.get(k);
    if (v === undefined) { ids.set(k, (v = cnt.length)); cnt.push(0); sum.push(0, 0, 0); }
    to[i] = v; cnt[v]++; for (let c = 0; c < 3; c++) sum[v * 3 + c] += p[i * 3 + c];
  }
  const V = cnt.length;
  for (let t = 0; t < tri.length; t += 3) {
    const a = to[tri[t]], b = to[tri[t + 1]], c = to[tri[t + 2]]; if (a === b || b === c || a === c) continue;
    const l = Math.min(a, b, c), h = Math.max(a, b, c), k = (l * V + (a + b + c - l - h)) * V + h; if (seen.has(k)) continue; // a silhueta não liga para o lado da face
    seen.add(k); out.push(a, b, c);
  }
  return { p: Float32Array.from(sum, (v, i) => v / cnt[(i / 3) | 0]), tri: Uint32Array.from(out) };
}

function place(src: Float32Array, c0: number[], { R, s, t }: Pose): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) { const x = (src[i] - c0[0]) * s[0], y = (src[i + 1] - c0[1]) * s[1], z = (src[i + 2] - c0[2]) * s[2]; for (let k = 0; k < 3; k++) out[i + k] = R[k * 3] * x + R[k * 3 + 1] * y + R[k * 3 + 2] * z + t[k]; }
  return out;
}

/** Sistema pequeno e simétrico (Gauss com pivô). */
function solve(A: number[][], b: number[]) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-14) return new Array<number>(n).fill(0);
    for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; if (f) for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let v = M[i][n]; for (let k = i + 1; k < n; k++) v -= M[i][k] * x[k]; x[i] = v / M[i][i]; }
  return x;
}

/** Gauss-Newton em giro, tamanho por eixo e posição. Guarda a melhor pose que passou. */
function refine(gs: Grid[], src: Mesh, c0: number[], start: Pose, rounds: number, cut0: number, cut1: number) {
  let pose = start, best = { pose: start, iou: -1 };
  for (let it = 0; it <= rounds; it++) {
    const { rows, iou } = contour(gs, { p: place(src.p, c0, pose), tri: src.tri }, cut0 * (cut1 / cut0) ** (it / rounds));
    if (iou > best.iou) best = { pose, iou };
    if (it === rounds || rows.n < 30) break;
    const { R, s, t } = pose, A = Array.from({ length: 9 }, () => new Array<number>(9).fill(0)), b = new Array<number>(9).fill(0), v = new Array<number>(9); let tot = 0;
    for (let i = 0; i < rows.n; i++) {
      const g0 = rows.g[i * 3], g1 = rows.g[i * 3 + 1], g2 = rows.g[i * 3 + 2], x = rows.x[i * 3] - t[0], y = rows.x[i * 3 + 1] - t[1], z = rows.x[i * 3 + 2] - t[2], w = rows.w[i]; tot += w;
      v[0] = g0; v[1] = g1; v[2] = g2; v[3] = y * g2 - z * g1; v[4] = z * g0 - x * g2; v[5] = x * g1 - y * g0;
      for (let e = 0; e < 3; e++) v[6 + e] = (R[e] * g0 + R[3 + e] * g1 + R[6 + e] * g2) * (R[e] * x + R[3 + e] * y + R[6 + e] * z);
      for (let j = 0; j < 9; j++) { b[j] += w * v[j] * rows.r[i]; for (let k = 0; k <= j; k++) A[j][k] += w * v[j] * v[k]; }
    }
    for (let j = 0; j < 9; j++) { A[j][j] += tot * 2e-3; for (let k = 0; k < j; k++) A[k][j] = A[j][k]; }
    const q = solve(A, b), l = Math.hypot(q[3], q[4], q[5]), a = Math.min(l, 0.35), [ux, uy, uz] = l ? [q[3] / l, q[4] / l, q[5] / l] : [0, 1, 0], S = Math.sin(a), C = Math.cos(a), D = 1 - C, lim = (x: number) => Math.exp(Math.min(0.25, Math.max(-0.25, x)));
    pose = { R: mul([C + ux * ux * D, ux * uy * D - uz * S, ux * uz * D + uy * S, uy * ux * D + uz * S, C + uy * uy * D, uy * uz * D - ux * S, uz * ux * D - uy * S, uz * uy * D + ux * S, C + uz * uz * D], R), s: s.map((k, e) => k * lim(q[6 + e])), t: t.map((k, e) => k + q[e]) };
  }
  return best;
}

/** Gaiola de pontos de controle (B-spline cúbica): move tudo em volta junto, sem quebrar nem amassar detalhes. */
class Cage {
  n: number[]; c: Float64Array; at = new Int32Array(64); w = new Float64Array(64);
  constructor(public lo: number[], hi: number[], public h: number) { this.n = lo.map((v, a) => Math.max(1, Math.ceil((hi[a] - v) / h)) + 3); this.c = new Float64Array(this.n[0] * this.n[1] * this.n[2] * 3); }
  /** Pesos dos 64 pontos de controle em volta de (x, y, z). */
  near(x: number, y: number, z: number) {
    const [nx, ny] = this.n, b: number[][] = [], i: number[] = [];
    [x, y, z].forEach((v, a) => { const u = Math.min(this.n[a] - 3 - 1e-6, Math.max(0, (v - this.lo[a]) / this.h)), k = Math.floor(u), f = u - k; i.push(k); b.push([(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6]); });
    let o = 0; for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) for (let e = 0; e < 4; e++) { this.at[o] = (((i[2] + k) * ny + i[1] + j) * nx + i[0] + e) * 3; this.w[o++] = b[0][e] * b[1][j] * b[2][k]; }
  }
  apply(p: Float32Array): Float32Array {
    const out = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) { this.near(p[i], p[i + 1], p[i + 2]); let x = 0, y = 0, z = 0; for (let k = 0; k < 64; k++) { const a = this.at[k], w = this.w[k]; x += this.c[a] * w; y += this.c[a + 1] * w; z += this.c[a + 2] * w; } out[i] = p[i] + x; out[i + 1] = p[i + 1] + y; out[i + 2] = p[i + 2] + z; }
    return out;
  }
  /** Acha os deslocamentos que atendem o contorno (mínimos quadrados com freio, gradiente conjugado). `rest`: onde cada ponto cobrado estava antes da gaiola. */
  fit(rows: Rows, rest: Float64Array, stiff: number) {
    const { c, n: [nx, ny, nz] } = this, m = c.length, at = new Int32Array(rows.n * 64), wt = new Float64Array(rows.n * 64), b = new Float64Array(m), diag = new Float64Array(m); let tot = 0;
    for (let i = 0; i < rows.n; i++) {
      this.near(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]); at.set(this.at, i * 64); wt.set(this.w, i * 64); tot += rows.w[i];
      let r = rows.r[i]; for (let e = 0; e < 3; e++) r += rows.g[i * 3 + e] * (rows.x[i * 3 + e] - rest[i * 3 + e]); // cobra o deslocamento total, não só o passo
      for (let k = 0; k < 64; k++) for (let e = 0; e < 3; e++) { const v = this.w[k] * rows.g[i * 3 + e]; b[this.at[k] + e] += rows.w[i] * v * r; diag[this.at[k] + e] += rows.w[i] * v * v; }
    }
    if (!tot) return;
    // Freio: pontos vizinhos andam parecido (1ª diferença) e sem dobrar (2ª), e ninguém anda à toa
    const N = m / 3, k1 = (tot * stiff) / N, k2 = k1 * 2, k0 = k1 * 0.05, step = [3, nx * 3, nx * ny * 3], dim = [nx, ny, nz];
    const spring = (x: Float64Array, y: Float64Array) => {
      for (let i = 0; i < m; i++) y[i] += k0 * x[i];
      for (let z = 0; z < nz; z++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let a = 0, o = ((z * ny + j) * nx + i) * 3, q = [i, j, z]; a < 3; a++) {
        const s = step[a];
        if (q[a] + 1 < dim[a]) for (let e = o; e < o + 3; e++) { const d = k1 * (x[e + s] - x[e]); y[e + s] += d; y[e] -= d; }
        if (q[a] + 2 < dim[a]) for (let e = o; e < o + 3; e++) { const d = k2 * (x[e] - 2 * x[e + s] + x[e + 2 * s]); y[e] += d; y[e + s] -= 2 * d; y[e + 2 * s] += d; }
      }
    };
    const A = (x: Float64Array) => {
      const y = new Float64Array(m);
      for (let i = 0; i < rows.n; i++) {
        const g0 = rows.g[i * 3], g1 = rows.g[i * 3 + 1], g2 = rows.g[i * 3 + 2], q = i * 64; let v = 0;
        for (let k = q; k < q + 64; k++) { const o = at[k]; v += wt[k] * (g0 * x[o] + g1 * x[o + 1] + g2 * x[o + 2]); }
        v *= rows.w[i]; for (let k = q; k < q + 64; k++) { const o = at[k], u = v * wt[k]; y[o] += g0 * u; y[o + 1] += g1 * u; y[o + 2] += g2 * u; }
      }
      spring(x, y); return y;
    };
    const pre = diag.map((v) => 1 / (v + k0 + 6 * k1 + 18 * k2)), y = A(c), r = b.map((v, i) => v - y[i]), z = r.map((v, i) => v * pre[i]), p = z.slice(); let rz = r.reduce((t, v, i) => t + v * z[i], 0); const rz0 = rz;
    for (let it = 0; it < 60 && rz > rz0 * 1e-6 && rz > 0; it++) {
      const q = A(p); let pq = 0; for (let i = 0; i < m; i++) pq += p[i] * q[i];
      const a = rz / pq; let nz2 = 0; for (let i = 0; i < m; i++) { c[i] += a * p[i]; r[i] -= a * q[i]; z[i] = r[i] * pre[i]; nz2 += r[i] * z[i]; }
      const be = nz2 / rz; rz = nz2; for (let i = 0; i < m; i++) p[i] = z[i] + be * p[i];
    }
  }
}

/** Caixa que as fotos permitem, vista de cada giro em torno do eixo vertical. É o casco visual, bem grosso. */
function hull(cams: FitCam[]): number[][] {
  const E = Math.min(3, Math.max(...cams.map((c) => Math.max(c.cx - c.box[0], c.box[1] - c.cx) / c.s)) * 1.15 + 0.03), N = 44, pts: number[][] = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) for (let k = 0; k <= N; k++) {
    const x = ((i / N) * 2 - 1) * E, y = (j / N - 0.5) * 1.6, z = ((k / N) * 2 - 1) * E;
    if (cams.every((c) => {
      const m = c.d / Math.max(0.3, c.d - (c.F[0] * x + c.F[1] * y + c.F[2] * z)), u = c.w / 2 + (c.cx - c.w / 2 + (c.R[0] * x + c.R[2] * z) * c.s) * m, v = c.h / 2 + (c.cy - c.h / 2 - (c.U[0] * x + c.U[1] * y + c.U[2] * z) * c.s) * m;
      return u >= 0 && v >= 0 && u < c.w && v < c.h && c.sd[(v | 0) * c.w + (u | 0)] > -0.01 * c.s;
    })) pts.push([x, y, z]);
  }
  return pts;
}

/** Devolve a malha encaixada, ou null quando ela não combina com as fotos (outro objeto, ou recortes que não batem entre si). */
export async function fitMesh(positions: Float32Array, indices: Uint32Array, cams: FitCam[], opt: FitOptions = {}): Promise<FitResult | null> {
  const tell = async (f: number) => { await opt.onProgress?.(f, 'Encaixando o modelo nas fotos'); };
  if (cams.length < 3 || indices.length < 12) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of indices) for (let a = 0; a < 3; a++) { const v = positions[i * 3 + a]; if (!Number.isFinite(v)) return null; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
  const ext = lo.map((v, a) => hi[a] - v), size = Math.max(...ext); if (!(Math.min(...ext) > size * 1e-3)) return null; // folha chata não é objeto
  await tell(0);
  const c0 = lo.map((v, a) => (v + hi[a]) / 2), rough = simplify(positions, indices, lo, size, 22), fine = simplify(positions, indices, lo, size, 90), pts = hull(cams);
  if (rough.tri.length < 12 || pts.length < 20) return null;

  // 1. Todas as orientações, com o tamanho por eixo tirado da caixa do casco
  const g0 = cams.map((c) => grid(c, 44)), tries: { pose: Pose; iou: number; up: number; yaw: number }[] = [], turns = 24;
  for (let q = 0; q < turns; q++) {
    const yaw = (q * 2 * Math.PI) / turns, Y = turnY(yaw), a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let e = 0; e < 3; e++) { const v = Y[e] * p[0] + Y[3 + e] * p[1] + Y[6 + e] * p[2]; if (v < a[e]) a[e] = v; if (v > b[e]) b[e] = v; }
    const mid = a.map((v, e) => (v + b[e]) / 2), t = [0, 1, 2].map((e) => Y[e * 3] * mid[0] + Y[e * 3 + 1] * mid[1] + Y[e * 3 + 2] * mid[2]);
    UPS.forEach((B, up) => {
      const s = [0, 1, 2].map((e) => { const r = [0, 1, 2].find((k) => B[k * 3 + e] !== 0)!; return (b[r] - a[r]) / ext[e]; }), odd = Math.max(...s) / Math.min(...s);
      if (odd > 2.5) return; // esticar demais é sinal de lado errado
      const pose = { R: mul(Y, B), s, t };
      tries.push({ pose, up, yaw: q, iou: mean(score(g0, { p: place(rough.p, c0, pose), tri: rough.tri })) - 0.06 * Math.log(odd) });
    });
  }
  await tell(0.2);
  tries.sort((x, y) => y.iou - x.iou);
  const pick: typeof tries = [];
  for (const x of tries) { if (pick.length < 7 && !pick.some((o) => o.up === x.up && Math.min((o.yaw - x.yaw + turns) % turns, (x.yaw - o.yaw + turns) % turns) < 2)) pick.push(x); }

  // 2. Refina as melhores e fica com uma
  const g1 = cams.map((c) => grid(c, 64)), near = [];
  for (const x of pick) { near.push(refine(g1, rough, c0, x.pose, 8, 0.25, 0.08)); await tell(0.2 + (0.25 * near.length) / pick.length); }
  near.sort((x, y) => y.iou - x.iou); if (!near.length) return null;
  const g2 = cams.map((c) => grid(c, 130)), final = [];
  for (const x of near.slice(0, 2)) { final.push(refine(g2, fine, c0, x.pose, 8, 0.12, 0.04)); await tell(0.45 + 0.1 * final.length); }
  const { pose } = final.sort((x, y) => y.iou - x.iou)[0], g3 = cams.map((c) => grid(c, 220));
  let out = place(positions, c0, pose), each = score(g3, { p: out, tri: indices }); const rigid = mean(each), odd = Math.max(...pose.s) / Math.min(...pose.s), accept = opt.accept ?? 0.8;
  if (rigid < accept - 0.15 || odd > 2.5) return null;

  // 3. Deformação leve: gaiola grossa e depois média
  const bend = opt.bend ?? 1; let moved = { max: 0, mean: 0 };
  if (bend > 0) {
    const from = out; let cur = place(fine.p, c0, pose), low = [Infinity, Infinity, Infinity], top = [-Infinity, -Infinity, -Infinity], done = 0;
    for (let i = 0; i < out.length; i++) { low[i % 3] = Math.min(low[i % 3], out[i]); top[i % 3] = Math.max(top[i % 3], out[i]); }
    const big = Math.max(...top.map((v, a) => v - low[a])), levels = [{ h: big / 4, rounds: 4, cut: 0.07, stiff: 0.004 }, { h: big / 9, rounds: 5, cut: 0.045, stiff: 0.004 }, { h: big / 13, rounds: 4, cut: 0.035, stiff: 0.006 }];
    for (const l of levels) {
      const cage = new Cage(low, top, l.h); let best = { iou: -1, c: cage.c.slice() };
      for (let it = 0; it <= l.rounds; it++) {
        const { rows, iou } = contour(g2, { p: cage.apply(cur), tri: fine.tri }, l.cut * (1 - (0.4 * it) / l.rounds));
        if (iou > best.iou) best = { iou, c: cage.c.slice() };
        if (it === l.rounds || rows.n < 30) break;
        // Desfaz a gaiola em cada ponto cobrado (ponto fixo: a deformação é suave, converge logo)
        const rest = rows.x.slice();
        for (let r = 0; r < 4; r++) for (let i = 0; i < rest.length; i += 3) { cage.near(rest[i], rest[i + 1], rest[i + 2]); for (let e = 0; e < 3; e++) { let v = 0; for (let k = 0; k < 64; k++) v += cage.c[cage.at[k] + e] * cage.w[k]; rest[i + e] = rows.x[i + e] - v; } }
        cage.fit(rows, rest, l.stiff / bend); await tell(0.65 + (0.3 * ++done) / 13);
      }
      cage.c = best.c; cur = cage.apply(cur); out = cage.apply(out);
    }
    const after = score(g3, { p: out, tri: indices });
    if (mean(after) > rigid) { each = after; for (let i = 0; i < out.length; i += 3) { const d = Math.hypot(out[i] - from[i], out[i + 1] - from[i + 1], out[i + 2] - from[i + 2]); moved.max = Math.max(moved.max, d); moved.mean += (d * 3) / out.length; } } else out = from;
  }
  await tell(1);
  const agreement = mean(each); if (agreement < accept) return null;
  return { positions: out, each, agreement, rigid, scale: pose.s as [number, number, number], moved };
}
