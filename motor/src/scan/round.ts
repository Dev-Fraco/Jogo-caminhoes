import { signedDistance, type Photo } from './mask';
import type { ScanMesh, ScanView } from './reconstruct';

/**
 * Objetos redondos (latas, garrafas, potes, copos). Em vez de esculpir pelo contorno, descobre o perfil e a
 * câmera de cada foto, alinha as fotos pelo desenho do rótulo e desenrola tudo em uma textura só.
 * Aceita foto na mão, câmera torta, giros desiguais e fotos fora de ordem.
 */
export interface RoundResult { mesh: ScanMesh; image: { w: number; h: number; rgba: Uint8ClampedArray }; /** ângulo de cada foto, em graus */ yaw: number[]; /** erro típico do contorno, em alturas do objeto */ error: number }
export interface RoundOptions { height: number; /** foto em tamanho maior, para o rótulo ficar nítido */ detail?: (k: number) => Promise<Photo>; onProgress?: (f: number, s: string) => void | Promise<void>; width?: number }

/** Câmera: giro da imagem, inclinação, centro e escala em pixels. O eixo do objeto é y, de -0,5 a 0,5. */
type Pose = [roll: number, pitch: number, cx: number, cy: number, logS: number];
interface View { w: number; h: number; sd: Float32Array; size: number }
const KNOTS = 26, CAP = 9;

function camera(p: Pose, f: number, w: number, h: number) {
  const s = Math.exp(p[4]), d = f / s, cr = Math.cos(p[0]), sr = Math.sin(p[0]), ce = Math.cos(p[1]), se = Math.sin(p[1]);
  const tx = (p[2] - w / 2) / s, ty = (h / 2 - p[3]) / s;
  const project = (x: number, y: number, z: number): [number, number] => {
    const a = y * ce - z * se, Z = y * se + z * ce, X = cr * x - sr * a + tx, Y = sr * x + cr * a + ty, k = f / Math.max(0.2, d - Z);
    return [w / 2 + X * k, h / 2 - Y * k];
  };
  // Centro da câmera no espaço do objeto
  const X = -tx, Y = -ty, x = cr * X + sr * Y, a = -sr * X + cr * Y;
  return { project, C: [x, a * ce + d * se, -a * se + d * ce] };
}
function sample(v: View, px: number, py: number) {
  const x = Math.min(v.w - 1.001, Math.max(0, px - 0.5)), y = Math.min(v.h - 1.001, Math.max(0, py - 0.5)), xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * v.w + xi, d = v.sd;
  return ((d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + v.w] * (1 - fx) + d[i + v.w + 1] * fx) * fy - Math.hypot(px - 0.5 - x, py - 0.5 - y)) / v.size;
}
const at = (r: ArrayLike<number>, i: number) => r[Math.max(0, Math.min(r.length - 1, i))];

/** Distância de cada ponto do contorno previsto até o contorno da foto. */
function residuals(v: View, p: Pose, f: number, r: ArrayLike<number>, o: Float64Array, off: number) {
  const { project, C } = camera(p, f, v.w, v.h), rho = Math.hypot(C[0], C[2]), th = Math.atan2(C[2], C[0]), n = r.length;
  const put = (a: number, R: number, y: number) => { const q = project(R * Math.cos(a), y, R * Math.sin(a)); o[off++] = sample(v, q[0], q[1]); };
  for (let i = 0; i < n; i++) {
    const y = i / (n - 1) - 0.5, slope = ((at(r, i + 1) - at(r, i - 1)) * (n - 1)) / 2, t = Math.acos(Math.max(-0.95, Math.min(0.95, (r[i] + Math.max(-0.5, Math.min(0.5, slope)) * (C[1] - y)) / rho)));
    put(th + t, r[i], y); put(th - t, r[i], y);
  }
  // Borda de cima e de baixo: a metade que aparece no contorno depende de a câmera estar acima ou abaixo dela
  for (const top of [0, 1]) {
    const y = top - 0.5, R = r[top ? n - 1 : 0], above = C[1] > y, back = top ? above : !above;
    for (let i = 0; i < CAP; i++) put(th + (back ? Math.PI : 0) + ((i + 0.5) / CAP - 0.5) * 2.2, R, y);
  }
}

function solve(A: Float64Array, b: Float64Array, n: number) { // Cholesky
  for (let j = 0; j < n; j++) {
    let d = A[j * n + j]; for (let k = 0; k < j; k++) d -= A[j * n + k] ** 2;
    d = Math.sqrt(Math.max(d, 1e-14)); A[j * n + j] = d;
    for (let i = j + 1; i < n; i++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]; A[i * n + j] = s / d; }
  }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i]; }
  return b;
}

