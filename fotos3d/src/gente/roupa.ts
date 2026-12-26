import type { AnnyModel } from './aberto/model/anny.ts';
import { computeNormals } from './aberto/model/color-space.ts';
import type { View } from './corpo.ts';
import { draw, edges, gather, kindAt, moved, pose3, smoothField, Part, type Body } from './contorno.ts';

/** A roupa nasce do próprio corpo: onde as fotos mostram pano, uma casca solta da pele até o contorno da roupa. */
export interface Skin { joints: Uint8Array; weights: Uint8Array }
export interface Sheet extends Skin { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array }
export interface Dress { cloth: Float64Array; shell: Float32Array; shoes: 'nenhum' | 'chinelo' | 'fechado'; bare: Uint8Array }
export interface Atlas { uv: Float32Array; corner: Uint16Array }
export function parseAtlas(b: ArrayBuffer): Atlas { const [n, t] = new Uint32Array(b, 0, 2); return { uv: Float32Array.from(new Uint16Array(b, 8, n * 2), (v) => v / 65535), corner: new Uint16Array(b, 8 + n * 4, t * 3) }; }

/** Quanto cada ponto da pele é visto como pano (+1) ou pele (-1), somando as fotos em que ele aparece. */
function votes(model: AnnyModel, views: View[], bones: Float32Array, points: Float32Array, normals: Float32Array, loose: number, ask: (kind: number) => number): { aim: Float64Array; weight: Float64Array } {
  const n = model.vertexCount, aim = new Float64Array(n), weight = new Float64Array(n);
  for (const view of views) {
    const { P, N } = pose3(model, view, bones, points, normals), { w, h } = view.shot, { z } = draw(P, model.faces, view.f, w, h);
    for (let v = 0; v < n; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], d = P[v * 3 + 2], face = -(N[v * 3] * x + N[v * 3 + 1] * y + N[v * 3 + 2] * d) / Math.hypot(x, y, d); if (face < 0.25 || d < 0.1) continue;
      const u = w / 2 + (view.f * x) / d, q = h / 2 + (view.f * y) / d; if (u < 1 || q < 1 || u > w - 2 || q > h - 2 || z[Math.floor(q) * w + Math.floor(u)] < d - loose) continue;
      const a = ask(kindAt(view, u, q)); if (a === 0) continue; aim[v] += a * face * face; weight[v] += face * face;
    }
  }
  for (let v = 0; v < n; v++) if (weight[v]) aim[v] /= weight[v];
  return { aim, weight };
}

export function dress(model: AnnyModel, views: View[], body: Body, female: number): Dress {
  const { bones, rest, normals, part, net } = body, n = model.vertexCount, at = (b: string) => model.boneLabels.indexOf(b) * 3;
  const crotch = bones[at('upperleg01.L') + 1], knee = bones[at('lowerleg01.L') + 1], leg = crotch - knee, chest = bones[at('spine02') + 1];
  let points = rest, field = new Float64Array(n) as Float64Array;
  // Regra fixa: o personagem sai sempre vestido. O quadril é sempre pano, e o peito também em corpo feminino.
  const always = (v: number) => { const y = rest[v * 3 + 1], x = Math.abs(rest[v * 3]); if (part[v] === Part.arm || part[v] === Part.hand) return false; return (y < crotch + 0.35 * leg && y > crotch - 0.4 * leg && (part[v] === Part.leg || part[v] === Part.body)) || (female > 0.6 && part[v] === Part.body && x < 0.22 && Math.abs(y - chest) < 0.13); };
  let off: Float64Array = new Float64Array(n).fill(0.008), full: number[] = [];
  for (let round = 0; round < 3; round++) {
    const { aim, weight } = votes(model, views, bones, points, normals, 0.03, (k) => (k === 4 ? 1 : k === 2 || k === 3 ? -1 : 0));
    for (let v = 0; v < n; v++) { if (always(v)) { aim[v] = 1; weight[v] = Math.max(weight[v], 2); } if (part[v] === Part.head || part[v] === Part.hand || part[v] === Part.foot) { aim[v] = -1; weight[v] = 3; } }
    field = smoothField(net, aim, weight, 3.5, 1.2, 1e-4, field.slice(), 300);
    full = hems(model, body, field, aim, weight); if (female < 0.6) waist(body, field, aim, weight, crotch, chest); collar(body, field, aim, weight, bones.subarray(at('neck01'), at('neck01') + 3), chest);
    const nn = computeNormals(points, model.faces), all = views.flatMap((v, i) => edges(model, v, i, bones, points, nn, part, 0.12)).filter((e) => e.kind === 4 && field[e.v] > 0 && part[e.v] !== Part.head).map((e) => ({ ...e, trust: 1 / (1 + (e.gap / 0.12) ** 2) }));
    const g = gather(all, n, off); off = smoothField(net, g.aim, g.weight, 0.7, 0.35, 1e-4, off.slice(), 300);
    points = moved(rest, normals, off.map((o, v) => (field[v] > -0.95 ? Math.min(0.15, Math.max(0.006, o)) : 0.006)));
    hang(model, body, points, field);
    // cada perna fica do seu lado
    for (let v = 0; v < n; v++) if (part[v] === Part.leg) { const s = Math.sign(rest[v * 3]) || 1; if (points[v * 3] * s < 0.004) points[v * 3] = 0.004 * s; }
  }
  // calça comprida passa do tornozelo e cai sobre o calçado
  { const foot = bones[at('foot.L') + 1]; for (let v = 0; v < n; v++) if (part[v] === Part.leg && field[v] > -0.95 && full.includes(Math.sign(rest[v * 3]))) { const f = Math.min(1, Math.max(0, 1 - (rest[v * 3 + 1] - foot) / 0.16)); points[v * 3 + 1] -= 0.042 * f * f; } }
  // Pés: quase todo coberto é sapato; pele à mostra com outra coisa por baixo é chinelo
  const feet = votes(model, views, bones, rest, normals, 0.02, (k) => (k === 5 || k === 4 ? 1 : k === 2 ? -1 : 0)); let worn = 0, seen = 0; for (let v = 0; v < n; v++) if (part[v] === Part.foot && feet.weight[v]) { seen += feet.weight[v]; worn += feet.weight[v] * (feet.aim[v] > 0 ? 1 : 0); }
  const share = seen ? worn / seen : 0;
  return { cloth: field, shell: points, shoes: share > 0.72 ? 'fechado' : share > 0.12 ? 'chinelo' : 'nenhum', bare: new Uint8Array(n) };
}

