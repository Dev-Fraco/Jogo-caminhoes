/**
 * Recorte de capturas de tela: um objeto fotografado em cima de uma página de cores chapadas.
 * A IA sozinha erra aqui (o desenho da página parece objeto), mas o fundo é quase exato e dá para descontar.
 * Só contas, sem DOM. As funções com * cedem a vez entre as etapas (ver `finish`).
 */
export interface Pixels { w: number; h: number; /** RGBA */ px: Uint8Array | Uint8ClampedArray }
export interface Rect { x: number; y: number; w: number; h: number }
export type RGB = [number, number, number];
/** O fundo atrás do objeto: `rgb` por pixel, `known` 1 se outra foto mostrou, 2 se é palpite, 3 se é mistura de duas cores da página, 0 se não se sabe. */
export interface Backdrop { rgb: Uint8Array; known: Uint8Array; /** distância do pixel da foto ao fundo; 255 = longe */ diff: Uint8Array }
export interface Matte { /** 0 a 255 */ alpha: Uint8Array; /** RGBA opaco, com a cor do fundo já descontada nas bordas */ color: Uint8ClampedArray }
type Mask = Uint8Array;

const LONG = 1.6, FLAT = 0.45, SAME = 14, VIVID = 60;
const { abs, max, min, round, floor, ceil } = Math;
/** Roda uma função com etapas de uma vez só. */
export function finish<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }

// ---- Máscaras ----
/** Engorda a máscara por um quadrado de raio r. */
export function grow(m: Mask, w: number, h: number, r: number): Mask {
  if (r < 1) return m.slice();
  const t = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const o = y * w; let until = -1; for (let x = 0; x < min(r, w); x++) if (m[o + x]) until = x + r; for (let x = 0; x < w; x++) { if (x + r < w && m[o + x + r]) until = x + 2 * r; if (x <= until) t[o + x] = 1; } }
  const last = new Int32Array(w).fill(-1);
  for (let y = 0; y < min(r, h); y++) for (let x = 0, o = y * w; x < w; x++) if (t[o + x]) last[x] = y + r;
  for (let y = 0; y < h; y++) { const o = y * w, f = o + r * w, more = y + r < h; for (let x = 0; x < w; x++) { if (more && t[f + x]) last[x] = y + 2 * r; if (y <= last[x]) out[o + x] = 1; } }
  return out;
}
const flip = (m: Mask) => { const o = new Uint8Array(m.length); for (let i = 0; i < o.length; i++) o[i] = m[i] ? 0 : 1; return o; };
export const shrinkMask = (m: Mask, w: number, h: number, r: number) => flip(grow(flip(m), w, h, r));

/** Pedaços ligados pelos lados: rótulo de cada pixel (0 = fora) e quantos pedaços. */
export function pieces(m: Mask, w: number, h: number) {
  const n = w * h, label = new Int32Array(n), stack = new Int32Array(n); let id = 0;
  for (let i = 0; i < n; i++) if (m[i] && !label[i]) {
    let top = 0; stack[top++] = i; label[i] = ++id;
    while (top) {
      const j = stack[--top], x = j % w;
      if (x > 0 && m[j - 1] && !label[j - 1]) { label[j - 1] = id; stack[top++] = j - 1; }
      if (x < w - 1 && m[j + 1] && !label[j + 1]) { label[j + 1] = id; stack[top++] = j + 1; }
      if (j >= w && m[j - w] && !label[j - w]) { label[j - w] = id; stack[top++] = j - w; }
      if (j < n - w && m[j + w] && !label[j + w]) { label[j + w] = id; stack[top++] = j + w; }
    }
  }
  return { label, count: id };
}
function biggest(m: Mask, w: number, h: number): Mask {
  const { label, count } = pieces(m, w, h), size = new Int32Array(count + 1), out = new Uint8Array(m.length); let best = 0;
  for (let i = 0; i < label.length; i++) if (label[i]) size[label[i]]++;
  for (let k = 1; k <= count; k++) if (!best || size[k] > size[best]) best = k;
  if (best) for (let i = 0; i < out.length; i++) if (label[i] === best) out[i] = 1;
  return out;
}
/** Preenche o que a borda da imagem não alcança. */
function fillHoles(m: Mask, w: number, h: number): Mask {
  const n = w * h, out = new Uint8Array(n).fill(1), stack = new Int32Array(n); let top = 0;
  const add = (i: number) => { if (out[i] && !m[i]) { out[i] = 0; stack[top++] = i; } };
  for (let x = 0; x < w; x++) { add(x); add(n - w + x); }
  for (let y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
  while (top) { const i = stack[--top], x = i % w; if (x > 0) add(i - 1); if (x < w - 1) add(i + 1); if (i >= w) add(i - w); if (i < n - w) add(i + w); }
  return out;
}
function around(m: Mask, w: number, h: number, spare: number): Rect | null {
  let x0 = w, x1 = -1, y0 = -1, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w; x++) if (m[o + x]) { if (y0 < 0) y0 = y; y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x; }
  if (x1 < 0) return null;
  const p = floor(spare * max(x1 - x0, y1 - y0)), x = max(0, x0 - p), y = max(0, y0 - p);
  return { x, y, w: min(w, x1 + p + 1) - x, h: min(h, y1 + p + 1) - y };
}

