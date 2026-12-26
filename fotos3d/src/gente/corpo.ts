import { bodyCoefficients, evaluateShape, neutralPhenotype, phenotypeLabels, phenotypeRange, type AnnyModel, type Phenotype } from './aberto/model/anny.ts';
import type { Kinds, Seen, Shot } from './olhar.ts';

/** Encaixa o corpo-base nas fotos: primeiro a pose de cada foto pelas juntas, depois as medidas pelo contorno, com todas as fotos juntas. */
export interface View { shot: Shot; seen: Seen; mask: Uint8Array; f: number; pose: Float64Array; error: number; yaw: number; rig?: Omit<Rig, 'model'> }

// ---- Contas pequenas ----
type M3 = Float64Array;
export function turn(x: number, y: number, z: number, out: M3 = new Float64Array(9)): M3 { // vetor de giro -> matriz
  const a = Math.hypot(x, y, z), s = a < 1e-9 ? 1 : Math.sin(a) / a, c = a < 1e-9 ? 0.5 : (1 - Math.cos(a)) / (a * a), k = Math.cos(a);
  out[0] = k + c * x * x; out[1] = c * x * y - s * z; out[2] = c * x * z + s * y; out[3] = c * x * y + s * z; out[4] = k + c * y * y; out[5] = c * y * z - s * x; out[6] = c * x * z - s * y; out[7] = c * y * z + s * x; out[8] = k + c * z * z; return out;
}
export function mul(a: ArrayLike<number>, b: ArrayLike<number>, out: M3 = new Float64Array(9)): M3 { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return out; }
/** Resolve A x = b com A simétrica e positiva, no lugar. */
export function solve(A: Float64Array, b: Float64Array, n: number): Float64Array {
  for (let j = 0; j < n; j++) { let d = A[j * n + j]; for (let k = 0; k < j; k++) d -= A[j * n + k] ** 2; d = Math.sqrt(Math.max(d, 1e-12)); A[j * n + j] = d; for (let i = j + 1; i < n; i++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]; A[i * n + j] = s / d; } }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i]; }
  return b;
}

