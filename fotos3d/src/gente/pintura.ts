import type { AnnyModel } from './aberto/model/anny.ts';
import type { Pixels } from './aberto/likeness/codec.ts';
import { posed, skeleton, type Rig, type View } from './corpo.ts';
import { draw, kindAt } from './contorno.ts';
import type { Sheet } from './roupa.ts';

/** Pinta a pele e a roupa com as fotos. A luz de cada foto é descontada antes, para não ficar sombra "carimbada" no modelo. */
export type Photo = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };
export const LIN = Float32Array.from({ length: 256 }, (_, v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
export const toSrgb = (v: number) => 255 * (v <= 0.0031308 ? Math.max(0, v) * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
export interface Paint { size: number; color: Float32Array; weight: Float32Array }

/** Desfoque rápido (três caixas) de `ch` canais entrelaçados. */
export function blur(src: Float32Array, w: number, h: number, ch: number, sigma: number): Float32Array {
  let a = src.slice(), b = new Float32Array(src.length); const r = Math.max(1, Math.round(sigma)), n = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) for (let c = 0; c < ch; c++) { let s = 0; const at = (x: number) => a[(y * w + Math.min(w - 1, Math.max(0, x))) * ch + c]; for (let x = -r; x <= r; x++) s += at(x); for (let x = 0; x < w; x++) { b[(y * w + x) * ch + c] = s / n; s += at(x + r + 1) - at(x - r); } }
    [a, b] = [b, a];
    for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) { let s = 0; const at = (y: number) => a[(Math.min(h - 1, Math.max(0, y)) * w + x) * ch + c]; for (let y = -r; y <= r; y++) s += at(y); for (let y = 0; y < h; y++) { b[(y * w + x) * ch + c] = s / n; s += at(y + r + 1) - at(y - r); } }
    [a, b] = [b, a];
  }
  return a;
}
/** Foto em luz linear só onde ela mostra a classe pedida, e a versão borrada para saber quanto é luz e quanto é detalhe. */
export interface Source { x: number; y: number; w: number; h: number; k: number; rgb: Float32Array; ok: Float32Array; soft: Float32Array; median: number[] }
export function source(photo: Photo, view: View, kinds: number[], radius: number): Source {
  const { width: W, data } = photo, k = W / view.shot.w, [bx, by, bw, bh] = view.seen.box, X = Math.max(0, Math.floor(bx * k) - 8), Y = Math.max(0, Math.floor(by * k) - 8), w = Math.min(W, Math.ceil((bx + bw) * k) + 8) - X, h = Math.min(photo.height, Math.ceil((by + bh) * k) + 8) - Y, rgb = new Float32Array(w * h * 3), pre = new Float32Array(w * h * 4), ok = new Float32Array(w * h), list: number[][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = ((y + Y) * W + x + X) * 4; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = LIN[data[j + c]]; const u = (x + X + 0.5) / k, v = (y + Y + 0.5) / k; if (!kinds.includes(kindAt(view, u, v))) continue;
    // longe da borda do recorte, onde a cor do fundo vaza
    let edge = 1; for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (!kinds.includes(kindAt(view, u + a, v + b))) edge -= 0.24; ok[i] = edge; for (let c = 0; c < 3; c++) pre[i * 4 + c] = rgb[i * 3 + c] * edge; pre[i * 4 + 3] = edge; if ((x + y * 7) % 37 === 0 && edge > 0.9) list.push([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]]);
  }
  const soft = blur(pre, w, h, 4, radius); return { x: X, y: Y, w, h, k, rgb, ok, soft, median: [0, 1, 2].map((c) => { const s = list.map((l) => l[c]).sort((a, b) => a - b); return s[s.length >> 1] ?? 0; }) };
}
export const metre = (view: View): number => view.f / Math.max(0.3, view.pose[5]);

