import { distanceTo, signedDistance } from './mask';

/**
 * Relevo: o casco de silhuetas não enxerga reentrâncias. Aqui entra a profundidade que uma IA pequena (Depth Anything V2
 * Small) estima em cada foto. Ela só diz "mais perto / mais longe", sem medida: cada mapa é ajustado ao casco e aos outros,
 * corrigido de leve até concordarem, e então escava o volume. O resultado nunca sai do casco nem fura um recorte.
 */

export interface ReliefCam { w: number; h: number; R: number[]; U: number[]; F: number[]; cx: number; cy: number; s: number; d: number }
/** `depth`: a saída crua da IA esticada para o tamanho da foto (maior = mais perto); fora do recorte não importa. Mesmo tamanho da câmera. */
export interface ReliefView { w: number; h: number; mask: Uint8Array; depth: Float32Array }
/** Volume do casco: positivo dentro. O voxel (i, j, k) fica em (ox + (i - 0,5) h, oy + (j - 0,5) h, oz + (k - 0,5) h), na ordem (j * nz + k) * nx + i. */
export interface ReliefGrid { vol: Float32Array; nx: number; ny: number; nz: number; ox: number; oy: number; oz: number; h: number }

interface Prep { w: number; h: number; k: number; mask: Uint8Array; sd: Float32Array; q: Float32Array; edge: Uint8Array; sample: Int32Array }
/** Foto reduzida para contas rápidas: profundidade de 0 (longe) a 1 (perto) */
function prep(v: ReliefView, k: number, want: number): Prep {
  const w = Math.floor(v.w / k), h = Math.floor(v.h / k), mask = new Uint8Array(w * h), q = new Float32Array(w * h), vals: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0; const l: number[] = [];
    for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const i = (y * k + b) * v.w + x * k + a; if (v.mask[i]) { n++; l.push(v.depth[i]); } }
    if (n * 2 >= k * k) { mask[y * w + x] = 1; l.sort((a, b) => a - b); q[y * w + x] = l[l.length >> 1]; vals.push(l[l.length >> 1]); }
  }
  vals.sort((a, b) => a - b); const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)] || 1;
  for (let i = 0; i < q.length; i++) q[i] = (q[i] - lo) / (hi - lo || 1);
  // A IA trabalha em quadrados de 14 pontos e deixa um granulado: alisa sem passar por cima dos degraus
  for (let r = 0; r < Math.round(24 / k); r++) { const c = q.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!mask[i]) continue; let a = c[i], b = 1; for (const o of [x ? -1 : 0, x < w - 1 ? 1 : 0, y ? -w : 0, y < h - 1 ? w : 0]) if (o && mask[i + o]) { const t = (c[i + o] - c[i]) / 0.03, g = 1 / (1 + t * t * t * t); a += g * c[i + o]; b += g; } q[i] = a / b; } }
  const edge = new Uint8Array(w * h), pts: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!mask[i]) continue; let a = q[i], b = q[i]; for (const o of [1, -1, w, -w]) if (mask[i + o]) { a = Math.min(a, q[i + o]); b = Math.max(b, q[i + o]); } if (b - a > 0.05) edge[i] = 1; else pts.push(i); }
  const { sd } = signedDistance(mask, w, h), sample = new Int32Array(Math.min(want, pts.length));
  for (let i = 0; i < sample.length; i++) sample[i] = pts[Math.floor(((i + 0.5) * pts.length) / sample.length)];
  return { w, h, k, mask, sd, q, edge, sample };
}

