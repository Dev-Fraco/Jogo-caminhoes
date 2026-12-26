import type { AnnyModel } from './aberto/model/anny.ts';
import type { Pixels } from './aberto/likeness/codec.ts';
import { Part, type Body } from './contorno.ts';
import type { Source, Paint } from './pintura.ts';
import { Mesh, type Dress, type Sheet } from './roupa.ts';

/** O que a pessoa calça: chinelo de dedo (sola e tiras) ou sapato fechado (casca do pé e sola). */
export interface Shoe { name: string; sheet: Sheet; color?: number[]; pixels?: Pixels }
export interface Feet { pieces: Shoe[]; hide: Uint8Array; paint: (sources: Source[], gains: number[][], tone: number[], project: (s: Sheet, src: Source[], size: number) => Paint) => void }
type P2 = [number, number];
function hull(p: P2[]): P2[] { const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: P2[]) => { const o: P2[] = []; for (const q of l) { while (o.length > 1) { const [a, b] = [o[o.length - 2], o[o.length - 1]]; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) <= 0) o.pop(); else break; } o.push(q); } o.pop(); return o; }; return [...half(s), ...half([...s].reverse())]; }

export function footwear(model: AnnyModel, body: Body, wear: Dress): Feet {
  const { rest, bones, part, normals } = body, hide = new Uint8Array(model.vertexCount), pieces: Shoe[] = [], none: Feet = { pieces, hide, paint: () => {} }; if (wear.shoes === 'nenhum') return none;
  const sole = new Mesh(), up = new Mesh(), bed = new Mesh(), top = new Mesh(), at = (n: string) => { const i = model.boneLabels.indexOf(n); return i < 0 ? null : [bones[i * 3], bones[i * 3 + 1], bones[i * 3 + 2]]; }, closed = wear.shoes === 'fechado';
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? 1 : -1, ids: number[] = []; for (let v = 0; v < model.vertexCount; v++) if (part[v] === Part.foot && rest[v * 3] * s > 0) ids.push(v); if (!ids.length) continue;
    const ankle = at(`foot.${side}`)!, floor = Math.min(...ids.map((v) => rest[v * 3 + 1])), low = ids.filter((v) => rest[v * 3 + 1] < floor + 0.045 && rest[v * 3 + 1] < ankle[1]), out = hull(low.map((v) => [rest[v * 3], rest[v * 3 + 2]])), cx = out.reduce((a, p) => a + p[0], 0) / out.length, cz = out.reduce((a, p) => a + p[1], 0) / out.length;
    // contorno da sola por ângulo, alisado e com folga
    const N = 48, ray = Array.from({ length: N }, (_, i) => { const a = (i / N) * 2 * Math.PI, dx = Math.sin(a), dz = Math.cos(a); let r = 0; for (let k = 0; k < out.length; k++) { const p = out[k], q = out[(k + 1) % out.length], ex = q[0] - p[0], ez = q[1] - p[1], det = dx * ez - dz * ex; if (Math.abs(det) < 1e-12) continue; const t = ((p[0] - cx) * ez - (p[1] - cz) * ex) / det, u = ((p[0] - cx) * dz - (p[1] - cz) * dx) / det; if (t > 0 && u >= 0 && u <= 1) r = Math.max(r, t); } return r; }), r = ray.map((_, i) => (ray[(i + N - 1) % N] + 2 * ray[i] + ray[(i + 1) % N]) / 4 + (closed ? 0.009 : 0.006));
    const [foot, toe] = [model.boneLabels.indexOf(`foot.${side}`), model.boneLabels.indexOf(`toe2-1.${side}`)], ball = at(`toe2-1.${side}`)!, bend = (z: number): [number, number][] => { const f = Math.min(1, Math.max(0, (z - ball[2] + 0.02) / 0.05)); return [[foot, 1 - f], [toe, f]]; }, thick = closed ? 0.024 : 0.017, base = floor + (closed ? 0.006 : 0.0015);
    // perfil da sola: tampo, quina arredondada, lateral, fundo
    const rows: [number, number][] = [[0, base], [0.55, base], [1 - 0.012, base + 0.0005], [1, base - 0.003], [1.01, base - thick * 0.5], [1, base - thick + 0.003], [1 - 0.03, base - thick], [0, base - thick]], ring = ([k, y]: [number, number], m: Mesh) => r.map((d, i) => { const a = (i / N) * 2 * Math.PI, x = cx + Math.sin(a) * d * k, z = cz + Math.cos(a) * d * k; return m.add([x, y, z], [0.5 + ((x - cx) / 0.36) * 0.9, 0.5 - ((z - cz) / 0.36) * 0.9], bend(z)); });
    for (const [m, set] of [[bed, rows.slice(0, 4)], [sole, rows.slice(3)]] as const) { const grid = set.map((q) => ring(q, m)); for (let j = 1; j < grid.length; j++) for (let i = 0; i < N; i++) { const k = (i + 1) % N, [a, b, c, d] = [grid[j - 1][i], grid[j - 1][k], grid[j][i], grid[j][k]]; m.i.push(a, c, b, b, c, d); } }
    if (closed) {
      // sapato fechado: a parede sobe da sola quase reta e vai fechando até o colarinho em volta do tornozelo
      const high = ankle[1] + 0.022, ring = [0, 1, 2, 3].map(() => 0); let ax = 0, az = 0, n = 0; const near: number[] = []; for (let v = 0; v < model.vertexCount; v++) if (rest[v * 3] * s > 0 && Math.abs(rest[v * 3 + 1] - high) < 0.012 && Math.hypot(rest[v * 3] - ankle[0], rest[v * 3 + 2] - ankle[2]) < 0.09) { near.push(v); ax += rest[v * 3]; az += rest[v * 3 + 2]; n++; } ax = n ? ax / n : ankle[0]; az = n ? az / n : ankle[2]; for (const v of near) { ring[0] = Math.max(ring[0], Math.abs(rest[v * 3] - ax)); ring[1] = Math.max(ring[1], Math.abs(rest[v * 3 + 2] - az)); }
      const rx = (ring[0] || 0.035) + 0.007, rz = (ring[1] || 0.045) + 0.007, K = 11, rowsUp = Array.from({ length: K + 2 }, (_, k) => { const t = Math.min(1, k / K), e = t ** 2.1, y = k > K ? high - 0.012 : base - 0.004 + (high - base) * (1 - (1 - t) ** 1.45), slim = k > K ? 0.86 : 1; return Array.from({ length: N + 1 }, (_, i) => { const a = ((i % N) / N) * 2 * Math.PI, r0 = r[i % N] * 0.985 * (1 + 0.025 * Math.sin(Math.PI * Math.min(1, t * 3))), ox = cx + Math.sin(a) * r0, oz = cz + Math.cos(a) * r0, px = ax + Math.sin(a) * rx * slim, pz = az + Math.cos(a) * rz * slim, x = ox + (px - ox) * e, z = oz + (pz - oz) * e; return up.add([x, y, z], [(i / N) * 0.48 + 0.01 + (s > 0 ? 0 : 0.5), 0.02 + 0.96 * Math.min(1, t)], bend(z)); }); });
      for (let k = 1; k < rowsUp.length; k++) for (let i = 0; i < N; i++) { const [a, b, c, d] = [rowsUp[k - 1][i], rowsUp[k - 1][i + 1], rowsUp[k][i], rowsUp[k][i + 1]]; up.i.push(a, b, c, b, d, c); }
      for (let v = 0; v < model.vertexCount; v++) if (part[v] === Part.foot && rest[v * 3] * s > 0 && rest[v * 3 + 1] < high) hide[v] = 1;
      continue;
    }
    // tiras: do vão entre o dedão e o segundo dedo até os dois lados do meio do pé, por cima da pele
    const t1 = at(`toe1-1.${side}`)!, t2 = at(`toe2-1.${side}`)!, t1b = at(`toe1-2.${side}`) ?? t1, gx = (t1[0] + t2[0]) / 2 + (t1b[0] - t1[0]) * 0.3, gz = Math.max(t1[2], t2[2]) + 0.012, len = Math.max(...low.map((v) => rest[v * 3 + 2])) - Math.min(...low.map((v) => rest[v * 3 + 2])), back = Math.min(...low.map((v) => rest[v * 3 + 2])) + len * 0.42;
    const over = (x: number, z: number) => { let y = base, n = 1e9; for (const v of ids) { const d = Math.hypot(rest[v * 3] - x, rest[v * 3 + 2] - z); if (normals[v * 3 + 1] < -0.2 || rest[v * 3 + 1] > ankle[1]) continue; if (d < 0.011) y = Math.max(y, rest[v * 3 + 1]); if (d < n) { n = d; } } return y; };
    for (const e of [-1, 1]) {
      const a = Math.atan2(e * 0.045, back - cz), i = Math.round((((a / 2 / Math.PI) + 1) % 1) * N) % N; let ex = cx + Math.sin((i / N) * 2 * Math.PI) * r[i] * 0.97, ez = cz + Math.cos((i / N) * 2 * Math.PI) * r[i] * 0.97; ez = back; { let w = 0; for (const v of low) if (Math.abs(rest[v * 3 + 2] - back) < 0.012) w = Math.max(w, (rest[v * 3] - cx) * e); ex = cx + e * (w + 0.002); }
      const M = 18, line = Array.from({ length: M + 1 }, (_, k) => { const t = k / M, x = gx + (ex - gx) * Math.sin((t * Math.PI) / 2) ** 0.9, z = gz + (ez - gz) * t; return [x, 0, z]; }); line.forEach((p) => (p[1] = over(p[0], p[2]) + 0.003)); line[0][1] = Math.max(line[0][1], line[1][1]); line[M][1] = base; line[M - 1][1] = Math.min(line[M - 1][1], (line[M - 2][1] + base) / 2 + 0.006);
      for (let q = 0; q < 3; q++) for (let k = 1; k < M; k++) line[k][1] = Math.max(over(line[k][0], line[k][2]) + 0.002, (line[k - 1][1] + 2 * line[k][1] + line[k + 1][1]) / 4);
      strap(top, line, (k) => 0.0045 + 0.0045 * Math.min(1, (k / M) * 1.6), bend);
    }
    strap(top, [[gx, base - 0.002, gz + 0.003], [gx, (base + over(gx, gz)) / 2, gz + 0.003], [gx, over(gx, gz) + 0.004, gz]], () => 0.004, bend);
  }
  pieces.push({ name: 'Sola', sheet: sole.sheet(), color: [0.02, 0.02, 0.02] }, { name: 'Palmilha', sheet: bed.sheet(), color: [0.02, 0.02, 0.02] }); if (top.i.length) pieces.push({ name: 'Tiras', sheet: top.sheet(), color: [0.02, 0.02, 0.02] });
  if (closed) pieces.push({ name: 'Sapatos', sheet: up.sheet() });
  return { pieces, hide, paint(sources, gains, tone, project) {
    const list: number[][] = []; sources.forEach((s, vi) => { for (let i = 0; i < s.ok.length; i += 5) if (s.ok[i] > 0.9) list.push([0, 1, 2].map((k) => s.rgb[i * 3 + k] * gains[vi][k])); }); const med = (l: number[][]) => [0, 1, 2].map((k) => { const s = l.map((c) => c[k]).sort((a, b) => a - b); return Math.min(0.85, s[s.length >> 1]); }), mid = list.length < 20 ? [0.05, 0.05, 0.055] : med(list);
    for (const p of pieces) p.color = mid; const shoe = pieces.find((p) => p.name === 'Sapatos'); if (shoe) { const n = 512, o = project(shoe.sheet, sources, n), c = o.color; { const own: number[][] = []; for (let i = 0; i < n * n; i += 3) if (o.weight[i] > 0.01) own.push([c[i * 3], c[i * 3 + 1], c[i * 3 + 2]]); if (own.length > 50) mid.splice(0, 3, ...med(own)); if (own.length < (n * n) / 3 / 25) o.weight.fill(0); } for (let i = 0; i < n * n; i++) { const t = Math.min(1, o.weight[i] / 0.02); for (let k = 0; k < 3; k++) c[i * 3 + k] = c[i * 3 + k] * t + mid[k] * (1 - t); } const data = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) { for (let k = 0; k < 3; k++) data[i * 4 + k] = 255 * Math.min(1, c[i * 3 + k]) ** (1 / 2.2); data[i * 4 + 3] = 255; } shoe.pixels = { width: n, height: n, data }; delete shoe.color; }
    if (closed) return;
    // chinelo costuma ter duas cores: a viva é a borda da sola, a escura é a tira e a palmilha. Pele e chão que entraram na conta saem.
    const Y = (c: number[]) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1, hue = (c: number[]) => { const t = c[0] + c[1] + c[2] + 1e-5; return [c[0] / t, c[1] / t]; }, st = hue(tone), far = (c: number[]) => Math.hypot(hue(c)[0] - st[0], hue(c)[1] - st[1]), vivid = list.filter((c) => far(c) > 0.13 && 1 - Math.min(...c) / Math.max(...c, 1e-5) > 0.7 && Math.max(...c) > 0.06), own = list.filter((c) => far(c) > 0.09 || Y(c) < Y(tone) * 0.3), dark = own.filter((c) => Y(c) < Y(tone) * 0.35), has = (l: number[][]) => l.length > list.length * 0.04 && l.length > 20;
    const paint = has(dark) ? med(dark) : own.length > 20 ? med(own) : mid, edge = has(vivid) ? med(vivid) : paint; for (const p of pieces) p.color = p.name === 'Sola' ? edge : p.name === 'Tiras' && !has(dark) && has(vivid) ? edge : paint;
  } };
}
function strap(m: Mesh, line: number[][], wide: (k: number) => number, bend: (z: number) => [number, number][]) {
  const rows = line.map((p, k) => { const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, t = d.map((v) => v / l), up = Math.abs(t[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0], s0 = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]], sl = Math.hypot(...s0) || 1, s = s0.map((v) => v / sl), n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]], w = wide(k); return Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * 2 * Math.PI, c = Math.cos(a) * w, h = Math.sin(a) * 0.0028; return m.add([0, 1, 2].map((q) => p[q] + s[q] * c + n[q] * h), [0.5, 0.5], bend(p[2])); }); });
  for (let k = 1; k < rows.length; k++) for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, [a, b, c, d] = [rows[k - 1][i], rows[k - 1][j], rows[k][i], rows[k][j]]; m.i.push(a, b, c, b, d, c); }
}