// ---- Esqueleto ----
/** Cada giro da pose e os ossos que o dividem; `hold`: quanto ele resiste a sair do repouso. */
const JOINTS: [bones: string[], hold: [number, number, number]][] = [
  [['spine05', 'spine04', 'spine03', 'spine02', 'spine01'], [1.5, 1.5, 1.5]], [['neck01', 'neck02', 'neck03', 'head'], [0.8, 0.8, 0.8]],
  ...(['L', 'R'] as const).flatMap((s): [string[], [number, number, number]][] => [
    [[`clavicle.${s}`, `shoulder01.${s}`], [4, 3, 3]], [[`upperarm01.${s}`], [0.35, 0.35, 0.15]], [[`lowerarm01.${s}`], [0.35, 0.35, 0.7]], [[`wrist.${s}`], [1.2, 1.2, 1.2]],
    [[`upperleg01.${s}`], [0.4, 0.9, 0.4]], [[`lowerleg01.${s}`], [0.4, 2.5, 2.5]], [[`foot.${s}`], [1, 1.5, 1.5]]]),
];
export const DOF = 6 + JOINTS.length * 3;
export interface Rig { model: AnnyModel; share: Int16Array; part: Float64Array; points: number[]; ids: number[]; trust: number[] }
/** Ponto da IA -> osso do modelo. O nariz é um ponto da pele, preso à cabeça. */
const MARKS: [id: number, bone: string, trust: number][] = [[2, 'eye.L', 0.6], [5, 'eye.R', 0.6], [11, 'upperarm01.L', 0.8], [12, 'upperarm01.R', 0.8], [13, 'lowerarm01.L', 1], [14, 'lowerarm01.R', 1], [15, 'wrist.L', 1], [16, 'wrist.R', 1], [19, 'finger2-1.L', 0.5], [20, 'finger2-1.R', 0.5], [17, 'finger5-1.L', 0.5], [18, 'finger5-1.R', 0.5], [23, 'upperleg01.L', 0.5], [24, 'upperleg01.R', 0.5], [25, 'lowerleg01.L', 1], [26, 'lowerleg01.R', 1], [27, 'foot.L', 1], [28, 'foot.R', 1], [31, 'toe2-1.L', 0.6], [32, 'toe2-1.R', 0.6]];
export function rigOf(model: AnnyModel): Rig {
  const share = new Int16Array(model.boneCount).fill(-1), part = new Float64Array(model.boneCount), at = (n: string) => { const i = model.boneLabels.indexOf(n); if (i < 0) throw new Error(`Osso ${n} não existe.`); return i; };
  JOINTS.forEach(([names], j) => names.forEach((n) => { share[at(n)] = j; part[at(n)] = 1 / names.length; }));
  return { model, share, part, points: MARKS.map((m) => at(m[1])), ids: MARKS.map((m) => m[0]), trust: MARKS.map((m) => m[2]) };
}
export interface Skeleton { R: Float64Array; p: Float64Array }
/** Onde cada osso está em frente à câmera (x para a direita, y para baixo, z para longe). */
export function skeleton(rig: Rig, rest: Float32Array, pose: Float64Array, out: Skeleton = { R: new Float64Array(rig.model.boneCount * 9), p: new Float64Array(rig.model.boneCount * 3) }): Skeleton {
  const { R, p } = out, { boneParents: up, boneCount: n } = rig.model, own = new Float64Array(9), res = new Float64Array(9), a = turn(pose[0], pose[1], pose[2]);
  for (let b = 0; b < n; b++) {
    const q = up[b], j = rig.share[b]; let P: Float64Array;
    if (q < 0 || q === b) { P = a; p[b * 3] = pose[3]; p[b * 3 + 1] = pose[4]; p[b * 3 + 2] = pose[5]; }
    else { P = R.subarray(q * 9, q * 9 + 9); const x = rest[b * 3] - rest[q * 3], y = rest[b * 3 + 1] - rest[q * 3 + 1], z = rest[b * 3 + 2] - rest[q * 3 + 2]; for (let k = 0; k < 3; k++) p[b * 3 + k] = p[q * 3 + k] + P[k * 3] * x + P[k * 3 + 1] * y + P[k * 3 + 2] * z; }
    if (j < 0) R.set(P, b * 9); else { const s = rig.part[b], i = 6 + j * 3; turn(pose[i] * s, pose[i + 1] * s, pose[i + 2] * s, own); R.set(mul(P, own, res), b * 9); }
  }
  return out;
}
/** Os pontos do corpo na pose da foto. `turnOnly` serve para as direções (normais). */
export function posed(model: AnnyModel, sk: Skeleton, rest: Float32Array, points: Float32Array, joints: ArrayLike<number>, weights: ArrayLike<number>, turnOnly = false, out = new Float32Array(points.length)): Float32Array {
  const { R, p } = sk, off = new Float64Array(model.boneCount * 3);
  if (!turnOnly) for (let b = 0; b < model.boneCount; b++) for (let k = 0; k < 3; k++) off[b * 3 + k] = p[b * 3 + k] - R[b * 9 + k * 3] * rest[b * 3] - R[b * 9 + k * 3 + 1] * rest[b * 3 + 1] - R[b * 9 + k * 3 + 2] * rest[b * 3 + 2];
  for (let v = 0; v < points.length / 3; v++) {
    const x = points[v * 3], y = points[v * 3 + 1], z = points[v * 3 + 2]; let a = 0, b = 0, c = 0, t = 0;
    for (let s = 0; s < 4; s++) { const w = weights[v * 4 + s]; if (!w) continue; const j = joints[v * 4 + s], r = j * 9; t += w; a += w * (R[r] * x + R[r + 1] * y + R[r + 2] * z + off[j * 3]); b += w * (R[r + 3] * x + R[r + 4] * y + R[r + 5] * z + off[j * 3 + 1]); c += w * (R[r + 6] * x + R[r + 7] * y + R[r + 8] * z + off[j * 3 + 2]); }
    t = t || 1; out[v * 3] = a / t; out[v * 3 + 1] = b / t; out[v * 3 + 2] = c / t;
  }
  return out;
}

// ---- Pose de uma foto ----
/** Um ponto da pele que tem de cair numa linha do contorno: posição desejada e direção em que ela vale. */
export interface Pull { v: number; u: number; w: number; nx: number; ny: number; trust: number }
interface Aim { view: View; rest: Float32Array; skin?: Float32Array; pulls?: Pull[]; start: Float64Array }