/** Marca pequena e isolada no pano (logotipo, etiqueta) não entra no modelo: jogo não deve levar marca dos outros. Listra e bolso são compridos e ficam. */
export function unbrand(s: Source, metrePx: number): number {
  const q = Math.max(1, Math.round(metrePx * 0.003)), w = Math.floor(s.w / q), h = Math.floor(s.h / q), at = (x: number, y: number) => y * q * s.w + x * q, pre = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = at(x, y); if (s.ok[i] < 0.5) continue; for (let k = 0; k < 3; k++) pre[(y * w + x) * 4 + k] = s.rgb[i * 3 + k]; pre[(y * w + x) * 4 + 3] = 1; }
  const soft = blur(pre, w, h, 4, Math.max(2, Math.round((metrePx * 0.05) / q))), odd = new Uint8Array(w * h); for (let i = 0; i < odd.length; i++) { if (!pre[i * 4 + 3]) continue; let d = 0, m = 0; for (let k = 0; k < 3; k++) { const b = soft[i * 4 + k] / Math.max(0.01, soft[i * 4 + 3]); d += Math.abs(Math.sqrt(pre[i * 4 + k]) - Math.sqrt(b)); m += Math.sqrt(b); } odd[i] = d > 0.12 + 0.12 * m ? 1 : 0; }
  // junta as letras que estão coladas umas nas outras
  const near = blur(Float32Array.from(odd), w, h, 1, 1), done = new Uint8Array(w * h), cm = (metrePx * 0.01) / q; let gone = 0;
  for (let i = 0; i < odd.length; i++) { if (done[i] || near[i] < 0.2) continue; const pile = [i], all: number[] = []; done[i] = 1; while (pile.length) { const c = pile.pop()!; all.push(c); const x = c % w; for (const n of [x ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c - w, c + w]) if (n >= 0 && n < odd.length && !done[n] && near[n] >= 0.2) { done[n] = 1; pile.push(n); } }
    let mx = 0, my = 0; for (const c of all) { mx += c % w; my += Math.floor(c / w); } mx /= all.length; my /= all.length; let a = 0, b = 0, d = 0, rim = 0; for (const c of all) { const x = (c % w) - mx, y = Math.floor(c / w) - my; a += x * x; b += y * y; d += x * y; if (!pre[Math.max(0, c - 2) * 4 + 3] || !pre[Math.min(odd.length - 1, c + 2) * 4 + 3]) rim++; } a /= all.length; b /= all.length; d /= all.length; const e = Math.sqrt(((a - b) / 2) ** 2 + d * d), long = 4 * Math.sqrt((a + b) / 2 + e), thin = 4 * Math.sqrt(Math.max(0.01, (a + b) / 2 - e));
    if (long > 9 * cm || thin < 1.2 * cm || long / thin > 2.4 || rim > all.length * 0.25) continue; gone++; const r = Math.ceil(0.8 * cm); for (const c of all) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const u = (c % w) + x, v = Math.floor(c / w) + y; if (u < 0 || v < 0 || u >= w || v >= h) continue; for (let yy = 0; yy < q; yy++) for (let xx = 0; xx < q; xx++) s.ok[at(u, v) + yy * s.w + xx] = 0; } }
  return gone;
}
/** Leva um valor da foto para cada ponto da textura, misturando as fotos pelo quanto cada uma vê aquele ponto de frente. */
export function project(model: AnnyModel, rig: Rig, bones: Float32Array, sheet: Sheet, blockers: Sheet[], views: View[], size: number, read: (view: number, x: number, y: number, out: Float32Array) => number, sharp = 4): Paint {
  const color = new Float32Array(size * size * 3), weight = new Float32Array(size * size), out = new Float32Array(3), n = sheet.positions.length / 3, { uvs, indices: T } = sheet;
  views.forEach((view, vi) => {
    const sk = skeleton(rig, bones, view.pose), P = posed(model, sk, bones, sheet.positions, sheet.joints, sheet.weights), N = posed(model, sk, bones, sheet.normals, sheet.joints, sheet.weights, true), { w, h } = view.shot, near = new Float32Array(w * h).fill(1e9);
    for (const b of blockers) { const { z } = draw(posed(model, sk, bones, b.positions, b.joints, b.weights), b.indices, view.f, w, h); for (let i = 0; i < z.length; i++) if (z[i] < near[i]) near[i] = z[i]; }
    const front = erode(near, w, h, 3), face = new Float32Array(n); for (let v = 0; v < n; v++) { const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; face[v] = -(N[v * 3] * x + N[v * 3 + 1] * y + N[v * 3 + 2] * z) / (Math.hypot(x, y, z) || 1) / (Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1); }
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t], b = T[t + 1], c = T[t + 2]; if (Math.max(face[a], face[b], face[c]) < 0.18) continue; const ax = uvs[a * 2] * size, ay = uvs[a * 2 + 1] * size, bx = uvs[b * 2] * size, by = uvs[b * 2 + 1] * size, cx = uvs[c * 2] * size, cy = uvs[c * 2 + 1] * size, A = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(A) < 1e-6) continue;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5)); y <= Math.min(size - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5)); x <= Math.min(size - 1, Math.max(ax, bx, cx)); x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay, m = (px * (cy - ay) - py * (cx - ax)) / A, q = ((bx - ax) * py - (by - ay) * px) / A, l = 1 - m - q; if (m < -0.02 || q < -0.02 || l < -0.02) continue;
        const g = l * face[a] + m * face[b] + q * face[c]; if (g < 0.18) continue; const X = l * P[a * 3] + m * P[b * 3] + q * P[c * 3], Y = l * P[a * 3 + 1] + m * P[b * 3 + 1] + q * P[c * 3 + 1], Z = l * P[a * 3 + 2] + m * P[b * 3 + 2] + q * P[c * 3 + 2]; if (Z < 0.1) continue;
        const u = w / 2 + (view.f * X) / Z, v = h / 2 + (view.f * Y) / Z; if (u < 2 || v < 2 || u > w - 3 || v > h - 3 || front[Math.floor(v) * w + Math.floor(u)] < Z - 0.045) continue;
        const i = y * size + x, rate = ((g - 0.15) / 0.85) ** sharp * (view.f / Z / 400) ** 2; if (rate < 0.04 * weight[i]) continue; const ok = read(vi, u, v, out); if (ok <= 0) continue; const s = ok * rate; weight[i] += s; for (let k = 0; k < 3; k++) color[i * 3 + k] += s * out[k];
      }
    }
  });
  for (let i = 0; i < weight.length; i++) if (weight[i]) for (let k = 0; k < 3; k++) color[i * 3 + k] /= weight[i]; return { size, color, weight };
}
function erode(z: Float32Array, w: number, h: number, r: number): Float32Array { const a = new Float32Array(z.length), b = new Float32Array(z.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 1e9; for (let d = -r; d <= r; d++) { const u = x + d; if (u >= 0 && u < w && z[y * w + u] < m) m = z[y * w + u]; } a[y * w + x] = m; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 1e9; for (let d = -r; d <= r; d++) { const v = y + d; if (v >= 0 && v < h && a[v * w + x] < m) m = a[v * w + x]; } b[y * w + x] = m; } return b; }
/** Leitura suave na foto. */
export function sample(s: Source, x: number, y: number, out: Float32Array, soft = false): number {
  const px = Math.min(s.w - 1.001, Math.max(0, x * s.k - 0.5 - s.x)), py = Math.min(s.h - 1.001, Math.max(0, y * s.k - 0.5 - s.y)), x0 = Math.floor(px), y0 = Math.floor(py), tx = px - x0, ty = py - y0; let ok = 0; out.fill(0); let all = 0;
  for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const i = (y0 + b) * s.w + x0 + a, m = (a ? tx : 1 - tx) * (b ? ty : 1 - ty); ok += m * s.ok[i]; if (soft) { all += m * s.soft[i * 4 + 3]; for (let k = 0; k < 3; k++) out[k] += m * s.soft[i * 4 + k]; } else for (let k = 0; k < 3; k++) out[k] += m * s.rgb[i * 3 + k]; }
  if (soft) for (let k = 0; k < 3; k++) out[k] /= Math.max(all, 1e-4); return ok;
}
/** Preenche o que nenhuma foto mostrou com a cor em volta (pirâmide). */
export function fillHoles(color: Float32Array, weight: Float32Array, size: number, strong: number): void {
  type L = { n: number; c: Float32Array; w: Float32Array }; const up: L[] = [{ n: size, c: color.map((v, i) => v * Math.min(1, weight[Math.floor(i / 3)] / strong)), w: weight.map((v) => Math.min(1, v / strong)) }];
  while (up[up.length - 1].n > 1) { const p = up[up.length - 1], n = p.n >> 1, c = new Float32Array(n * n * 3), w = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (y * 2 + b) * p.n + x * 2 + a, o = y * n + x; w[o] += p.w[i]; for (let k = 0; k < 3; k++) c[o * 3 + k] += p.c[i * 3 + k]; } for (let o = 0; o < n * n; o++) if (w[o] > 1) { for (let k = 0; k < 3; k++) c[o * 3 + k] /= w[o]; w[o] = 1; } up.push({ n, c, w }); }
  for (let l = up.length - 2; l >= 0; l--) { const a = up[l], b = up[l + 1]; for (let y = 0; y < a.n; y++) for (let x = 0; x < a.n; x++) { const i = y * a.n + x, miss = 1 - a.w[i]; if (miss <= 0) continue; const px = Math.min(b.n - 1.001, Math.max(0, (x - 0.5) / 2)), py = Math.min(b.n - 1.001, Math.max(0, (y - 0.5) / 2)), x0 = Math.floor(px), y0 = Math.floor(py), tx = px - x0, ty = py - y0; for (let k = 0; k < 3; k++) { let v = 0; for (let q = 0; q < 2; q++) for (let r = 0; r < 2; r++) v += (r ? tx : 1 - tx) * (q ? ty : 1 - ty) * b.c[(Math.min(b.n - 1, y0 + q) * b.n + Math.min(b.n - 1, x0 + r)) * 3 + k]; a.c[i * 3 + k] += miss * v; } a.w[i] = 1; } }
  color.set(up[0].c);
}
export function pixels(color: Float32Array, size: number): Pixels { const data = new Uint8ClampedArray(size * size * 4); for (let i = 0; i < size * size; i++) { for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.round(toSrgb(color[i * 3 + k])); data[i * 4 + 3] = 255; } return { width: size, height: size, data }; }