// ---- É captura de tela? ----
/** Um pixel a cada `step`, sem misturar cores. `dy` desce a imagem. */
export function sample(p: Pixels, step: number, dy = 0, area: Rect = { x: 0, y: 0, w: p.w, h: p.h }): Pixels {
  const w = ceil(area.w / step), h = ceil(area.h / step), px = new Uint8Array(w * h * 4), from = new Uint32Array(p.px.buffer, p.px.byteOffset, p.w * p.h), to = new Uint32Array(px.buffer);
  for (let y = 0; y < h; y++) { const s = max(0, min(p.h - 1, area.y + y * step - dy)) * p.w + area.x; for (let x = 0; x < w; x++) to[y * w + x] = from[s + x * step]; }
  return { w, h, px };
}
/** Cores chapadas, da mais comum para a menos, e quanto da imagem elas cobrem. Cor de tela é um pico isolado; superfície fotografada é um degradê. */
export function flatColors({ w, h, px }: Pixels): { colors: RGB[]; cover: number } {
  const calm = new Int32Array(w * h), hist = new Uint32Array(1 << 18); let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let ok = true;
    for (let c = 0; c < 3 && ok; c++) { let lo = 255, hi = 0; for (let v = max(0, y - 1); v <= min(h - 1, y + 1); v++) for (let u = max(0, x - 1); u <= min(w - 1, x + 1); u++) { const t = px[(v * w + u) * 4 + c]; if (t < lo) lo = t; if (t > hi) hi = t; } ok = hi - lo <= 4; }
    if (ok) { calm[n++] = i; hist[((px[i] >> 2) << 12) | ((px[i + 1] >> 2) << 6) | (px[i + 2] >> 2)]++; }
  }
  const order: number[] = []; for (let i = 0; i < hist.length; i++) if (hist[i] > 3) order.push(i);
  order.sort((a, b) => hist[b] - hist[a]);
  const seen: RGB[] = [], colors: RGB[] = []; let cover = 0;
  for (const c of order.slice(0, 40)) {
    const v: RGB = [(c >> 12) * 4 + 2, ((c >> 6) & 63) * 4 + 2, (c & 63) * 4 + 2];
    if (seen.some((s) => max(abs(s[0] - v[0]), abs(s[1] - v[1]), abs(s[2] - v[2])) <= 10)) continue;
    const of = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]; let near = 0, ring = 0;
    for (let k = 0; k < n; k++) { const i = calm[k], e = max(abs(px[i] - v[0]), abs(px[i + 1] - v[1]), abs(px[i + 2] - v[2])); if (e <= 8) { near++; of[0][px[i]]++; of[1][px[i + 1]]++; of[2][px[i + 2]]++; } else if (e <= 22) ring++; }
    if (near < 0.01 * w * h || ring >= near * 0.15) continue;
    seen.push(v); cover += near / (w * h);
    colors.push(of.map((t) => { let s = 0, k = 0; while ((s += t[k]) * 2 < near) k++; return k; }) as RGB);
  }
  return { colors, cover };
}
/** Comprida como tela de celular ou monitor e feita de cores chapadas. `p` pode ser a foto reduzida. */
export function isScreen(p: Pixels): boolean {
  if (max(p.w, p.h) < LONG * min(p.w, p.h)) return false;
  let clear = 0; for (let i = 3; i < p.px.length; i += 4) if (p.px[i] < 128) clear++;
  return clear <= p.w * p.h * 0.02 && flatColors(p).cover >= FLAT; // já veio recortada: não é tela
}

