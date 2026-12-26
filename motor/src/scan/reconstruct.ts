import { distanceTo, signedDistance, type Photo } from './mask';

/**
 * Fotos em volta do objeto -> malha. Método: "casco visual" (shape from silhouette).
 * Cada contorno recorta o volume; sobra o que todas as fotos aceitam. Partes côncavas que
 * nunca aparecem no contorno (o fundo de uma tigela) não são recuperadas por este método.
 */
export interface ScanView extends Photo { mask: Uint8Array }
export interface ScanOptions {
  /** 1: a pessoa andou para a direita entre as fotos; -1: para a esquerda; 0: descobre sozinho. */
  direction: 1 | -1 | 0;
  /** Inclinação aproximada da câmera para baixo, em graus. É refinada em alguns graus. 'auto': descobre sozinho. */
  elevation: number | 'auto';
  /** Voxels no maior lado. */
  resolution: number;
  /** Altura final do objeto, em metros. */
  height: number;
  onProgress?: (fraction: number, step: string) => void | Promise<void>;
}
export interface ScanMesh { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array; size: [number, number, number]; /** Quanto os contornos concordam entre si, de 0 a 1. */ agreement: number }
/** Onde a foto de cada vista entra na imagem única de textura. */
export interface Tile { view: number; x: number; y: number; size: number; sx: number; sy: number; scale: number }

export interface Cam { w: number; h: number; sd: Float32Array; box: [number, number, number, number]; R: number[]; U: number[]; F: number[]; cx: number; cy: number; s: number; /** distância da câmera, em alturas do objeto */ d: number }