/** Ajusta câmeras e perfil juntos (Levenberg-Marquardt com peso robusto: uma mão na frente não puxa o resultado). */
function fit(views: View[], poses: Pose[], f0: number, r0: number[], rounds: number) {
  const n = views.length, K = r0.length, per = K * 2 + CAP * 2, N = n * 5 + 1 + K, x = new Float64Array(N);
  poses.forEach((p, k) => x.set(p, k * 5)); x[n * 5] = Math.log(f0); x.set(r0, n * 5 + 1);
  const step = [1e-3, 1e-3, 0.3, 0.3, 1e-3], pose = (X: Float64Array, k: number) => Array.from(X.subarray(k * 5, k * 5 + 5)) as Pose;
  const run = (X: Float64Array, k: number, o: Float64Array, off: number) => residuals(views[k], pose(X, k), Math.exp(X[n * 5]), X.subarray(n * 5 + 1), o, off);
  const S2 = 0.012 ** 2, prior = 0.05, flat = 0.12, lens = 0.05; // pontas planas são a regra; a lente do celular é conhecida, mas zoom acontece
  const cost = (X: Float64Array, e: Float64Array) => {
    let c = 0; for (const v of e) c += S2 * Math.log(1 + (v * v) / S2);
    for (let i = 1; i < K - 1; i++) c += (prior * (X[n * 5 + i] - 2 * X[n * 5 + 1 + i] + X[n * 5 + 2 + i])) ** 2 * n;
    for (const [i, j] of [[0, 1], [K - 1, K - 2]]) c += (flat * (X[n * 5 + 1 + i] - X[n * 5 + 1 + j])) ** 2 * n;
    return c + lens * (X[n * 5] - Math.log(f0)) ** 2;
  };
  let e = new Float64Array(n * per); for (let k = 0; k < n; k++) run(x, k, e, k * per);
  let c = cost(x, e), lam = 1e-3;
  const plus = new Float64Array(per), J = new Float64Array(per * (6 + K));
  for (let it = 0; it < rounds; it++) {
    const A = new Float64Array(N * N), b = new Float64Array(N);
    for (let k = 0; k < n; k++) {
      const ids = [0, 1, 2, 3, 4].map((i) => k * 5 + i).concat(Array.from({ length: K + 1 }, (_, i) => n * 5 + i));
      ids.forEach((id, c) => { const h = c < 5 ? step[c] : 1e-3, keep = x[id]; x[id] = keep + h; run(x, k, plus, 0); x[id] = keep; for (let q = 0; q < per; q++) J[c * per + q] = (plus[q] - e[k * per + q]) / h; });
      for (let q = 0; q < per; q++) {
        const v = e[k * per + q], w = 1 / (1 + (v * v) / S2);
        for (let i = 0; i < ids.length; i++) { const a = J[i * per + q]; if (!a) continue; b[ids[i]] -= w * a * v; for (let j = 0; j <= i; j++) A[ids[i] * N + ids[j]] += w * a * J[j * per + q]; }
      }
    }
    const o = n * 5 + 1, g = prior * prior * n;
    for (let i = 1; i < K - 1; i++) { const d = x[o + i - 1] - 2 * x[o + i] + x[o + i + 1], q = [[o + i - 1, 1], [o + i, -2], [o + i + 1, 1]]; for (const [a, m] of q) { b[a] -= g * m * d; for (const [t, l] of q) if (t <= a) A[a * N + t] += g * m * l; } }
    for (const [i, j] of [[0, 1], [K - 1, K - 2]]) { const h = flat * flat * n, d = h * (x[o + i] - x[o + j]); b[o + i] -= d; b[o + j] += d; A[(o + i) * N + o + i] += h; A[(o + j) * N + o + j] += h; A[(o + Math.max(i, j)) * N + o + Math.min(i, j)] -= h; }
    A[(n * 5) * N + n * 5] += lens; b[n * 5] -= lens * (x[n * 5] - Math.log(f0));
    let moved = false;
    for (let tries = 0; tries < 6; tries++) {
      const M = A.slice(); for (let i = 0; i < N; i++) M[i * N + i] = M[i * N + i] * (1 + lam) + 1e-9;
      const dx = solve(M, b.slice(), N), y = x.map((v, i) => v + dx[i]); for (let i = o; i < N; i++) y[i] = Math.max(0.01, y[i]);
      const q = new Float64Array(n * per); for (let k = 0; k < n; k++) run(y, k, q, k * per);
      const cc = cost(y, q);
      if (cc < c) { moved = c - cc > c * 1e-4; x.set(y); e = q; c = cc; lam = Math.max(1e-7, lam * 0.3); break; }
      lam *= 6;
    }
    if (!moved) break;
  }
  const err = views.map((_, k) => { const a = Array.from(e.subarray(k * per, k * per + per), Math.abs).sort((p, q) => p - q); return { mid: a[per >> 1], high: a[Math.floor(per * 0.85)] }; });
  return { poses: views.map((_, k) => pose(x, k)), f: Math.exp(x[n * 5]), r: Array.from(x.subarray(n * 5 + 1)), cost: c, err };
}

