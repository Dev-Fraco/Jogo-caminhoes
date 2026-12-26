import type { Photo } from './mask';

/**
 * Pinta qualquer malha com as fotos, dadas as câmeras. Só contas, sem DOM.
 *
 * A cor é uma função do PONTO da superfície, não do pedaço da textura: cada vértice guarda o peso de cada foto, e os
 * dois lados de uma emenda fazem a mesma conta. Por isso não aparece linha entre os pedaços.
 *  1. mapa de profundidade por foto: quem está escondido, ou perto da borda de algo que está na frente, não recebe a foto
 *  2. cada região da malha fica com uma foto só (custo de ângulo + custo de emenda, por troca de mensagens entre vizinhos)
 *  3. nas emendas, a cor geral passa devagar de uma foto à outra e o detalhe troca depressa: sem degrau e sem borrão
 *  4. o que nenhuma foto vê bem usa o lado espelhado, se o objeto for simétrico, ou a cor suave dos vizinhos
 */
export interface PaintCamera {
  /** 3x4, por linhas: (u·w, v·w, w) = M · (x, y, z, 1). u, v em pixels da foto de `views` (v para baixo); w > 0 na frente da câmera. */
  matrix: ArrayLike<number>;
}
export interface PaintInput { positions: Float32Array; indices: Uint32Array; normals?: Float32Array; views: (Photo & { mask: Uint8Array })[]; cameras: PaintCamera[] }
export interface PaintOptions {
  /** Lado da textura. */
  size?: number;
  /** Traz a foto grande, com o mesmo enquadramento de `views[k]`. Chamada uma vez por foto, uma de cada vez. */
  photo?: (k: number) => Photo | Promise<Photo>;
  /** Usar o lado espelhado no que nenhuma foto vê. 'auto': só se a forma for simétrica. */
  mirror?: 'auto' | false;
  onProgress?: (fraction: number, step: string) => void | Promise<void>;
}
export interface PaintResult {
  positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array; image: { w: number; h: number; rgba: Uint8ClampedArray };
  stats: { /** fotos usadas (contando as espelhadas) */ photos: number; /** parte da área pintada por foto, pelo espelho e por cor vizinha */ photo: number; mirrored: number; filled: number; charts: number; /** pixels de textura por pixel da foto reduzida */ scale: number };
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const ramp = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HIDDEN = 3, FILL = 1.3, MIRROR = 0.8;

export async function paint(input: PaintInput, opt: PaintOptions = {}): Promise<PaintResult> {
  const { views, cameras } = input, K = views.length, size = opt.size ?? 2048;
  if (!K || cameras.length !== K) throw new Error('Cada foto precisa da sua câmera.');
  const step = async (f: number, s = 'Escolhendo a melhor foto de cada parte') => { await opt.onProgress?.(f, s); };
  await step(0);
  const { P, N: givenNormals, T } = refine(input.positions, input.normals, input.indices), nt = T.length / 3;
  if (!nt) throw new Error('A malha está vazia.');
  const { V, id } = weld(P), nv = V.length / 3, I = T.map((i) => id[i]);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i++) { const a = i % 3; if (V[i] < lo[a]) lo[a] = V[i]; if (V[i] > hi[a]) hi[a] = V[i]; }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const { normal, area } = normals(V, I), ring = rings(I, nv), adj = adjacency(I);
  const soft = normal.slice(); // para escolher a foto, a direção geral vale mais que o relevo miúdo
  for (let r = 0; r < 3; r++) { diffuse(soft, 3, ring); unit(soft); }

  // Câmeras com a terceira linha unitária: w vira distância de verdade
  const cams = cameras.map(({ matrix: m }) => { const l = Math.hypot(m[8], m[9], m[10]) || 1; return Float64Array.from({ length: 12 }, (_, i) => m[i] / l); });
  const plane = opt.mirror === false ? null : symmetry(V, area, I, diag);
  const twins = plane ? Array.from({ length: Math.min(K, 12) }, (_, i) => Math.floor((i * K) / Math.min(K, 12))) : [];
  let real = K, source = [...Array.from({ length: K }, (_, k) => k), ...twins], L = source.length;
  let mats = source.map((k, l) => (l < real ? cams[k] : reflect(cams[k], plane!)));

  // Quem cada foto enxerga: cosseno do ângulo de visão em cada vértice, 0 se escondido
  let cos = new Float32Array(nv * L), sample = new Uint8Array(nv * L * 3), edge = new Float32Array(nv * L); const low: Uint8ClampedArray[] = [], core: Int32Array[] = [];
  for (let k = 0; k < K; k++) {
    if (k % 2 === 0) await step(0.02 + (k / K) * 0.3);
    const v = views[k], rim = Math.max(1.2, Math.max(v.w, v.h) / 400), sd = border(v.mask, v.w, v.h); // a borda da foto mistura objeto e fundo
    const inside = nearest((i) => sd[i] > rim, v.w, v.h); core.push(inside);
    low.push(blurred(v, inside));
    const depth = depthMap(V, I, cams[k], diag);
    for (let l = 0; l < L; l++) if (source[l] === k) look(V, soft, mats[l], cams[k], l < real ? null : plane, depth, sd, v.w, v.h, diag, l, L, cos, edge);
  }
  await step(0.32, 'Casando o desenho das fotos');
  const { warps, matched } = register(V, cos, mats, low, views, L, K);
  for (let l = 0; l < L; l++) { const k = source[l], v = views[k], p = [0, 0]; for (let i = 0; i < nv; i++) if (cos[i * L + l] > 0) { const [x, y] = project(mats[l], V, i * 3); warp(warps[k], x, y, p); bilinear(low[k], v.w, v.h, p[0], p[1], sample, (i * L + l) * 3); } }
  await step(0.34);
  let gain = balance(cos, sample, nv, L, real, source);

  // Custo de cada foto em cada triângulo
  let odd = disagreement(cos, sample, gain, nv, L, real);
  const cost = () => {
    const D = new Float32Array(nt * (L + 1));
    for (let t = 0; t < nt; t++) {
      for (let l = 0; l < L; l++) {
        let c = 0, hid = 0, o = 0, e = 0;
        for (let j = 0; j < 3; j++) { const i = I[t * 3 + j] * L + l; c += cos[i]; o += odd[i]; e += edge[i]; if (!cos[i]) hid++; }
        D[t * (L + 1) + l] = hid === 3 ? HIDDEN : 1.35 * (1 - c / 3) ** 2 + hid * 0.4 + (o / 3) * 0.6 + (e / 3) * 0.25 + (l < real ? 0 : MIRROR);
      }
      D[t * (L + 1) + L] = FILL;
    }
    return D;
  };
  let D = cost(); const keep = enough(D, L, area, K <= 12 ? 0.0015 : 0.005); // com poucas fotos, quase todas fazem falta
  if (keep.length < L) { // só as fotos que fazem falta: menos emendas, e menos fotos grandes para abrir
    const n = keep.length, take = <A extends Float32Array | Uint8Array>(A: A, w: number) => { const out = new (A.constructor as any)(nv * n * w) as A; for (let i = 0; i < nv; i++) keep.forEach((l, j) => { for (let q = 0; q < w; q++) out[(i * n + j) * w + q] = A[(i * L + l) * w + q]; }); return out; };
    cos = take(cos, 1); edge = take(edge, 1); odd = take(odd, 1); sample = take(sample, 3); gain = keep.map((l) => gain[l]); mats = keep.map((l) => mats[l]); source = keep.map((l) => source[l]); real = keep.filter((l) => l < real).length; L = n; D = cost();
  }
  const F = L; // rótulo "cor dos vizinhos"
  const mean = Math.sqrt(area.reduce((a, b) => a + b, 0) / nt) * 1.5, label = await regions(D, L + 1, adj, V, I, mean, 0.012 * diag / mean, contrast(cos, sample, gain, nv, L, real), (f) => step(0.38 + f * 0.17));
  tidy(label, adj, 16, L + 1);