export function project(c: Cam, x: number, y: number, z: number): [number, number, number] {
  // A perspectiva abre a partir do centro da foto; cx, cy é onde cai a origem do objeto
  const Z = c.F[0] * x + c.F[1] * y + c.F[2] * z, k = c.d / Math.max(0.3, c.d - Z), mx = c.w / 2, my = c.h / 2;
  return [mx + (c.cx - mx + (c.R[0] * x + c.R[2] * z) * c.s) * k, my + (c.cy - my - (c.U[0] * x + c.U[1] * y + c.U[2] * z) * c.s) * k, Z];
}
/** Câmera como matriz 3x4: (u·w, v·w, w) = M · (x, y, z, 1), para pontos já multiplicados por `k` e descontados de `off`. */
export function cameraMatrix(c: Cam, k = 1, off = [0, 0, 0]): { matrix: number[] } {
  const mx = c.w / 2, my = c.h / 2, w = c.F.map((f) => -f / c.d), rows = [w.map((f, a) => mx * f + c.R[a] * c.s), w.map((f, a) => my * f - c.U[a] * c.s), w], t = [c.cx, c.cy, 1];
  return { matrix: rows.flatMap((r, i) => [...r.map((q) => q / k), t[i] + r[0] * off[0] + r[1] * off[1] + r[2] * off[2]]) };
}
const MISMATCH = 'Os contornos não combinam entre si. Confira a ordem das fotos e o recorte de cada uma.';
export async function reconstruct(views: ScanView[], opt: ScanOptions): Promise<{ mesh: ScanMesh; tiles: Tile[]; atlas: number; nearest: Int32Array[]; direction: 1 | -1; /** De onde cada foto olha, em graus, contando da primeira. */ yaw: number[]; /** A concordância de cada foto com o modelo, de 0 a 1. */ each: number[]; cams: Cam[]; /** As mesmas câmeras, já no espaço final da malha. */ cameras: { matrix: number[] }[] }> {
  if (views.length < 6) throw new Error('Use pelo menos 6 fotos em volta do objeto.');
  const step = async (f: number, s: string) => { await opt.onProgress?.(f, s); };
  let cams: Cam[] = []; const nearest: Int32Array[] = [];
  for (let k = 0; k < views.length; k++) {
    await step((k / views.length) * 0.15, 'Lendo os contornos');
    const v = views[k], a = ((opt.direction || 1) * 2 * Math.PI * k) / views.length;
    let x0 = v.w, x1 = -1, y0 = v.h, y1 = -1, mx = 0, n = 0;
    for (let i = 0; i < v.mask.length; i++) if (v.mask[i]) { const x = i % v.w, y = (i / v.w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); mx += x; n++; }
    if (n < v.mask.length * 0.004) throw new Error(`A foto ${k + 1} está sem objeto recortado. Ajuste o recorte dela.`);
    const { sd, nearest: src } = signedDistance(v.mask, v.w, v.h);
    const core = distanceTo((i) => sd[i] > 2.5, v.w, v.h).src; // recua para dentro: a borda da foto mistura objeto e fundo
    nearest.push(sd.some((d) => d > 2.5) ? core : src);
    cams.push({ w: v.w, h: v.h, sd, box: [x0, x1 + 1, y0, y1 + 1], R: [Math.cos(a), 0, -Math.sin(a)], U: [0, 1, 0], F: [Math.sin(a), 0, Math.cos(a)], d: 4, cx: mx / n, cy: (y0 + y1) / 2, s: y1 - y0 + 1 });
  }
  // Um recorte ruim não pode furar o objeto: com 10 fotos ou mais ignora a pior, com 20 ou mais as duas piores.
  // Só vale quando as outras têm folga: assim cantos e quinas não engordam
  const spare = views.length >= 20 ? 2 : views.length >= 10 ? 1 : 0;
  // É o miolo de tudo (centenas de milhões de contas): projeta e lê a distância sem criar objetos.
  // `floor`: abaixo disso o valor exato não interessa, então para assim que o ponto está fora em fotos suficientes
  const field = (x: number, y: number, z: number, floor = -Infinity) => {
    let a = Infinity, b = Infinity, q = Infinity;
    for (let k = 0, n = cams.length; k < n; k++) {
      const c = cams[k], F = c.F, R = c.R, U = c.U, s = c.s, w = c.w, m = c.d / Math.max(0.3, c.d - (F[0] * x + F[1] * y + F[2] * z)), mx = w / 2, my = c.h / 2;
      const px = mx + (c.cx - mx + (R[0] * x + R[2] * z) * s) * m, py = my + (c.cy - my - (U[0] * x + U[1] * y + U[2] * z) * s) * m;
      const X = px < 0 ? 0 : px > w - 1.001 ? w - 1.001 : px, Y = py < 0 ? 0 : py > c.h - 1.001 ? c.h - 1.001 : py, xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, i = yi * w + xi, g = c.sd;
      let d = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
      if (X !== px || Y !== py) d -= Math.sqrt((px - X) ** 2 + (py - Y) ** 2);
      d /= s;
      if (d < a) { q = b; b = a; a = d; } else if (d < b) { q = b; b = d; } else if (d < q) q = d;
      if ((spare === 2 ? q : spare ? b : a) < floor) return floor;
    }
    if (!spare) return a;
    const o = spare === 2 ? q : b, t = Math.min(1, Math.max(0, (o - 0.025) / 0.04));
    return a + (o - a) * t;
  };
  const extent = () => Math.min(3, Math.max(...cams.map((c) => Math.max(c.cx - c.box[0], c.box[1] - c.cx) / c.s)) * 1.15 + 0.03);

  /** Encaixa cada foto no volume que as outras formam. Foto na mão nunca fica centrada igual. Devolve a concordância. */
  const align = (rounds: number, grid: number, sameScale: boolean) => {
    for (let it = 0; it <= rounds; it++) {
      const n = it === rounds ? 40 : grid, H = extent(), cell = (2 * H) / n, pts: number[][] = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) { const p = [(i / n * 2 - 1) * H, (j / n - 0.5) * 1.6, (k / n * 2 - 1) * H], lim = it === rounds ? 0 : -0.12, f = field(p[0], p[1], p[2], lim); if (f > lim) pts.push(p); }
      if (it === rounds) return coverage(cams, views, pts, cell);
      // Uma passada por ponto: com as 4 menores distâncias já se sabe o valor "sem a foto k" para todas as fotos
      const N = cams.length, box = cams.map(() => [Infinity, -Infinity, Infinity, -Infinity]), D = new Float64Array(N), U = new Float64Array(N), V = new Float64Array(N), lim = -cell / 2;
      for (const [x, y, z] of pts) {
        let out = 0, i0 = -1, i1 = -1, i2 = -1, i3 = -1;
        for (let k = 0; k < N; k++) {
          const c = cams[k], F = c.F, R = c.R, Q = c.U, s = c.s, w = c.w, m = c.d / Math.max(0.3, c.d - (F[0] * x + F[1] * y + F[2] * z)), mx = w / 2, my = c.h / 2;
          const px = mx + (c.cx - mx + (R[0] * x + R[2] * z) * s) * m, py = my + (c.cy - my - (Q[0] * x + Q[1] * y + Q[2] * z) * s) * m;
          const X = px < 0 ? 0 : px > w - 1.001 ? w - 1.001 : px, Y = py < 0 ? 0 : py > c.h - 1.001 ? c.h - 1.001 : py, xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, i = yi * w + xi, g = c.sd;
          let d = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
          if (X !== px || Y !== py) d -= Math.sqrt((px - X) ** 2 + (py - Y) ** 2);
          d /= s; D[k] = d; U[k] = px; V[k] = py;
          if (d < lim && ++out > spare + 1) break; // fora em fotos demais, qualquer que seja a deixada de lado
          if (i0 < 0 || d < D[i0]) { i3 = i2; i2 = i1; i1 = i0; i0 = k; } else if (i1 < 0 || d < D[i1]) { i3 = i2; i2 = i1; i1 = k; } else if (i2 < 0 || d < D[i2]) { i3 = i2; i2 = k; } else if (i3 < 0 || d < D[i3]) i3 = k;
        }
        if (out > spare + 1) continue;
        for (let k = 0; k < N; k++) {
          const a = D[k === i0 ? i1 : i0]; let f = a;
          if (spare) { const o = D[spare === 2 ? (k === i0 || k === i1 || k === i2 ? i3 : i2) : k === i0 || k === i1 ? i2 : i1]; f = a + (o - a) * Math.min(1, Math.max(0, (o - 0.025) / 0.04)); }
          if (f < lim) continue;
          const m = f * cams[k].s, q = box[k]; // o ponto fica a f da superfície
          if (U[k] - m < q[0]) q[0] = U[k] - m; if (U[k] + m > q[1]) q[1] = U[k] + m; if (V[k] - m < q[2]) q[2] = V[k] - m; if (V[k] + m > q[3]) q[3] = V[k] + m;
        }
      }
      const next = cams.map((c, k) => {
        const [x0, x1, y0, y1] = box[k];
        if (x1 <= x0 || y1 <= y0) return null;
        const s = sameScale ? c.s : Math.min(c.s * 1.1, Math.max(c.s / 1.1, (c.s * (c.box[3] - c.box[2])) / (y1 - y0)));
        return { s, cx: c.cx + (c.box[0] + c.box[1] - x0 - x1) / 2, cy: c.cy + (c.box[2] + c.box[3] - y0 - y1) / 2 };
      });
      next.forEach((q, k) => { if (q) { const c = cams[k], g = 0.6; c.cx += (q.cx - c.cx) * g; c.cy += (q.cy - c.cy) * g; c.s += (q.s - c.s) * g; } });
      if (!sameScale) { const m = cams.reduce((t, c) => t + (c.box[3] - c.box[2]) / c.s, 0) / cams.length; for (const c of cams) c.s *= m; } // o objeto não encolhe a cada rodada
    }
    return 0;
  };

  // Distância e inclinação da câmera: testa hipóteses e fica com a que mais concorda com os contornos
  let base = cams;
  const mid = base.map((c) => c.s).sort((a, b) => a - b)[base.length >> 1];
  type Mode = 'fixa' | 'mesma distância' | 'livre';
  // Numa volta completa, a média dos centros dos contornos cai exatamente no eixo de rotação
  const mean = (f: (c: Cam) => number) => base.reduce((t, c) => t + f(c), 0) / base.length, axis = mean((c) => (c.box[0] + c.box[1]) / 2), midY = mean((c) => (c.box[2] + c.box[3]) / 2);
  const pose = (elev: number, d: number, mode: Mode) => {
    const e = (elev * Math.PI) / 180;
    return base.map((c) => { const sa = c.F[0], ca = c.F[2]; return { ...c, d, s: mode === 'livre' ? c.s : mid, ...(mode === 'fixa' ? { cx: axis, cy: midY } : {}), U: [-sa * Math.sin(e), Math.cos(e), -ca * Math.sin(e)], F: [sa * Math.cos(e), Math.sin(e), ca * Math.cos(e)] }; });
  };
  // Distância = foco / escala. Celular na lente principal fica perto de 0,75 do lado maior; vídeo e zoom, acima disso
  const angles = opt.elevation === 'auto' ? [3, 11, 20, 30] : [opt.elevation], total = (angles.length * 3 + 6) * (opt.direction ? 1 : 2), side = Math.max(base[0].w, base[0].h) / mid;
  let best = { score: -1, cams: base, d: 4, mode: 'fixa' as Mode, e: 0 }, tries = 0;
  const attempt = async (e: number, d: number, mode: Mode, margin = 0.002) => {
    await step(0.15 + Math.min(0.13, tries++ * 0.13 / total), 'Descobrindo a posição da câmera');
    cams = pose(e, d, mode); const score = align(mode === 'fixa' ? 0 : 5, 22, mode !== 'livre');
    if (score > best.score + margin) best = { score, cams, d, mode, e };
  };
  const search = async () => {
    best = { ...best, score: -1 };
    for (const e of angles) for (const m of ['fixa', 'mesma distância', 'livre'] as const) await attempt(e, 0.85 * side, m, 0.01);
    for (const f of [0.7, 1, 1.23, 1.7]) await attempt(best.e, f * side, best.mode);
    const near = best.e, step = angles.length > 1 ? 4 : 6;
    for (const de of [-step, step]) await attempt(Math.max(0, near + de), best.d, best.mode, angles.length > 1 ? 0.002 : 0.01); // só troca a inclinação informada se melhorar de verdade
  };
  await search();
  let direction: 1 | -1 = opt.direction || 1;
  if (!opt.direction) { // na volta errada os contornos brigam entre si
    const right = best; base = base.map((c) => ({ ...c, R: [c.R[0], 0, -c.R[2]], F: [-c.F[0], 0, c.F[2]] }));
    await search();
    if (best.score > right.score + 0.005) direction = -1; else best = right;
  }
  // Voltas irregulares (visor 360 de loja, passos desiguais): solta o ângulo de cada foto e acha todos juntos
  let freed = false;
  if (best.score < 0.93) {
    const f = await freeYaw(base.map((c, k) => ({ w: c.w, h: c.h, sd: c.sd, box: c.box, mask: views[k].mask })), opt.direction, (t) => step(0.28 + t * 0.1, 'Descobrindo o ângulo de cada foto'));
    if (f) {
      const e = (f.e * Math.PI) / 180, se = Math.sin(e), ce = Math.cos(e);
      cams = base.map((c, k) => { const a = (f.yaw[k] * Math.PI) / 180, s = Math.sin(a), q = Math.cos(a); return { ...c, d: f.d, cx: f.cx, cy: f.cy, s: f.s, R: [q, 0, -s], U: [-s * se, ce, -q * se], F: [s * ce, se, q * ce] }; });
      const score = align(0, 40, true);
      if (score > best.score + 0.03) { best = { score, cams, d: f.d, mode: 'fixa', e: f.e }; direction = f.dir; freed = true; } // com mais liberdade sempre melhora um pouco: só troca se for claro
    }
  }
  cams = best.cams; await step(0.39, 'Alinhando as fotos');
  if (freed) { // foto na mão: solta também posição e tamanho de cada uma, e só fica se combinar melhor
    cams = cams.map((c) => ({ ...c }));
    if (align(8, 30, false) < best.score + 0.01) cams = best.cams;
  } else if (best.mode !== 'fixa') align(8, 30, best.mode !== 'livre');

  // Volume
  // Passada grossa: acha a caixa justa do objeto, para não gastar voxels com o vazio em volta
  const H = extent(), Y = 0.78, n = 72, g = (2 * Math.max(H, Y)) / n, from = [Infinity, Infinity, Infinity], to = [-Infinity, -Infinity, -Infinity];
  for (let y = -Y; y < Y + g; y += g) for (let z = -H; z < H + g; z += g) for (let x = -H; x < H + g; x += g) if (field(x, y, z, -g) > -g) [x, y, z].forEach((v, a) => { from[a] = Math.min(from[a], v - g); to[a] = Math.max(to[a], v + g); });
  if (to[0] < from[0]) throw new Error(MISMATCH);
  const [ox, oy, oz] = from, [lx, ly, lz] = to.map((v, a) => v - from[a]);
  const h = Math.max(lx, ly, lz) / opt.resolution, nx = Math.ceil(lx / h) + 2, ny = Math.ceil(ly / h) + 2, nz = Math.ceil(lz / h) + 2, vol = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => (j * nz + k) * nx + i;
  for (let j = 0; j < ny; j++) {
    if (j % 4 === 0) await step(0.4 + (j / ny) * 0.35, 'Esculpindo o volume');
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++)
      vol[at(i, j, k)] = i && j && k && i < nx - 1 && j < ny - 1 && k < nz - 1 ? field(ox + (i - 0.5) * h, oy + (j - 0.5) * h, oz + (k - 0.5) * h, -2 * h) + 0.35 * h : -1; // engorda um terço de voxel: peças finas (raios, espelhos) não se partem
  }
  await step(0.76, 'Criando a malha');
  flatBase(vol, nx, ny, nz, h, Math.asin(cams[0].F[1]));
  keepLargest(vol, nx, nz, best.score > 0.9 ? 0.001 : 0.02); // com as fotos bem casadas, pedaço solto é peça de verdade (espelho), não sujeira
  const { pos, tri } = surfaceNets(vol, nx, ny, nz);
  if (!tri.length) throw new Error(MISMATCH);
  for (let i = 0; i < pos.length; i += 3) { pos[i] = ox + (pos[i] - 0.5) * h; pos[i + 1] = oy + (pos[i + 1] - 0.5) * h; pos[i + 2] = oz + (pos[i + 2] - 0.5) * h; }
  smooth(pos, tri, 4);

  const pts: number[][] = [];
  for (let i = 0; i < pos.length; i += 3) pts.push([pos[i], pos[i + 1], pos[i + 2]]);
  const each: number[] = [], agreement = coverage(cams, views, pts, h, each);
  await step(0.82, 'Aplicando as fotos');
  const out = await texture(pos, tri, cams, () => step(0.9, 'Aplicando as fotos'));

  const yaw = cams.map((c) => ((((Math.atan2(c.F[0], c.F[2]) - Math.atan2(cams[0].F[0], cams[0].F[2])) * 180) / Math.PI) + 360) % 360);

  // Tamanho real, com a base em y = 0 e centrado
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], P = out.positions;
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  const k = opt.height / (hi[1] - lo[1]);
  for (let i = 0; i < P.length; i++) P[i] = (P[i] - (i % 3 === 1 ? lo[1] : (lo[i % 3] + hi[i % 3]) / 2)) * k;
  return { mesh: { ...out, size: [0, 1, 2].map((a) => (hi[a] - lo[a]) * k) as [number, number, number], agreement }, tiles: out.tiles, atlas: out.atlas, nearest, direction, yaw, each, cams, cameras: cams.map((c) => cameraMatrix(c, k, [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])) };
}