const median = (a: number[]) => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };

/** Com as câmeras prontas, mede o raio de perto em muitas alturas: aparecem a aba da tampa e o friso da lata. */
function profile(views: View[], poses: Pose[], f: number, r: number[], n: number) {
  const coarse = (y: number) => { const t = (y + 0.5) * (r.length - 1), i = Math.min(r.length - 2, t | 0); return r[i] + (r[i + 1] - r[i]) * (t - i); }, cams = views.map((v, k) => camera(poses[k], f, v.w, v.h));
  const out = Array.from({ length: n }, (_, i) => {
    const y = (i / (n - 1) - 0.5) * 0.992, base = coarse(y), got: number[] = [];
    cams.forEach(({ project, C }, k) => { const rho = Math.hypot(C[0], C[2]), th = Math.atan2(C[2], C[0]); for (const side of [-1, 1]) {
      let lo = base * 0.75, hi = base * 1.25; const g = (R: number) => { const t = th + side * Math.acos(Math.min(0.95, R / rho)), q = project(R * Math.cos(t), y, R * Math.sin(t)); return sample(views[k], q[0], q[1]); };
      if (g(lo) < 0 || g(hi) > 0) continue;
      for (let j = 0; j < 16; j++) { const m = (lo + hi) / 2; if (g(m) > 0) lo = m; else hi = m; }
      got.push((lo + hi) / 2);
    } });
    return got.length > views.length ? median(got) : base;
  });
  return out.map((_, i) => median([at(out, i - 1), at(out, i), at(out, i + 1)]));
}

const LW = 360, LH = 64;
/** Desenrola a foto em volta do eixo; 0 grau é o lado virado para a câmera. */
function local(v: View, p: Pose, f: number) {
  const cam = camera(p, f, v.w, v.h), th = Math.atan2(cam.C[0], cam.C[2]), rho = Math.hypot(cam.C[0], cam.C[2]);
  return { th, facing: (a: number, r: number) => (Math.cos(a) * rho - r) / Math.sqrt(rho * rho + r * r - 2 * rho * r * Math.cos(a)), at: (a: number, y: number, r: number) => cam.project(r * Math.sin(a + th), y, r * Math.cos(a + th)) };
}