  // Pesos por vértice: cor geral (larga) e detalhe (estreito)
  await step(0.56, 'Misturando as emendas');
  const M = L + 1, narrow = new Float32Array(nv * M), cnt = new Float32Array(nv);
  for (let t = 0; t < nt; t++) for (let j = 0; j < 3; j++) { const i = I[t * 3 + j]; narrow[i * M + label[t]] += area[t]; cnt[i] += area[t]; }
  for (let i = 0; i < nv; i++) if (cnt[i]) for (let l = 0; l < M; l++) narrow[i * M + l] /= cnt[i];
  const wide = narrow.slice(), rounds = clamp(Math.round(((matched ? 0.022 : 0.009) * diag / mean) ** 2), 2, 30);
  for (let r = 0; r < rounds; r++) diffuse(wide, M, ring);
  for (let i = 0; i < nv; i++) {
    let sw = 0, sn = 0;
    for (let l = 0; l < L; l++) { const c = cos[i * L + l], g = ramp(c, 0, 0.12); wide[i * M + l] *= g; narrow[i * M + l] *= g; sw += wide[i * M + l]; sn += narrow[i * M + l]; }
    const f = wide[i * M + F] + (sw < 0.08 ? 1 : 0), w = 1 / (sw + f); // sem foto boa: só a cor dos vizinhos
    for (let l = 0; l < L; l++) { wide[i * M + l] *= w; narrow[i * M + l] *= sn + narrow[i * M + F] > 0.08 ? (1 / (sn + narrow[i * M + F])) * ramp(cos[i * L + l], 0.05, 0.22) : 0; }
    wide[i * M + F] = f * w;
  }
  const fill = fillColors(wide, cos, sample, gain, nv, L, M, ring);

  // Pedaços da textura
  await step(0.6, 'Arrumando a textura');
  const atlas = charts(V, I, soft, cos, label, L, mats, adj, size, diag);

  // Uma foto grande por vez. Soma em 1/16 de tom
  const acc = new Int16Array(size * size * 3), used = new Uint8Array(size * size), done = new Uint8Array(size * size), uv = atlas.uv; let turn = 1;
  scan(uv, I, null, size, done, turn, (o, a, b, c, wa, wb, wc) => { used[o] = 1; for (let q = 0; q < 3; q++) acc[o * 3 + q] = 16 * (fill[a * 3 + q] * wide[a * M + F] * wa + fill[b * 3 + q] * wide[b * M + F] * wb + fill[c * 3 + q] * wide[c * M + F] * wc); });
  const uses = source.map((_, l) => { for (let i = 0; i < nv; i++) if (wide[i * M + l] > 0.004 || narrow[i * M + l] > 0.004) return true; return false; });
  for (let k = 0; k < K; k++) {
    await step(0.66 + (k / K) * 0.3, 'Pintando com as fotos grandes');
    const mine = source.map((s, l) => (s === k && uses[l] ? l : -1)).filter((l) => l >= 0); if (!mine.length) continue;
    const v = views[k], big = shrinkTo(opt.photo ? await opt.photo(k) : v, v.w * atlas.scale * 1.5), fx = big.w / v.w, fy = big.h / v.h, S = low[k], src = big.rgba;
    const from = core[k], seen = (x: number, y: number) => { // pixel da foto grande; fora do objeto, o de dentro mais próximo
      const j = Math.min(v.h - 1, (y / fy) | 0) * v.w + Math.min(v.w - 1, (x / fx) | 0), n = from[j];
      if (n === j || n < 0) return (y * big.w + x) * 4;
      return (Math.min(big.h - 1, (((n / v.w) | 0) + 0.5) * fy | 0) * big.w + Math.min(big.w - 1, ((n % v.w) + 0.5) * fx | 0)) * 4;
    };
    for (const l of mine) {
      const pr = new Float32Array(nv * 2), m = mats[l], g = gain[l], q = [0, 0];
      for (let i = 0; i < nv; i++) { const w = m[8] * V[i * 3] + m[9] * V[i * 3 + 1] + m[10] * V[i * 3 + 2] + m[11]; pr[i * 2] = (m[0] * V[i * 3] + m[1] * V[i * 3 + 1] + m[2] * V[i * 3 + 2] + m[3]) / w; pr[i * 2 + 1] = (m[4] * V[i * 3] + m[5] * V[i * 3 + 1] + m[6] * V[i * 3 + 2] + m[7]) / w; warp(warps[k], pr[i * 2], pr[i * 2 + 1], q); pr[i * 2] = q[0]; pr[i * 2 + 1] = q[1]; }
      scan(uv, I, (a) => wide[a * M + l] > 0.004 || narrow[a * M + l] > 0.004, size, done, ++turn, (o, a, b, c, wa, wb, wc) => {
        const W = wide[a * M + l] * wa + wide[b * M + l] * wb + wide[c * M + l] * wc, H = narrow[a * M + l] * wa + narrow[b * M + l] * wb + narrow[c * M + l] * wc;
        const x = pr[a * 2] * wa + pr[b * 2] * wb + pr[c * 2] * wc, y = pr[a * 2 + 1] * wa + pr[b * 2 + 1] * wb + pr[c * 2 + 1] * wc;
        const X = clamp(x - 0.5, 0, v.w - 1.001), Y = clamp(y - 0.5, 0, v.h - 1.001), xi = X | 0, yi = Y | 0, tx = X - xi, ty = Y - yi, i = (yi * v.w + xi) * 3, dn = v.w * 3;
        const U = clamp(x * fx - 0.5, 0, big.w - 1.001), Q = clamp(y * fy - 0.5, 0, big.h - 1.001), ui = U | 0, qi = Q | 0, ux = U - ui, qy = Q - qi, p0 = seen(ui, qi), p1 = seen(ui + 1, qi), p2 = seen(ui, qi + 1), p3 = seen(ui + 1, qi + 1);
        for (let q = 0; q < 3; q++) {
          const lw = (S[i + q] * (1 - tx) + S[i + 3 + q] * tx) * (1 - ty) + (S[i + dn + q] * (1 - tx) + S[i + dn + 3 + q] * tx) * ty;
          const fl = (src[p0 + q] * (1 - ux) + src[p1 + q] * ux) * (1 - qy) + (src[p2 + q] * (1 - ux) + src[p3 + q] * ux) * qy;
          acc[o * 3 + q] += 16 * g[q] * (lw * W + (fl - lw) * H);
        }
      });
    }
  }
  await step(0.97, 'Terminando a textura');
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < used.length; i++) { rgba[i * 4 + 3] = 255; if (used[i]) for (let q = 0; q < 3; q++) rgba[i * 4 + q] = acc[i * 3 + q] / 16; }
  spread(rgba, used, size);

  // Malha final: um vértice por (vértice original, pedaço)
  const map = new Map<number, number>(), op: number[] = [], on: number[] = [], ou: number[] = [], out = new Uint32Array(T.length);
  for (let c = 0; c < T.length; c++) {
    const key = T[c] * atlas.count + atlas.chart[(c / 3) | 0]; let i = map.get(key);
    if (i === undefined) {
      map.set(key, (i = op.length / 3)); const v = T[c] * 3, n = givenNormals ?? normal, w = givenNormals ? v : I[c] * 3;
      op.push(P[v], P[v + 1], P[v + 2]); on.push(n[w], n[w + 1], n[w + 2]); ou.push(uv[c * 2] / size, uv[c * 2 + 1] / size);
    }
    out[c] = i;
  }
  const part = [0, 0, 0]; let all = 0;
  for (let t = 0; t < nt; t++) for (let j = 0; j < 3; j++) { const i = I[t * 3 + j] * M; all += area[t]; for (let l = 0; l < M; l++) part[l === F ? 2 : l < real ? 0 : 1] += wide[i + l] * area[t]; }
  return { positions: Float32Array.from(op), normals: Float32Array.from(on), uvs: Float32Array.from(ou), indices: out, image: { w: size, h: size, rgba }, stats: { photos: source.length, photo: part[0] / all, mirrored: part[1] / all, filled: part[2] / all, charts: atlas.count, scale: atlas.scale } };
}

function project(m: Float64Array, V: Float32Array, i: number): [number, number, number] {
  const x = V[i], y = V[i + 1], z = V[i + 2], w = m[8] * x + m[9] * y + m[10] * z + m[11];
  return [(m[0] * x + m[1] * y + m[2] * z + m[3]) / w, (m[4] * x + m[5] * y + m[6] * z + m[7]) / w, w];
}
/** Onde está a câmera: o ponto que a matriz leva a zero. */
function eye(m: Float64Array): [number, number, number] {
  const [a, b, c, d, e, f, g, h, i, j, k, l] = m, det = a * (f * k - g * j) - b * (e * k - g * i) + c * (e * j - f * i);
  const x = -d, y = -h, z = -l;
  return [(x * (f * k - g * j) - b * (y * k - g * z) + c * (y * j - f * z)) / det, (a * (y * k - g * z) - x * (e * k - g * i) + c * (e * z - y * i)) / det, (a * (f * z - y * j) - b * (e * z - y * i) + x * (e * j - f * i)) / det];
}