// ---- Várias capturas da mesma tela ----
/** Linhas inteiras, uma coluna a cada 4, só o verde: basta para achar o desencontro. */
export function greens({ w, h, px }: Pixels): Uint8Array {
  const c = ceil(w / 4), out = new Uint8Array(c * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < c; x++) out[y * c + x] = px[(y * w + x * 4) * 4 + 1];
  return out;
}
/** Quanto a captura `g` precisa descer para casar com `ref`, e que parte ainda fica diferente. */
export function align(ref: Uint8Array, g: Uint8Array, h: number): { dy: number; differ: number } {
  const c = ref.length / h; let dy = 0, differ = 9;
  for (const d of Array.from({ length: 33 }, (_, i) => (i & 1 ? -1 : 1) * ((i + 1) >> 1))) { // do zero para fora: no empate fica o menor
    let bad = 0, all = 0;
    for (let y = 16; y < h - 16; y += 2) { const a = y * c, b = (y - d) * c; for (let x = 0; x < c; x++) if (abs(ref[a + x] - g[b + x]) > 12) bad++; all += c; }
    if (bad / all < differ - 1e-9) { differ = bad / all; dy = d; }
  }
  return { dy, differ };
}
const far = (a: Uint8Array | Uint8ClampedArray, b: Uint8Array | Uint8ClampedArray, i: number) => max(abs(a[i] - b[i]), abs(a[i + 1] - b[i + 1]), abs(a[i + 2] - b[i + 2]));
/** Onde as capturas discordam: a maior mancha é o objeto. Recebe as reduzidas por `sample`, já alinhadas. */
export function* movingArea(all: Pixels[], step: number, full: { w: number; h: number }): Generator<void, Rect | null> {
  const { w, h } = all[0], n = all.length, votes = all.map(() => new Uint8Array(w * h)); let m: Mask = new Uint8Array(w * h);
  for (let i = 0; i < n; i++) { for (let j = i + 1; j < n; j++) { const a = all[i].px, b = all[j].px, s = votes[i], t = votes[j]; for (let k = 0; k < s.length; k++) if (far(a, b, k * 4) < SAME) { s[k]++; t[k]++; } } yield; }
  for (let k = 0; k < m.length; k++) { let top = 0; for (const v of votes) if (v[k] > top) top = v[k]; m[k] = top + 1 < n ? 1 : 0; }
  m = shrinkMask(grow(m, w, h, 2), w, h, 2); m = grow(shrinkMask(m, w, h, 1), w, h, 1);
  const r = around(biggest(m, w, h), w, h, 0.08); if (!r) return null;
  const x = r.x * step, y = r.y * step; return { x, y, w: min(full.w - x, r.w * step), h: min(full.h - y, r.h * step) };
}
/** O fundo limpo: em cada ponto, a cor em que mais fotos concordam, entre as que a IA diz não ter objeto ali. */
export function* cleanBackdrop(all: Pixels[], ai: Uint8Array[]): Generator<void, { rgb: Uint8Array; known: Uint8Array }> {
  const { w, h } = all[0], size = w * h, n = all.length, free = ai.map((a) => { const m = new Uint8Array(size); for (let i = 0; i < size; i++) if (a[i] > 25) m[i] = 1; return flip(grow(m, w, h, 3)); });
  const votes = free.map((f) => f.slice()); yield;
  for (let i = 0; i < n; i++) { for (let j = i + 1; j < n; j++) { const a = all[i].px, b = all[j].px, f = free[i], g = free[j], s = votes[i], t = votes[j]; for (let k = 0; k < size; k++) if (f[k] && g[k] && far(a, b, k * 4) < SAME) { s[k]++; t[k]++; } } yield; }
  const rgb = new Uint8Array(size * 3), known = new Uint8Array(size);
  for (let k = 0; k < size; k++) {
    let best = 0; for (let i = 1; i < n; i++) if (votes[i][k] > votes[best][k]) best = i;
    if (votes[best][k] < 2) continue; // só uma foto viu: pode ser sombra
    const p = all[best].px; known[k] = 1; rgb[k * 3] = p[k * 4]; rgb[k * 3 + 1] = p[k * 4 + 1]; rgb[k * 3 + 2] = p[k * 4 + 2];
  }
  return { rgb, known };
}
/** O fundo desta foto. Onde nenhuma mostrou, testa a cor conhecida mais próxima em cada uma das 4 direções e fica com a mais parecida. */
export function backdropFor({ w, h, px }: Pixels, { rgb, known }: { rgb: Uint8Array; known: Uint8Array }): Backdrop {
  const n = w * h, out: Backdrop = { rgb: rgb.slice(), known: known.slice(), diff: new Uint8Array(n).fill(255) }, B = out.rgb, d = out.diff;
  for (let i = 0; i < n; i++) if (known[i]) d[i] = max(abs(px[i * 4] - rgb[i * 3]), abs(px[i * 4 + 1] - rgb[i * 3 + 1]), abs(px[i * 4 + 2] - rgb[i * 3 + 2]));
  const test = (i: number, j: number) => { const o = i * 4, k = j * 3, e = max(abs(px[o] - rgb[k]), abs(px[o + 1] - rgb[k + 1]), abs(px[o + 2] - rgb[k + 2])); if (e < d[i] || !out.known[i]) { d[i] = e; out.known[i] = 2; B[i * 3] = rgb[k]; B[i * 3 + 1] = rgb[k + 1]; B[i * 3 + 2] = rgb[k + 2]; } };
  const line = (from: number, step: number, len: number) => { let j = -1; for (let k = 0, i = from; k < len; k++, i += step) if (known[i]) j = i; else if (j >= 0) test(i, j); };
  for (let x = 0; x < w; x++) { line(x, w, h); line((h - 1) * w + x, -w, h); }
  for (let y = 0; y < h; y++) { line(y * w, 1, w); line(y * w + w - 1, -1, w); }
  return out;
}

