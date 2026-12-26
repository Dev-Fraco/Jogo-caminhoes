import type { AnnyModel, Phenotype } from './aberto/model/anny.ts';
import { computeNormals } from './aberto/model/color-space.ts';
import { posed, repose, shapeOf as baseShape, skeleton, type Pull, type Rig, type Shape, type View } from './corpo.ts';

/** Do corpo-base ao corpo da foto: mede a distância entre o contorno dos dois e empurra a pele (e a roupa) até encostar. */
export interface Drawn { z: Float32Array; tri: Int32Array; P: Float32Array; N: Float32Array }
export function draw(P: Float32Array, faces: ArrayLike<number>, f: number, w: number, h: number, grow = 1): { z: Float32Array; tri: Int32Array } {
  w = Math.round(w * grow); h = Math.round(h * grow); f *= grow; const z = new Float32Array(w * h).fill(1e9), tri = new Int32Array(w * h).fill(-1);
  for (let t = 0; t < faces.length; t += 3) {
    const a = faces[t] * 3, b = faces[t + 1] * 3, c = faces[t + 2] * 3, za = P[a + 2], zb = P[b + 2], zc = P[c + 2]; if (za < 0.1 || zb < 0.1 || zc < 0.1) continue;
    const ax = w / 2 + (f * P[a]) / za, ay = h / 2 + (f * P[a + 1]) / za, bx = w / 2 + (f * P[b]) / zb, by = h / 2 + (f * P[b + 1]) / zb, cx = w / 2 + (f * P[c]) / zc, cy = h / 2 + (f * P[c + 1]) / zc, A = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(A) < 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5 - ax, py = y + 0.5 - ay, m = (px * (cy - ay) - py * (cx - ax)) / A, n = ((bx - ax) * py - (by - ay) * px) / A; if (m < 0 || n < 0 || m + n > 1) continue; const d = za + m * (zb - za) + n * (zc - za), i = y * w + x; if (d < z[i]) { z[i] = d; tri[i] = t / 3; } }
  }
  return { z, tri };
}
/** O que há num ponto da foto: a classe da IA dentro do recorte. O que a pessoa segura (classe 5 longe dos pés) não conta. */
export function kindAt(view: View, x: number, y: number): number {
  const { kinds: k, body } = view.seen, u = Math.floor((x - k.x) / k.step), v = Math.floor((y - k.y) / k.step); if (u < 0 || v < 0 || u >= k.w || v >= k.h) return 0;
  const c = k.of[v * k.w + u]; if (c !== 5) return c;
  const L = body.landmarks; for (const j of [27, 28, 29, 30, 31, 32]) if (Math.hypot(x - L[j * 4] * body.width, y - L[j * 4 + 1] * body.height) < 0.09 * view.seen.box[3]) return 5;
  return 0;
}
/** Uma medida do contorno: o ponto da pele, quanto falta (metros, para fora) e o que há na foto naquela borda. */
export interface Edge { v: number; gap: number; kind: number; view: number; trust: number; pull: Pull }