/** Triângulos grandes demais (malha de poucos polígonos) são divididos: os pesos das fotos moram nos vértices. */
function refine(P0: Float32Array, N0: Float32Array | undefined, T0: Uint32Array) {
  let T = T0, area = 0; if (T.length > 180000) return { P: P0, N: N0, T };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], P = Array.from(P0), N = N0 ? Array.from(N0) : null;
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  for (let t = 0; t < T.length; t += 3) { const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], u = [0, 1, 2].map((q) => P[b + q] - P[a + q]), v = [0, 1, 2].map((q) => P[c + q] - P[a + q]); area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; }
  const limit = Math.max(Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 100, Math.sqrt(area / 12000)) ** 2;
  for (let r = 0; r < 9 && T.length < 450000; r++) {
    const mid = new Map<number, number>(), out: number[] = [], n0 = P.length / 3;
    const cut = (a: number, b: number) => {
      const d = (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2; if (d <= limit) return -1;
      const key = Math.min(a, b) * n0 + Math.max(a, b); let m = mid.get(key);
      if (m === undefined) {
        mid.set(key, (m = P.length / 3)); for (let q = 0; q < 3; q++) P.push((P[a * 3 + q] + P[b * 3 + q]) / 2);
        if (N) { const n = [0, 1, 2].map((q) => N[a * 3 + q] + N[b * 3 + q]), l = Math.hypot(...n) || 1; N.push(n[0] / l, n[1] / l, n[2] / l); }
      }
      return m;
    };
    for (let t = 0; t < T.length; t += 3) {
      let a = T[t], b = T[t + 1], c = T[t + 2], x = cut(a, b), y = cut(b, c), z = cut(c, a); const s = (x >= 0 ? 1 : 0) + (y >= 0 ? 1 : 0) + (z >= 0 ? 1 : 0);
      if (!s) { out.push(a, b, c); continue; }
      if (s === 3) { out.push(a, x, z, x, b, y, z, y, c, x, y, z); continue; }
      while (x < 0 || (s === 2 && y < 0)) { [a, b, c] = [b, c, a]; [x, y, z] = [y, z, x]; }
      if (s === 1) out.push(a, x, c, x, b, c); else out.push(x, b, y, a, x, y, a, y, c);
    }
    if (!mid.size) break;
    T = Uint32Array.from(out);
  }
  return T === T0 ? { P: P0, N: N0, T } : { P: Float32Array.from(P), N: N ? Float32Array.from(N) : undefined, T };
}

/** Junta vértices no mesmo lugar: malhas prontas vêm partidas nas emendas da textura antiga. */
function weld(P: Float32Array) {
  const n = P.length / 3, size = 1 << Math.ceil(Math.log2(n * 2 + 2)), head = new Int32Array(size).fill(-1), id = new Uint32Array(n), out = new Float32Array(P.length), bits = new Int32Array(P.buffer.slice(P.byteOffset, P.byteOffset + P.byteLength)); let c = 0;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let h = (Math.imul(bits[i * 3], 73856093) ^ Math.imul(bits[i * 3 + 1], 19349663) ^ Math.imul(bits[i * 3 + 2], 83492791)); h = (h ^ (h >>> 15)) & (size - 1);
    for (; ; h = (h + 1) & (size - 1)) {
      const j = head[h];
      if (j < 0) { head[h] = c; out[c * 3] = x; out[c * 3 + 1] = y; out[c * 3 + 2] = z; id[i] = c++; break; }
      if (out[j * 3] === x && out[j * 3 + 1] === y && out[j * 3 + 2] === z) { id[i] = j; break; }
    }
  }
  return { V: out.slice(0, c * 3), id };
}
function unit(n: Float32Array) { for (let i = 0; i < n.length; i += 3) { const l = Math.sqrt(n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } }
function normals(V: Float32Array, I: Uint32Array) {
  const normal = new Float32Array(V.length), area = new Float32Array(I.length / 3);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; area[t / 3] = Math.sqrt(x * x + y * y + z * z) / 2;
    for (const p of [a, b, c]) { normal[p] += x; normal[p + 1] += y; normal[p + 2] += z; }
  }
  unit(normal); return { normal, area };
}
/** Vizinhos de cada vértice, em lista corrida. */
function rings(I: Uint32Array, nv: number) {
  const start = new Uint32Array(nv + 1); for (const i of I) start[i + 1] += 1;
  for (let i = 0; i < nv; i++) start[i + 1] += start[i];
  const at = start.slice(), to = new Uint32Array(I.length);
  for (let t = 0; t < I.length; t += 3) for (let j = 0; j < 3; j++) to[at[I[t + j]]++] = I[t + ((j + 1) % 3)]; // em malha fechada cada aresta aparece uma vez de cada lado
  return { start, to };
}
type Ring = ReturnType<typeof rings>;
function diffuse(X: Float32Array, n: number, { start, to }: Ring) {
  const src = X.slice(), s = new Float64Array(n);
  for (let i = 0; i < start.length - 1; i++) {
    const a = start[i], b = start[i + 1]; if (a === b) continue; s.fill(0);
    for (let e = a; e < b; e++) { const j = to[e] * n; for (let q = 0; q < n; q++) s[q] += src[j + q]; }
    const w = 0.7 / (b - a); for (let q = 0; q < n; q++) X[i * n + q] = src[i * n + q] * 0.3 + s[q] * w;
  }
}
/** Triângulo vizinho por aresta (-1: nenhum) e a aresta dele que olha de volta. */
function adjacency(I: Uint32Array) {
  const n = I.length, nb = new Int32Array(n).fill(-1), size = 1 << Math.ceil(Math.log2(n + 2)), head = new Int32Array(size).fill(-1), next = new Int32Array(n).fill(-1);
  for (let c = 0; c < n; c++) {
    const t = c - (c % 3), a = I[c], b = I[t + ((c + 1) % 3)], h = (Math.imul(Math.min(a, b), 73856093) ^ Math.imul(Math.max(a, b), 19349663)) & (size - 1);
    let e = head[h]; for (; e >= 0; e = next[e]) { const s = e - (e % 3), p = I[e], q = I[s + ((e + 1) % 3)]; if (nb[e] < 0 && ((p === b && q === a) || (p === a && q === b))) break; }
    if (e >= 0) { nb[e] = c; nb[c] = e; } else { next[c] = head[h]; head[h] = c; }
  }
  return nb; // guarda o canto (3 * triângulo + aresta) do vizinho
}

/** Índice do pixel aceito mais próximo (varredura de ida e volta; -1 se não há nenhum). */
function nearest(ok: (i: number) => boolean, w: number, h: number) {
  const src = new Int32Array(w * h); for (let i = 0; i < src.length; i++) src[i] = ok(i) ? i : -1;
  const row = (y: number, y0: number) => {
    const o = y * w, tries = (i: number, x: number, j: number) => { const s = src[j]; if (s < 0) return; const c = src[i]; if (c < 0) { src[i] = s; return; } const sx = s % w, sy = (s / w) | 0, cx = c % w, cy = (c / w) | 0; if ((sx - x) ** 2 + (sy - y) ** 2 < (cx - x) ** 2 + (cy - y) ** 2) src[i] = s; };
    if (y0 >= 0 && y0 < h) for (let x = 0, p = y0 * w; x < w; x++) { if (src[o + x] === o + x) continue; tries(o + x, x, p + x); if (x) tries(o + x, x, p + x - 1); if (x < w - 1) tries(o + x, x, p + x + 1); }
    for (let x = 1; x < w; x++) if (src[o + x] !== o + x) tries(o + x, x, o + x - 1);
    for (let x = w - 2; x >= 0; x--) if (src[o + x] !== o + x) tries(o + x, x, o + x + 1);
  };
  for (let y = 0; y < h; y++) row(y, y - 1);
  for (let y = h - 1; y >= 0; y--) row(y, y + 1);
  return src;
}
/** Distância até o contorno, em pixels: positiva dentro do objeto. */
function border(mask: Uint8Array, w: number, h: number) {
  const a = nearest((i) => !mask[i], w, h), b = nearest((i) => !!mask[i], w, h), out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) { const j = mask[i] ? a[i] : b[i], d = j < 0 ? 1e4 : Math.sqrt(((i % w) - (j % w)) ** 2 + (((i / w) | 0) - ((j / w) | 0)) ** 2) - 0.5; out[i] = mask[i] ? d : -d; }
  return out;
}