// Parâmetros de cada foto: Z longe, Z perto, inclinação em x e y, giro, desvio x, y
const NP = 8;
function pose(c: ReliefCam, p: ArrayLike<number>, o: number): ReliefCam {
  const a = p[o + 4], ca = Math.cos(a), sa = Math.sin(a), rot = (v: number[]) => [v[0] * ca + v[2] * sa, v[1], v[2] * ca - v[0] * sa];
  return { ...c, R: rot(c.R), U: rot(c.U), F: rot(c.F), cx: c.cx + p[o + 5] * c.s, cy: c.cy + p[o + 6] * c.s };
}
function zOf(p: ArrayLike<number>, o: number, d: number, q: number, X: number, Y: number) {
  const f = 1 / (d - p[o]), n = 1 / (d - p[o + 1]);
  return d - 1 / Math.max(0.05, f + (n - f) * q) + p[o + 2] * X + p[o + 3] * Y + p[o + 7] * Math.max(0, q * (1 - q));
}
function fit(cams0: ReliefCam[], P: Prep[], p0: Float64Array, g: ReliefGrid) {
  const n = cams0.length, p = new Float64Array(n * NP);
  const red = cams0.map((c, i) => { const k = P[i].k; return { ...c, w: c.w / k, h: c.h / k, cx: c.cx / k, cy: c.cy / k, s: c.s / k }; });
  p.set(p0);
  const pair = (i: number, j: number) => {
    const A = P[i], B = P[j], a = pose(red[i], p, i * NP), b = pose(red[j], p, j * NP), oi = i * NP, oj = j * NP, mx = a.w / 2, my = a.h / 2, bx = b.w / 2, by = b.h / 2; let t = 0;
    for (const e of A.sample) {
      const u = (e % A.w) + 0.5, v = ((e / A.w) | 0) + 0.5, X0 = (u - a.w / 2) / a.s, Y0 = (v - a.h / 2) / a.s, Z = zOf(p, oi, a.d, A.q[e], X0, Y0), K = a.d / Math.max(0.3, a.d - Z);
      const r = ((u - mx) / K - (a.cx - mx)) / a.s, up = -((v - my) / K - (a.cy - my)) / a.s;
      const x = r * a.R[0] + up * a.U[0] + Z * a.F[0], y = up * a.U[1] + Z * a.F[1], z = r * a.R[2] + up * a.U[2] + Z * a.F[2];
      const Zb = b.F[0] * x + b.F[1] * y + b.F[2] * z, k = b.d / Math.max(0.3, b.d - Zb), U = bx + (b.cx - bx + (b.R[0] * x + b.R[2] * z) * b.s) * k, V = by + (b.cy - by - (b.U[0] * x + b.U[1] * y + b.U[2] * z) * b.s) * k;
      const ui = U < 0 ? 0 : U >= B.w ? B.w - 1 : U | 0, vi = V < 0 ? 0 : V >= B.h ? B.h - 1 : V | 0, g = vi * B.w + ui; let s = B.sd[g];
      if (ui !== (U | 0) || vi !== (V | 0)) s -= Math.abs(U - ui) + Math.abs(V - vi);
      if (s < 0.5) { t += Math.min(0.12, (0.5 - s) / b.s) * 1.5; continue; }
      if (B.edge[g]) { t += 0.01; continue; }
      const D = Zb - zOf(p, oj, b.d, B.q[g], (U - bx) / b.s, (V - by) / b.s);
      t += D > 0 ? Math.min(D, 0.15) : Math.min(-D, 0.05) * 0.6;
    }
    return t / A.sample.length;
  };
  // Todo ponto recortado precisa sobrar em pé: em algum lugar da reta dele nenhuma outra foto pode dizer que está vazio
  const RP = 220, pix = Array.from({ length: n }, () => [] as number[]), zp = Array.from({ length: n }, () => [] as number[]), start = [0]; let nr = 0;
  {
    const o = new Float64Array(6);
    for (let i = 0; i < n; i++) {
      const L = { c: red[i], w: P[i].w, h: P[i].h } as Layer, all: number[] = [], rim: number[] = [];
      for (let e = 0; e < P[i].mask.length; e++) if (P[i].mask[e]) (P[i].sd[e] < 2 && P[i].sd[e] > 0.6 ? rim : all).push(e);
      for (const [l, m] of [[rim, RP * 0.6], [all, RP * 0.4]] as const) for (let r = 0; r < m; r++) {
        ray(L, l[Math.floor(((r + 0.5) * l.length) / m)], o); const [a, b] = span(g, o); let any = false;
        for (let t = b; t > a; t -= g.h * 1.5) {
          const X = o[0] + t * o[3], Y = o[1] + t * o[4], Z = o[2] + t * o[5], x = Math.round((X - g.ox) / g.h + 0.5), y = Math.round((Y - g.oy) / g.h + 0.5), z = Math.round((Z - g.oz) / g.h + 0.5);
          if (x < 0 || y < 0 || z < 0 || x >= g.nx || y >= g.ny || z >= g.nz || g.vol[(y * g.nz + z) * g.nx + x] < -0.3 * g.h) continue; any = true;
          for (let j = 0; j < n; j++) { const c = red[j], Zb = c.F[0] * X + c.F[1] * Y + c.F[2] * Z, k = c.d / (c.d - Zb), u = (c.w / 2 + (c.cx - c.w / 2 + (c.R[0] * X + c.R[2] * Z) * c.s) * k) | 0, v = (c.h / 2 + (c.cy - c.h / 2 - (c.U[0] * X + c.U[1] * Y + c.U[2] * Z) * c.s) * k) | 0, q = v * c.w + u; pix[j].push(u >= 0 && v >= 0 && u < P[j].w && v < P[j].h && P[j].mask[q] && !P[j].edge[q] ? q : -1); zp[j].push(Zb); }
        }
        if (any) { nr++; start.push(pix[0].length); }
      }
    }
  }
  const G = pix.map((l) => new Float32Array(l.length)), front = (i: number) => { const l = pix[i], z = zp[i], B = P[i], c = red[i], o = i * NP; for (let a = 0; a < l.length; a++) { const q = l[a]; G[i][a] = q < 0 ? -1 : z[a] - zOf(p, o, c.d, B.q[q], ((q % B.w) + 0.5 - c.w / 2) / c.s, (((q / B.w) | 0) + 0.5 - c.h / 2) / c.s); } };
  const gone = () => { let t = 0; for (let r = 0; r < nr; r++) { let m = 0.15; for (let a = start[r]; a < start[r + 1] && m > 0; a++) { let v = 0; for (let j = 0; j < n && v < m; j++) if (G[j][a] > v) v = G[j][a]; if (v < m) m = v; } t += m; } return nr ? (t / nr) * 1.5 : 0; };
  for (let i = 0; i < n; i++) front(i);
  const C = new Float64Array(n * n), sum = () => C.reduce((a, b) => a + b, 0) / (n * (n - 1));
  const reg = () => { let r = 0; for (let i = 0; i < n; i++) r += 0.1 * ((p[i * NP] - p0[i * NP]) ** 2 + (p[i * NP + 1] - p0[i * NP + 1]) ** 2); for (let i = 0; i < n; i++) r += 0.02 * (p[i * NP + 7] ** 2 + p[i * NP + 2] ** 2 + p[i * NP + 3] ** 2) + 0.05 * p[i * NP + 4] ** 2 + 0.5 * (p[i * NP + 5] ** 2 + p[i * NP + 6] ** 2); return r; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) C[i * n + j] = pair(i, j);
  let best = sum() + reg() + gone();
  const steps = [[0.1, 0.1, 0, 0, 0, 0, 0, 0.1], [0.04, 0.04, 0.05, 0.05, 0, 0, 0, 0.05], [0.02, 0.02, 0.03, 0.03, 0.03, 0.006, 0.006, 0.03], [0.01, 0.01, 0.015, 0.015, 0.015, 0.003, 0.003, 0.02], [0.005, 0.005, 0.01, 0.01, 0.008, 0.002, 0.002, 0.01]];
  const save = new Float64Array(2 * n);
  const tryIt = (i: number) => {
    for (let j = 0; j < n; j++) if (j !== i) { save[j] = C[i * n + j]; save[n + j] = C[j * n + i]; C[i * n + j] = pair(i, j); C[j * n + i] = pair(j, i); }
    front(i); const v = sum() + reg() + gone(); if (v < best - 1e-7) { best = v; return true; }
    for (let j = 0; j < n; j++) if (j !== i) { C[i * n + j] = save[j]; C[j * n + i] = save[n + j]; }
    return false;
  };
  for (const st of steps) { for (let r = 0; r < 6; r++) {
    const b0 = best;
    for (let i = 0; i < n; i++) for (const m of [[0, 1], [0], [1], [2], [3], [7]]) for (const g of [1, -1]) {
      const s = m.map((a) => st[a] * g); if (!s[0]) continue;
      for (let c = 0; c < 6; c++) { m.forEach((a, l) => { p[i * NP + a] += s[l]; }); if (!tryIt(i)) { m.forEach((a, l) => { p[i * NP + a] -= s[l]; }); front(i); break; } }
    }
    if (b0 - best < 2e-5) break;
  } }
  return { p, cost: best, C };
}