/** Pele: a cor vem do rosto já sem a luz da foto; das fotos do corpo vem só o detalhe (pintas, marcas, dobras). */
export function skinPaint(model: AnnyModel, rig: Rig, bones: Float32Array, body: Sheet, blockers: Sheet[], views: View[], sources: Source[], tone: number[], base: Photo, size: number): Float32Array {
  const soft = new Float32Array(3), p = project(model, rig, bones, body, blockers, views, size, (vi, x, y, out) => { const ok = sample(sources[vi], x, y, out); if (ok < 0.6) return 0; sample(sources[vi], x, y, soft, true); const lum = (out[0] * 0.3 + out[1] * 0.6 + out[2] * 0.1) / Math.max(1e-4, soft[0] * 0.3 + soft[1] * 0.6 + soft[2] * 0.1); for (let k = 0; k < 3; k++) out[k] = Math.min(1.25, Math.max(0.68, 0.12 * (out[k] / Math.max(1e-4, soft[k])) + 0.88 * lum)) ** 0.8; return ok; });
  const lin = new Float32Array(size * size * 3), q = base.width / size; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (Math.floor(y * q) * base.width + Math.floor(x * q)) * 4; for (let k = 0; k < 3; k++) lin[(y * size + x) * 3 + k] = LIN[base.data[i + k]]; }
  const low = blur(lin, size, size, 3, size * 0.02), mean = [0, 0, 0]; let c = 0; for (let y = Math.floor(size * 0.15); y < size * 0.45; y += 4) for (let x = Math.floor(size * 0.2); x < size * 0.58; x += 4) { c++; for (let k = 0; k < 3; k++) mean[k] += low[(y * size + x) * 3 + k]; }
  // onde acaba o que as fotos mostraram, o detalhe some aos poucos em vez de cortar
  const seen = blur(p.weight.map((w) => (w > 0.02 ? 1 : 0)), size, size, 1, size * 0.008), out = new Float32Array(size * size * 3); for (let i = 0; i < size * size; i++) { const t = Math.min(1, p.weight[i] / 0.05) * Math.min(1, Math.max(0, seen[i] * 2 - 1)), dark = Math.min(1, (lin[i * 3 + 1] / Math.max(1e-4, low[i * 3 + 1])) / 0.9) ** 0.9; for (let k = 0; k < 3; k++) { const own = lin[i * 3 + k] / Math.max(1e-4, low[i * 3 + k]), wide = (low[i * 3 + k] / (mean[k] / c)) ** 0.6; out[i * 3 + k] = Math.min(0.9, tone[k] * wide * (own * (1 - t) + p.color[i * 3 + k] * t * dark)); /* mamilo e umbigo vêm da pele-base, que os tem no lugar certo */ } } return out;
}
/** Apaga linhas finas claras (cordão, listra) da medida de mancha, para elas não serem escurecidas. */
function open(v: number[], n: number): number[] { const pick = (a: number[], f: (...x: number[]) => number) => a.map((c, i) => { if (c < 0) return c; const x = i % n, y = Math.floor(i / n), l = [c]; for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) { const q = x + d, r = y + b; if (q >= 0 && r >= 0 && q < n && r < n && a[r * n + q] >= 0) l.push(a[r * n + q]); } return f(...l); }); return pick(pick(v, Math.min), Math.max).map((o, i) => (v[i] < 0 ? -1 : Math.min(v[i], o))); }
/** Reflexo e fundo que vazou são manchas bem mais claras que o pano em volta: baixa até o normal do lugar. Listra e estampa são finas e ficam. */
function calm({ color, weight, size }: Paint) {
  const n = size / 8, cell: number[][] = Array.from({ length: n * n }, () => []); for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) { const i = y * size + x; if (weight[i] > 0.01) cell[Math.floor(y / 8) * n + Math.floor(x / 8)].push(color[i * 3] * 0.3 + color[i * 3 + 1] * 0.6 + color[i * 3 + 2] * 0.1); }
  const raw = cell.map((c) => (c.length > 3 ? c.sort((a, b) => a - b)[c.length >> 1] : -1)), own = open(raw, n), wide = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const l: number[] = []; for (let b = -9; b <= 9; b += 3) for (let a = -9; a <= 9; a += 3) { const v = own[Math.min(n - 1, Math.max(0, y + b)) * n + Math.min(n - 1, Math.max(0, x + a))]; if (v >= 0) l.push(v); } wide[y * n + x] = l.length ? l.sort((a, b) => a - b)[l.length >> 1] : 1; }
  const lift = new Float32Array(n * n).fill(1), soft = blur(wide, n, n, 1, 2); for (let i = 0; i < size * size; i++) { if (!weight[i]) continue; const c = Math.floor(Math.floor(i / size) / 8) * n + Math.floor((i % size) / 8), base = Math.max(0.004, soft[c]), m = Math.max(0, own[c]), over = m / base; lift[c] = over > 1.7 ? 1.7 / over : 1; }
  const k = blur(lift, n, n, 1, 1); for (let i = 0; i < size * size; i++) { if (!weight[i]) continue; const r = color[i * 3], g = color[i * 3 + 1], b = color[i * 3 + 2], vivid = 1 - Math.min(r, g, b) / Math.max(1e-4, r, g, b), x = Math.min(n - 1.001, Math.max(0, (i % size) / 8 - 0.5)), y = Math.min(n - 1.001, Math.max(0, Math.floor(i / size) / 8 - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, a = (k[y0 * n + x0] * (1 - tx) + k[y0 * n + x0 + 1] * tx) * (1 - ty) + (k[(y0 + 1) * n + x0] * (1 - tx) + k[(y0 + 1) * n + x0 + 1] * tx) * ty, f = r > b * 1.5 && vivid > 0.55 ? 1 : a; for (let q = 0; q < 3; q++) color[i * 3 + q] *= f; }
}
/** Pano que nenhuma foto mostrou: a cor anda pela superfície a partir do pano vizinho, e não pela folha da textura, que tem emendas. */
function overMesh({ positions: P, uvs, indices: T }: Sheet, { color, weight, size }: Paint): void {
  const ids = new Map<string, number>(), id = Int32Array.from({ length: P.length / 3 }, (_, v) => { const k = `${Math.round(P[v * 3] * 1e4)},${Math.round(P[v * 3 + 1] * 1e4)},${Math.round(P[v * 3 + 2] * 1e4)}`; let i = ids.get(k); if (i === undefined) ids.set(k, (i = ids.size)); return i; }), n = ids.size, sum = new Float64Array(n * 4), near: Set<number>[] = Array.from({ length: n }, () => new Set());
  for (let v = 0; v < id.length; v++) { const x = Math.floor(uvs[v * 2] * size), y = Math.floor(uvs[v * 2 + 1] * size); for (let b = -6; b <= 6; b += 2) for (let a = -6; a <= 6; a += 2) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= size || Y >= size) continue; const i = Y * size + X, w = Math.min(1, weight[i] / 0.02); for (let k = 0; k < 3; k++) sum[id[v] * 4 + k] += w * color[i * 3 + k]; sum[id[v] * 4 + 3] += w; } }
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = id[T[t + k]], b = id[T[t + ((k + 1) % 3)]]; if (a !== b) { near[a].add(b); near[b].add(a); } }
  let c = new Float32Array(n * 3); const known = new Uint8Array(n), has = new Uint8Array(n), mean = [0, 0, 0]; let m = 0; for (let v = 0; v < n; v++) if (sum[v * 4 + 3] > 4) { known[v] = has[v] = 1; m++; for (let k = 0; k < 3; k++) mean[k] += c[v * 3 + k] = sum[v * 4 + k] / sum[v * 4 + 3]; } if (!m) return;
  // primeiro em ondas, da borda do que se viu para dentro; depois alisa
  for (let edge = [...known.keys()].filter((v) => known[v]); edge.length; ) { const next: number[] = []; for (const v of edge) for (const q of near[v]) if (!has[q]) { has[q] = 2; next.push(q); } for (const q of next) { let w = 0; const s = [0, 0, 0]; for (const r of near[q]) if (has[r] === 1) { w++; for (let k = 0; k < 3; k++) s[k] += c[r * 3 + k]; } for (let k = 0; k < 3; k++) c[q * 3 + k] = s[k] / Math.max(1, w); } for (const q of next) has[q] = 1; edge = next; }
  for (let v = 0; v < n; v++) if (!has[v]) for (let k = 0; k < 3; k++) c[v * 3 + k] = mean[k] / m;
  for (let it = 0; it < 60; it++) { const o = c.slice(); for (let v = 0; v < n; v++) if (!known[v] && near[v].size) for (let k = 0; k < 3; k++) { let a = 0; for (const q of near[v]) a += c[q * 3 + k]; o[v * 3 + k] = a / near[v].size; } c = o; }
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, d] = [T[t], T[t + 1], T[t + 2]], ax = uvs[a * 2] * size, ay = uvs[a * 2 + 1] * size, bx = uvs[b * 2] * size, by = uvs[b * 2 + 1] * size, cx = uvs[d * 2] * size, cy = uvs[d * 2 + 1] * size, A = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(A) < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)); y <= Math.min(size - 1, Math.max(ay, by, cy) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)); x <= Math.min(size - 1, Math.max(ax, bx, cx) + 1); x++) { const i = y * size + x, w = weight[i] / 0.02; if (w >= 1) continue; const px = x + 0.5 - ax, py = y + 0.5 - ay, m = (px * (cy - ay) - py * (cx - ax)) / A, q = ((bx - ax) * py - (by - ay) * px) / A, l = 1 - m - q; if (Math.min(m, q, l) < -0.08) continue; for (let k = 0; k < 3; k++) color[i * 3 + k] = w * color[i * 3 + k] + (1 - w) * (l * c[id[a] * 3 + k] + m * c[id[b] * 3 + k] + q * c[id[d] * 3 + k]); weight[i] = 0.02; }
  }
}
/** Roupa: cor da própria foto, com a luz acertada pela pele que aparece na mesma foto. */
export function clothPaint(model: AnnyModel, rig: Rig, bones: Float32Array, cloth: Sheet, blockers: Sheet[], views: View[], sources: Source[], gains: number[][], size: number): Float32Array {
  const p = project(model, rig, bones, cloth, blockers, views, size, (vi, x, y, out) => { const ok = sample(sources[vi], x, y, out); if (ok < 0.9) return 0; for (let k = 0; k < 3; k++) out[k] *= gains[vi][k]; return ok; }, 14);
  calm(p); overMesh(cloth, p); fillHoles(p.color, p.weight, size, 0.02); band(cloth, p.color, size, bones[model.boneLabels.indexOf('spine02') * 3 + 1]); return p.color;
}
/** Cós de outra cor (elástico, forro): cada foto põe a faixa numa altura um pouco diferente e ela saía borrada. Mede a faixa em volta toda e pinta uma só, reta. */
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function band(cloth: Sheet, color: Float32Array, size: number, limit: number) {
  const { positions: P, uvs, indices: T } = cloth, n = P.length / 3, A = 24, top = new Float64Array(A).fill(-1e9); let cx = 0, cz = 0, high = -1e9; for (let v = 0; v < n; v++) high = Math.max(high, P[v * 3 + 1]); if (high > limit) return; // blusa ou vestido: não há cós à vista
  let c = 0; for (let v = 0; v < n; v++) if (P[v * 3 + 1] > high - 0.1) { cx += P[v * 3]; cz += P[v * 3 + 2]; c++; } cx /= c; cz /= c; const turnOf = (x: number, z: number) => ((Math.atan2(z - cz, x - cx) / Math.PI / 2 + 1) % 1) * A;
  for (let v = 0; v < n; v++) { const a = Math.floor(turnOf(P[v * 3], P[v * 3 + 2])) % A; top[a] = Math.max(top[a], P[v * 3 + 1]); } for (let a = 0; a < A; a++) if (top[a] < high - 0.12) top[a] = high; const depth = new Float32Array(size * size).fill(-1);
  for (let t = 0; t < T.length; t += 3) { const v = [T[t], T[t + 1], T[t + 2]]; if (Math.max(...v.map((q) => P[q * 3 + 1])) < high - 0.25) continue; const x = v.map((q) => uvs[q * 2] * size), y = v.map((q) => uvs[q * 2 + 1] * size), D = (x[1] - x[0]) * (y[2] - y[0]) - (y[1] - y[0]) * (x[2] - x[0]); if (Math.abs(D) < 1e-7) continue; for (let b = Math.max(0, Math.floor(Math.min(...y) - 2)); b <= Math.min(size - 1, Math.max(...y) + 2); b++) for (let a = Math.max(0, Math.floor(Math.min(...x) - 2)); a <= Math.min(size - 1, Math.max(...x) + 2); a++) { const X = a + 0.5 - x[0], Y = b + 0.5 - y[0], m = (X * (y[2] - y[0]) - Y * (x[2] - x[0])) / D, q = ((x[1] - x[0]) * Y - (y[1] - y[0]) * X) / D, l = 1 - m - q, i = b * size + a, inn = Math.min(m, q, l); if (inn < -0.25 || (inn < 0 && depth[i] >= 0)) continue; const at = (k: number) => l * P[v[0] * 3 + k] + m * P[v[1] * 3 + k] + q * P[v[2] * 3 + k], w = turnOf(at(0), at(2)) - 0.5, j = Math.floor(w), f = w - j, high2 = top[(j + A) % A] * (1 - f) + top[(j + 1) % A] * f; depth[i] = Math.max(0, high2 - at(1)); } }
  const BIN = 0.003, bins: number[][][] = Array.from({ length: 40 }, () => [[], [], []]); for (let i = 0; i < depth.length; i += 3) { const b = Math.floor(depth[i] / BIN); if (depth[i] < 0 || b >= 40) continue; for (let k = 0; k < 3; k++) bins[b][k].push(color[i * 3 + k]); }
  const med = bins.map((b) => b.map((l) => l.sort((p, q) => p - q)[l.length >> 1] ?? 0)), mean = (a: number, b: number) => [0, 1, 2].map((k) => med.slice(a, b).reduce((s, m) => s + m[k], 0) / (b - a)), hue = (m: ArrayLike<number>) => { const s = m[0] + m[1] + m[2] + 0.004; return [m[0] / s, m[1] / s, m[2] / s]; }, far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const strip = mean(1, 4), rest = mean(24, 38), hs = hue(strip), hr = hue(rest), gap = far(hs, hr); if (gap < 0.12) return; let end = 1; while (end < 24 && far(hue(med[end]), hs) < far(hue(med[end]), hr)) end++; const edge = Math.min(0.03, end * BIN), ls = lum(strip), lr = lum(rest);
  for (let i = 0; i < depth.length; i++) { const d = depth[i]; if (d < 0 || d > 0.12) continue; const o = i * 3, own = [color[o], color[o + 1], color[o + 2]], h = hue(own); if (d < edge) { const k = Math.min(1.25, Math.max(0.8, (lum(own) / ls) ** 0.3)) * (d > edge - 0.0025 ? 0.6 : 1); for (let q = 0; q < 3; q++) color[o + q] = strip[q] * k; } else if (far(h, hs) < far(h, hr) && far(h, hs) < gap) { const k = Math.min(1.3, Math.max(0.7, (lum(own) / lr) ** 0.3)); for (let q = 0; q < 3; q++) color[o + q] = rest[q] * k; } }
}