/** Cós: uma linha só em volta do corpo, no lugar em que as fotos trocam pano por pele. Só vale quando o peito está à mostra. */
function waist({ rest, part }: Body, field: Float64Array, aim: Float64Array, weight: Float64Array, crotch: number, chest: number) {
  const list: number[][] = []; let up = 0, all = 0; for (let v = 0; v < part.length; v++) { const y = rest[v * 3 + 1]; if (part[v] !== Part.body && !(part[v] === Part.leg && y > crotch)) continue; const w = Math.min(1, weight[v]), a = Math.atan2(rest[v * 3], rest[v * 3 + 2]); list.push([y, Math.cos(a), Math.sin(a), aim[v], w, v, Math.cos(2 * a)]); if (y > chest - 0.05) { up += aim[v] * w; all += w; } }
  if (!all || up / all > -0.4) return; const score = (c: number[]) => { let t = 0; for (const q of list) t += q[4] * q[3] * Math.max(-1, Math.min(1, (c[0] + c[1] * q[1] + c[2] * q[2] + c[3] * q[6] - q[0]) / 0.012)); return t; };
  let best = -Infinity, cut = [0, 0, 0, 0]; for (let y = crotch; y < chest; y += 0.01) { const t = score([y, 0, 0, 0]); if (t > best) { best = t; cut = [y, 0, 0, 0]; } }
  for (const step of [0.03, 0.015, 0.008, 0.004]) for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) for (const e of [-1, 1]) { const c = cut.slice(); c[i] += e * step; if (i && Math.abs(c[i]) > 0.06) continue; const t = score(c); if (t > best) { best = t; cut = c; } }
  for (const q of list) if (q[0] > crotch + 0.04) field[q[5]] = Math.max(-1, Math.min(1, (cut[0] + cut[1] * q[1] + cut[2] * q[2] + cut[3] * q[6] - q[0]) / 0.045));
}
/** Gola: uma curva só em volta do pescoço, funda na frente se a foto mostrar decote. */
function collar({ rest, part }: Body, field: Float64Array, aim: Float64Array, weight: Float64Array, neck: ArrayLike<number>, chest: number) {
  const list: number[][] = []; let on = 0, all = 0; for (let v = 0; v < part.length; v++) { if (part[v] !== Part.body && part[v] !== Part.head) continue; const y = rest[v * 3 + 1], x = rest[v * 3], z = rest[v * 3 + 2]; if (part[v] === Part.body && Math.abs(y - chest) < 0.08) { on += aim[v] * weight[v]; all += weight[v]; } if (y < chest + 0.02 || y > neck[1] + 0.12 || Math.hypot(x, z - neck[2]) > 0.16) continue; const a = Math.atan2(x, z - neck[2]); list.push([y, Math.cos(a), Math.cos(2 * a), aim[v], Math.min(1, weight[v]) * (part[v] === Part.head ? 0.3 : 1), v]); }
  if (!all || on / all < 0.3 || list.length < 20) return; const at = (c: number[], q: number[]) => c[0] + c[1] * q[1] + c[2] * q[2], score = (c: number[]) => { let t = 0; for (const q of list) t += q[4] * q[3] * Math.max(-1, Math.min(1, (at(c, q) - q[0]) / 0.012)); return t - 40 * (Math.abs(c[1] + 0.02) + Math.abs(c[2])); };
  let best = -Infinity, cut = [neck[1], -0.02, 0]; for (let y = chest + 0.04; y < neck[1] + 0.08; y += 0.008) for (const f of [-0.06, -0.03, 0]) { const t = score([y, f, 0]); if (t > best) { best = t; cut = [y, f, 0]; } } for (const step of [0.015, 0.008, 0.004]) for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) for (const e of [-1, 1]) { const c = cut.slice(); c[i] += e * step; if (i && Math.abs(c[i]) > 0.09) continue; const t = score(c); if (t > best) { best = t; cut = c; } }
  for (const q of list) if (part[q[5]] === Part.body) field[q[5]] = Math.max(-1, Math.min(1, (at(cut, q) - q[0]) / 0.03));
}
/** Pano solto cai reto: abaixo da parte mais larga da coxa a perna da calça quase não afina, em vez de abraçar o joelho. Calça justa fica como está. */
function hang(model: AnnyModel, { bones, rest, part }: Body, points: Float32Array, field: Float64Array) {
  const at = (b: string) => { const i = model.boneLabels.indexOf(b) * 3; return [bones[i], bones[i + 1], bones[i + 2]]; }, A = 24, S = 0.02;
  for (const [s, sg] of [['L', 1], ['R', -1]] as const) {
    const a = at(`upperleg01.${s}`), b = at(`foot.${s}`), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), d = [0, 1, 2].map((k) => (b[k] - a[k]) / len), T = Math.ceil(len / S) + 1, sum = new Float64Array(A * T), num = new Float64Array(A * T), ids: { v: number; t: number; g: number; r: number; dir: number[]; c: number[] }[] = [];
    let loose = 0, n = 0; for (let v = 0; v < part.length; v++) {
      if (part[v] !== Part.leg || rest[v * 3] * sg <= 0 || field[v] < -0.95) continue; const p = [0, 1, 2].map((k) => points[v * 3 + k] - a[k]), t = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; if (t < 0.1 || t > len) continue;
      const c = [0, 1, 2].map((k) => a[k] + d[k] * t), o = [0, 1, 2].map((k) => points[v * 3 + k] - c[k]), r = Math.hypot(...o) || 1e-6, g = ((Math.atan2(o[0], o[2]) / 2 / Math.PI + 1) % 1) * A; ids.push({ v, t, g, r, dir: o.map((q) => q / r), c });
      const i = Math.min(T - 1, Math.floor(t / S)) * A + (Math.floor(g) % A); sum[i] += r; num[i]++; if (t > 0.2) { loose += Math.hypot(...[0, 1, 2].map((k) => points[v * 3 + k] - rest[v * 3 + k])); n++; }
    }
    if (!n || loose / n < 0.016) continue; const R = new Float64Array(A * T);
    for (let g = 0; g < A; g++) { let last = 0; for (let t = 0; t < T; t++) { let x = 0, m = 0; for (const e of [-1, 0, 1]) { const i = t * A + ((g + e + A) % A); x += sum[i]; m += num[i]; } last = m ? Math.max(x / m, last - 0.09 * S) : last; R[t * A + g] = last; } }
    for (let q = 0; q < 2; q++) { const o = R.slice(); for (let t = 0; t < T; t++) for (let g = 0; g < A; g++) R[t * A + g] = (o[t * A + ((g + 1) % A)] + o[t * A + ((g + A - 1) % A)] + 2 * o[t * A + g] + 2 * o[Math.max(0, t - 1) * A + g] + 2 * o[Math.min(T - 1, t + 1) * A + g]) / 8; }
    for (const { v, t, g, r, dir, c } of ids) { const y = Math.min(T - 1.001, Math.max(0, t / S - 0.5)), x = (g - 0.5 + A) % A, y0 = Math.floor(y), x0 = Math.floor(x), ty = y - y0, tx = x - x0, f = (b: number, e: number) => R[(y0 + b) * A + ((x0 + e) % A)], want = (f(0, 0) * (1 - tx) + f(0, 1) * tx) * (1 - ty) + (f(1, 0) * (1 - tx) + f(1, 1) * tx) * ty, ease = Math.min(1, Math.max(0, (t - 0.1) / 0.1)), to = r + Math.max(0, want - r) * ease; for (let k = 0; k < 3; k++) points[v * 3 + k] = c[k] + dir[k] * to; }
  }
}
/** Barra da calça e da manga: em vez da borda tremida das fotos, o plano que melhor separa pano de pele em cada braço e perna. */
function hems(model: AnnyModel, { bones, rest, part }: Body, field: Float64Array, aim: Float64Array, weight: Float64Array): number[] {
  const at = (b: string) => { const i = model.boneLabels.indexOf(b) * 3; return [bones[i], bones[i + 1], bones[i + 2]]; }, long: number[] = [];
  for (const [s, sg] of [['L', 1], ['R', -1]] as const) for (const [kind, from, to] of [[Part.leg, `upperleg01.${s}`, `foot.${s}`], [Part.arm, `upperarm01.${s}`, `wrist.${s}`]] as const) {
    const a = at(from), b = at(to), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), d = [0, 1, 2].map((k) => (b[k] - a[k]) / len), l = Math.hypot(d[2], d[1]) || 1, side = kind === Part.leg ? [1, 0, 0] : [0, d[2] / l, -d[1] / l], up = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]], list: number[][] = []; let on = 0, off = 0;
    for (let v = 0; v < part.length; v++) { if (part[v] !== kind || rest[v * 3] * sg <= 0) continue; const p = [0, 1, 2].map((k) => rest[v * 3 + k] - a[k]), dot = (q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; list.push([dot(d), dot(side), dot(up), aim[v], Math.min(1, weight[v]), v]); if (weight[v] > 0.05) { if (aim[v] > 0) on += Math.min(1, weight[v]); else off += Math.min(1, weight[v]); } }
    if (on < 12) continue; let best = -Infinity, cut = [len - 0.012, 0, 0]; const score = (c: number[]) => { let t = 0; for (const q of list) t += q[4] * q[3] * Math.max(-1, Math.min(1, (c[0] + c[1] * q[1] + c[2] * q[2] - q[0]) / 0.015)); return t; };
    if (off > 12) for (let c0 = 0.02; c0 < len - 0.012; c0 += 0.012) for (const c1 of [-0.2, 0, 0.2]) for (const c2 of [-0.3, 0, 0.3]) { const t = score([c0, c1, c2]); if (t > best) { best = t; cut = [c0, c1, c2]; } }
    if (off > 12) for (const step of [0.5, 0.25, 0.12]) for (let i = 0; i < 3; i++) for (const e of [-1, 1]) { const c = cut.slice(); c[i] += e * step * (i ? 0.25 : 0.01); const t = score(c); if (t > best) { best = t; cut = c; } }
    for (const q of list) { const h = cut[0] + cut[1] * q[1] + cut[2] * q[2] - q[0]; if (q[0] > 0.12 || kind === Part.arm) field[q[5]] = Math.max(-1, Math.min(1, h / 0.045)); }
    if (kind === Part.leg && cut[0] > len - 0.035) long.push(sg);
  }
  return long;
}