/** Uma foto pronta para fundir: câmera ajustada, Z da superfície em cada ponto e quanto confiar nele */
interface Layer { c: ReliefCam; w: number; h: number; mask: Uint8Array; z: Float32Array; wt: Float32Array; q: Float32Array; ok: Uint8Array; /** quanto confiar na foto: de lado, onde o objeto é raso, a profundidade sai quase exata */ tr: number; range: number; /** profundidade antes de qualquer correção */ z0: Float32Array }
function layers(cams0: ReliefCam[], P: Prep[], p: ArrayLike<number>): Layer[] {
  return P.map((q, i) => {
    const c = pose({ ...cams0[i], w: q.w, h: q.h, cx: cams0[i].cx / q.k, cy: cams0[i].cy / q.k, s: cams0[i].s / q.k }, p, i * NP), z = new Float32Array(q.w * q.h);
    for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) z[y * q.w + x] = zOf(p, i * NP, c.d, q.q[y * q.w + x], (x + 0.5 - c.w / 2) / c.s, (y + 0.5 - c.h / 2) / c.s);
    return { c, w: q.w, h: q.h, mask: q.mask, z0: z.slice(), z, wt: new Float32Array(q.w * q.h), q: q.q, ok: new Uint8Array(q.w * q.h).fill(1), range: p[i * NP + 1] - p[i * NP], tr: Math.min(1, (0.35 / (p[i * NP + 1] - p[i * NP])) ** 2) };
  });
}
/** Reta de um ponto da foto: posição no mundo = o + t * r, com t = Z */
function ray(L: Layer, e: number, out: Float64Array) {
  const c = L.c, u = (e % L.w) + 0.5 - c.w / 2, v = ((e / L.w) | 0) + 0.5 - c.h / 2, ax = -(c.cx - c.w / 2) / c.s, ay = (c.cy - c.h / 2) / c.s;
  // r = u*(d-Z)/d/s + ax ; up = -v*(d-Z)/d/s + ay
  const r0 = u / c.s + ax, r1 = -u / c.s / c.d, b0 = -v / c.s + ay, b1 = v / c.s / c.d;
  for (let a = 0; a < 3; a++) { out[a] = r0 * c.R[a] + b0 * c.U[a]; out[a + 3] = r1 * c.R[a] + b1 * c.U[a] + c.F[a]; }
}
/** Trecho da reta que cruza a caixa do volume */
function span(g: ReliefGrid, o: Float64Array): [number, number] {
  let a = -1.6, b = 1.6; const lo = [g.ox, g.oy, g.oz], n = [g.nx, g.ny, g.nz];
  for (let c = 0; c < 3; c++) { const r = o[c + 3]; if (Math.abs(r) < 1e-6) continue; const p = (lo[c] - o[c]) / r, q = (lo[c] + (n[c] - 1) * g.h - o[c]) / r; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); }
  return [a, b];
}
/** Encosta a profundidade no trecho do casco mais próximo: hastes e espelhos ficam exatos */
function clampHull(g: ReliefGrid, L: Layer, deep: number) {
  const o = new Float64Array(6), st = g.h * 0.75, solid = (t: number) => {
    const i = Math.round((o[0] + t * o[3] - g.ox) / g.h + 0.5), j = Math.round((o[1] + t * o[4] - g.oy) / g.h + 0.5), k = Math.round((o[2] + t * o[5] - g.oz) / g.h + 0.5);
    return i >= 0 && j >= 0 && k >= 0 && i < g.nx && j < g.ny && k < g.nz && g.vol[(j * g.nz + k) * g.nx + i] > -0.3 * g.h;
  };
  for (let e = 0; e < L.z.length; e++) if (L.mask[e]) {
    ray(L, e, o); const z = L.z[e]; let best = Infinity, bz = 0, hi = 0, on = false;
    const [t0, t1] = span(g, o);
    for (let t = t1; t > t0 - 2 * st; t -= st) { const s = t > t0 && solid(t); if (s && !on) { hi = t; on = true; } else if (!s && on) { on = false; const lo = t + st, th = hi - lo + st, floor = hi - Math.max(0, th * deep - g.h), nz = z > hi ? hi : z < floor ? floor : z, D = Math.abs(nz - z) + (z < lo ? (lo - z) * 0.5 : 0); if (D < best) { best = D; bz = nz; } } }
    if (best < Infinity) { L.z[e] = bz; L.ok[e] = 1; } else L.ok[e] = 0;
  }
}
function weights(L: Layer) {
  const { w, h, mask, z, c } = L;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x; L.wt[j] = 0; if (!mask[j] || !L.ok[j] || !x || !y || x === w - 1 || y === h - 1) continue;
    let a = Infinity, b = -Infinity; for (const o of [0, 1, -1, w, -w]) if (mask[j + o]) { a = Math.min(a, z[j + o]); b = Math.max(b, z[j + o]); }
    const g = ((b - a) / 2) * c.s; L.wt[j] = L.tr * (b - a > 0.05 ? 0.03 : 1 / (1 + g * g));
  }
}
/** Correção suave dentro de cada peça (sobre-relaxação): segue `want` onde `conf` é alto e não atravessa degraus de profundidade */
function relax(want: Float32Array, conf: Float32Array, z: Float32Array, w: number, h: number, stiff: number, rounds: number) {
  const n = w * h, x = want.slice(), wr = new Float32Array(n), wd = new Float32Array(n), link = (a: number, b: number) => { const t = (z[a] - z[b]) / 0.025; return t !== t ? 0 : stiff / (1 + t * t * t * t); };
  for (let i = 0; i < n; i++) { if ((i + 1) % w) wr[i] = link(i, i + 1); if (i + w < n) wd[i] = link(i, i + w); }
  for (let r = 0; r < rounds; r++) for (let odd = 0; odd < 2; odd++) for (let y = 0; y < h; y++) for (let c = (y + odd) & 1; c < w; c += 2) {
    const i = y * w + c; if (z[i] !== z[i]) continue; let a = conf[i] * want[i], b = conf[i], t;
    if (c && (t = wr[i - 1])) { a += t * x[i - 1]; b += t; } if ((t = wr[i])) { a += t * x[i + 1]; b += t; } if (y && (t = wd[i - w])) { a += t * x[i - w]; b += t; } if ((t = wd[i])) { a += t * x[i + w]; b += t; }
    x[i] += 1.85 * (a / b - x[i]);
  }
  return x;
}
/** Mexe um pouco na profundidade de cada foto para concordar com as outras, com correção suave dentro de cada peça */
function agree(Ls: Layer[], reach0: number, tau: number, prior: number, rounds: number, stiff: number, pull?: Float32Array[]) {
  const n = Ls.length, K = 13, o = new Float64Array(6);
  const next = Ls.map((L, i) => {
    const { w, h } = L, reach = reach0 * Math.min(1.5, Math.max(0.35, L.range)), W2 = Math.ceil(w / 2), H2 = Math.ceil(h / 2), dl = new Float32Array(W2 * H2), cf = new Float32Array(W2 * H2).fill(1e-3), qq = new Float32Array(W2 * H2).fill(NaN);
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      const e = Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2), f = y * W2 + x; if (!L.mask[e]) continue; qq[f] = L.z[e]; if (!L.ok[e]) continue;
      ray(L, e, o); let s0 = 0, s1 = 0; const sc = new Float64Array(K); let top = -Infinity;
      for (let k = 0; k < K; k++) {
        const de = ((k - 6) / 6) * reach, t = L.z[e] + de, X = o[0] + t * o[3], Y = o[1] + t * o[4], Z = o[2] + t * o[5]; let s = -prior * (de / reach) ** 2;
        for (let j = 0; j < n; j++) {
          if (j === i) continue; const B = Ls[j], c = B.c, Zb = c.F[0] * X + c.F[1] * Y + c.F[2] * Z, m = c.d / (c.d - Zb), u = (c.w / 2 + (c.cx - c.w / 2 + (c.R[0] * X + c.R[2] * Z) * c.s) * m) | 0, v = (c.h / 2 + (c.cy - c.h / 2 - (c.U[0] * X + c.U[1] * Y + c.U[2] * Z) * c.s) * m) | 0;
          if (u < 0 || v < 0 || u >= B.w || v >= B.h) { s -= 0.6; continue; } const b = v * B.w + u; if (!B.mask[b]) { s -= 0.6; continue; }
          const D = Zb - B.z[b], wt = B.wt[b]; if (D > tau) s -= 0.4 * wt * Math.min(1, D / tau - 1); else if (D > -tau) s += wt * (1 - (D / tau) ** 2);
        }
        sc[k] = s; top = Math.max(top, s);
      }
      for (let k = 0; k < K; k++) { const a = Math.exp((sc[k] - top) * 8); s0 += a; s1 += a * (k - 6); }
      dl[f] = ((s1 / s0) / 6) * reach; cf[f] = 0.02 + Math.max(0, top - sc[6]) + 0.2 * Math.max(0, top);
    }
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      const f = y * W2 + x, e = Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2); if (qq[f] !== qq[f]) continue;
      dl[f] += L.z[e] - L.z0[e]; qq[f] = L.z0[e]; let m = 0;
      if (pull) for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const X = x * 2 + a, Y = y * 2 + b; if (X < w && Y < h) m = Math.max(m, pull[i][Y * w + X]); }
      if (m > 0) { dl[f] = L.z[e] - L.z0[e] + m; cf[f] = 0.5; }
    }
    const cur = relax(dl, cf, qq, W2, H2, stiff, rounds);
    const z = L.z0.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = y * w + x; if (!L.mask[e]) continue; let a = 0, b = 0; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = (x >> 1) + dx * (x & 1), Y = (y >> 1) + dy * (y & 1); if (X >= W2 || Y >= H2) continue; const g = Y * W2 + X; if (qq[g] !== qq[g]) continue; const wt = 1e-3 + 1 / (1 + ((qq[g] - L.z0[e]) / 0.02) ** 4); a += wt * cur[g]; b += wt; } if (b) z[e] += a / b; }
    return z;
  });
  let m = 0, c = 0; Ls.forEach((L, i) => { for (let e = 0; e < L.z.length; e++) if (L.mask[e]) { m += Math.abs(next[i][e] - L.z[e]); c++; } L.z = next[i]; }); return m / c;
}
interface FuseOpt { T: number; empty: number; back: number }
function fuse(g: ReliefGrid, Ls: Layer[], o: FuseOpt): Float32Array {
  const n = Ls.length, T = o.T, f = new Float32Array(g.vol.length).fill(NaN);
  for (let j = 0; j < g.ny; j++) for (let k = 0; k < g.nz; k++) for (let i = 0; i < g.nx; i++) {
    const a = (j * g.nz + k) * g.nx + i; if (g.vol[a] < -2.5 * g.h) continue;
    const x = g.ox + (i - 0.5) * g.h, y = g.oy + (j - 0.5) * g.h, z = g.oz + (k - 0.5) * g.h; let sw = 0, sv = 0;
    for (let v = 0; v < n; v++) {
      const L = Ls[v], c = L.c, Z = c.F[0] * x + c.F[1] * y + c.F[2] * z, m = c.d / (c.d - Z), U = c.w / 2 + (c.cx - c.w / 2 + (c.R[0] * x + c.R[2] * z) * c.s) * m, V = c.h / 2 + (c.cy - c.h / 2 - (c.U[0] * x + c.U[1] * y + c.U[2] * z) * c.s) * m;
      const u = U | 0, w = V | 0; if (u < 0 || w < 0 || u >= L.w || w >= L.h) continue; const e = w * L.w + u, W = L.wt[e]; if (!W) continue;
      const t = L.z[e] - Z; if (t > T) continue;
      const wt = W * (t > 0 ? 1 - (1 - o.back) * (t / T) : t < -T ? o.empty : 1); sw += wt; sv += wt * Math.max(t, -3 * T);
    }
    f[a] = sw > 0.05 ? sv / sw : T;
  }
  return f;
}
/** Suaviza de leve o campo */
function smoothF(g: ReliefGrid, f: Float32Array, blur: number): Float32Array {
  let cur = f; for (let r = 0; r < blur; r++) for (const d of [1, g.nx, g.nx * g.nz]) { const nx = cur.slice(); for (let a = d; a < cur.length - d; a++) { const v = cur[a]; if (v !== v) continue; const p = cur[a - d], q = cur[a + d]; nx[a] = (2 * v + (p === p ? p : v) + (q === q ? q : v)) / 4; } cur = nx; }
  return cur;
}
/** Junta com o casco: nada sobra fora dele */
function blend(g: ReliefGrid, f0: Float32Array, blur: number): Float32Array {
  const cur = smoothF(g, f0, blur), out = g.vol.slice(); for (let a = 0; a < out.length; a++) if (cur[a] === cur[a]) out[a] = Math.min(out[a], cur[a]); return out;
}
/** Hastes mais finas que um voxel: garante um fio contínuo onde a reta de uma foto ainda passa direto */
function wires(g: ReliefGrid, vol: Float32Array, Ls: Layer[], full: { mask: Uint8Array; w: number; h: number; c: ReliefCam }[]) {
  const o = new Float64Array(6), st = g.h * 0.5, add = new Set<number>(); let back = 0;
  full.forEach((L, me) => {
    // só partes finas: as que somem quando o recorte encolhe e volta a crescer
    const B = Ls[me], kx = B.w / L.w, R = g.h * L.c.s * 1.6, { sd } = signedDistance(L.mask, L.w, L.h), core = distanceTo((i) => sd[i] > R, L.w, L.h).dist;
    for (let e = 0; e < L.mask.length; e++) {
    if (!L.mask[e] || core[e] <= R + 1.5) continue; ray(L as unknown as Layer, e, o); const [a, b] = span(g, o); let m = -Infinity, q = -1, hit = false; const z = B.z[Math.min(B.h - 1, (((e / L.w) | 0) * kx) | 0) * B.w + Math.min(B.w - 1, ((e % L.w) * kx) | 0)];
    for (let t = b; t > a; t -= st) { const i = Math.round((o[0] + t * o[3] - g.ox) / g.h + 0.5), j = Math.round((o[1] + t * o[4] - g.oy) / g.h + 0.5), k = Math.round((o[2] + t * o[5] - g.oz) / g.h + 0.5); if (i < 1 || j < 1 || k < 1 || i >= g.nx - 1 || j >= g.ny - 1 || k >= g.nz - 1) continue; const p = (j * g.nz + k) * g.nx + i; if (vol[p] > 0) { hit = true; break; } if (g.vol[p] < -0.75 * g.h) continue; const v = g.vol[p] / g.h - Math.abs(t - z) * 8; if (v > m) { m = v; q = p; } }
    if (!hit && q >= 0) { back++; add.add(q); }
  } });
  for (const p of add) vol[p] = 0.45 * g.h; return back;
}
/** Primeiro palpite de perto e longe de cada foto: a profundidade tem de cair dentro do casco, de preferência na frente dele */
function guess(g: ReliefGrid, cams0: ReliefCam[], P: Prep[]) {
  const p = new Float64Array(cams0.length * NP), o = new Float64Array(6);
  cams0.forEach((c0, i) => {
    const q = P[i], c = { ...c0, w: q.w, h: q.h, cx: c0.cx / q.k, cy: c0.cy / q.k, s: c0.s / q.k }, L = { c, w: q.w, h: q.h } as Layer, runs: { q: number; r: number[] }[] = [];
    for (let n = 0; n < q.sample.length; n += 2) {
      const e = q.sample[n], r: number[] = []; ray(L, e, o); const [a, b] = span(g, o); let on = false;
      for (let t = b; t > a - g.h; t -= g.h) { const x = Math.round((o[0] + t * o[3] - g.ox) / g.h + 0.5), y = Math.round((o[1] + t * o[4] - g.oy) / g.h + 0.5), z = Math.round((o[2] + t * o[5] - g.oz) / g.h + 0.5), s = t > a && x >= 0 && y >= 0 && z >= 0 && x < g.nx && y < g.ny && z < g.nz && g.vol[(y * g.nz + z) * g.nx + x] > -0.3 * g.h; if (s !== on) { r.push(t); on = s; } }
      if (r.length > 1) runs.push({ q: q.q[e], r });
    }
    let best = Infinity;
    for (let near = 0; near <= 1.1; near += 0.05) for (let far = near - 0.1; far >= -1.1; far -= 0.05) {
      const f = 1 / (c.d - far), n = 1 / (c.d - near); let t = 0;
      for (const { q: v, r } of runs) { const z = c.d - 1 / Math.max(0.05, f + (n - f) * v); let m = 0.2; for (let j = 0; j + 1 < r.length; j += 2) m = Math.min(m, z > r[j] ? z - r[j] : z < r[j + 1] ? r[j + 1] - z : 0.12 * Math.min(0.5, r[j] - z)); t += m; if (t > best) break; }
      if (t < best) { best = t; p[i * NP] = far; p[i * NP + 1] = near; }
    }
  });
  return p;
}