interface Depth { z: Float32Array; near: Float32Array; w: number; h: number; ox: number; oy: number; k: number }
/** Distância da câmera à superfície mais próxima, em cada pixel. `near`: a menor em volta, para a margem nas bordas. */
function depthMap(V: Float32Array, I: Uint32Array, m: Float64Array, diag: number): Depth {
  const n = V.length / 3, p = new Float32Array(n * 3); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const X = V[i * 3], Y = V[i * 3 + 1], W = V[i * 3 + 2], w = m[8] * X + m[9] * Y + m[10] * W + m[11], x = (m[0] * X + m[1] * Y + m[2] * W + m[3]) / w, y = (m[4] * X + m[5] * Y + m[6] * W + m[7]) / w; p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = w; if (w > diag * 0.02) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  const k = 1000 / Math.max(x1 - x0, y1 - y0, 1e-6), ox = x0 - 4 / k, oy = y0 - 4 / k, w = Math.ceil((x1 - x0) * k) + 9, h = Math.ceil((y1 - y0) * k) + 9, z = new Float32Array(w * h).fill(Infinity);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; if (p[a + 2] < diag * 0.02 || p[b + 2] < diag * 0.02 || p[c + 2] < diag * 0.02) continue;
    const ax = (p[a] - ox) * k, ay = (p[a + 1] - oy) * k, bx = (p[b] - ox) * k, by = (p[b + 1] - oy) * k, cx = (p[c] - ox) * k, cy = (p[c + 1] - oy) * k, det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(det) < 1e-9) continue;
    const l = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), r = Math.min(w - 1, Math.max(ax, bx, cx) | 0), u = Math.max(0, Math.ceil(Math.min(ay, by, cy))), d = Math.min(h - 1, Math.max(ay, by, cy) | 0);
    for (let y = u; y <= d; y++) for (let x = l; x <= r; x++) {
      const s = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det, q = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / det; if (s < -1e-5 || q < -1e-5 || s + q > 1.00001) continue;
      const v = p[a + 2] + (p[b + 2] - p[a + 2]) * s + (p[c + 2] - p[a + 2]) * q, o = y * w + x; if (v < z[o]) z[o] = v;
    }
  }
  const R = 4, tmp = new Float32Array(w * h), near = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = Infinity; for (let q = Math.max(0, x - R), e = Math.min(w - 1, x + R); q <= e; q++) { const g = z[y * w + q]; if (g < v) v = g; } tmp[y * w + x] = v; }
  near.fill(Infinity);
  for (let y = 0; y < h; y++) for (let q = Math.max(0, y - R), e = Math.min(h - 1, y + R); q <= e; q++) for (let x = 0, o = y * w, s = q * w; x < w; x++) if (tmp[s + x] < near[o + x]) near[o + x] = tmp[s + x];
  return { z, near, w, h, ox, oy, k };
}

/** Cosseno do ângulo de visão nos vértices que a foto vê. Num rótulo espelhado, o ponto refletido também tem de estar na superfície. */
function look(V: Float32Array, N: Float32Array, m: Float64Array, m0: Float64Array, mirrored: Plane | null, d: Depth, sd: Float32Array, w: number, h: number, diag: number, l: number, L: number, cos: Float32Array, edge: Float32Array) {
  const e = eye(m), focal = Math.hypot(m0[0], m0[1], m0[2]) > 0 ? Math.sqrt(Math.abs(m0[0] ** 2 + m0[1] ** 2 + m0[2] ** 2 - (m0[0] * m0[8] + m0[1] * m0[9] + m0[2] * m0[10]) ** 2)) || 1 : 1, slack = diag * (mirrored ? 0.02 : 0.005), wide = Math.max(w, h) / 200;
  for (let i = 0, v = 0; v < V.length; i++, v += 3) {
    const [x, y, z] = project(m, V, v); if (!(z > diag * 0.02) || x < 0 || y < 0 || x >= w || y >= h) continue;
    const dx = e[0] - V[v], dy = e[1] - V[v + 1], dz = e[2] - V[v + 2], c = (N[v] * dx + N[v + 1] * dy + N[v + 2] * dz) / Math.sqrt(dx * dx + dy * dy + dz * dz); if (c < 0.03) continue;
    const s = sd[(y | 0) * w + (x | 0)]; if (s < -2.5) continue; // aqui a foto mostra o fundo: a malha sobra
    const a = Math.round((x - d.ox) * d.k), b = Math.round((y - d.oy) * d.k); if (a < 0 || b < 0 || a >= d.w || b >= d.h) continue;
    const o = b * d.w + a, tilt = Math.min(6, Math.sqrt(1 - c * c) / c), px = z / (focal * d.k); // superfície inclinada muda de distância de um pixel para o outro
    if (z > d.z[o] + slack + 1.5 * px * tilt || (mirrored && z < d.z[o] - slack - px * tilt)) continue;
    const beside = z > d.near[o] + slack + 5 * px * tilt; // colado na borda de algo que está na frente: só se não houver foto melhor
    if (beside && mirrored) continue;
    cos[i * L + l] = Math.min(1, c); edge[i * L + l] = beside ? 3 : clamp(1 - s / wide, 0, 1);
  }
}

/** A foto sem o fundo e sem o detalhe miúdo: é a cor geral, e o que sobra dela é o detalhe. */
function blurred({ w, h, rgba }: Photo, inside: Int32Array) {
  let a = new Uint8ClampedArray(w * h * 3), b = new Uint8ClampedArray(w * h * 3); const R = Math.max(2, Math.round(Math.max(w, h) / 130));
  for (let i = 0; i < w * h; i++) { const j = (inside[i] < 0 ? i : inside[i]) * 4; a[i * 3] = rgba[j]; a[i * 3 + 1] = rgba[j + 1]; a[i * 3 + 2] = rgba[j + 2]; }
  const line = (src: Uint8ClampedArray, dst: Uint8ClampedArray, n: number, lines: number, st: number, jump: number) => {
    for (let y = 0; y < lines; y++) for (let q = 0; q < 3; q++) {
      const o = y * jump + q; let s = src[o] * (R + 1); for (let x = 0; x < R; x++) s += src[o + Math.min(n - 1, x) * st];
      for (let x = 0; x < n; x++) { s += src[o + Math.min(n - 1, x + R) * st]; if (x) s -= src[o + Math.max(0, x - R - 1) * st]; else s -= src[o]; dst[o + x * st] = s / (2 * R + 1); }
    }
  };
  for (let r = 0; r < 2; r++) { line(a, b, w, h, 3, w * 3); line(b, a, h, w, w * 3, 3); }
  return a;
}
function bilinear(S: Uint8ClampedArray, w: number, h: number, x: number, y: number, out: Uint8Array, o: number) {
  const X = clamp(x - 0.5, 0, w - 1.001), Y = clamp(y - 0.5, 0, h - 1.001), xi = X | 0, yi = Y | 0, tx = X - xi, ty = Y - yi, i = (yi * w + xi) * 3, d = w * 3;
  for (let q = 0; q < 3; q++) out[o + q] = (S[i + q] * (1 - tx) + S[i + 3 + q] * tx) * (1 - ty) + (S[i + d + q] * (1 - tx) + S[i + d + 3 + q] * tx) * ty + 0.5;
}

interface Warp { d: Float32Array; gx: number; gy: number; cell: number }
function warp({ d, gx, gy, cell }: Warp, x: number, y: number, out: number[]) {
  const X = clamp(x / cell, 0, gx - 1.001), Y = clamp(y / cell, 0, gy - 1.001), i = X | 0, j = Y | 0, a = X - i, b = Y - j, n = (j * gx + i) * 2, m = n + gx * 2;
  out[0] = x + (d[n] * (1 - a) + d[n + 2] * a) * (1 - b) + (d[m] * (1 - a) + d[m + 2] * a) * b;
  out[1] = y + (d[n + 1] * (1 - a) + d[n + 3] * a) * (1 - b) + (d[m + 1] * (1 - a) + d[m + 3] * a) * b;
}
/**
 * A malha nunca é exata, e o mesmo desenho cai em lugares um pouco diferentes em cada foto (coração em dobro na emenda).
 * Cada foto ganha uma deformação suave, de poucos pixels, que a aproxima da média das outras; repete do borrado para o nítido.
 */