/** Giro entre as fotos, pelo desenho do rótulo. */
function turns(photos: Photo[], views: View[], poses: Pose[], f: number, prof: number[]) {
  const n = photos.length, maps = photos.map((ph, k) => {
    const L = local(views[k], poses[k], f), g = new Float32Array(LW * LH), w = new Float32Array(LW);
    for (let i = 0; i < LW; i++) w[i] = L.facing(((i - LW / 2) * Math.PI * 2) / LW, 0.4) > 0.34 ? 1 : 0;
    for (let j = 0; j < LH; j++) { const t = 0.06 + (0.88 * (j + 0.5)) / LH, r = prof[Math.round(t * (prof.length - 1))]; for (let i = 0; i < LW; i++) if (w[i]) { const [x, y] = L.at(((i - LW / 2) * Math.PI * 2) / LW, t - 0.5, r), X = Math.max(0, Math.min(ph.w - 1, x | 0)), Y = Math.max(0, Math.min(ph.h - 1, y | 0)), o = (Y * ph.w + X) * 4; g[j * LW + i] = (ph.rgba[o] + ph.rgba[o + 1] + ph.rgba[o + 2]) / 3; } }
    // Tira a luz (varia devagar) e deixa o desenho
    const q = new Float32Array(LW * LH);
    for (let j = 0; j < LH; j++) for (let i = 0; i < LW; i++) if (w[i]) { let s = 0, c = 0; for (let d = -9; d <= 9; d++) { const m = i + d; if (m >= 0 && m < LW && w[m]) { s += g[j * LW + m]; c++; } } q[j * LW + i] = Math.max(-40, Math.min(40, g[j * LW + i] - s / c)); }
    const soft = q.slice(); for (let j = 0; j < LH; j++) for (let i = 1; i < LW - 1; i++) if (w[i - 1] && w[i + 1]) q[j * LW + i] = (soft[j * LW + i - 1] + 2 * soft[j * LW + i] + soft[j * LW + i + 1]) / 4;
    return { q, w };
  });
  const score = (a: number, b: number, s: number) => { // coluna i de a = coluna i - s de b, com folga de até 2 linhas na altura
    const A = maps[a], B = maps[b], xy = [0, 0, 0, 0, 0]; let xx = 1, yy = 1, c = 0;
    for (let i = 0; i < LW; i++) {
      const m = (((i - s) % LW) + LW) % LW; if (!A.w[i] || !B.w[m]) continue; c++;
      for (let j = 2; j < LH - 2; j++) { const p = A.q[j * LW + i], q = B.q[j * LW + m]; xx += p * p; yy += q * q; for (let d = 0; d < 5; d++) xy[d] += p * B.q[(j + d - 2) * LW + m]; }
    }
    return c < 25 ? -1 : (Math.max(...xy) / Math.sqrt(xx * yy)) * Math.min(1, Math.sqrt(c / 70));
  };
  const edges: { a: number; b: number; s: number; v: number }[] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    if (n > 14 && Math.min(b - a, n - b + a) > 3) continue;
    const v = Array.from({ length: LW }, (_, s) => score(a, b, s)); let s = 0; for (let i = 1; i < LW; i++) if (v[i] > v[s]) s = i;
    const l = v[(s + LW - 1) % LW], r = v[(s + 1) % LW], d = l - 2 * v[s] + r; edges.push({ a, b, v: v[s], s: s + (d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / d)) : 0) });
  }
  // Árvore com as ligações mais fortes; depois todas as que concordam ajustam juntas
  edges.sort((p, q) => q.v - p.v);
  const yaw = new Array<number>(n).fill(0), group = yaw.map((_, i) => i); let weak = 1;
  for (const e of edges) if (group[e.a] !== group[e.b]) { const shift = yaw[e.a] + e.s - yaw[e.b], from = group[e.b], to = group[e.a]; weak = Math.min(weak, e.v); for (let i = 0; i < n; i++) if (group[i] === from) { yaw[i] += shift; group[i] = to; } }
  if (weak < 0.2) return { yaw: yaw.map((_, k) => (k * 360) / n), weak }; // sem desenho para comparar: volta em partes iguais
  const wrap = (x: number) => x - 360 * Math.round(x / 360);
  for (let it = 0; it < 60; it++) for (let k = 1; k < n; k++) { let s = 0, w = 0; for (const e of edges) if (e.a === k || e.b === k) { const d = wrap(yaw[e.a] + e.s - yaw[e.b]) * (e.b === k ? 1 : -1); if (Math.abs(d) < 5 && e.v > 0.2) { s += d * e.v; w += e.v; } } if (w) yaw[k] += s / w; }
  return { yaw: yaw.map((y) => ((y % 360) + 360) % 360), weak };
}

type Warp = [Float64Array, Float64Array];
const basis = (a: number, t: number) => [1, a, 2 * t - 1, a * a, a * (2 * t - 1), (2 * t - 1) ** 2];
const bend = (c: Float64Array, a: number, t: number) => { const v = 2 * t - 1; return c[0] + c[1] * a + c[2] * v + c[3] * a * a + c[4] * a * v + c[5] * v * v; };