/** Levanta de forma suave os trechos escavados demais, até nenhum recorte ficar furado */
function lift(g: ReliefGrid, f: Float32Array, Ls: Layer[], rounds: number, radius: number) {
  const o = new Float64Array(6), rays: { q: Int32Array; d: Float32Array }[] = [], st = g.h * 0.8, tmp: number[] = [], far: number[] = [];
  for (const L of Ls) { const at: number[] = [], from = rays.length; for (let e = 0; e < L.z.length; e++) if (L.mask[e]) {
    ray(L, e, o); const [a, b] = span(g, o); tmp.length = far.length = 0;
    for (let t = b; t > a; t -= st) { const i = Math.round((o[0] + t * o[3] - g.ox) / g.h + 0.5), j = Math.round((o[1] + t * o[4] - g.oy) / g.h + 0.5), k = Math.round((o[2] + t * o[5] - g.oz) / g.h + 0.5); if (i > 0 && j > 0 && k > 0 && i < g.nx - 1 && j < g.ny - 1 && k < g.nz - 1) { const q = (j * g.nz + k) * g.nx + i; if (g.vol[q] > 0 && tmp[tmp.length - 1] !== q) { if (f[q] > 0 && f[q] === f[q]) { tmp.length = 0; break; } tmp.push(q); far.push(Math.abs(t - L.z[e]) * 0.5); } } }
    if (tmp.length) { rays.push({ q: Int32Array.from(tmp), d: Float32Array.from(far) }); at.push(e); }
  }
    // furinho isolado não vale uma verruga
    const on = new Uint8Array(L.z.length); for (const e of at) on[e] = 1; let q = 0; const keep = rays.splice(from); keep.forEach((l, n) => { let c = 0; const e = at[n]; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) c += on[e + y * L.w + x] ?? 0; if (c >= 8) rays.push(l); else q++; });
  }
  let alive = rays;
  for (let r = 0; r < rounds; r++) {
    const need = new Float32Array(f.length), w = new Float32Array(f.length); let cnt = 0;
    const left: typeof rays = [];
    for (const l of alive) { let m = -Infinity, a = -1, ok = false; for (let i = 0; i < l.q.length; i++) { const v = f[l.q[i]]; if (v > 0) { ok = true; break; } if (v - l.d[i] > m) { m = v - l.d[i]; a = l.q[i]; } } if (ok || a < 0) continue; m = f[a]; cnt++; left.push(l); need[a] = Math.max(need[a], -m + 0.4 * g.h); w[a] = 1; }
    if (!cnt) break; alive = left;
    let A = need, B = w; for (let k = 0; k < radius; k++) for (const d of [1, g.nx, g.nx * g.nz]) { const a2 = new Float32Array(A.length), b2 = new Float32Array(A.length); for (let a = d; a < A.length - d; a++) { a2[a] = (A[a - d] + 2 * A[a] + A[a + d]) / 4; b2[a] = (B[a - d] + 2 * B[a] + B[a + d]) / 4; } A = a2; B = b2; }
    const c = 60; // com um ponto só o efeito some logo; com muitos juntos sobe a região inteira
    for (let a = 0; a < f.length; a++) if (B[a] > 1e-5) { const s = (A[a] / B[a]) * Math.min(1, B[a] * c); f[a] += s; }
  }
}