/** Quanto do recorte de cada foto o volume cobre, de 0 a 1. */
function coverage(cams: Cam[], views: ScanView[], pts: number[][], cell: number, each: number[] = []) {
  const G = 48; let hit = 0, tot = 0;
  cams.forEach((c, ci) => {
    const h0 = hit, t0 = tot;
    const seen = new Uint8Array(G * G), bw = c.box[1] - c.box[0], bh = c.box[3] - c.box[2], rx = (cell * c.s * 0.5) / bw * G, ry = (cell * c.s * 0.5) / bh * G;
    for (const [x, y, z] of pts) {
      const p = project(c, x, y, z), u = ((p[0] - c.box[0]) / bw) * G, v = ((p[1] - c.box[2]) / bh) * G;
      for (let b = Math.max(0, Math.floor(v - ry)); b <= Math.min(G - 1, v + ry); b++) for (let a = Math.max(0, Math.floor(u - rx)); a <= Math.min(G - 1, u + rx); a++) seen[b * G + a] = 1;
    }
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) if (views[ci].mask[Math.floor(c.box[2] + ((y + 0.5) / G) * bh) * c.w + Math.floor(c.box[0] + ((x + 0.5) / G) * bw)]) { tot++; hit += seen[y * G + x]; }
    each.push(tot > t0 ? (hit - h0) / (tot - t0) : 0);
  });
  return tot ? hit / tot : 0;
}