// ---- Uma captura só ----
/** Acha o bloco principal: denso, com muitos tons, fora das cores chapadas. */
export function mainBlock(p: Pixels): { area: Rect; colors: RGB[] } | null {
  const f = max(1, round(max(p.w, p.h) / 800)); let J = sample(p, f), { colors } = flatColors(J), y0 = 0, y1 = p.h;
  if (!colors.length) return null;
  const from = (q: Uint8Array, i: number, [r, g, b]: RGB) => max(abs(q[i] - r), abs(q[i + 1] - g), abs(q[i + 2] - b));
  { // barras de cima e de baixo (relógio, cabeçalho): linhas quase sem a cor da página
    const q = J.px as Uint8Array, page = new Uint8Array(J.h); let a = -1, b = 0;
    for (let y = 0; y < J.h; y++) { let k = 0; for (let x = 0; x < J.w; x++) if (from(q, (y * J.w + x) * 4, colors[0]) <= 8) k++; page[y] = k > J.w * 0.1 ? 1 : 0; }
    for (let y = 0; y < J.h; y++) { let k = 0; for (let v = -2; v <= 2; v++) k += page[max(0, min(J.h - 1, y + v))]; if (k > 2) { if (a < 0) a = y; b = y; } }
    if (a >= 0 && (b - a) * f > p.h * 0.2) { y0 = (a + 2) * f; y1 = min(p.h, (b - 1) * f); J = sample(p, f, 0, { x: 0, y: y0, w: p.w, h: y1 - y0 }); const c = flatColors(J).colors; if (c.length) colors = c; }
  }
  const { w, h } = J, n = w * h, q = J.px as Uint8Array, r = max(2, round(w * 0.008)); let m = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let d = 255; for (const c of colors) d = min(d, from(q, i * 4, c)); m[i] = d > 24 ? 1 : 0; }
  m = shrinkMask(grow(m, w, h, r), w, h, r);
  const sum = new Int32Array((w + 1) * (h + 1)), dense = new Uint8Array(n); // apaga letras e linhas finas
  for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < w; x++) { s += m[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = max(0, x - r), b = min(w, x + r + 1), t = max(0, y - r) * (w + 1), u = min(h, y + r + 1) * (w + 1); if (sum[u + b] - sum[u + a] - sum[t + b] + sum[t + a] > 0.55 * (b - a) * ((u - t) / (w + 1))) dense[y * w + x] = 1; }
  const { label, count } = pieces(dense, w, h), size = new Int32Array(count + 1), tones = Array.from({ length: count + 1 }, () => new Set<number>());
  for (let i = 0; i < n; i++) if (label[i]) { size[label[i]]++; tones[label[i]].add(((q[i * 4] >> 4) << 8) | ((q[i * 4 + 1] >> 4) << 4) | (q[i * 4 + 2] >> 4)); }
  let best = 0; for (let k = 1; k <= count; k++) if (size[k] >= 0.002 * n && size[k] * tones[k].size > (best ? size[best] * tones[best].size : 0)) best = k; // interface tem poucas cores; objeto fotografado tem muitos tons
  if (!best) return null;
  for (let i = 0; i < n; i++) m[i] = label[i] === best ? 1 : 0;
  const near = grow(m, w, h, 4 * r), with_ = new Uint8Array(count + 1); for (let i = 0; i < n; i++) if (near[i]) with_[label[i]] = 1; // peças vizinhas (espelho, roda) vêm junto
  for (let i = 0; i < n; i++) m[i] = label[i] && with_[label[i]] ? 1 : 0;
  const b = around(m, w, h, 0.1)!; return { colors, area: { x: b.x * f, y: y0 + b.y * f, w: min(p.w - b.x * f, b.w * f), h: min(y1 - y0 - b.y * f, b.h * f) } };
}
/** Sem outra foto para comparar, o fundo é a cor chapada mais parecida. */
export function flatBackdrop({ w, h, px }: Pixels, colors: RGB[]): Backdrop {
  const mix = colors.slice(0, 4).flatMap((a, i) => colors.slice(i + 1, 4).map((b) => { const r = b[0] - a[0], g = b[1] - a[1], c = b[2] - a[2]; return { a, r, g, b: c, q: r * r + g * g + c * c }; })).filter((u) => u.q > 10000);
  const n = w * h, out: Backdrop = { rgb: new Uint8Array(n * 3), known: new Uint8Array(n), diff: new Uint8Array(n).fill(255) };
  for (let i = 0; i < n; i++) {
    let b = colors[0], d = 256, blend = false; for (const c of colors) { const e = max(abs(px[i * 4] - c[0]), abs(px[i * 4 + 1] - c[1]), abs(px[i * 4 + 2] - c[2])); if (e < d) { d = e; b = c; } }
    if (d > SAME) for (const u of mix) { // linha do desenho da página: mistura de duas cores dela
      const x = px[i * 4], y = px[i * 4 + 1], z = px[i * 4 + 2], t = ((x - u.a[0]) * u.r + (y - u.a[1]) * u.g + (z - u.a[2]) * u.b) / u.q; if (t < 0.1 || t > 0.9) continue;
      const m: RGB = [u.a[0] + t * u.r, u.a[1] + t * u.g, u.a[2] + t * u.b], e = max(abs(x - m[0]), abs(y - m[1]), abs(z - m[2])); if (e < min(d, SAME)) { d = e; b = m; blend = true; }
    }
    out.rgb[i * 3] = b[0]; out.rgb[i * 3 + 1] = b[1]; out.rgb[i * 3 + 2] = b[2]; out.diff[i] = min(255, d); out.known[i] = blend ? 3 : max(...b) - min(...b) > VIVID ? 1 : 2; // cor viva da página vale como fundo visto
  }
  return out;
}