// ---- Malhas ----
export class Mesh {
  p: number[] = []; uv: number[] = []; j: number[] = []; w: number[] = []; i: number[] = []; from: [number, number, number][] = [];
  add(p: ArrayLike<number>, uv: ArrayLike<number>, sk: [number, number][]): number { const top = sk.filter((s) => s[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4), t = top.reduce((s, x) => s + x[1], 0) || 1; let left = 255; for (let k = 0; k < 4; k++) { const q = top[k]; const b = !q ? 0 : k === top.length - 1 ? left : Math.min(left, Math.round((q[1] / t) * 255)); left -= b; this.j.push(b ? q[0] : 0); this.w.push(b); } this.p.push(p[0], p[1], p[2]); this.uv.push(uv[0], uv[1]); return this.p.length / 3 - 1; }
  sheet(): Sheet { const positions = Float32Array.from(this.p), indices = Uint32Array.from(this.i); return { positions, normals: welded(positions, indices), uvs: Float32Array.from(this.uv), joints: Uint8Array.from(this.j), weights: Uint8Array.from(this.w), indices }; }
}
/** Direção da luz somada por posição, para a costura da textura não aparecer como quina. */
export function welded(p: Float32Array, idx: ArrayLike<number>): Float32Array {
  const key = new Map<string, number>(), id = new Int32Array(p.length / 3); for (let v = 0; v < id.length; v++) { const k = `${Math.round(p[v * 3] * 2e4)},${Math.round(p[v * 3 + 1] * 2e4)},${Math.round(p[v * 3 + 2] * 2e4)}`; let i = key.get(k); if (i === undefined) key.set(k, (i = key.size)); id[v] = i; }
  const s = new Float64Array(key.size * 3); for (let t = 0; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; for (const q of [idx[t], idx[t + 1], idx[t + 2]]) for (let k = 0; k < 3; k++) s[id[q] * 3 + k] += n[k]; }
  const o = new Float32Array(p.length); for (let v = 0; v < id.length; v++) { const i = id[v] * 3, l = Math.hypot(s[i], s[i + 1], s[i + 2]) || 1; for (let k = 0; k < 3; k++) o[v * 3 + k] = s[i + k] / l; } return o;
}
export const skinAt = (model: AnnyModel, v: number): [number, number][] => [0, 1, 2, 3].map((s) => [model.skinJoints[v * 4 + s], model.skinWeights[v * 4 + s]]);

/** Recorta a casca na linha em que o pano acaba e dá espessura à barra. */
export function garment(model: AnnyModel, atlas: Atlas, body: Body, d: Dress): Sheet {
  const m = new Mesh(), { shell, cloth } = d, made = new Map<string, number>(), rim: [number, number][] = [], F = model.faces, solid = atlas.corner;
  const vert = (a: number, ua: number, b: number, ub: number, t: number) => {
    const key = t === 0 ? `${a}/${ua}` : a < b ? `${a}/${ua}-${b}/${ub}` : `${b}/${ub}-${a}/${ua}`; const old = made.get(key); if (old !== undefined) return old;
    const mix = (x: ArrayLike<number>, i: number, j: number) => x[i] * (1 - t) + x[j] * t, sk = [...skinAt(model, a).map(([j, w]) => [j, w * (1 - t)] as [number, number])]; if (t) for (const [j, w] of skinAt(model, b)) { const s = sk.find((q) => q[0] === j); if (s) s[1] += w * t; else sk.push([j, w * t]); }
    const id = m.add([0, 1, 2].map((k) => mix(shell, a * 3 + k, b * 3 + k)), [mix(atlas.uv, ua * 2, ub * 2), mix(atlas.uv, ua * 2 + 1, ub * 2 + 1)], sk); m.from[id] = [a, b, t]; made.set(key, id); return id;
  };
  for (let t = 0; t < F.length; t += 3) {
    if (solid[t] === 65535) continue; const poly: number[] = [], cut: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = F[t + k], b = F[t + ((k + 1) % 3)], ua = solid[t + k], ub = solid[t + ((k + 1) % 3)], fa = cloth[a], fb = cloth[b];
      if (fa > 0) poly.push(vert(a, ua, a, ua, 0)); if (fa > 0 !== fb > 0) { const id = a < b ? vert(a, ua, b, ub, fa / (fa - fb)) : vert(b, ub, a, ua, fb / (fb - fa)); poly.push(id); cut.push(id); }
    }
    for (let k = 2; k < poly.length; k++) m.i.push(poly[0], poly[k - 1], poly[k]);
    if (cut.length === 2) { const i = poly.indexOf(cut[0]), j = poly.indexOf(cut[1]); rim.push((i + 1) % poly.length === j ? [cut[0], cut[1]] : [cut[1], cut[0]]); }
  }
  // barra: dobra para dentro até quase tocar a pele e volta para cima, fechando a visão por baixo
  const inner = new Map<number, number>(), low = (id: number) => { const o = inner.get(id); if (o !== undefined) return o; const [a, b, t] = m.from[id], sk = [0, 1, 2, 3].map((s) => [m.j[id * 4 + s], m.w[id * 4 + s]] as [number, number]); const p = [0, 1, 2].map((k) => { const skin = body.rest[a * 3 + k] * (1 - t) + body.rest[b * 3 + k] * t, nn = body.normals[a * 3 + k] * (1 - t) + body.normals[b * 3 + k] * t; return skin + nn * 0.002; }); const i = m.add(p, [m.uv[id * 2], m.uv[id * 2 + 1]], sk); m.from[i] = [a, b, t]; inner.set(id, i); return i; };
  for (const [a, b] of rim) { const c = low(a), e = low(b); m.i.push(b, a, c, b, c, e); }
  return m.sheet();
}