/** Alinhamento fino: compara pedaços de cada foto com a média das outras e corrige com uma deformação suave. */
async function refine(photos: Photo[], views: View[], poses: Pose[], f: number, prof: number[], yaw: number[], tick: () => Promise<void>): Promise<Warp[]> {
  const W = 720, H = 300, warps: Warp[] = photos.map(() => [new Float64Array(6), new Float64Array(6)]), B = 22, DI = new Int32Array(400), DJ = new Int32Array(400), VV = new Float64Array(400), rel = (i: number, k: number) => { const a = ((i / W) * 360 - yaw[k]) / 360; return (a - Math.round(a)) * 2 * Math.PI; };
  for (let round = 0; round < 7; round++) {
    const reach = [9, 7, 5, 4, 3, 3, 3][round]; // começa procurando longe, depois só acerta
    const maps = photos.map((ph, k) => {
      const L = local(views[k], poses[k], f), g = new Float32Array(W * H), w = new Float32Array(W * H);
      for (let i = 0; i < W; i++) { const a = rel(i, k), q = L.facing(a, 0.4); if (q < 0.25) continue;
        for (let j = 0; j < H; j++) { const t = (j + 0.5) / H, a2 = a + bend(warps[k][0], a, t), t2 = Math.min(0.995, Math.max(0.005, t + bend(warps[k][1], a, t))), [x, y] = L.at(a2, t2 - 0.5, prof[Math.round(t2 * (prof.length - 1))]), X = Math.max(0, Math.min(ph.w - 2, x - 0.5)), Y = Math.max(0, Math.min(ph.h - 2, y - 0.5)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, o = (y0 * ph.w + x0) * 4, d = ph.rgba, v = (m: number) => d[m] + d[m + 1] + d[m + 2];
          g[j * W + i] = ((v(o) * (1 - fx) + v(o + 4) * fx) * (1 - fy) + (v(o + ph.w * 4) * (1 - fx) + v(o + ph.w * 4 + 4) * fx) * fy) / 3; w[j * W + i] = q; } }
      return { g, w };
    });
    await tick();
    const next = photos.map((_, k) => {
      const ref = new Float32Array(W * H), sum = new Float32Array(W * H);
      maps.forEach((m, q) => { if (q !== k) for (let i = 0; i < ref.length; i++) if (m.w[i]) { const w = m.w[i] ** 6; ref[i] += m.g[i] * w; sum[i] += w; } });
      const own = maps[k], A = new Float64Array(36), bu = new Float64Array(6), bv = new Float64Array(6); let count = 0;
      for (let cj = B; cj < H - B; cj += 24) for (let ci = 0; ci < W; ci += 18) {
        if (!own.w[cj * W + ci]) continue;
        let n1 = 0, mean = 0, full = true;
        for (let dj = -14; dj <= 14 && full; dj += 2) for (let di = -B; di <= B; di += 2) { const m = (cj + dj) * W + ((ci + di + W) % W); if (!sum[m]) { full = false; break; } const v = ref[m] / sum[m]; DI[n1] = di; DJ[n1] = dj; VV[n1++] = v; mean += v; }
        if (!full) continue; mean /= n1; let ss = 0; for (let i = 0; i < n1; i++) { VV[i] -= mean; ss += VV[i] ** 2; } if (ss / n1 < 40) continue; // liso: nada para comparar
        const R = 2 * reach + 1, sc = new Float32Array(R * R).fill(-1), done = new Uint8Array(R * R); let best = 0;
        const probe = (du: number, dv: number, hop: number) => {
          if (Math.abs(du) > reach || Math.abs(dv) > reach) return; const c = (dv + reach) * R + du + reach; if (done[c] === 1) return;
          let xy = 0, x = 0, xx = 0, vv = 0, v1 = 0, c1 = 0;
          for (let i = 0; i < n1; i += hop) { const j = cj + DJ[i] + dv; if (j < 0 || j >= H) return; let u = ci + DI[i] + du; u = u < 0 ? u + W : u >= W ? u - W : u; const m = j * W + u; if (!own.w[m]) return; const g = own.g[m], v = VV[i]; xy += g * v; x += g; xx += g * g; v1 += v; vv += v * v; c1++; }
          const t = (xy - (x * v1) / c1) / Math.sqrt(Math.max(1, vv - (v1 * v1) / c1) * Math.max(1, xx - (x * x) / c1)); if (hop === 1) { sc[c] = t; done[c] = 1; } return t;
        };
        // Procura larga de 2 em 2 com um terço dos pontos; depois ponto a ponto em volta do melhor
        let cu = 0, cv = 0, top = -2; if (reach > 3) { for (let dv = -reach; dv <= reach; dv += 2) for (let du = -reach; du <= reach; du += 2) { const t = probe(du, dv, 3); if (t !== undefined && t > top) { top = t; cu = du; cv = dv; } } }
        for (let hop = 0; hop < 8; hop++) { for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) probe(cu + du, cv + dv, 1); best = 0; for (let i = 1; i < sc.length; i++) if (sc[i] > sc[best]) best = i; const u = (best % R) - reach, v = ((best / R) | 0) - reach; if (u === cu && v === cv) break; cu = u; cv = v; }
        const bx = best % R, by = (best / R) | 0; if (sc[best] < 0.45 || !bx || !by || bx === R - 1 || by === R - 1) continue;
        const peak = (l: number, m: number, r: number) => { const d = l - 2 * m + r; return d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / d)) : 0; };
        const du = bx - reach + peak(sc[best - 1], sc[best], sc[best + 1]), dv = by - reach + peak(sc[best - R], sc[best], sc[best + R]), a = rel(ci, k), t = (cj + 0.5) / H, h = basis(a, t), w = (sc[best] - 0.35) ** 2; count++;
        for (let i = 0; i < 6; i++) { bu[i] += (w * h[i] * du * 2 * Math.PI) / W; bv[i] += (w * h[i] * dv) / H; for (let j = 0; j <= i; j++) A[i * 6 + j] += w * h[i] * h[j]; }
      }
      if (count < 8) return null; const reg = 0.0002 * count; for (let i = 0; i < 6; i++) A[i * 7] += reg;
      return [solve(A.slice(), bu, 6), solve(A.slice(), bv, 6)];
    });
    next.forEach((q, k) => { if (q) for (const c of [0, 1]) for (let i = 0; i < 6; i++) warps[k][c][i] += q[c][i] * 0.6; });
  }
  return warps;
}