function residuals(rig: Rig, a: Aim, pose: Float64Array, sk: Skeleton, out: Float64Array): number {
  const { view, rest } = a, { body } = view.seen, L = body.landmarks, W = body.world, H = body.height, f = view.f, cx = body.width / 2, cy = H / 2, px = 100 / H; let n = 0; // 1 = 1% da altura da foto
  skeleton(rig, rest, pose, sk); const { p, R } = sk, zh = (p[rig.points[12] * 3 + 2] + p[rig.points[13] * 3 + 2]) / 2, wh = (W[23 * 3 + 2] + W[24 * 3 + 2]) / 2;
  for (let i = 0; i < rig.points.length; i++) {
    const b = rig.points[i] * 3, id = rig.ids[i], z = Math.max(0.2, p[b + 2]), lx = L[id * 4], ly = L[id * 4 + 1], in1 = lx > -0.02 && lx < 1.02 && ly > -0.02 && ly < 1.0 ? 1 : 0.15, t = rig.trust[i] * in1 * (0.15 + 0.85 * L[id * 4 + 3]);
    // Erro grande pesa menos: a IA às vezes erra uma mão inteira
    let x = (cx + (f * p[b]) / z - lx * body.width) * px, y = (cy + (f * p[b + 1]) / z - ly * H) * px; const e = Math.hypot(x, y), k = e > 3 ? Math.sqrt(6 * e - 9) / e : 1; x *= k; y *= k;
    out[n++] = x * t; out[n++] = y * t; out[n++] = (z - zh - (W[id * 3 + 2] - wh)) * 6 * t;
  }
  if (a.pulls && a.skin) {
    const { skinJoints: J, skinWeights: S } = rig.model;
    for (const q of a.pulls) {
      let x = 0, y = 0, z = 0; for (let s = 0; s < 4; s++) { const w = S[q.v * 4 + s] / 255; if (!w) continue; const j = J[q.v * 4 + s], r = j * 9, vx = a.skin[q.v * 3] - rest[j * 3], vy = a.skin[q.v * 3 + 1] - rest[j * 3 + 1], vz = a.skin[q.v * 3 + 2] - rest[j * 3 + 2]; x += w * (R[r] * vx + R[r + 1] * vy + R[r + 2] * vz + p[j * 3]); y += w * (R[r + 3] * vx + R[r + 4] * vy + R[r + 5] * vz + p[j * 3 + 1]); z += w * (R[r + 6] * vx + R[r + 7] * vy + R[r + 8] * vz + p[j * 3 + 2]); }
      out[n++] = ((cx + (f * x) / z - q.u) * q.nx + (cy + (f * y) / z - q.w) * q.ny) * px * q.trust;
    }
  }
  for (let j = 0; j < JOINTS.length; j++) for (let k = 0; k < 3; k++) out[n++] = pose[6 + j * 3 + k] * JOINTS[j][1][k];
  return n;
}
function refine(rig: Rig, a: Aim, rounds: number): { pose: Float64Array; error: number } {
  let pose = a.start.slice(), damp = 1e-2; const most = rig.points.length * 3 + (a.pulls?.length ?? 0) + JOINTS.length * 3, r = new Float64Array(most), q = new Float64Array(most), J = new Float64Array(most * DOF), sk = skeleton(rig, a.rest, pose);
  const sum = (x: Float64Array, n: number) => { let s = 0; for (let i = 0; i < n; i++) s += x[i] * x[i]; return s; };
  let n = residuals(rig, a, pose, sk, r), cost = sum(r, n);
  for (let it = 0; it < rounds; it++) {
    for (let d = 0; d < DOF; d++) { const h = 1e-4, keep = pose[d]; pose[d] = keep + h; residuals(rig, a, pose, sk, q); pose[d] = keep; for (let i = 0; i < n; i++) J[i * DOF + d] = (q[i] - r[i]) / h; }
    const A = new Float64Array(DOF * DOF), g = new Float64Array(DOF);
    for (let i = 0; i < n; i++) for (let c = 0; c < DOF; c++) { const x = J[i * DOF + c]; if (!x) continue; g[c] -= x * r[i]; for (let e = 0; e <= c; e++) A[c * DOF + e] += x * J[i * DOF + e]; }
    let better = false;
    for (let tries = 0; tries < 5; tries++) {
      const B = A.slice(); for (let c = 0; c < DOF; c++) B[c * DOF + c] += damp * (A[c * DOF + c] + 1e-3);
      const step = solve(B, g.slice(), DOF), next = pose.map((v, i) => v + step[i]); n = residuals(rig, a, next, sk, q); const now = sum(q, n);
      if (now < cost) { better = cost - now > cost * 1e-4; cost = now; pose = next; r.set(q); damp = Math.max(1e-6, damp * 0.3); break; } damp *= 5;
    }
    if (!better) break;
  }
  return { pose, error: Math.sqrt(cost / n) };
}
/** De pé, virado `yaw` radianos em relação à câmera. */
function standing(view: Pick<View, 'seen' | 'f'>, rest: Float32Array, rig: Rig, yaw: number): Float64Array {
  const pose = new Float64Array(DOF), { landmarks: L, width: w, height: h } = view.seen.body, c = Math.cos(yaw), s = Math.sin(yaw), R = mul([1, 0, 0, 0, -1, 0, 0, 0, -1], [c, 0, s, 0, 1, 0, -s, 0, c]);
  // matriz -> vetor de giro, estável também perto de meia-volta
  const t = Math.acos(Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2))); let a = [R[7] - R[5], R[2] - R[6], R[3] - R[1]], l = Math.hypot(...a);
  if (l < 1e-3) { a = [0, 1, 2].map((k) => Math.sqrt(Math.max(0, (R[k * 4] + 1) / 2))); if (R[1] + R[3] < 0) a[1] = -a[1]; if (R[2] + R[6] < 0) a[2] = -a[2]; l = Math.hypot(...a) || 1; }
  for (let k = 0; k < 3; k++) pose[k] = (a[k] / l) * t;
  const y = (i: number) => (L[i * 4 + 1] + L[i * 4 + 5]) / 2 * h, x = (L[23 * 4] + L[24 * 4]) / 2 * w, top = y(11), hip = y(23), tall = Math.abs(rest[rig.points[2] * 3 + 1] - rest[rig.points[12] * 3 + 1]), z = (view.f * tall) / Math.max(4, hip - top);
  pose[3] = ((x - w / 2) * z) / view.f; pose[4] = ((hip - h / 2) * z) / view.f; pose[5] = z; return pose;
}
export function poseOf(rig: Rig, view: View, rest: Float32Array): void {
  let best = { pose: view.pose, error: Infinity }, yaw = 0;
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, t = refine(rig, { view, rest, start: standing(view, rest, rig, a) }, 12); if (t.error < best.error) { best = t; yaw = a; } }
  const end = refine(rig, { view, rest, start: best.pose }, 30); view.pose = end.pose; view.error = end.error; view.yaw = yaw;
}