/** Pontos recortados que nenhuma parte cobre: quais fotos os apagam e quanto a profundidade delas tem de avançar */
function pulls(g: ReliefGrid, Ls: Layer[]): Float32Array[] {
  const n = Ls.length, out = Ls.map((L) => new Float32Array(L.z.length)), o = new Float64Array(6), st = g.h, id = new Int32Array(n), gv = new Float64Array(n), bi = new Int32Array(n), bg = new Float64Array(n);
  Ls.forEach((L) => { for (let y = 0; y < L.h; y += 2) for (let x = 0; x < L.w; x += 2) {
    const e = y * L.w + x; if (!L.mask[e]) continue; ray(L, e, o); const [a, b] = span(g, o); let best = Infinity;
    for (let t = b; t > a && best > 0; t -= st) {
      const X = o[0] + t * o[3], Y = o[1] + t * o[4], Z = o[2] + t * o[5], i = Math.round((X - g.ox) / g.h + 0.5), j = Math.round((Y - g.oy) / g.h + 0.5), k = Math.round((Z - g.oz) / g.h + 0.5);
      if (i < 0 || j < 0 || k < 0 || i >= g.nx || j >= g.ny || k >= g.nz || !(g.vol[(j * g.nz + k) * g.nx + i] > 0)) continue;
      let m = Math.abs(t - L.z[e]) * 0.25, on = false;
      for (let v = 0; v < n && m < best; v++) { const B = Ls[v], c = B.c, Zb = c.F[0] * X + c.F[1] * Y + c.F[2] * Z, q = c.d / (c.d - Zb), u = (c.w / 2 + (c.cx - c.w / 2 + (c.R[0] * X + c.R[2] * Z) * c.s) * q) | 0, w = (c.h / 2 + (c.cy - c.h / 2 - (c.U[0] * X + c.U[1] * Y + c.U[2] * Z) * c.s) * q) | 0; id[v] = -1; gv[v] = 0; if (u < 0 || w < 0 || u >= B.w || w >= B.h) continue; const r = w * B.w + u; if (!B.mask[r] || !B.ok[r]) continue; const G = Zb - B.z[r]; if (G > 0) { id[v] = r; gv[v] = G; on = true; m = Math.max(m, G * (0.4 + 0.6 * Math.sqrt(B.tr))) ; } }
      if (!on && m < best) { best = 0; break; }
      if (m < best) { best = m; bi.set(id); bg.set(gv); }
    }
    if (best > 0 && best < Infinity) { for (let v = 0; v < n; v++) if (bi[v] >= 0 && bg[v] > 0) out[v][bi[v]] = Math.max(out[v][bi[v]], bg[v] + g.h); }
  } });
  return out;
}