/**
 * De cima a câmera não vê a base, e as fotos deixam um bico embaixo do objeto. Dentro do bico cada fatia encolhe no
 * ritmo exato da inclinação da câmera; acima dele, não. O corte reto fica nessa virada.
 */
function flatBase(vol: Float32Array, nx: number, ny: number, nz: number, h: number, elevation: number) {
  if (elevation < 0.07) return;
  const slope = 1 / Math.tan(elevation), r = new Float32Array(ny);
  for (let j = 0; j < ny; j++) { let n = 0; for (let i = j * nz * nx; i < (j + 1) * nz * nx; i++) if (vol[i] > 0) n++; r[j] = Math.sqrt(n / Math.PI); }
  const first = r.findIndex((v) => v > 0), limit = first + Math.max(...r) / slope * 1.3;
  let j = first;
  while (j < limit && j + 2 < ny && (r[j + 2] - r[j]) / 2 > slope * 0.5) j++;
  if (j <= first) return;
  for (let k = 0; k <= j; k++) for (let i = k * nz * nx; i < (k + 1) * nz * nx; i++) vol[i] = Math.min(vol[i], (k - j + 0.5) * h);
}

/** Apaga pedaços soltos pequenos. */
function keepLargest(vol: Float32Array, nx: number, nz: number, part: number) {
  const label = new Int32Array(vol.length), d = [1, -1, nx, -nx, nx * nz, -nx * nz], st: number[] = []; const sizes = [0]; let id = 0;
  for (let i = 0; i < vol.length; i++) if (vol[i] > 0 && !label[i]) { let c = 0; label[i] = ++id; st.push(i); while (st.length) { const j = st.pop()!; c++; for (const o of d) if (vol[j + o] > 0 && !label[j + o]) { label[j + o] = id; st.push(j + o); } } sizes.push(c); }
  const least = Math.max(...sizes) * part;
  for (let i = 0; i < vol.length; i++) if (vol[i] > 0 && sizes[label[i]] < least) vol[i] = -1e-3;
}