/** Devolve null se o objeto não é redondo. */
export async function reconstructRound(all: ScanView[], opt: RoundOptions): Promise<RoundResult | null> {
  const jump = Math.ceil(all.length / 16), shots = all.filter((_, i) => i % jump === 0); // 16 fotos já cobrem a volta com sobra
  const tick = async (f: number, s: string) => { await opt.onProgress?.(f, s); }, n = shots.length;
  if (n < 4) return null;
  const views: View[] = [], poses: Pose[] = [], shape: number[][] = [];
  for (const [k, v] of shots.entries()) {
    await tick((k / n) * 0.15, 'Lendo os contornos');
    const rows: [number, number][] = []; let y0 = -1, y1 = 0, area = 0;
    for (let y = 0; y < v.h; y++) { let a = -1, b = 0; for (let x = 0; x < v.w; x++) if (v.mask[y * v.w + x]) { if (a < 0) a = x; b = x + 1; area++; } if (a >= 0) { if (y0 < 0) y0 = y; y1 = y + 1; } rows.push([a, b]); }
    if (area < v.mask.length * 0.004) return null;
    const size = y1 - y0, q = Array.from({ length: KNOTS }, (_, i) => rows[Math.min(y1 - 1, Math.round(y1 - 1 - (i / (KNOTS - 1)) * (size - 1)))]);
    // Eixo: reta pelo meio de cada linha
    const c = q.slice(5, -5).map(([a, b]) => (a + b) / 2), m = c.length, mean = c.reduce((s, t) => s + t, 0) / m; let sxy = 0, sxx = 0; c.forEach((x, i) => { sxy += (i - (m - 1) / 2) * (x - mean); sxx += (i - (m - 1) / 2) ** 2; });
    const lean = Math.atan((sxy / sxx) * (KNOTS - 1) / size);
    views.push({ w: v.w, h: v.h, sd: signedDistance(v.mask, v.w, v.h).sd, size }); poses.push([-lean, 0.12, mean, (y0 + y1) / 2, Math.log(size * 0.93)]); shape.push(q.map(([a, b]) => (b - a) / 2 / size));
  }
  const r0 = Array.from({ length: KNOTS }, (_, i) => Math.max(0.02, median(shape.map((s) => s[Math.max(3, Math.min(KNOTS - 3, i))])))), side = Math.max(shots[0].w, shots[0].h);
  // Já de cara: larguras muito diferentes entre as fotos, não é redondo
  const wide = shape.map((s) => median(s.slice(6, -6))), typical = median(wide);
  if (wide.filter((w) => Math.abs(w / typical - 1) > 0.16).length > n * 0.2) return null;
  let best: ReturnType<typeof fit> | null = null;
  for (const [i, [pitch, lens]] of [[0.05, 0.8], [0.3, 0.8], [0.55, 0.8], [0.15, 2]].entries()) {
    await tick(0.15 + i * 0.07, 'Descobrindo a posição da câmera');
    const q = fit(views, poses.map((p) => [p[0], pitch, p[2], p[3], p[4]]), side * lens, r0, 12); if (!best || q.cost < best.cost) best = q;
  }
  await tick(0.45, 'Ajustando a forma'); best = fit(views, best!.poses, best!.f, best!.r, 40);
  const error = median(best.err.map((e) => e.high)), bad = best.err.filter((e) => e.high > 0.03).length;
  if (error > 0.014 || bad > n * 0.25) return null;
  const prof = profile(views, best.poses, best.f, best.r, 97);
  await tick(0.55, 'Alinhando pelo desenho do rótulo');
  const { yaw } = turns(shots, views, best.poses, best.f, prof);

  const first = yaw[0]; for (let k = 0; k < n; k++) yaw[k] = (yaw[k] - first + 360) % 360; // a primeira foto é a frente do modelo
  const warps = await refine(shots, views, best.poses, best.f, prof, yaw, () => tick(0.58, 'Alinhando pelo desenho do rótulo'));

  // Textura: detalhe da foto mais de frente, cor geral da média de todas (some a emenda e o reflexo do flash)
  const W = opt.width ?? 3072, rmax = Math.max(...prof), H = Math.min(W, Math.round(W / (2 * Math.PI * median(prof)))), CS = Math.round(W / 6), TH = H + CS;
  const lw = 128, lh = 48, soft = new Float32Array(lw * lh * 4), sharp = new Float32Array(W * H * 4), pr = (t: number) => { const u = t * 96, i = Math.min(95, Math.max(0, u | 0)); return prof[i] + (prof[i + 1] - prof[i]) * (u - i); };
  const image = new Uint8ClampedArray(W * TH * 4), cap = [0, 1].map(() => new Float32Array(CS * CS * 4));
  const lin = (ph: Photo, x: number, y: number, o: number[]) => { x = Math.max(0, Math.min(ph.w - 1.001, x - 0.5)); y = Math.max(0, Math.min(ph.h - 1.001, y - 0.5)); const a = x | 0, b = y | 0, fx = x - a, fy = y - b, i = (b * ph.w + a) * 4, d = ph.rgba, j = i + ph.w * 4; for (let c = 0; c < 3; c++) o[c] = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[j + c] * (1 - fx) + d[j + 4 + c] * fx) * fy; };
  const glare = (o: number[]) => { const m = Math.min(o[0], o[1], o[2]); return m > 205 ? Math.max(0.04, 1 - (m - 205) / 45) : 1; };
  for (let k = 0; k < n; k++) {
    await tick(0.6 + (k / n) * 0.35, `Colando o rótulo, foto ${k + 1} de ${n}`);
    const v = views[k], L = local(v, best.poses[k], best.f), big = opt.detail ? await opt.detail(k * jump) : shots[k], z = big.w / v.w, turn = (yaw[k] * Math.PI) / 180, o = [0, 0, 0];
    const low = new Float32Array(lw * lh * 3), ok = new Uint8Array(lw * lh), rel = (u: number) => { let a = u * 2 * Math.PI - turn; a -= 2 * Math.PI * Math.round(a / (2 * Math.PI)); return a; };
    for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) {
      const s = [0, 0, 0]; let c = 0;
      for (let q = 0; q < 36; q++) { const u = (i + 0.5 + ((q % 6) - 2.5) / 3) / lw, t = Math.min(0.995, Math.max(0.005, (j + 0.5 + (((q / 6) | 0) - 2.5) / 3) / lh)), a = rel(u), r = pr(t); if (L.facing(a, r) < 0.16) continue; const [x, y] = L.at(a, t - 0.5, r); lin(shots[k], x, y, o); for (let e = 0; e < 3; e++) s[e] += o[e]; c++; }
      if (c < 12) continue;
      const m = j * lw + i; ok[m] = 1; for (let e = 0; e < 3; e++) low[m * 3 + e] = s[e] / c;
      const w = Math.max(0.001, L.facing(rel((i + 0.5) / lw), rmax)) ** 2 * glare(s.map((x) => x / c)); for (let e = 0; e < 3; e++) soft[m * 4 + e] += low[m * 3 + e] * w; soft[m * 4 + 3] += w;
    }
    const lowAt = (u: number, t: number, e: number) => { const x = u * lw - 0.5, y = Math.max(0, Math.min(lh - 1.001, t * lh - 0.5)), a = Math.floor(x), b = y | 0, fx = x - a, fy = y - b, A = (a + lw) % lw, B = (a + 1) % lw; if (!ok[b * lw + A] || !ok[b * lw + B] || !ok[(b + 1) * lw + A] || !ok[(b + 1) * lw + B]) return -1; return (low[(b * lw + A) * 3 + e] * (1 - fx) + low[(b * lw + B) * 3 + e] * fx) * (1 - fy) + (low[((b + 1) * lw + A) * 3 + e] * (1 - fx) + low[((b + 1) * lw + B) * 3 + e] * fx) * fy; };
    const angle = Float32Array.from({ length: W }, (_, i) => rel((i + 0.5) / W)), seen = Uint8Array.from(angle, (a) => (Math.cos(a) < 0.1 ? 0 : 1));
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        if (!seen[i]) continue; const u = (i + 0.5) / W, a = angle[i], t = Math.min(0.995, Math.max(0.005, 1 - (j + 0.5) / H)), g = L.facing(a, pr(t)); if (g < 0.22) continue;
        const front = g ** 30, m = (j * W + i) * 4; if (front < sharp[m + 3] * 0.002) continue; // outra foto já mostra este ponto bem melhor
        const l0 = lowAt(u, t, 0); if (l0 < 0) continue;
        const t2 = Math.min(0.996, Math.max(0.004, t + bend(warps[k][1], a, t))), [x, y] = L.at(a + bend(warps[k][0], a, t), t2 - 0.5, pr(t2)); lin(big, x * z, y * z, o);
        const l1 = lowAt(u, t, 1), l2 = lowAt(u, t, 2), w = front * Math.exp(-Math.max(0, Math.min(l0, l1, l2) - 170) / 3); // onde o flash estourou, vale mais outra foto, mesmo de lado
        sharp[m] += (o[0] - l0) * w; sharp[m + 1] += (o[1] - l1) * w; sharp[m + 2] += (o[2] - l2) * w; sharp[m + 3] += w;
      }
    }
    // Tampo e fundo, quando a câmera enxerga de verdade
    const C = camera(best.poses[k], best.f, v.w, v.h);
    for (const top of [0, 1]) { const y = top - 0.5, g = ((C.C[1] - y) * (top ? 1 : -1)) / Math.hypot(C.C[0], C.C[1] - y, C.C[2]); if (g < 0.25) continue;
      const R = prof[top ? 96 : 0], w = g ** 6; for (let j = 0; j < CS; j++) for (let i = 0; i < CS; i++) { const X = ((i + 0.5) / CS - 0.5) * 2 * R, Z = ((j + 0.5) / CS - 0.5) * 2 * R, rr = Math.hypot(X, Z), a = Math.atan2(X, Z) - turn + L.th, [x, q] = C.project(rr * Math.sin(a), y, rr * Math.cos(a)); lin(big, x * z, q * z, o); const m = (j * CS + i) * 4, e = w * glare(o); for (let c = 0; c < 3; c++) cap[top][m + c] += o[c] * e; cap[top][m + 3] += e; } }
  }
  for (let j = 0; j < H; j++) {
    const y = Math.max(0, Math.min(lh - 1.001, (1 - (j + 0.5) / H) * lh - 0.5)), b = y | 0, fy = y - b;
    for (let i = 0; i < W; i++) {
      const x = ((i + 0.5) / W) * lw - 0.5, a = Math.floor(x), fx = x - a, A = (a + lw) % lw, B = (a + 1) % lw; let r = 0, g = 0, l = 0, w = 0;
      for (let q = 0; q < 4; q++) { const m = ((b + (q >> 1)) * lw + (q & 1 ? B : A)) * 4, t = soft[m + 3]; if (!t) continue; const f = (q & 1 ? fx : 1 - fx) * (q >> 1 ? fy : 1 - fy), z = f / t; r += soft[m] * z; g += soft[m + 1] * z; l += soft[m + 2] * z; w += f; }
      if (!w) { r = g = l = 128; w = 1; }
      const m = (j * W + i) * 4, z = sharp[m + 3], v = z ? 1 / z : 0; image[m] = r / w + sharp[m] * v; image[m + 1] = g / w + sharp[m + 1] * v; image[m + 2] = l / w + sharp[m + 2] * v; image[m + 3] = 255;
    }
  }
  for (const top of [0, 1]) {
    const edge = [0, 1, 2].map((e) => { const a: number[] = [], y = top ? Math.round(H * 0.03) : Math.round(H * 0.97); for (let i = 0; i < W; i += 16) a.push(image[(y * W + i) * 4 + e]); return median(a); });
    for (let j = 0; j < CS; j++) for (let i = 0; i < CS; i++) { const m = ((H + j) * W + top * CS + i) * 4, q = (j * CS + i) * 4, w = cap[top][q + 3]; for (let e = 0; e < 3; e++) image[m + e] = w ? cap[top][q + e] / w : edge[e]; image[m + 3] = 255; }
  }

  // Malha
  await tick(0.97, 'Criando a malha');
  const seg = 96, k = opt.height, P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], rows = prof.length;
  for (let j = 0; j < rows; j++) { const t = j / (rows - 1), slope = ((at(prof, j + 1) - at(prof, j - 1)) * (rows - 1)) / (j && j < rows - 1 ? 2 : 1), l = Math.hypot(1, slope); for (let i = 0; i <= seg; i++) { const a = (i / seg) * 2 * Math.PI; P.push(prof[j] * Math.sin(a) * k, t * k, prof[j] * Math.cos(a) * k); N.push(Math.sin(a) / l, -slope / l, Math.cos(a) / l); U.push(i / seg, (Math.min(H - 1, Math.max(1, (1 - t) * H))) / TH); } }
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const top of [0, 1]) { const R = prof[top ? rows - 1 : 0], c = P.length / 3, uv = (x: number, z: number) => U.push(((top + 0.5 + x * 0.485) * CS) / W, (H + (0.5 + z * 0.485) * CS) / TH); P.push(0, top * k, 0); N.push(0, top * 2 - 1, 0); uv(0, 0); for (let i = 0; i <= seg; i++) { const a = (i / seg) * 2 * Math.PI, x = Math.sin(a), z = Math.cos(a); P.push(R * x * k, top * k, R * z * k); N.push(0, top * 2 - 1, 0); uv(x, z); if (i < seg) I.push(c, ...(top ? [c + 1 + i, c + 2 + i] : [c + 2 + i, c + 1 + i])); } }
  const positions = Float32Array.from(P);
  return { mesh: { positions, normals: Float32Array.from(N), uvs: Float32Array.from(U), indices: Uint32Array.from(I), size: [2 * rmax * k, k, 2 * rmax * k], agreement: 1 - Math.min(1, error * 2) }, image: { w: W, h: TH, rgba: image }, yaw, error };
}