/** Tira farelos soltos */
function crumbs(g: ReliefGrid, vol: Float32Array, part: number) {
  const label = new Int32Array(vol.length), d = [1, -1, g.nx, -g.nx, g.nx * g.nz, -g.nx * g.nz], st: number[] = [], sizes = [0];
  for (let i = 0; i < vol.length; i++) if (vol[i] > 0 && !label[i]) { let c = 0; const id = sizes.length; label[i] = id; st.push(i); while (st.length) { const j = st.pop()!; c++; for (const o of d) if (vol[j + o] > 0 && !label[j + o]) { label[j + o] = id; st.push(j + o); } } sizes.push(c); }
  const least = sizes.reduce((a, b) => Math.max(a, b)) * part; for (let i = 0; i < vol.length; i++) if (vol[i] > 0 && sizes[label[i]] < least) vol[i] = -1e-3;
}

/** Tira verrugas e degraus sem apagar o que é fino */
function polish(g: ReliefGrid, vol: Float32Array, rounds: number) {
  let cur = vol; const lim = 2 * g.h;
  for (let r = 0; r < rounds; r++) {
    let b = cur.map((v) => Math.max(-lim, Math.min(lim, v))); for (const d of [1, g.nx, g.nx * g.nz]) { const n = b.slice(); for (let a = d; a < n.length - d; a++) n[a] = (b[a - d] + 2 * b[a] + b[a + d]) / 4; b = n; }
    for (let a = 0; a < b.length; a++) { const v = cur[a]; if (v > 0 && b[a] <= 0.1 * g.h) b[a] = Math.min(v, 0.3 * g.h); else if (Math.abs(v) >= lim) b[a] = v; } cur = b;
  }
  return cur;
}