/** Superfície no nível zero (Surface Nets): um vértice por célula cortada, quadriláteros entre vizinhas. */
export function surfaceNets(vol: Float32Array, nx: number, ny: number, nz: number) {
  const id = new Int32Array(vol.length).fill(-1), pos: number[] = [], tri: number[] = [], sx = 1, sy = nx * nz, sz = nx;
  for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) for (let i = 0; i < nx - 1; i++) {
    const o = (j * nz + k) * nx + i; let n = 0, x = 0, y = 0, z = 0, m = 0;
    for (let c = 0; c < 8; c++) if (vol[o + (c & 1) * sx + ((c >> 1) & 1) * sy + (c >> 2) * sz] > 0) m |= 1 << c;
    if (!m || m === 255) continue;
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b) && ((m >> a) & 1) !== ((m >> (a | b)) & 1)) {
      const va = vol[o + (a & 1) * sx + ((a >> 1) & 1) * sy + (a >> 2) * sz], q = a | b, vb = vol[o + (q & 1) * sx + ((q >> 1) & 1) * sy + (q >> 2) * sz], t = va / (va - vb);
      x += (a & 1) + (b === 1 ? t : 0); y += ((a >> 1) & 1) + (b === 2 ? t : 0); z += (a >> 2) + (b === 4 ? t : 0); n++;
    }
    id[o] = pos.length / 3; pos.push(i + x / n, j + y / n, k + z / n);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (flip) tri.push(a, c, b, a, d, c); else tri.push(a, b, c, a, c, d); };
  for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
    const o = (j * nz + k) * nx + i, s = vol[o] > 0;
    if (s !== vol[o + sx] > 0) quad(id[o - sy - sz], id[o - sz], id[o], id[o - sy], !s);
    if (s !== vol[o + sy] > 0) quad(id[o - sx - sz], id[o - sx], id[o], id[o - sz], !s);
    if (s !== vol[o + sz] > 0) quad(id[o - sx - sy], id[o - sy], id[o], id[o - sx], !s);
  }
  return { pos: Float32Array.from(pos), tri: Uint32Array.from(tri) };
}

/** Suaviza os degraus sem murchar o objeto (Taubin). */
export function smooth(pos: Float32Array, tri: Uint32Array, rounds: number) {
  const n = pos.length / 3;
  for (let r = 0; r < rounds * 2; r++) {
    const sum = new Float32Array(pos.length), cnt = new Uint16Array(n), l = r % 2 ? -0.53 : 0.5;
    for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = tri[t + e], b = tri[t + ((e + 1) % 3)]; for (let c = 0; c < 3; c++) sum[a * 3 + c] += pos[b * 3 + c]; cnt[a]++; }
    for (let i = 0; i < n; i++) if (cnt[i]) for (let c = 0; c < 3; c++) pos[i * 3 + c] += (sum[i * 3 + c] / cnt[i] - pos[i * 3 + c]) * l;
  }
}

