import type { AnnyModel } from './aberto/model/anny.ts';
import { clipRig } from './aberto/model/arm-room.ts';
import { buildClip } from './aberto/model/clips.ts';

/** Animações: parado respirando, acenar e andar. Os giros são locais de cada osso, a partir do repouso com os braços abertos. */
type Q = [number, number, number, number];
export interface Clip { name: string; times: number[]; tracks: { bone: string; turn?: number[][]; move?: number[][] }[] }
const D = Math.PI / 360, axis = (x: number, y: number, z: number, deg: number): Q => { const s = Math.sin(deg * D); return [x * s, y * s, z * s, Math.cos(deg * D)]; };
const mul = (a: Q, b: Q): Q => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];

export function clipsOf(model: AnnyModel, points: Float32Array, bones: Float32Array): Clip[] {
  const rig = clipRig(model, points, bones), idle = buildClip('idle', rig), wave = buildClip('wave', rig), own = (c: typeof idle, name: string): Clip => ({ name, times: c.times, tracks: c.tracks.map((t) => ({ bone: t.bone, turn: t.rotations })) });
  return [own(idle, 'parado'), walk(rig.loweredArm, idle, model, points, bones), own(wave, 'acenar')].map((c) => { const f = fingers(model, bones, c.name === 'acenar' ? 'R' : ''), names = new Set(f.map((t) => t.bone)); return { ...c, tracks: [...c.tracks.filter((t) => !names.has(t.bone)), ...f.map((t) => ({ bone: t.bone, turn: c.times.map(() => t.turn) }))] }; });
}
/** Mão solta: dedos juntos e meio dobrados para a palma. A mão que acena (`open`) fica quase aberta. */
function fingers(model: AnnyModel, bones: Float32Array, open: string): { bone: string; turn: Q }[] {
  type V = number[]; const at = (b: string): V | null => { const i = model.boneLabels.indexOf(b); return i < 0 ? null : [bones[i * 3], bones[i * 3 + 1], bones[i * 3 + 2]]; }, sub = (a: V, b: V) => a.map((v, k) => v - b[k]), unit = (a: V) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a: V, b: V) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], out: { bone: string; turn: Q }[] = [];
  for (const s of ['L', 'R']) {
    const p = (f: number, k: number) => at(`finger${f}-${k}.${s}`); if (!p(2, 1) || !p(5, 1) || !p(3, 3)) continue; const mid = unit(sub(p(3, 3)!, p(3, 1)!)), palm = unit(cross(mid, sub(p(5, 1)!, p(2, 1)!)).map((v) => (s === 'L' ? -v : v))), much = s === open ? 0.35 : 1;
    for (let f = 1; f <= 5; f++) { if (!p(f, 1) || !p(f, 3)) continue; const d = unit(sub(p(f, 3)!, p(f, 1)!)), bend = unit(cross(d, palm)), flat = Math.asin(Math.max(-1, Math.min(1, dot(cross(d, mid), palm)))) / Math.PI * 180, deg = f === 1 ? [6, 10, 12] : [16 + 2 * f, 20 + 2 * f, 12]; for (let k = 1; k <= 3; k++) { const curl = axis(bend[0], bend[1], bend[2], deg[k - 1] * much); out.push({ bone: `finger${f}-${k}.${s}`, turn: k === 1 ? mul(curl, axis(palm[0], palm[1], palm[2], flat * (f === 1 ? 0.3 : 0.7) * much)) : curl }); } }
  }
  return out;
}
/** Um passo com cada perna por ciclo. Positivo em X leva a perna para trás (a frente do corpo é +Z). */
function walk(arm: number, idle: { tracks: { bone: string; rotations: number[][] }[] }, model: AnnyModel, points: Float32Array, bones: Float32Array): Clip {
  const N = 24, T = 1.06, times = Array.from({ length: N + 1 }, (_, i) => (i * T) / N), tracks: Clip['tracks'] = [], add = (bone: string, f: (p: number) => Q) => tracks.push({ bone, turn: times.map((_, i) => f(i / N)) });
  // Curvas medidas de caminhada (quadril, joelho, tornozelo), em graus, do toque do calcanhar ao próximo
  const at = (k: number[], p: number) => { const x = (((p % 1) + 1) % 1) * k.length, i = Math.floor(x), t = x - i, g = (j: number) => k[(i + j + k.length) % k.length]; return g(0) + (t / 2) * (g(1) - g(-1) + t * (2 * g(-1) - 5 * g(0) + 4 * g(1) - g(2) + t * (3 * (g(0) - g(1)) + g(2) - g(-1)))); };
  const hip = [25, 22, 14, 6, -2, -8, -6, 8, 21, 27], knee = [6, 14, 17, 12, 7, 9, 28, 56, 48, 16], foot = [2, -5, 2, 6, 9, 8, -10, -4, 2, 3], elbow = (s: 'L' | 'R') => (idle.tracks.find((t) => t.bone === `lowerarm01.${s}`)?.rotations[0] ?? [0, 0, 0, 1]) as Q;
  for (const s of ['L', 'R'] as const) {
    const o = s === 'L' ? 0 : 0.5, m = s === 'L' ? -1 : 1, W = 2 * Math.PI;
    add(`upperleg01.${s}`, (p) => mul(axis(1, 0, 0, -at(hip, p + o)), axis(0, 0, 1, m * 3.5))); add(`lowerleg01.${s}`, (p) => axis(1, 0, 0, at(knee, p + o) - 4)); add(`foot.${s}`, (p) => mul(axis(1, 0, 0, -at(foot, p + o)), axis(0, 0, 1, -m * 2)));
    add(`upperarm01.${s}`, (p) => mul(axis(1, 0, 0, 16 * Math.cos(W * (p + o)) + 4), axis(0, 0, 1, m * arm))); add(`lowerarm01.${s}`, (p) => mul(axis(1, 0, 0, -8 + 8 * Math.cos(W * (p + o))), elbow(s)));
  }
  const W = 2 * Math.PI; add('spine05', (p) => mul(axis(0, 1, 0, -4 * Math.cos(W * p)), axis(1, 0, 0, 2))); add('spine02', (p) => axis(0, 1, 0, 7 * Math.cos(W * p))); add('neck01', (p) => axis(0, 1, 0, -3 * Math.cos(W * p)));
  // o quadril sobe e desce o tanto que deixa o pé de apoio sempre no chão, sem afundar nem flutuar
  const spin = (q: number[], p: number[], c: number[]) => { const v = p.map((x, k) => x - c[k]), [x, y, z, w] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + y * t[2] - z * t[1] + c[0], v[1] + w * t[1] + z * t[0] - x * t[2] + c[1], v[2] + w * t[2] + x * t[1] - y * t[0] + c[2]]; };
  let floor = Infinity; for (let v = 1; v < points.length; v += 3) floor = Math.min(floor, points[v]);
  const legs = ['L', 'R'].map((s) => { const joints = ['foot', 'lowerleg01', 'upperleg01'].map((b) => { const i = model.boneLabels.indexOf(`${b}.${s}`); return { c: [bones[i * 3], bones[i * 3 + 1], bones[i * 3 + 2]], turn: tracks.find((t) => t.bone === `${b}.${s}`)!.turn! }; }), sole: number[][] = []; for (let v = 0; v < points.length; v += 3) if (points[v + 1] < floor + 0.02 && points[v] * (s === 'L' ? 1 : -1) > 0) sole.push([points[v], points[v + 1], points[v + 2]]); return { joints, sole }; });
  const lift = times.map((_, i) => { let low = Infinity; for (const { joints, sole } of legs) for (const p of sole) low = Math.min(low, joints.reduce((q, j) => spin(j.turn[i], q, j.c), p)[1]); return floor - low; });
  tracks.push({ bone: 'root', move: times.map((_, i) => [0.012 * Math.sin(W * (i / N)), lift[i], 0]) });
  return { name: 'andar', times, tracks };
}