function register(V: Float32Array, cos: Float32Array, mats: Float64Array[], low: Uint8ClampedArray[], views: Photo[], L: number, K: number) {
  const nv = V.length / 3, out: Warp[] = views.map((v) => { const cell = Math.max(v.w, v.h) / 14, gx = Math.ceil(v.w / cell) + 1, gy = Math.ceil(v.h / cell) + 1; return { d: new Float32Array(gx * gy * 2), gx, gy, cell }; });
  const jump = Math.max(1, Math.floor(nv / 14000)), at: number[] = [], who: number[] = [], ux: number[] = [], wt: number[] = []; let n = 0;
  for (let i = 0; i < nv; i += jump) { let c = 0; for (let k = 0; k < K; k++) if (cos[i * L + k] > 0.2) c++; if (c < 2) continue; for (let k = 0; k < K; k++) if (cos[i * L + k] > 0.2) { const p = project(mats[k], V, i * 3); at.push(n); who.push(k); ux.push(p[0], p[1]); wt.push(cos[i * L + k] ** 2); } n++; }
  if (!n) return { warps: out, matched: false };
  const A = Int32Array.from(at), W = Uint8Array.from(who), U = Float32Array.from(ux), Q = Float32Array.from(wt), val = new Float32Array(A.length), gX = new Float32Array(A.length), gY = new Float32Array(A.length), sum = new Float32Array(n), den = new Float32Array(n), p = [0, 0];
  let first = 0, last = 0; const total = 15;
  for (let r = 0; r <= total; r++) {
      const st = r < 10 ? 6 : 3;
      sum.fill(0); den.fill(0);
      for (let e = 0; e < A.length; e++) {
        const k = W[e], { w, h } = views[k], S = low[k], s = (st * Math.max(w, h)) / 800; warp(out[k], U[e * 2], U[e * 2 + 1], p);
        const x0 = clamp(p[0], s, w - 1 - s), y0 = clamp(p[1], s, h - 1 - s), i0 = (y0 | 0) * w, ia = (i0 + ((x0 - s) | 0)) * 3, ib = (i0 + ((x0 + s) | 0)) * 3, ic = (((y0 - s) | 0) * w + (x0 | 0)) * 3, id = (((y0 + s) | 0) * w + (x0 | 0)) * 3;
        const a = S[ia] + S[ia + 1] + S[ia + 2], b = S[ib] + S[ib + 1] + S[ib + 2], c = S[ic] + S[ic + 1] + S[ic + 2], d = S[id] + S[id + 1] + S[id + 2];
        gX[e] = (b - a) / (2 * s); gY[e] = (d - c) / (2 * s); val[e] = (a + b + c + d) / 4; sum[A[e]] += val[e] * Q[e]; den[A[e]] += Q[e];
      }
      if (r === 0 || r === 10 || r === total) { let t = 0; for (let e = 0; e < A.length; e++) t += Math.abs(sum[A[e]] / den[A[e]] - val[e]); if (r) last = r === total ? Math.min(last, t) : t; else first = t; if (r === total) break; }
      const acc = out.map((o) => new Float64Array((o.d.length / 2) * 6));
      for (let e = 0; e < A.length; e++) {
        const o = out[W[e]], res = sum[A[e]] / den[A[e]] - val[e], q = Q[e] / (1 + (res / 90) ** 2), X = clamp(U[e * 2] / o.cell, 0, o.gx - 1.001), Y = clamp(U[e * 2 + 1] / o.cell, 0, o.gy - 1.001), i = X | 0, j = Y | 0, fx = X - i, fy = Y - j, T = acc[W[e]];
        for (let c = 0; c < 4; c++) { const f = (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * q, m = ((j + (c >> 1)) * o.gx + i + (c & 1)) * 6; T[m] += f * gX[e] * gX[e]; T[m + 1] += f * gX[e] * gY[e]; T[m + 2] += f * gY[e] * gY[e]; T[m + 3] += f * gX[e] * res; T[m + 4] += f * gY[e] * res; T[m + 5] += f; }
      }
      out.forEach((o, k) => {
        const T = acc[k], lim = o.cell * 0.45, was = o.d.slice();
        for (let j = 0; j < o.gy; j++) for (let i = 0; i < o.gx; i++) {
          const g = j * o.gx + i, m = g * 6; let nx = 0, ny = 0, c = 0; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (i + a >= 0 && j + b >= 0 && i + a < o.gx && j + b < o.gy) { const z = (g + b * o.gx + a) * 2; nx += was[z]; ny += was[z + 1]; c++; }
          // puxa para a média dos vizinhos (suave) e um pouco para zero
          const reg = T[m + 5] * 25 + 5, a = T[m] + reg, b = T[m + 1], d = T[m + 2] + reg, x = T[m + 3] + reg * (0.97 * nx / c - was[g * 2]), y = T[m + 4] + reg * (0.97 * ny / c - was[g * 2 + 1]), det = a * d - b * b;
          o.d[g * 2] = clamp(was[g * 2] + (d * x - b * y) / det, -lim, lim); o.d[g * 2 + 1] = clamp(was[g * 2 + 1] + (a * y - b * x) / det, -lim, lim);
        }
      });
  }
  // Se nem deformando elas casam, o erro é da forma, não da posição: melhor deixar as fotos como são
  const fine = first < A.length * 12, matched = fine || last < first * 0.8; // já casadas de saída: não mexe
  if (fine || !matched) for (const o of out) o.d.fill(0);
  return { warps: out, matched };
}

/** Exposição de cada foto: o ganho por canal que faz os mesmos pontos terem a mesma cor em fotos diferentes. */
function balance(cos: Float32Array, sample: Uint8Array, nv: number, L: number, real: number, source: number[]): Float32Array[] {
  const B = 81, pair: { a: number; b: number; d: number[]; w: number }[] = [], jump = Math.max(1, Math.floor(nv / 20000));
  for (let a = 0; a < real; a++) for (let b = a + 1; b < real; b++) {
    const hist = [0, 1, 2].map(() => new Uint32Array(B)); let n = 0;
    for (let i = 0; i < nv; i += jump) if (cos[i * L + a] > 0.35 && cos[i * L + b] > 0.35) { n++; for (let q = 0; q < 3; q++) hist[q][clamp(Math.round(Math.log((sample[(i * L + a) * 3 + q] + 12) / (sample[(i * L + b) * 3 + q] + 12)) * 40 + 40), 0, B - 1)]++; }
    if (n > 60) pair.push({ a, b, w: Math.min(n, 1500), d: hist.map((h) => { let s = 0, i = 0; while ((s += h[i]) < n / 2) i++; return (i - 40) / 40; }) });
  }
  const g = Array.from({ length: real }, () => new Float32Array(3)), num = new Float32Array(real * 3), den = new Float32Array(real);
  for (let r = 0; r < 60; r++) { // cada foto vai para a média do que as outras pedem, com um pé no original
    num.fill(0); den.fill(400);
    for (const p of pair) { den[p.a] += p.w; den[p.b] += p.w; for (let q = 0; q < 3; q++) { num[p.a * 3 + q] += p.w * (g[p.b][q] - p.d[q]); num[p.b * 3 + q] += p.w * (g[p.a][q] + p.d[q]); } }
    for (let k = 0; k < real; k++) for (let q = 0; q < 3; q++) g[k][q] = 0.5 * g[k][q] + (0.5 * num[k * 3 + q]) / den[k];
  }
  // Só claro e escuro, quase nada de cor: um farol ou um reflexo não pode amarelar a foto inteira
  const out = g.map((x) => { const y = (x[0] + x[1] + x[2]) / 3; return x.map((v) => Math.exp(clamp(y, -0.25, 0.25) + clamp((v - y) / 2, -0.02, 0.02))); });
  return source.map((k) => out[k]);
}
/** Quanto cada foto destoa das outras que veem o mesmo ponto: algo na frente que a malha não tem (um espelho, a mão). 0 a 1. */
function disagreement(cos: Float32Array, sample: Uint8Array, gain: Float32Array[], nv: number, L: number, real: number) {
  const out = new Float32Array(nv * L), v: number[] = [];
  for (let i = 0; i < nv; i++) {
    let n = 0; for (let l = 0; l < real; l++) if (cos[i * L + l] > 0.15) n++;
    if (n < 3) continue;
    for (let q = 0; q < 3; q++) {
      v.length = 0; for (let l = 0; l < real; l++) if (cos[i * L + l] > 0.15) v.push(sample[(i * L + l) * 3 + q] * gain[l][q]);
      v.sort((a, b) => a - b); const m = (v[(n - 1) >> 1] + v[n >> 1]) / 2;
      for (let l = 0; l < real; l++) if (cos[i * L + l]) out[i * L + l] += Math.abs(sample[(i * L + l) * 3 + q] * gain[l][q] - m);
    }
    const sure = Math.min(1, (n - 2) / 4); // com três fotos a maioria pode ser justamente a que erra
    for (let l = 0; l < real; l++) out[i * L + l] = sure * ramp(out[i * L + l], 40, 200);
  }
  return out;
}

/** Escolhe as fotos uma a uma, sempre a que mais melhora o conjunto, até a próxima quase não ajudar. */
function enough(D: Float32Array, L: number, area: Float32Array, least: number) {
  const n = area.length, cur = new Float32Array(n).fill(FILL), out: number[] = []; let all = 0; for (const a of area) all += a;
  while (out.length < L) {
    const gain = new Float64Array(L); let b = -1;
    for (let t = 0; t < n; t++) { const c = cur[t], a = area[t], o = t * (L + 1); for (let l = 0; l < L; l++) if (D[o + l] < c) gain[l] += (c - D[o + l]) * a; }
    for (let l = 0; l < L; l++) if (!out.includes(l) && (b < 0 || gain[l] > gain[b])) b = l;
    if (gain[b] < all * least && out.length) break;
    out.push(b); for (let t = 0; t < n; t++) cur[t] = Math.min(cur[t], D[t * (L + 1) + b]);
  }
  return out.sort((a, b) => a - b);
}
/** Quanto custa uma emenda em cada vértice: barata onde as duas melhores fotos mostram a mesma cor, cara onde o desenho não casa. */
function contrast(cos: Float32Array, sample: Uint8Array, gain: Float32Array[], nv: number, L: number, real: number) {
  const out = new Float32Array(nv).fill(0.5);
  for (let i = 0; i < nv; i++) {
    let a = -1, b = -1; for (let l = 0; l < real; l++) { const c = cos[i * L + l]; if (c > 0.1) { if (a < 0 || c > cos[i * L + a]) { b = a; a = l; } else if (b < 0 || c > cos[i * L + b]) b = l; } }
    if (b < 0) continue; let d = 0; for (let q = 0; q < 3; q++) d += Math.abs(sample[(i * L + a) * 3 + q] * gain[a][q] - sample[(i * L + b) * 3 + q] * gain[b][q]);
    out[i] = 0.6 + Math.min(1.6, d / 90);
  }
  return out;
}

/** Uma foto por região: mínimo de custo + emendas, por mensagens entre triângulos vizinhos (TRW-S, emendas iguais entre si). */
async function regions(D: Float32Array, M: number, nb: Int32Array, V: Float32Array, I: Uint32Array, mean: number, lambda: number, tear: Float32Array, tick: (f: number) => Promise<void>) {
  const n = I.length / 3, msg = new Float32Array(n * 3 * M), len = new Float32Array(n * 3), B = new Float64Array(M), label = new Uint8Array(n), rounds = 8;
  for (let c = 0; c < n * 3; c++) { const a = I[c] * 3, b = I[c - (c % 3) + ((c + 1) % 3)] * 3; len[c] = lambda * Math.min(2, Math.hypot(V[a] - V[b], V[a + 1] - V[b + 1], V[a + 2] - V[b + 2]) / mean) * (tear[a / 3] + tear[b / 3]) / 2; }
  for (let r = 0; r < rounds * 2; r++) {
    if (r % 4 === 0) await tick(r / rounds / 2);
    const back = r % 2 === 1;
    for (let s = 0; s < n; s++) {
      const t = back ? n - 1 - s : s, o = t * M; let f = 0, b = 0;
      for (let l = 0; l < M; l++) B[l] = D[o + l];
      for (let e = 0; e < 3; e++) { const c = nb[t * 3 + e]; if (c < 0) continue; if (((c / 3) | 0) > t) f++; else b++; const q = (t * 3 + e) * M; for (let l = 0; l < M; l++) B[l] += msg[q + l]; }
      const g = 1 / Math.max(f, b, 1);
      for (let e = 0; e < 3; e++) {
        const c = nb[t * 3 + e]; if (c < 0 || ((c / 3) | 0) > t === back) continue;
        const q = (t * 3 + e) * M, z = c * M, w = len[t * 3 + e]; let m = Infinity;
        for (let l = 0; l < M; l++) { const v = B[l] * g - msg[q + l]; msg[z + l] = v; if (v < m) m = v; }
        for (let l = 0; l < M; l++) { const v = msg[z + l] - m; msg[z + l] = v < w ? v : w; }
      }
    }
  }
  for (let r = 0; r < 4; r++) for (let t = 0; t < n; t++) { // decide em ordem; depois confere com a decisão dos vizinhos
    for (let l = 0; l < M; l++) B[l] = D[t * M + l];
    for (let e = 0; e < 3; e++) { const c = nb[t * 3 + e]; if (c < 0) continue; const u = (c / 3) | 0; if (r || u < t) { const w = len[t * 3 + e], x = label[u]; for (let l = 0; l < M; l++) if (l !== x) B[l] += w; } else { const q = (t * 3 + e) * M; for (let l = 0; l < M; l++) B[l] += msg[q + l]; } }
    let b = 0; for (let l = 1; l < M; l++) if (B[l] < B[b]) b = l; label[t] = b;
  }
  return label;
}
/** Junta cada triângulo aos vizinhos do mesmo grupo. Devolve o grupo de cada um e o tamanho dos grupos. */
function connect(n: number, nb: Int32Array, same: (a: number, b: number) => boolean) {
  const comp = new Int32Array(n).fill(-1), sizes: number[] = [], st: number[] = [];
  for (let i = 0; i < n; i++) if (comp[i] < 0) { let c = 0; comp[i] = sizes.length; st.push(i); while (st.length) { const t = st.pop()!; c++; for (let e = 0; e < 3; e++) { const u = nb[t * 3 + e] < 0 ? -1 : (nb[t * 3 + e] / 3) | 0; if (u >= 0 && comp[u] < 0 && same(t, u)) { comp[u] = sizes.length; st.push(u); } } } sizes.push(c); }
  return { comp, sizes };
}
/** Ilhas minúsculas passam para a foto que mais as cerca. */
function tidy(label: Uint8Array, nb: Int32Array, least: number, M: number) {
  const n = label.length, { comp, sizes } = connect(n, nb, (a, b) => label[a] === label[b]), votes = new Map<number, Uint32Array>();
  for (let t = 0; t < n; t++) if (sizes[comp[t]] < least) for (let e = 0; e < 3; e++) { const c = nb[t * 3 + e]; if (c < 0) continue; const u = (c / 3) | 0; if (comp[u] !== comp[t]) { let v = votes.get(comp[t]); if (!v) votes.set(comp[t], (v = new Uint32Array(M))); v[label[u]]++; } }
  const to = new Map([...votes].map(([c, v]) => [c, v.indexOf(Math.max(...v))]));
  for (let t = 0; t < n; t++) { const l = to.get(comp[t]); if (l !== undefined) label[t] = l; }
}

/** Cor suave para o que nenhuma foto vê: parte da borda do que foi visto e se espalha pela superfície. */
function fillColors(wide: Float32Array, cos: Float32Array, sample: Uint8Array, gain: Float32Array[], nv: number, L: number, M: number, ring: Ring) {
  const col = new Float32Array(nv * 3), known = new Uint8Array(nv), { start, to } = ring; let front: number[] = []; const mean = [0, 0, 0, 0];
  for (let i = 0; i < nv; i++) {
    let s = 0; for (let l = 0; l < L; l++) if (cos[i * L + l] > 0.12) { const w = wide[i * M + l]; s += w; for (let q = 0; q < 3; q++) col[i * 3 + q] += w * gain[l][q] * sample[(i * L + l) * 3 + q]; }
    if (s > 0.4) { known[i] = 1; front.push(i); for (let q = 0; q < 3; q++) mean[q] += col[i * 3 + q] /= s; mean[3]++; } else col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
  }
  const holes: number[] = [];
  while (front.length) {
    const next: number[] = [];
    for (const i of front) for (let e = start[i]; e < start[i + 1]; e++) if (!known[to[e]]) { known[to[e]] = 2; next.push(to[e]); }
    for (const i of next) { let n = 0; const s = [0, 0, 0]; for (let e = start[i]; e < start[i + 1]; e++) { const j = to[e]; if (known[j] === 1 || known[j] === 3) { n++; for (let q = 0; q < 3; q++) s[q] += col[j * 3 + q]; } } for (let q = 0; q < 3; q++) col[i * 3 + q] = n ? s[q] / n : mean[q] / (mean[3] || 1); }
    for (const i of next) { known[i] = 3; holes.push(i); } front = next;
  }
  for (let i = 0; i < nv; i++) if (!known[i]) for (let q = 0; q < 3; q++) col[i * 3 + q] = mean[q] / (mean[3] || 1);
  for (let r = 0; r < 60; r++) for (const i of r % 2 ? holes : holes.slice().reverse()) { const n = start[i + 1] - start[i]; if (!n) continue; for (let q = 0; q < 3; q++) { let s = 0; for (let e = start[i]; e < start[i + 1]; e++) s += col[to[e] * 3 + q]; col[i * 3 + q] = s / n; } }
  return col;
}

interface Plane { n: [number, number, number]; o: number }
function reflect(m: Float64Array, { n, o }: Plane) {
  const out = m.slice(); // M · (p - 2 n (n·p - o))
  for (let r = 0; r < 12; r += 4) { const d = m[r] * n[0] + m[r + 1] * n[1] + m[r + 2] * n[2]; for (let a = 0; a < 3; a++) out[r + a] -= 2 * d * n[a]; out[r + 3] += 2 * d * o; }
  return out;
}
/** Plano vertical que divide o objeto em duas metades iguais, se houver. */
function symmetry(V: Float32Array, area: Float32Array, I: Uint32Array, diag: number): Plane | null {
  const cell = diag / 90, key = (x: number, y: number, z: number) => (Math.floor(x / cell) + 512) * 1048576 + (Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512, grid = new Map<number, number>(), n = V.length / 3;
  const c = [0, 0, 0]; let sum = 0;
  for (let t = 0; t < area.length; t++) { sum += area[t]; for (let a = 0; a < 3; a++) c[a] += (area[t] * (V[I[t * 3] * 3 + a] + V[I[t * 3 + 1] * 3 + a] + V[I[t * 3 + 2] * 3 + a])) / 3; }
  for (let a = 0; a < 3; a++) c[a] /= sum || 1;
  for (let i = 0; i < n; i++) grid.set(key(V[i * 3] - c[0], V[i * 3 + 1] - c[1], V[i * 3 + 2] - c[2]), i);
  const jump = Math.max(1, Math.floor(n / 1500));
  const error = (angle: number, o: number) => {
    const nx = Math.cos(angle), nz = Math.sin(angle); let e = 0, m = 0;
    for (let i = 0; i < n; i += jump) {
      const x = V[i * 3] - c[0], y = V[i * 3 + 1] - c[1], z = V[i * 3 + 2] - c[2], d = 2 * (nx * x + nz * z - o), X = x - d * nx, Z = z - d * nz; let b = 4 * cell * cell; m++;
      for (let a = -1; a <= 1; a++) for (let g = -1; g <= 1; g++) for (let f = -1; f <= 1; f++) { const j = grid.get(key(X + a * cell, y + g * cell, Z + f * cell)); if (j !== undefined) b = Math.min(b, (V[j * 3] - c[0] - X) ** 2 + (V[j * 3 + 1] - c[1] - y) ** 2 + (V[j * 3 + 2] - c[2] - Z) ** 2); }
      e += Math.sqrt(b);
    }
    return e / m / cell;
  };
  let best = { a: 0, o: 0, e: Infinity };
  const attempt = (a: number, o: number) => { const e = error(a, o); if (e < best.e) best = { a, o, e }; };
  for (let i = 0; i < 36; i++) attempt((i * Math.PI) / 36, 0);
  for (const s of [1, 0.5, 0.25]) for (let r = 0; r < 3; r++) { const { a, o } = best; for (const d of [-1, 1]) { attempt(a + d * s * 0.05, o); attempt(a, o + d * s * 2 * cell); } }
  if (best.e > 0.85) return null;
  const nx = Math.cos(best.a), nz = Math.sin(best.a); return { n: [nx, 0, nz], o: best.o + nx * c[0] + nz * c[2] };
}

/** Recorta a malha em pedaços planos e os arruma na textura. Pedaço visto por uma foto: o próprio desenho dela, sem esticar. */
function charts(V: Float32Array, I: Uint32Array, N: Float32Array, cos: Float32Array, label: Uint8Array, L: number, mats: Float64Array[], nb: Int32Array, size: number, diag: number) {
  const nt = label.length, kind = new Uint8Array(nt), xy = new Float32Array(nt * 6), AX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], fn = (t: number, a: number) => N[I[t * 3] * 3 + a] + N[I[t * 3 + 1] * 3 + a] + N[I[t * 3 + 2] * 3 + a];
  const dens: number[] = []; for (const m of mats) { const c = project(m, V, 0)[2], f = Math.sqrt(Math.abs(m[0] ** 2 + m[1] ** 2 + m[2] ** 2 - (m[0] * m[8] + m[1] * m[9] + m[2] * m[10]) ** 2)); if (c > 0) dens.push(f / c); }
  dens.sort((a, b) => a - b); const D = dens[dens.length >> 1] || 800 / diag;
  for (let t = 0; t < nt; t++) {
    const l = label[t]; let ok = l < L; if (ok) { let c = 0; for (let j = 0; j < 3; j++) { const g = cos[I[t * 3 + j] * L + l]; if (!g) ok = false; c += g; } if (c < 0.6) ok = false; }
    if (ok) { kind[t] = l; continue; }
    const n = [fn(t, 0), fn(t, 1), fn(t, 2)]; let b = 0, v = -9; AX.forEach((a, i) => { const d = a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; if (d > v) { v = d; b = i; } }); kind[t] = L + b;
  }
  for (let r = 0; r < 4; r++) for (let t = 0; t < nt; t++) if (kind[t] >= L) { // bordas menos picotadas entre os pedaços sem foto
    const u = [0, 1, 2].map((e) => (nb[t * 3 + e] < 0 ? 255 : kind[(nb[t * 3 + e] / 3) | 0])); for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) if (u[a] === u[b] && u[a] !== kind[t] && u[a] >= L && u[a] < 255) { const x = AX[u[a] - L]; if (x[0] * fn(t, 0) + x[1] * fn(t, 1) + x[2] * fn(t, 2) > 0.9) kind[t] = u[a]; break; }
  }
  for (let t = 0; t < nt; t++) for (let j = 0; j < 3; j++) {
    const v = I[t * 3 + j] * 3, o = t * 6 + j * 2, k = kind[t];
    if (k < L) { const p = project(mats[k], V, v); xy[o] = p[0]; xy[o + 1] = p[1]; } else { const a = (k - L) >> 1; xy[o] = V[v + (a === 0 ? 2 : 0)] * D * 0.8; xy[o + 1] = -V[v + (a === 1 ? 2 : 1)] * D * 0.8; }
  }
  // Dobras: dois triângulos no mesmo lugar do pedaço. O segundo vai para um pedaço novo
  const layer = new Uint8Array(nt); let { comp, sizes } = connect(nt, nb, (a, b) => kind[a] === kind[b]);
  const box = () => { const b = new Float32Array(sizes.length * 4); for (let i = 0; i < sizes.length; i++) { b[i * 4] = b[i * 4 + 1] = Infinity; b[i * 4 + 2] = b[i * 4 + 3] = -Infinity; } for (let c = 0; c < nt * 3; c++) { const i = comp[(c / 3) | 0] * 4, x = xy[c * 2], y = xy[c * 2 + 1]; if (x < b[i]) b[i] = x; if (y < b[i + 1]) b[i + 1] = y; if (x > b[i + 2]) b[i + 2] = x; if (y > b[i + 3]) b[i + 3] = y; } return b; };
  for (let r = 1; r < 5; r++) {
    const b = box(), order = byGroup(comp, sizes), own = new Int32Array(4096 * 64); let bad = 0, big = own;
    for (const list of order) {
      const c = comp[list[0]] * 4, w = Math.ceil(b[c + 2] - b[c]) + 2, h = Math.ceil(b[c + 3] - b[c + 1]) + 2; if (list.length < 3) continue;
      if (big.length < w * h) big = new Int32Array(w * h); else big.fill(0, 0, w * h);
      for (const t of list) {
        const o = t * 6; let hit = false;
        each(xy[o] - b[c], xy[o + 1] - b[c + 1], xy[o + 2] - b[c], xy[o + 3] - b[c + 1], xy[o + 4] - b[c], xy[o + 5] - b[c + 1], w, h, 0, (p) => { if (big[p]) hit = true; });
        if (hit) { layer[t] = r; bad++; } else each(xy[o] - b[c], xy[o + 1] - b[c + 1], xy[o + 2] - b[c], xy[o + 3] - b[c + 1], xy[o + 4] - b[c], xy[o + 5] - b[c + 1], w, h, 0, (p) => { big[p] = 1; });
      }
    }
    if (!bad) break;
    ({ comp, sizes } = connect(nt, nb, (p, q) => kind[p] === kind[q] && layer[p] === layer[q]));
  }
  const b = box(), n = sizes.length, order = Array.from({ length: n }, (_, i) => i).sort((p, q) => b[q * 4 + 3] - b[q * 4 + 1] - b[p * 4 + 3] + b[p * 4 + 1]), PAD = 2;
  const pack = (s: number) => { // linha do horizonte: cada retângulo no lugar mais baixo onde cabe
    const sky: [number, number, number][] = [[0, 0, size]], at = new Float32Array(n * 2);
    for (const i of order) {
      const w = Math.ceil((b[i * 4 + 2] - b[i * 4]) * s) + PAD * 2 + 1, h = Math.ceil((b[i * 4 + 3] - b[i * 4 + 1]) * s) + PAD * 2 + 1; let by = Infinity, bi = -1;
      for (let j = 0; j < sky.length && sky[j][0] + w <= size; j++) { let y = 0; for (let q = j; q < sky.length && sky[q][0] < sky[j][0] + w; q++) if (sky[q][1] > y) { y = sky[q][1]; if (y >= by) break; } if (y < by) { by = y; bi = j; } }
      if (bi < 0 || by + h > size) return null;
      const x = sky[bi][0], end = x + w; at[i * 2] = x + PAD; at[i * 2 + 1] = by + PAD; let q = bi; while (q < sky.length && sky[q][0] + sky[q][2] <= end) q++;
      const rest: [number, number, number][] = q < sky.length && sky[q][0] < end ? [[end, sky[q][1], sky[q][0] + sky[q][2] - end]] : []; sky.splice(bi, q - bi + (rest.length ? 1 : 0), [x, by + h, w], ...rest);
    }
    return at;
  };
  let good = 0, at: Float32Array | null = null, top = 2.5, low = 0;
  for (let r = 0; r < 9; r++) { const s = r ? (low + top) / 2 : top, p = pack(s); if (p) { good = low = s; at = p; if (!r) break; } else top = s; }
  if (!at) throw new Error('A malha tem pedaços soltos demais para uma textura só.');
  const uv = new Float32Array(nt * 6);
  for (let c = 0; c < nt * 3; c++) { const i = comp[(c / 3) | 0]; uv[c * 2] = at[i * 2] + 0.5 + (xy[c * 2] - b[i * 4]) * good; uv[c * 2 + 1] = at[i * 2 + 1] + 0.5 + (xy[c * 2 + 1] - b[i * 4 + 1]) * good; }
  return { uv, chart: comp, count: n, scale: good };
}
function byGroup(comp: Int32Array, sizes: number[]) { const s = new Uint32Array(sizes.length + 1); sizes.forEach((v, i) => { s[i + 1] = s[i] + v; }); const at = s.slice(), all = new Uint32Array(comp.length); for (let t = 0; t < comp.length; t++) all[at[comp[t]]++] = t; return sizes.map((_, i) => all.subarray(s[i], s[i + 1])); }