/** Escolhe, para cada triângulo, a foto que o vê mais de frente e sem nada na frente. */
async function texture(pos: Float32Array, tri: Uint32Array, cams: Cam[], tick: () => Promise<void>) {
  const nt = tri.length / 3, nv = pos.length / 3, fn = new Float32Array(nt * 3), vn = new Float32Array(nv * 3);
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [tri[t * 3] * 3, tri[t * 3 + 1] * 3, tri[t * 3 + 2] * 3], ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1;
    for (const p of [a, b, c]) for (let i = 0; i < 3; i++) vn[p + i] += n[i];
    for (let i = 0; i < 3; i++) fn[t * 3 + i] = n[i] / l;
  }
  for (let i = 0; i < nv; i++) { const l = Math.hypot(vn[i * 3], vn[i * 3 + 1], vn[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) vn[i * 3 + c] /= l; }

  const score = new Float32Array(nt * cams.length), Z = 320;
  for (const [k, c] of cams.entries()) {
    if (k % 6 === 0) await tick();
    // Mapa de profundidade grosseiro para saber o que está escondido
    const zb = new Float32Array(Z * Z).fill(-Infinity), bw = Math.max(c.box[1] - c.box[0], c.box[3] - c.box[2]) * 1.1, ox = (c.box[0] + c.box[1] - bw) / 2, oy = (c.box[2] + c.box[3] - bw) / 2, pr = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) { const p = project(c, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); pr[i * 3] = ((p[0] - ox) / bw) * Z; pr[i * 3 + 1] = ((p[1] - oy) / bw) * Z; pr[i * 3 + 2] = p[2]; }
    const cell = (x: number, y: number) => (x < 0 || y < 0 || x >= Z || y >= Z ? -1 : (y | 0) * Z + (x | 0));
    const mark = (x: number, y: number, z: number) => { const i = cell(x, y); if (i >= 0 && z > zb[i]) zb[i] = z; };
    for (let i = 0; i < nv * 3; i += 3) mark(pr[i], pr[i + 1], pr[i + 2]);
    for (let t = 0; t < nt * 3; t += 3) { const a = tri[t] * 3, b = tri[t + 1] * 3, d = tri[t + 2] * 3; mark((pr[a] + pr[b] + pr[d]) / 3, (pr[a + 1] + pr[b + 1] + pr[d + 1]) / 3, (pr[a + 2] + pr[b + 2] + pr[d + 2]) / 3); }
    for (let t = 0; t < nt; t++) {
      const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, d = tri[t * 3 + 2] * 3, i = cell((pr[a] + pr[b] + pr[d]) / 3, (pr[a + 1] + pr[b + 1] + pr[d + 1]) / 3), z = (pr[a + 2] + pr[b + 2] + pr[d + 2]) / 3;
      const f = fn[t * 3] * c.F[0] + fn[t * 3 + 1] * c.F[1] + fn[t * 3 + 2] * c.F[2];
      score[t * cams.length + k] = f - (i >= 0 && zb[i] > z + 0.025 ? 2 : 0);
    }
  }
  // Vizinhos votam juntos: menos emendas entre fotos
  const N = cams.length, vs = new Float32Array(nv * N), cnt = new Uint16Array(nv);
  for (const v of tri) cnt[v]++;
  for (let r = 0; r < 8; r++) {
    await tick(); vs.fill(0);
    for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const v = tri[t * 3 + e] * N, o = t * N; for (let k = 0; k < N; k++) vs[v + k] += score[o + k]; }
    for (let v = 0; v < nv; v++) for (let k = 0; k < N; k++) vs[v * N + k] /= cnt[v] || 1;
    for (let t = 0; t < nt; t++) { const a = tri[t * 3] * N, b = tri[t * 3 + 1] * N, c = tri[t * 3 + 2] * N, o = t * N; for (let k = 0; k < N; k++) score[o + k] = score[o + k] * 0.3 + ((vs[a + k] + vs[b + k] + vs[c + k]) / 3) * 0.7; }
  }

  const grid = Math.ceil(Math.sqrt(N)), atlas = 4096, size = Math.floor(atlas / grid);
  const tiles: Tile[] = cams.map((c, k) => { const m = Math.max(c.box[1] - c.box[0], c.box[3] - c.box[2]) * 1.08; return { view: k, x: (k % grid) * size, y: Math.floor(k / grid) * size, size, sx: (c.box[0] + c.box[1] - m) / 2, sy: (c.box[2] + c.box[3] - m) / 2, scale: size / m }; });
  const map = new Map<number, number>(), P: number[] = [], NO: number[] = [], UV: number[] = [], I = new Uint32Array(tri.length);
  for (let t = 0; t < nt; t++) {
    let best = 0; for (let k = 1; k < N; k++) if (score[t * N + k] > score[t * N + best]) best = k;
    for (let e = 0; e < 3; e++) {
      const v = tri[t * 3 + e], key = v * N + best; let i = map.get(key);
      if (i === undefined) {
        map.set(key, (i = P.length / 3)); const p = project(cams[best], pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]), q = tiles[best], lim = (x: number) => Math.min(q.size - 2, Math.max(2, x));
        P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); NO.push(vn[v * 3], vn[v * 3 + 1], vn[v * 3 + 2]);
        UV.push((q.x + lim((p[0] - q.sx) * q.scale)) / atlas, (q.y + lim((p[1] - q.sy) * q.scale)) / atlas);
      }
      I[t * 3 + e] = i;
    }
  }
  return { positions: Float32Array.from(P), normals: Float32Array.from(NO), uvs: Float32Array.from(UV), indices: I, tiles, atlas };
}