// ---- Forma ----
export interface Shape { phenotype: Phenotype; body: Float32Array; vertices: Float32Array; bones: Float32Array }
export function shapeOf(model: AnnyModel, phenotype: Phenotype): Shape { const body = bodyCoefficients(model, phenotype), e = evaluateShape(model, { body }); return { phenotype, body, vertices: e.vertices, bones: e.bones }; }
/** As proporções do corpo que melhor explicam as juntas de todas as fotos. Peso e músculo ficam para o contorno. */
export function fitShape(rig: Rig, views: View[], start: Phenotype, free: readonly (keyof Phenotype)[] = ['height', 'proportions', 'gender']): Shape {
  const now = { ...start }; let shape = shapeOf(rig.model, now);
  const cost = (s: Shape, keep: boolean) => { let sum = 0; for (const v of views) { const r = refine(rig, { view: v, rest: s.bones, start: v.pose }, 4); sum += r.error ** 2; if (keep) { v.pose = r.pose; v.error = r.error; } } return sum; };
  let best = cost(shape, true);
  for (const step of [0.2, 0.1]) for (const k of free) for (const d of [step, -step]) for (;;) { const p = { ...now, [k]: Math.min(phenotypeRange[k][1], Math.max(phenotypeRange[k][0], now[k] + d)) }; if (p[k] === now[k]) break; const s = shapeOf(rig.model, p), c = cost(s, false); if (c >= best * 0.995) break; best = c; now[k] = p[k]; shape = s; cost(s, true); }
  return shape;
}
/** Acerta de novo a pose, agora também pelo contorno da pele. */
export function repose(rig: Rig, view: View, rest: Float32Array, skin: Float32Array, pulls: Pull[]): void { const r = refine(rig, { view, rest, skin, pulls, start: view.pose }, 8); view.pose = r.pose; view.error = r.error; }
export { neutralPhenotype, phenotypeLabels };
export type { Kinds };