/** Quais fotos precisam de profundidade: com volta cheia bastam umas dez bem espalhadas (o casco continua usando todas) */
export const reliefPicks = (n: number, most = 10) => (n <= most ? Array.from({ length: n }, (_, i) => i) : Array.from({ length: most }, (_, i) => Math.floor((i * n) / most)));
export interface ReliefInput { grid: ReliefGrid; cams: ReliefCam[]; views: ReliefView[]; onProgress?: (fraction: number) => void | Promise<void> }
const box = (m: Uint8Array, w: number) => { let x0 = w, x1 = 0, y0 = Infinity, y1 = 0; for (let i = 0; i < m.length; i++) if (m[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return Math.max(x1 - x0, y1 - y0) + 1; };
/** Escava o casco. `used` falso: as fotos não concordaram e o volume voltou igual. As vistas são só as que têm profundidade (ver reliefPicks). */
export async function relief({ grid: g, cams, views, onProgress }: ReliefInput): Promise<{ vol: Float32Array; cost: number; used: boolean }> {
  const tick = async (f: number) => { await onProgress?.(f); };
  await tick(0);
  const big = Math.max(...views.map((v) => box(v.mask, v.w))), area = Math.max(...views.map((v) => v.mask.reduce((a, b) => a + b, 0))), k = Math.max(1, Math.round(Math.sqrt(area / 22000))), P = views.map((v) => prep(v, k, 700));
  await tick(0.08);
  const { p, cost } = fit(cams, P, guess(g, cams, P), g); if (cost > 0.055) return { vol: g.vol, cost, used: false }; // as profundidades brigam entre si: o casco sozinho é mais seguro
  const Ls = layers(cams, P, p); await tick(0.2);
  for (const L of Ls) { clampHull(g, L, 0.6); weights(L); } await tick(0.25);
  const reach = [0.2, 0.12, 0.08, 0.06, 0.05, 0.04, 0.03], tau = [0.06, 0.05, 0.04, 0.03, 0.03, 0.03, 0.03], stiff = [30, 30, 20, 12, 8, 5, 4];
  for (let i = 0; i < 7; i++) { agree(Ls, reach[i], tau[i], 0.1, 60, stiff[i], i ? pulls(g, Ls) : undefined); for (const L of Ls) { clampHull(g, L, 0.6); weights(L); } await tick(0.25 + 0.08 * (i + 1)); }
  const f = smoothF(g, fuse(g, Ls, { T: 0.05, empty: 0.6, back: 0.2 }), 2); await tick(0.84);
  lift(g, f, Ls, 12, 6); await tick(0.9);
  const vol = blend(g, f, 0), k2 = Math.max(1, Math.round(big / 450)), thin = k2 === k ? P : views.map((v) => prep(v, k2, 1));
  wires(g, vol, Ls, thin.map((q, i) => ({ mask: q.mask, w: q.w, h: q.h, c: { ...cams[i], w: q.w, h: q.h, cx: cams[i].cx / k2, cy: cams[i].cy / k2, s: cams[i].s / k2 } }))); await tick(0.97);
  crumbs(g, vol, 0.0008); const out = polish(g, vol, 3); await tick(1); return { vol: out, cost, used: true };
}