/** Pinta fora do contorno com a cor mais próxima do objeto, para o fundo não vazar nas bordas. */
export function bleed(v: ScanView, nearest: Int32Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(v.rgba.length);
  for (let i = 0; i < v.mask.length; i++) {
    const j = nearest[i];
    out[i * 4] = v.rgba[j * 4]; out[i * 4 + 1] = v.rgba[j * 4 + 1]; out[i * 4 + 2] = v.rgba[j * 4 + 2]; out[i * 4 + 3] = 255;
  }
  return out;
}

export function writeGLB(m: ScanMesh, image: Uint8Array, mime: string, name: string): ArrayBuffer {
  const parts = [m.positions, m.normals, m.uvs, m.indices, image].map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)), views: object[] = []; let off = 0;
  parts.forEach((p) => { views.push({ buffer: 0, byteOffset: off, byteLength: p.length }); off += Math.ceil(p.length / 4) * 4; });
  const n = m.positions.length / 3, [w, h, d] = m.size;
  const json = {
    asset: { version: '2.0', generator: 'Boleia Engine' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 } }], textures: [{ source: 0 }], images: [{ bufferView: 4, mimeType: mime }],
    accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2] }, { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' }, { bufferView: 2, componentType: 5126, count: n, type: 'VEC2' }, { bufferView: 3, componentType: 5125, count: m.indices.length, type: 'SCALAR' }],
    bufferViews: views, buffers: [{ byteLength: off }],
  };
  let text = JSON.stringify(json); while (new TextEncoder().encode(text).length % 4) text += ' ';
  const j = new TextEncoder().encode(text), out = new Uint8Array(28 + j.length + off), dv = new DataView(out.buffer);
  [0x46546c67, 2, out.length, j.length, 0x4e4f534a].forEach((v, i) => dv.setUint32(i * 4, v, true)); out.set(j, 20);
  dv.setUint32(20 + j.length, off, true); dv.setUint32(24 + j.length, 0x004e4942, true);
  let at = 28 + j.length; for (const p of parts) { out.set(p, at); at += Math.ceil(p.length / 4) * 4; }
  return out.buffer;
}

/**
 * Câmera parada e objeto girando em passos desiguais. Cada ponto do contorno define um raio; em algum lugar desse raio
 * tem de haver objeto em todas as outras fotos. O que falta para isso é o erro, e ele cai suave quando o ângulo melhora.
 */