// ---- O recorte ----
/** Muda o tamanho de um recorte (0 a 255): média ao diminuir, meio-tom ao aumentar. */
export function resize(a: Uint8Array, w: number, h: number, W: number, H: number): Uint8Array {
  const t = new Float32Array(W * h), out = new Uint8Array(W * H);
  const plan = (from: number, to: number) => Array.from({ length: to }, (_, i) => { // pesos de cada ponto de saída
    const k = from / to, c = (i + 0.5) * k - 0.5, r = max(1, k), at: number[] = [], v: number[] = []; let s = 0;
    for (let j = ceil(c - r); j <= c + r; j++) { const q = 1 - abs(j - c) / r; if (q > 0) { at.push(max(0, min(from - 1, j))); v.push(q); s += q; } }
    return { at, v: v.map((q) => q / s) };
  });
  const X = plan(w, W), Y = plan(h, H);
  for (let x = 0; x < W; x++) { const { at, v } = X[x]; for (let y = 0, o = 0; y < h; y++, o += w) { let s = 0; for (let k = 0; k < at.length; k++) s += a[o + at[k]] * v[k]; t[y * W + x] = s; } }
  for (let y = 0; y < H; y++) { const { at, v } = Y[y]; for (let x = 0; x < W; x++) { let s = 0; for (let k = 0; k < at.length; k++) s += t[at[k] * W + x] * v[k]; out[y * W + x] = round(s); } }
  return out;
}