/** Pixels com o centro dentro do triângulo (ou a até `slack` da borda, em frações do triângulo). */
function each(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, w: number, h: number, slack: number, f: (p: number, wb: number, wc: number) => void) {
  const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(det) < 1e-9) return;
  const l = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), r = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), u = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), d = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
  for (let y = u; y <= d; y++) for (let x = l; x <= r; x++) { const X = x + 0.5 - ax, Y = y + 0.5 - ay, s = (X * (cy - ay) - Y * (cx - ax)) / det, q = ((bx - ax) * Y - (by - ay) * X) / det; if (s > -slack && q > -slack && s + q < 1 + slack) f(y * w + x, s, q); }
}
/** Percorre os pixels da textura. Um pixel na divisa de dois triângulos conta uma vez por volta (`turn`). */
function scan(uv: Float32Array, I: Uint32Array, use: ((v: number) => boolean) | null, size: number, done: Uint8Array, turn: number, f: (o: number, a: number, b: number, c: number, wa: number, wb: number, wc: number) => void) {
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], o = t * 2;
    if (use && !use(a) && !use(b) && !use(c)) continue;
    each(uv[o], uv[o + 1], uv[o + 2], uv[o + 3], uv[o + 4], uv[o + 5], size, size, 1e-6, (p, s, q) => { if (done[p] === turn) return; done[p] = turn; f(p, a, b, c, 1 - s - q, s, q); });
  }
}
/** Reduz a foto grande pela metade enquanto ela tiver o dobro do que cabe na textura: sem isso o detalhe vira chuvisco. */
function shrinkTo(p: Photo, w: number): Photo {
  while (p.w >= w * 2) {
    const W = p.w >> 1, H = p.h >> 1, out = new Uint8ClampedArray(W * H * 4), s = p.w * 4;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * 2 * p.w + x * 2) * 4, o = (y * W + x) * 4; for (let q = 0; q < 4; q++) out[o + q] = (p.rgba[i + q] + p.rgba[i + 4 + q] + p.rgba[i + s + q] + p.rgba[i + s + 4 + q]) / 4; }
    p = { w: W, h: H, rgba: out };
  }
  return p;
}
/** Preenche o espaço entre os pedaços com a cor da borda deles, para ela não escurecer de longe. */
function spread(rgba: Uint8ClampedArray, used: Uint8Array, size: number) {
  for (let r = 1; r < 4; r++) for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const i = y * size + x; if (used[i]) continue; let n = 0, a = 0, b = 0, c = 0;
    for (const j of [i - 1, i + 1, i - size, i + size]) if (used[j] && used[j] <= r) { n++; a += rgba[j * 4]; b += rgba[j * 4 + 1]; c += rgba[j * 4 + 2]; }
    if (n) { rgba[i * 4] = a / n; rgba[i * 4 + 1] = b / n; rgba[i * 4 + 2] = c / n; used[i] = r + 1; }
  }
  const levels: { s: number; c: Float32Array }[] = []; let s = size, get = (i: number, q: number) => (q === 3 ? (used[i] ? 1 : 0) : rgba[i * 4 + q]);
  while (s > 1) { const h = s >> 1, c = new Float32Array(h * h * 4), g = get, w = s; for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { let n = 0; const o = (y * h + x) * 4; for (const i of [y * 2 * w + x * 2, y * 2 * w + x * 2 + 1, (y * 2 + 1) * w + x * 2, (y * 2 + 1) * w + x * 2 + 1]) if (g(i, 3)) { n++; for (let q = 0; q < 3; q++) c[o + q] += g(i, q); } if (n) { for (let q = 0; q < 3; q++) c[o + q] /= n; c[o + 3] = 1; } } levels.push({ s: h, c }); get = (i, q) => c[i * 4 + q]; s = h; }
  for (let l = levels.length - 2; l >= 0; l--) { const a = levels[l], b = levels[l + 1]; for (let y = 0; y < a.s; y++) for (let x = 0; x < a.s; x++) { const o = (y * a.s + x) * 4; if (!a.c[o + 3]) { const j = (Math.min(b.s - 1, y >> 1) * b.s + Math.min(b.s - 1, x >> 1)) * 4; for (let q = 0; q < 4; q++) a.c[o + q] = b.c[j + q]; } } }
  if (levels.length) { const { s: h, c } = levels[0]; for (let i = 0; i < used.length; i++) if (!used[i]) { const j = (Math.min(h - 1, ((i / size) | 0) >> 1) * h + Math.min(h - 1, (i % size) >> 1)) * 4; for (let q = 0; q < 3; q++) rgba[i * 4 + q] = c[j + q]; } }
}