async function freeYaw(V: { w: number; h: number; sd: Float32Array; mask: Uint8Array; box: number[] }[], direction: 1 | -1 | 0, tick: (fraction: number) => Promise<void>) {
  interface Pose { yaw: number[]; e: number; d: number; cx: number; cy: number; s: number }
  const n = V.length, { w, h } = V[0], per = Math.max(30, Math.round(960 / n)), mx = w / 2, my = h / 2, CAP = 0.12;
  if (V.some((v) => v.w !== w || v.h !== h)) return null; // tamanhos diferentes: não foi uma câmera parada
  const mean = (f: (b: number[]) => number) => V.reduce((t, v) => t + f(v.box), 0) / n;
  const rays = V.map(({ mask }) => { let c = 0; for (const m of mask) c += m; const st = Math.sqrt(c / per), out: number[] = []; for (let y = st / 2; y < h; y += st) for (let x = st / 2; x < w; x += st) if (mask[(y | 0) * w + (x | 0)]) out.push(x, y); return out; });
  if (rays.some((q) => !q.length)) return null;
  const s0 = V.map((v) => v.box[3] - v.box[2]).sort((a, b) => a - b)[n >> 1], cx0 = mean((b) => (b[0] + b[1]) / 2), cy0 = mean((b) => (b[2] + b[3]) / 2);
  const E = Math.min(2, (Math.max(...V.map((v) => Math.max(cx0 - v.box[0], v.box[1] - cx0))) / s0) * 1.05), N = Math.round(38 * E);
  // Onde cada raio achou objeto e qual foto o negou da última vez: começar por aí decide quase tudo na primeira conta
  const lastJ = rays.map((q) => new Int32Array(q.length / 2)), lastL = rays.map((q) => new Int32Array(q.length / 2)), C = new Float64Array(n * 8);
  /** Erro da pose. Para assim que passa de `limit`: a pose já perdeu. */
  const loss = (p: Pose, limit: number) => {
    const e = (p.e * Math.PI) / 180, ce = Math.cos(e), se = Math.sin(e), { d, s: size } = p, ax = p.cx - mx, ay = p.cy - my; let tot = 0;
    for (let k = 0; k < n; k++) { const a = (p.yaw[k] * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a); C.set([c, -s, -s * se, ce, -c * se, s * ce, se, c * ce], k * 8); }
    for (let k = 0; k < n; k++) {
      const c = k * 8, q = rays[k], cnt = q.length / 2, room = (limit * n - tot) * cnt, J = lastJ[k], L = lastL[k]; let t = 0;
      for (let i = 0; i < cnt; i++) {
        let best = -CAP, l0 = L[i]; const j0 = J[i]; // falta maior que CAP conta como CAP, então nem precisa do valor
        for (let r = 0; r < N && best < 0; r++) {
          const j = r === 0 ? j0 : r <= j0 ? r - 1 : r, Z = E * (1 - (2 * (j + 0.5)) / N), K = d / (d - Z), a = ((q[i * 2] - mx) / K - ax) / size, b = -((q[i * 2 + 1] - my) / K - ay) / size;
          const x = a * C[c] + b * C[c + 2] + Z * C[c + 5], y = b * C[c + 3] + Z * C[c + 6], z = a * C[c + 1] + b * C[c + 4] + Z * C[c + 7]; let m = 1;
          for (let o = 0; o < n; o++) {
            const l = o === 0 ? l0 : o <= l0 ? o - 1 : o; if (l === k) continue;
            const g = l * 8, D = d - (C[g + 5] * x + C[g + 6] * y + C[g + 7] * z), M = d / (D > 0.3 ? D : 0.3), u = mx + (ax + (C[g] * x + C[g + 1] * z) * size) * M, v = my + (ay - (C[g + 2] * x + C[g + 3] * y + C[g + 4] * z) * size) * M;
            const X = u < 0 ? 0 : u > w - 1 ? w - 1 : u, Y = v < 0 ? 0 : v > h - 1 ? h - 1 : v; let f = V[l].sd[(Y | 0) * w + (X | 0)];
            if (X !== u || Y !== v) f -= Math.sqrt((X - u) ** 2 + (Y - v) ** 2);
            f /= size; if (f < m) { m = f; if (m <= best) { l0 = l; break; } }
          }
          if (m > best) { best = m; J[i] = j; }
        }
        L[i] = l0;
        if (best < 0 && (t -= best) > room) return Infinity;
      }
      tot += t / cnt;
    }
    return tot / n;
  };
  const moves: ((q: Pose, s: number) => void)[] = [];
  for (let i = 1; i < n; i++) moves.push((q, s) => { q.yaw[i] += s; });
  moves.push((q, s) => { q.e += s * 0.5; }, (q, s) => { q.d *= 1 + s * 0.03; }, (q, s) => { q.cx += s * 0.006 * q.s; });
  for (let i = 2; i < n; i++) moves.push((q, s) => { for (let j = i; j < n; j++) q.yaw[j] += s; }); // todas as fotos depois da i giram juntas
  let at = 0;
  /** Descida por coordenadas: mexe em uma coisa de cada vez e guarda o que melhora. */
  const fit = async (p: Pose, steps: number[], rounds: number, start: number, end: number) => {
    let b = loss(p, Infinity);
    for (const [i, s] of steps.entries()) for (let r = 0; r < rounds; r++) {
      let any = false;
      for (const m of moves) for (const g of [s, -s]) for (;;) {
        if (Date.now() - at > 60) { at = Date.now(); await tick(start + ((end - start) * (i + r / rounds)) / steps.length); }
        const q = { ...p, yaw: [...p.yaw] }; m(q, g); if (q.e < -5 || q.e > 60 || q.d < 1.6 || q.d > 12) break;
        const l = loss(q, b); if (l < b - 1e-6) { b = l; p = q; any = true; } else break;
      }
      if (!any) break;
    }
    return { p, b };
  };
  const hyp: { p: Pose; b: number; dir: 1 | -1 }[] = [];
  for (const dir of direction ? [direction] : [1, -1] as const) for (const e of [5, 15]) { const p = { yaw: V.map((_, k) => (dir * 360 * k) / n), e, d: 3.2, cx: cx0, cy: cy0, s: s0 }; hyp.push({ p, b: loss(p, Infinity), dir }); }
  // Peneira: quando o problema é mesmo o ângulo, uma rodada já derruba o erro. Se não derruba (recorte ruim, câmera que mexeu), insistir só gasta tempo
  const first = Math.min(...hyp.map((x) => x.b)), num = hyp.length;
  for (const [i, x] of hyp.entries()) Object.assign(x, await fit(x.p, [8], 1, (0.3 * i) / num, (0.3 * (i + 1)) / num));
  const best = Math.min(...hyp.map((x) => x.b)); if (best > first * 0.45) return null;
  const alive = hyp.filter((x) => x.b <= best * 2);
  for (const [i, x] of alive.entries()) Object.assign(x, await fit(x.p, [8, 4], 4, 0.3 + (0.3 * i) / alive.length, 0.3 + (0.3 * (i + 1)) / alive.length));
  const top = alive.reduce((a, b) => (b.b < a.b ? b : a)), end = await fit(top.p, [4, 2, 1, 0.5, 0.25], 6, 0.6, 1);
  return { ...end.p, dir: top.dir };
}