const REACH = [4, 8].flatMap((r) => [[-r, 0], [r, 0], [0, -r], [0, r], [-r, -r], [r, -r], [-r, r], [r, r]]);
/** Junta a IA (`ai`, 0 a 255) com o fundo conhecido. `alone`: só havia uma captura. */
export function* refine({ w, h, px }: Pixels, ai: Uint8Array, back: Backdrop, alone = false, log?: (piece: number[]) => void): Generator<void, Matte> {
  const n = w * h, { rgb: B, known, diff: d } = back, sat = new Uint8Array(n), vivid = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const r = B[i * 3], g = B[i * 3 + 1], b = B[i * 3 + 2]; sat[i] = known[i] ? max(r, g, b) - min(r, g, b) : 0; if (sat[i] > VIVID) vivid[i] = 1; }
  const near = grow(vivid, w, h, 6); // JPEG espalha cor viva por até 8 pixels
  yield;
  // 1. Igual ao fundo: manchas da mesma cor são fundo, mesmo dentro do contorno
  const like = new Uint8Array(n); for (let i = 0; i < n; i++) if (known[i] && d[i] < (vivid[i] || (near[i] && known[i] === 1) ? 22 : SAME)) like[i] = 1;
  const { label, count } = pieces(like, w, h), size = new Int32Array(count + 1), exact = new Int32Array(count + 1), seen = new Int32Array(count + 1), mixed = new Int32Array(count + 1), sure = new Float64Array(count + 1), tint = new Float64Array(count + 1), bias = new Float64Array((count + 1) * 3), same = new Uint8Array(count + 1), at = new Int32Array(count + 1);
  for (let i = 0; i < n; i++) {
    const l = label[i]; if (!l) continue;
    if (!size[l]++) at[l] = i; if (d[i] <= (vivid[i] ? 12 : known[i] === 1 ? (near[i] ? 8 : 5) : 4)) exact[l]++; if (known[i] === 1) seen[l]++; else if (known[i] === 3) mixed[l]++;
    sure[l] += ai[i]; tint[l] += sat[i]; for (let c = 0; c < 3; c++) bias[l * 3 + c] += px[i * 4 + c] - B[i * 3 + c];
  }
  // Contorno de cada mancha: quem é vão de verdade encosta em algo bem diferente do fundo; brilho branco do próprio objeto vai mudando aos poucos
  const rim = new Int32Array(count + 1), soft = new Int32Array(count + 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = label[y * w + x]; if (!l || size[l] >= n * 0.01) continue;
    for (const [a, b] of REACH) { const u = x + a, v = y + b; if (u < 0 || v < 0 || u >= w || v >= h) continue; const j = v * w + u; if (label[j] === l) continue; rim[l]++; if (d[j] < 60) soft[l]++; }
  }
  for (let l = 1; l <= count; l++) {
    const s = size[l], bright = tint[l] / s > VIVID, off = max(abs(bias[l * 3]), abs(bias[l * 3 + 1]), abs(bias[l * 3 + 2])) / s, conf = sure[l] / s / 255, seem = seen[l] > s * 0.5;
    if (exact[l] <= s * 0.5) same[l] = 0;
    else if (mixed[l] > s * 0.3) same[l] = off < 9 && s >= 12 && conf < 0.6 ? 1 : 0;
    else if (bright) same[l] = off < 9 && s >= 5 && (conf < 0.97 || (seem && (alone ? s >= n * 1.2e-4 && exact[l] > s * 0.75 : s >= n * 4e-5))) ? 1 : 0;
    else same[l] = off < 4 && s >= 12 && conf < 0.92 && !(conf > 0.16 && soft[l] > rim[l] * (s < n * 4e-4 ? 0.22 : 0.4)) ? 1 : 0;
    log?.([l, s, exact[l] / s, off, conf, seen[l] / s, tint[l] / s, same[l], soft[l] / max(1, rim[l]), at[l] % w, floor(at[l] / w)]);
  }
  const equal = new Uint8Array(n); for (let i = 0; i < n; i++) equal[i] = same[label[i]];
  yield;
  // 2. Sombra sobre fundo colorido: a mesma cor, mais escura. Vale encostada em fundo certo ou, num vão estreito, se chega quase à cor pura
  const k = new Float32Array(n), dark = equal.slice();
  for (let i = 0; i < n; i++) if (vivid[i]) {
    const o = i * 4, p = i * 3, r = B[p], g = B[p + 1], b = B[p + 2], t = (px[o] * r + px[o + 1] * g + px[o + 2] * b) / (r * r + g * g + b * b); k[i] = t;
    if (t < 1.05 && ((t > 0.3 && ai[i] < 247) || (t > 0.15 && ai[i] < 230)) && max(abs(px[o] - t * r), abs(px[o + 1] - t * g), abs(px[o + 2] - t * b)) < 22) dark[i] = 1;
  }
  // Letra colorida perto da beirada não é sombra: passagem de 1 ou 2 pixels não conta como encostada
  const wide = grow(shrinkMask(dark, w, h, 1), w, h, 1); for (let i = 0; i < n; i++) wide[i] = equal[i] || (wide[i] && dark[i]) ? 1 : 0;
  const s2 = pieces(wide, w, h), touch = new Uint8Array(s2.count + 1), bg = new Uint8Array(n);
  const area2 = new Int32Array(s2.count + 1), top2 = new Float32Array(s2.count + 1), sure2 = new Float64Array(s2.count + 1);
  for (let i = 0; i < n; i++) { const l = s2.label[i]; if (!l) continue; if (equal[i]) touch[l] = 1; area2[l]++; sure2[l] += ai[i]; if (k[i] > top2[l]) top2[l] = k[i]; }
  for (let l = 1; l <= s2.count; l++) if (area2[l] >= 12 && top2[l] > 0.8 && sure2[l] < area2[l] * 217) touch[l] = 1;
  for (let i = 0; i < n; i++) if (s2.label[i]) bg[i] = touch[s2.label[i]];
  const rest = grow(bg, w, h, 2); for (let i = 0; i < n; i++) if (rest[i] && dark[i]) bg[i] = 1;
  yield;
  // 3. Objeto: a IA diz que sim, ou é uma região cercada por objeto que não é fundo
  const tinted = (i: number) => vivid[i] === 1 && ai[i] < 128 && max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) - min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) > 40; // pode ser a cor da página vista por um vão
  let ob: Mask = new Uint8Array(n); for (let i = 0; i < n; i++) if (!bg[i] && (ai[i] > 127 || (ai[i] > 50 && known[i] === 1 && d[i] > 100 && !dark[i]))) ob[i] = 1; // na dúvida da IA, decide a diferença para o fundo visto
  ob = biggest(grow(ob, w, h, 1), w, h); for (let i = 0; i < n; i++) if (bg[i]) ob[i] = 0;
  let inner = fillHoles(ob, w, h); for (let i = 0; i < n; i++) inner[i] = ob[i] || (equal[i] && inner[i]) ? 1 : 0;
  inner = fillHoles(inner, w, h); for (let i = 0; i < n; i++) if (inner[i] && !bg[i] && !(tinted(i) && d[i] < 70 && k[i] > 0.3)) ob[i] = 1;
  yield;
  const open = grow(shrinkMask(ob, w, h, 1), w, h, 1); for (let i = 0; i < n; i++) if (!open[i] && ai[i] <= 204) ob[i] = 0; // fiapos, onde a IA não tem certeza
  ob = biggest(ob, w, h);
  { // buraco sem nada da cor do fundo é defeito: tampa
    const full = fillHoles(ob, w, h), gap = new Uint8Array(n); for (let i = 0; i < n; i++) if (full[i] && !ob[i]) gap[i] = 1;
    const p = pieces(gap, w, h), real = new Uint8Array(p.count + 1); for (let i = 0; i < n; i++) if (p.label[i] && (equal[i] || tinted(i))) real[p.label[i]] = 1;
    for (let i = 0; i < n; i++) if (gap[i] && !real[p.label[i]]) ob[i] = 1;
  }
  yield;
  // 4. Borda: cada pixel é uma mistura do objeto ao lado com o fundo
  const core = shrinkMask(ob, w, h, 2), edge = grow(ob, w, h, 1), alpha = new Uint8Array(n), color = new Uint8ClampedArray(n * 4);
  const ring: [number, number, number][] = []; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x || y) if (x * x + y * y < 25) ring.push([x, y, x * x + y * y]);
  ring.sort((a, b) => a[2] - b[2]);
  for (let i = 0; i < n; i++) {
    const o = i * 4, p = i * 3; color[o] = px[o]; color[o + 1] = px[o + 1]; color[o + 2] = px[o + 2]; color[o + 3] = 255;
    if (core[i]) { alpha[i] = 255; continue; } if (!edge[i]) continue;
    const x = i % w, y = (i / w) | 0; let j = -1;
    for (const [a, b] of ring) { const u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < w && v < h && core[v * w + u]) { j = (v * w + u) * 4; break; } }
    if (j < 0) { alpha[i] = ob[i] * 255; continue; }
    const r = px[j] - B[p], g = px[j + 1] - B[p + 1], b = px[j + 2] - B[p + 2], vv = r * r + g * g + b * b; let a: number;
    if (known[i] && vv > 1600) { a = max(0, min(1, ((px[o] - B[p]) * r + (px[o + 1] - B[p + 1]) * g + (px[o + 2] - B[p + 2]) * b) / vv)); if (!ob[i]) a = min(a, ai[i] / 255 + 0.25); } else a = ob[i] ? max(ai[i] / 255, 0.5) : 0;
    if (a < 0.08) continue;
    alpha[i] = round(a * 255);
    if (a < 0.98 && known[i]) { const z = 1 - a, m = 1 / max(a, 0.25); for (let c = 0; c < 3; c++) color[o + c] = (px[o + c] - z * B[p + c]) * m; }
  }
  return { alpha, color };
}