const ARM = /^(upperarm|lowerarm|wrist|finger|metacarpal|shoulder01|clavicle)/, HAND = /^(wrist|finger|metacarpal)/, HEAD = /^(head|neck0[23]|jaw|eye|tongue|oris|orbicularis|levator|risorius|special|temporalis|oculi)/, FOOT = /^(foot|toe)/;
export const Part = { body: 0, arm: 1, hand: 2, head: 3, foot: 4, leg: 5 } as const;
export function partsOf(model: AnnyModel): Uint8Array {
  return Uint8Array.from({ length: model.vertexCount }, (_, v) => { const n = model.boneLabels[model.skinJoints[v * 4]]; return HAND.test(n) ? Part.hand : ARM.test(n) ? Part.arm : HEAD.test(n) ? Part.head : FOOT.test(n) ? Part.foot : /^(upperleg|lowerleg)/.test(n) ? Part.leg : Part.body; });
}
export function pose3(model: AnnyModel, view: View, rest: Float32Array, points: Float32Array, normals: Float32Array): { P: Float32Array; N: Float32Array } {
  const sk = skeleton({ model, ...view.rig! } as Rig, rest, view.pose); return { P: posed(model, sk, rest, points, model.skinJoints, model.skinWeights), N: posed(model, sk, rest, normals, model.skinJoints, model.skinWeights, true) };
}
export function edges(model: AnnyModel, view: View, index: number, rest: Float32Array, points: Float32Array, normals: Float32Array, part: Uint8Array, reach = 0.075): Edge[] {
  const { P, N } = pose3(model, view, rest, points, normals), { w, h } = view.shot, f = view.f, { tri } = draw(P, model.faces, f, w, h), tall = view.seen.box[3], out: Edge[] = [];
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && tri[Math.floor(y) * w + Math.floor(x)] >= 0;
  for (let v = 0; v < part.length; v++) {
    if (part[v] === Part.hand) continue; const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], l = Math.hypot(x, y, z), nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2], nl = Math.hypot(nx, ny, nz) || 1; if (z < 0.1) continue;
    if (Math.abs((nx * x + ny * y + nz * z) / l / nl) > 0.22) continue;
    const u = w / 2 + (f * x) / z, q = h / 2 + (f * y) / z, s = Math.hypot(nx, ny) || 1, a = nx / s, b = ny / s; if (u < 4 || q < 4 || u > w - 5 || q > h - 9 || on(u + a * 3.5, q + b * 3.5) || !on(u - a * 3.5, q - b * 3.5)) continue;
    const most = tall * (part[v] === Part.arm ? reach * 0.45 : part[v] === Part.foot || part[v] === Part.head ? reach * 0.5 : reach); let g = 0;
    const has = (d: number) => kindAt(view, u + a * d, q + b * d) > 0;
    if (has(0)) { while (g < most && has(g + 1)) g++; if (g >= most) continue; g += 0.5; } else { while (g > -most && !has(g - 1)) g--; if (g <= -most) continue; g -= 0.5; }
    const ex = u + a * g, ey = q + b * g; if (ex < 3 || ey < 3 || ex > w - 4 || ey > h - 6) continue;
    const kind = kindAt(view, ex - a * 4, ey - b * 4) || kindAt(view, ex - a * 2, ey - b * 2);
    out.push({ v, gap: (g * z) / f, kind, view: index, trust: 1, pull: { v, u: ex, w: ey, nx: a, ny: b, trust: 0.35 } });
  }
  return out;
}

// ---- Campo suave sobre a malha ----
export interface Net { start: Uint32Array; next: Uint32Array; twin: Int32Array }
export function netOf(model: AnnyModel, rest: Float32Array): Net {
  const n = model.vertexCount, F = model.faces, sets = Array.from({ length: n }, () => new Set<number>());
  for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) { const a = F[t + k], b = F[t + ((k + 1) % 3)]; sets[a].add(b); sets[b].add(a); }
  const start = new Uint32Array(n + 1); for (let v = 0; v < n; v++) start[v + 1] = start[v] + sets[v].size; const next = new Uint32Array(start[n]); sets.forEach((s, v) => { let i = start[v]; for (const b of s) next[i++] = b; });
  // o par de cada ponto do outro lado do corpo
  const cell = new Map<string, number[]>(), key = (x: number, y: number, z: number) => `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`; for (let v = 0; v < n; v++) { const k = key(rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]); const c = cell.get(k); if (c) c.push(v); else cell.set(k, [v]); }
  const twin = new Int32Array(n).fill(-1);
  for (let v = 0; v < n; v++) { const x = -rest[v * 3], y = rest[v * 3 + 1], z = rest[v * 3 + 2]; let best = 0.006; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const b of cell.get(key(x + i / 100, y + j / 100, z + k / 100)) ?? []) { const d = Math.hypot(rest[b * 3] - x, rest[b * 3 + 1] - y, rest[b * 3 + 2] - z); if (d < best) { best = d; twin[v] = b; } } }
  return { start, next, twin };
}
/** Acha o campo mais liso que passa perto das medidas (gradiente conjugado). `mirror` puxa os dois lados do corpo para o mesmo valor. */
export function smoothField(net: Net, aim: Float64Array, weight: Float64Array, stiff: number, mirror: number, rest: number, x = new Float64Array(aim.length), rounds = 160): Float64Array {
  const n = aim.length, r = new Float64Array(n), p = new Float64Array(n), Ap = new Float64Array(n), diag = new Float64Array(n);
  const A = (a: Float64Array, o: Float64Array) => { for (let v = 0; v < n; v++) { let s = (weight[v] + rest) * a[v]; const x0 = a[v]; for (let i = net.start[v]; i < net.start[v + 1]; i++) s += stiff * (x0 - a[net.next[i]]); const t = net.twin[v]; if (t >= 0 && t !== v) { s += mirror * (x0 - a[t]); } o[v] = s; } };
  for (let v = 0; v < n; v++) diag[v] = weight[v] + rest + stiff * (net.start[v + 1] - net.start[v]) + mirror; A(x, Ap); let rz = 0; for (let v = 0; v < n; v++) { r[v] = weight[v] * aim[v] - Ap[v]; p[v] = r[v] / diag[v]; rz += r[v] * p[v]; }
  const first = rz; for (let k = 0; k < rounds && rz > first * 1e-7; k++) { A(p, Ap); let pa = 0; for (let v = 0; v < n; v++) pa += p[v] * Ap[v]; const al = rz / pa; let nz = 0; for (let v = 0; v < n; v++) { x[v] += al * p[v]; r[v] -= al * Ap[v]; nz += (r[v] * r[v]) / diag[v]; } const be = nz / rz; rz = nz; for (let v = 0; v < n; v++) p[v] = r[v] / diag[v] + be * p[v]; }
  return x;
}
/** Junta as medidas de todas as fotos por ponto, dando menos peso às que fogem das vizinhas. */
export function gather(list: Edge[], n: number, now: Float64Array): { aim: Float64Array; weight: Float64Array } {
  const aim = new Float64Array(n), weight = new Float64Array(n); for (const e of list) { aim[e.v] += (now[e.v] + e.gap) * e.trust; weight[e.v] += e.trust; } for (let v = 0; v < n; v++) if (weight[v]) aim[v] /= weight[v]; return { aim, weight };
}

/** Pontos do bico do peito na malha. */
const NIPPLE = [1762, 8432];
/** Corpo masculino mais cheio vinha com seios: alisa só essa região. */
function flatten(model: AnnyModel, s: Shape, chest: Float32Array, much: number): Shape {
  const F = model.faces, n = model.vertexCount, V = s.vertices, near: number[][] = Array.from({ length: n }, () => []); for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) if (chest[F[t + k]] > 0.02) near[F[t + k]].push(F[t + ((k + 1) % 3)]);
  for (let it = 0; it < 140; it++) for (let v = 0; v < n; v++) { if (chest[v] < 0.02) continue; const g = Math.min(1, chest[v] * 1.5) * 0.8 * much, l = near[v]; if (!g || !l.length) continue; for (let k = 0; k < 3; k++) { let a = 0; for (const b of l) a += V[b * 3 + k]; V[v * 3 + k] += g * (a / l.length - V[v * 3 + k]); } } return s;
}
export interface Body { shape: Shape; rest: Float32Array; bones: Float32Array; normals: Float32Array; off: Float64Array; part: Uint8Array; net: Net; miss: number }
/** Corpo sob medida: gordura e músculo primeiro, depois o empurrão fino, com a pose acompanhando. */
export function fitBody(rig: Rig, views: View[], phenotype: Phenotype, say: (f: number) => void = () => {}): Body {
  const { model } = rig, part = partsOf(model); for (const v of views) v.rig = { share: rig.share, part: rig.part, points: rig.points, ids: rig.ids, trust: rig.trust };
  const measure = (points: Float32Array, bones: Float32Array, normals: Float32Array) => views.map((v, i) => edges(model, v, i, bones, points, normals, part));
  // a pele não pode ficar para fora da roupa; para dentro, pode
  const cost = (all: Edge[][]) => { let s = 0, w = 0; for (const l of all) for (const e of l) { if (part[e.v] === Part.head || part[e.v] === Part.foot) continue; const g = e.kind === 2 ? e.gap : e.kind === 4 ? Math.min(0, e.gap - 0.008) : 0, a = Math.min(Math.abs(g), 0.05); s += a * a; w += e.kind === 2 ? 1 : 0.2; } return s / Math.max(1, w); };
  const shape0 = baseShape(model, phenotype).vertices, chest = Float32Array.from({ length: model.vertexCount }, (_, v) => (part[v] === Part.body ? Math.max(...NIPPLE.map((c) => Math.exp(-(((shape0[v * 3] - shape0[c * 3]) ** 2 + (shape0[v * 3 + 1] - shape0[c * 3 + 1] + 0.02) ** 2 + (shape0[v * 3 + 2] - shape0[c * 3 + 2]) ** 2) / 0.0085)))) : 0)), shapeOf = (m: AnnyModel, p: Phenotype): Shape => (p.gender > 0.4 ? flatten(m, baseShape(m, p), chest, Math.min(1, (p.gender - 0.4) / 0.25)) : baseShape(m, p));
  const now = { ...phenotype }; let shape = shapeOf(model, now), best = cost(measure(shape.vertices, shape.bones, computeNormals(shape.vertices, model.faces)));
  for (const step of [0.25, 0.1]) for (const k of ['weight', 'muscle'] as const) for (const d of [step, -step]) for (;;) { const p = { ...now, [k]: Math.min(k === 'weight' ? 0.7 : 1, Math.max(0, now[k] + d)) }; if (p[k] === now[k]) break; const s = shapeOf(model, p), c = cost(measure(s.vertices, s.bones, computeNormals(s.vertices, model.faces))); if (c >= best) break; best = c; now[k] = p[k]; shape = s; }
  say(0.4);
  const net = netOf(model, shape.vertices), base = shape.vertices, n = model.vertexCount, bn = computeNormals(base, model.faces); let off: Float64Array = new Float64Array(n), rest = base, normals = bn;
  for (let it = 0; it < 5; it++) {
    const all = measure(rest, shape.bones, normals);
    views.forEach((v, i) => repose(rig, v, shape.bones, rest, all[i].filter((e) => e.kind === 2 && part[e.v] !== Part.head && Math.abs(e.gap) < 0.04).map((e) => e.pull)));
    const list = measure(rest, shape.bones, normals).flat().filter((e) => part[e.v] !== Part.head && part[e.v] !== Part.foot && (e.kind === 2 || (e.kind === 4 && e.gap < 0.008))).map((e) => ({ ...e, gap: e.kind === 4 ? e.gap - 0.008 : e.gap, trust: (e.kind === 4 ? 0.3 : 1) / (1 + (e.gap / 0.03) ** 2) }));
    const { aim, weight } = gather(list, n, off); off = smoothField(net, aim, weight, 2.5, 0.8, 0.002, off.slice());
    for (let v = 0; v < n; v++) if (part[v] === Part.head || part[v] === Part.hand || part[v] === Part.foot) off[v] *= 0.2;
    rest = moved(base, bn, off); normals = computeNormals(rest, model.faces); say(0.4 + 0.12 * (it + 1));
  }
  const end = measure(rest, shape.bones, normals).flat().filter((e) => e.kind === 2 && part[e.v] !== Part.head); return { shape, rest, bones: shape.bones, normals, off, part, net, miss: end.reduce((s, e) => s + Math.abs(e.gap), 0) / Math.max(1, end.length) };
}
export function moved(base: Float32Array, normals: Float32Array, off: ArrayLike<number>): Float32Array { const o = base.slice(); for (let v = 0; v < off.length; v++) for (let k = 0; k < 3; k++) o[v * 3 + k] += normals[v * 3 + k] * off[v]; return o; }
