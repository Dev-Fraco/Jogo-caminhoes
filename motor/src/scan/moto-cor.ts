import { imageOf, numbers, openGlb, saveGlb, type Glb } from './glb';
import { fitBike, moved, type Fitted, type Pin, type Shape, type Wheels } from './moto';

/** Pinta a moto-base com o que a foto mostra: a cor de cada peça e, na carenagem, os desenhos com borda limpa. */
export interface Rgba { w: number; h: number; rgba: Uint8Array | Uint8ClampedArray }
type RGB = [number, number, number];
/** Dados que acompanham a moto-base: nomes das peças, cores de cada material e o que a foto de referência mostrava em cada um. */
export interface Mold { parts: string[]; mats: [string, RGB][]; /** "peça|material" ou "|material" -> cor média na foto de referência, de cada lado */ seen: Record<string, RGB>[] }
export interface BikeInput { glb: ArrayBuffer; mold: Mold; /** textura de cor da moto-base */ skin: Rgba; /** sombra dos cantos, em cinza */ shade: Rgba; /** a melhor foto de lado e, se houver, a do outro lado */ views: BikeView[]; pins?: Pin[]; /** fotos de frente ou de trás, só pela largura */ front?: Shape; onProgress?: (f: number, step: string) => Promise<void> }
export interface BikeView { shape: Shape; photo: Rgba; wheels: Wheels }
export interface BikeResult { glb: Glb; skin: { w: number; h: number; rgba: Uint8ClampedArray }; fit: Fitted; triangles: number; size: [number, number, number]; /** usou os desenhos da moto-base, porque a foto tem os mesmos */ same: boolean; art: number }

const PAINTED = ['tanque', 'aleta', 'rabeta', 'lateral', 'paralama', 'saia', 'abaazul', 'aba', 'ladofarol', 'quina', 'acabamento'];
/** Plásticos que podem ser da cor da moto; metal e motor só ficam mais claros ou escuros; o que não está aqui não muda. */
const PLASTIC = ['tampa', 'barriga', 'asa', 'subtanque', 'banco', 'garupa', 'triang'], METAL = /^(carter|tampaemb|tampaest|tampapinhao|filtro_?|aleta_m|cilindro|coluna|cabecote|escape|ponteira|placa_quadro|suporte_garupa|braco_[de]|disco|aranha|cubo|pivo)$/, RIM = ['aro', 'raio'], COLORED = ['garfo', 'filete', 'mola'];
const ACCENT = ['vermelho', 'grafite', 'branco'];
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const srgb = (v: number) => { const c = Math.min(1, Math.max(0, v)); return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); };
const lum = (c: ArrayLike<number>) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
/** Distância entre cores que pesa mais o tom do que o claro e escuro, porque sombra e brilho não são tinta. */
const feel = (r: number, g: number, b: number): RGB => { const R = Math.cbrt(r), G = Math.cbrt(g), B = Math.cbrt(b), L = R * 0.25 + G * 0.6 + B * 0.15; return [L * 0.75, (R - G) * 2.2, (B - (R + G) / 2) * 1.5]; };
const mid = (v: number[]) => { v.sort((a, b) => a - b); return v[v.length >> 1]; };

interface Mesh { pos: Float32Array; nor: Float32Array; uv: Float32Array; tri: Uint32Array; part: Uint8Array; wheel: Uint8Array; spans: { node: number; from: number; count: number; pos: number; nor: number }[]; at: Map<number, number[]> }
/** Junta as peças do arquivo num só lugar, já nas posições do mundo. */
export function gather(g: Glb): Mesh {
  const up = new Map<number, number>(); g.json.nodes.forEach((n: any, i: number) => (n.children ?? []).forEach((c: number) => up.set(c, i)));
  const P: number[] = [], N: number[] = [], U: number[] = [], T: number[] = [], K: number[] = [], W: number[] = [], spans: Mesh['spans'] = [], at: Mesh['at'] = new Map();
  g.json.nodes.forEach((n: any, i: number) => {
    const o = [0, 0, 0]; for (let k: number | undefined = i; k !== undefined; k = up.get(k)) (g.json.nodes[k].translation ?? [0, 0, 0]).forEach((v: number, a: number) => (o[a] += v)); at.set(i, o);
    for (const p of g.json.meshes[n.mesh].primitives) {
      const from = P.length / 3, q = numbers(g, p.attributes.POSITION), r = numbers(g, p.attributes.NORMAL), u = numbers(g, p.attributes.TEXCOORD_0), k = numbers(g, p.attributes._PECA), w = n.name === 'roda_traseira' ? 1 : n.name === 'roda_dianteira' ? 2 : 0;
      for (let v = 0; v < q.length; v++) { P.push(q[v] + o[v % 3]); N.push(r[v]); } for (const v of u) U.push(v); for (const v of k) { K.push(Math.round(v)); W.push(w); } for (const t of numbers(g, p.indices)) T.push(t + from);
      spans.push({ node: i, from, count: k.length, pos: p.attributes.POSITION, nor: p.attributes.NORMAL });
    }
  });
  return { pos: Float32Array.from(P), nor: Float32Array.from(N), uv: Float32Array.from(U), tri: Uint32Array.from(T), part: Uint8Array.from(K), wheel: Uint8Array.from(W), spans, at };
}

const matOf = (mats: Mold['mats']) => {
  const f = mats.map(([, c]) => feel(...c)), memo = new Map<number, number>();
  return (r: number, g: number, b: number) => { const key = (Math.round(Math.cbrt(r) * 60) << 14) | (Math.round(Math.cbrt(g) * 60) << 7) | Math.round(Math.cbrt(b) * 60); let k = memo.get(key); if (k === undefined) { const q = feel(r, g, b); let d = 1e9; k = 0; f.forEach((c, i) => { const e = (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2 + (c[2] - q[2]) ** 2; if (e < d) { d = e; k = i; } }); memo.set(key, k); } return k; };
};
const Z = { x: -0.75, y: -0.06, step: 0.0025, w: 1160, h: 580 };

/** O que aparece de lado: em cada ponto, a peça, o material e a cor da foto. */
function look(m: Mesh, p: Float32Array, skin: Rgba, shadeAt: (u: number, v: number) => number, v: BikeView, fit: Fitted, mat: (r: number, g: number, b: number) => number, body: Set<number>) {
  const n = Z.w * Z.h, deep = new Float32Array(n).fill(-1e9), part = new Int16Array(n).fill(-1), mt = new Uint8Array(n), side = fit.frame.flip ? -1 : 1, rgb = new Float32Array(n * 3);
  for (let t = 0; t < m.tri.length; t += 3) {
    const [a, b, c] = [m.tri[t], m.tri[t + 1], m.tri[t + 2]], X = [a, b, c].map((i) => (p[i * 3] - Z.x) / Z.step), Y = [a, b, c].map((i) => (p[i * 3 + 1] - Z.y) / Z.step), D = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0]); if (Math.abs(D) < 1e-6) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(...Y))); y <= Math.min(Z.h - 1, Math.max(...Y)); y++) for (let x = Math.max(0, Math.ceil(Math.min(...X))); x <= Math.min(Z.w - 1, Math.max(...X)); x++) {
      const s = ((x - X[0]) * (Y[2] - Y[0]) - (y - Y[0]) * (X[2] - X[0])) / D, r = ((X[1] - X[0]) * (y - Y[0]) - (Y[1] - Y[0]) * (x - X[0])) / D, o = 1 - s - r; if (s < -1e-6 || r < -1e-6 || o < -1e-6) continue;
      const z = side * (p[a * 3 + 2] * o + p[b * 3 + 2] * s + p[c * 3 + 2] * r), i = y * Z.w + x; if (z <= deep[i]) continue; deep[i] = z;
      const U = m.uv[a * 2] * o + m.uv[b * 2] * s + m.uv[c * 2] * r, V = m.uv[a * 2 + 1] * o + m.uv[b * 2 + 1] * s + m.uv[c * 2 + 1] * r, q = (Math.min(skin.h - 1, Math.max(0, Math.floor(V * skin.h))) * skin.w + Math.min(skin.w - 1, Math.max(0, Math.floor(U * skin.w)))) * 4, k = 1 / shadeAt(U, V);
      part[i] = m.part[a]; mt[i] = mat(LIN[skin.rgba[q]] * k, LIN[skin.rgba[q + 1]] * k, LIN[skin.rgba[q + 2]] * k);
    }
  }
  const inside = (x: number, y: number) => Math.hypot(x, y - fit.warp.rear) < fit.warp.rear * 0.95 || Math.hypot(x - fit.warp.axles, y - fit.warp.front) < fit.warp.front * 0.95;
  const { photo, shape } = v, kx = photo.w / shape.w, ky = photo.h / shape.h;
  for (let y = 0; y < Z.h; y++) for (let x = 0; x < Z.w; x++) {
    const i = y * Z.w + x; if (part[i] < 0) continue; if (body.has(part[i]) && inside(Z.x + x * Z.step, Z.y + y * Z.step)) { part[i] = -1; continue; } const [a, b] = fit.frame.toPhoto(Z.x + x * Z.step, Z.y + y * Z.step), u = Math.round(a), w = Math.round(b);
    if (u < 1 || w < 1 || u >= shape.w - 1 || w >= shape.h - 1 || !shape.mask[w * shape.w + u]) { part[i] = -1; continue; }
    const q = (Math.min(photo.h - 1, Math.round(b * ky)) * photo.w + Math.min(photo.w - 1, Math.round(a * kx))) * 4; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = LIN[photo.rgba[q + c]];
  }
  return { part, mt, rgb };
}
type Look = ReturnType<typeof look>;
/** Cor do meio de cada peça e de cada material. */
export function census(l: Look, mold: Mold): Map<string, { c: RGB; n: number }> {
  const bag = new Map<string, number[]>(); for (let i = 0; i < l.part.length; i++) if (l.part[i] >= 0) for (const k of [`${mold.parts[l.part[i]]}|${mold.mats[l.mt[i]][0]}`, `|${mold.mats[l.mt[i]][0]}`]) { let b = bag.get(k); if (!b) bag.set(k, (b = [])); b.push(i); }
  return new Map([...bag].map(([k, b]) => [k, { n: b.length, c: [0, 1, 2].map((c) => mid(b.map((i) => l.rgb[i * 3 + c]))) as RGB }]));
}

/** Se os desenhos da moto-base caem em cima dos desenhos da foto: 0,5 é acaso, 1 é igual. */
function sameArt(l: Look, mold: Mold): number {
  const D: number[] = [], B: number[] = [], art = new Set(mold.mats.map(([n], i) => (ACCENT.includes(n) ? i : -1))), blue = mold.mats.findIndex(([n]) => n === 'azul'), ok = new Set(['tanque', 'aleta', 'rabeta'].map((n) => mold.parts.indexOf(n)));
  for (let i = 0; i < l.part.length; i += 3) if (ok.has(l.part[i])) { if (art.has(l.mt[i])) D.push(i); else if (l.mt[i] === blue) B.push(i); }
  if (D.length < 60 || B.length < 60) return 0; const base = feel(...([0, 1, 2].map((c) => mid(B.map((i) => l.rgb[i * 3 + c]))) as RGB));
  const far = (i: number) => { const f = feel(l.rgb[i * 3], l.rgb[i * 3 + 1], l.rgb[i * 3 + 2]); return Math.hypot(f[0] - base[0], f[1] - base[1], f[2] - base[2]); }, d = D.map(far), b = B.map(far).sort((p, q) => p - q); let s = 0;
  for (const v of d) { let lo = 0, hi = b.length; while (lo < hi) { const c = (lo + hi) >> 1; if (b[c] < v) lo = c + 1; else hi = c; } s += lo / b.length; } return s / d.length;
}

/** Poucas tintas lisas no lugar da foto da carenagem: tira brilho e sombra e deixa a borda dos desenhos limpa. */
function flatten(l: Look, mold: Mold) {
  const paint = new Set(PAINTED.map((n) => mold.parts.indexOf(n))), I: number[] = []; for (let i = 0; i < l.part.length; i++) if (paint.has(l.part[i])) I.push(i);
  if (I.length < 500) return null; const F = I.map((i) => feel(l.rgb[i * 3], l.rgb[i * 3 + 1], l.rgb[i * 3 + 2])), some = F.filter((_, i) => i % 7 === 0), K = 6, C: RGB[] = [some.slice().sort((a, b) => a[0] - b[0])[some.length >> 1]], dist = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (C.length < K) { const e = some.map((f) => Math.min(...C.map((c) => dist(f, c)))), cut = e.slice().sort((a, b) => a - b)[Math.floor(e.length * 0.97)]; C.push(some[e.findIndex((v) => v >= cut)]); } // o canto mais longe, sem ser um ponto perdido
  const nearest = (f: RGB) => { let k = 0, d = 1e9; for (let j = 0; j < C.length; j++) { const e = dist(f, C[j]); if (e < d) { d = e; k = j; } } return k; };
  for (let it = 0; it < 12; it++) { const s = C.map(() => [0, 0, 0, 0]); for (const f of some) { const q = s[nearest(f)]; q[0] += f[0]; q[1] += f[1]; q[2] += f[2]; q[3]++; } s.forEach((q, k) => { if (q[3]) C[k] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; }); }
  const lab = F.map(nearest), count = C.map((_, k) => lab.filter((v) => v === k).length), to = C.map((_, k) => k);
  /** O mesmo tom, mais claro e mais lavado: é reflexo em cima da tinta. */
  const glare = (a: RGB, b: RGB) => { const p = Math.hypot(a[1], a[2]), q = Math.hypot(b[1], b[2]); return p > 0.2 && q > p * 0.12 && b[0] > a[0] && q < p * 1.05 && (a[1] * b[1] + a[2] * b[2]) / (p * q) > 0.93; };
  // tons claros e escuros da mesma tinta viram um só, o que mais aparece
  for (const a of C.map((_, k) => k).sort((p, q) => count[q] - count[p])) for (const b of C.keys()) if (b !== a && to[a] === a && to[b] === b && count[b] <= count[a]) { const hue = Math.hypot(C[a][1] - C[b][1], C[a][2] - C[b][2]), light = Math.abs(C[a][0] - C[b][0]), color = Math.max(Math.hypot(C[a][1], C[a][2]), Math.hypot(C[b][1], C[b][2])); if ((hue < 0.1 && light < 0.13) || (color > 0.3 && hue < 0.35 * color && light < 0.24) || glare(C[a], C[b]) || count[b] < I.length * 0.012) to[b] = a; }
  const kinds = [...new Set(to)].sort((p, q) => count[q] - count[p]), color = kinds.map((k) => { const m = I.filter((_, i) => to[lab[i]] === k); return [0, 1, 2].map((c) => mid(m.map((i) => l.rgb[i * 3 + c]))) as RGB; });
  // pedaço pequeno solto é brilho, parafuso ou letra: toma a tinta que está em volta
  const n = Z.w * Z.h, own = new Int8Array(n).fill(-1); I.forEach((i, j) => { own[i] = kinds.indexOf(to[lab[j]]); });
  for (let round = 0; round < 3; round++) {
    const seen = new Uint8Array(n); for (const i0 of I) {
      if (seen[i0]) continue; const k = own[i0], blob = [i0], edge = new Float64Array(kinds.length); seen[i0] = 1;
      for (let q = 0; q < blob.length; q++) for (const j of [blob[q] - 1, blob[q] + 1, blob[q] - Z.w, blob[q] + Z.w]) if (own[j] >= 0) { if (own[j] !== k) edge[own[j]]++; else if (!seen[j]) { seen[j] = 1; blob.push(j); } }
      const best = edge.indexOf(Math.max(...edge)); if (edge[best] > 0 && blob.length < I.length * 0.022) for (const i of blob) own[i] = best;
    }
  }
  // cada tinta vira uma mancha borrada; onde ela é a mais forte, a borda sai lisa
  const map = kinds.map(() => new Float32Array(n)); for (const i of I) map[own[i]][i] = 1;
  const R = 3; for (const m of map) for (let pass = 0; pass < 3; pass++) { const t = new Float32Array(n); for (let y = 0; y < Z.h; y++) { let s = 0; for (let x = -R; x < Z.w; x++) { if (x + R < Z.w) s += m[y * Z.w + x + R]; if (x - R - 1 >= 0) s -= m[y * Z.w + x - R - 1]; if (x >= 0) t[y * Z.w + x] = s; } } for (let x = 0; x < Z.w; x++) { let s = 0; for (let y = -R; y < Z.h; y++) { if (y + R < Z.h) s += t[(y + R) * Z.w + x]; if (y - R - 1 >= 0) s -= t[(y - R - 1) * Z.w + x]; if (y >= 0) m[y * Z.w + x] = s; } } }
  const votes = new Map<number, number[]>(), sum = kinds.map(() => 0); for (const i of I) { let v = votes.get(l.part[i]); if (!v) votes.set(l.part[i], (v = kinds.map(() => 0))); v[own[i]]++; sum[own[i]]++; }
  const most = sum.indexOf(Math.max(...sum)), usual = new Map([...votes].map(([k, v]) => [k, v.indexOf(Math.max(...v))]));
  return { map, color, /** a tinta de cada peça, para onde a foto não mostra */ usual: (part: number) => usual.get(part) ?? most };
}

export function lookAt(input: BikeInput, m: Mesh, p: Float32Array, v: BikeView, fit: Fitted) {
  const { skin, shade, mold } = input, shadeAt = (u: number, w: number) => 0.42 + 0.58 * (shade.rgba[(Math.min(shade.h - 1, Math.max(0, Math.floor(w * shade.h))) * shade.w + Math.min(shade.w - 1, Math.max(0, Math.floor(u * shade.w)))) * 4] / 255);
  return look(m, p, skin, shadeAt, v, fit, matOf(mold.mats), new Set([...PAINTED, ...PLASTIC].map((n) => mold.parts.indexOf(n))));
}

export async function buildBike(input: BikeInput): Promise<BikeResult> {
  const say = input.onProgress ?? (async () => {}), g = openGlb(input.glb), m = gather(g), { mold, skin, shade } = input, main = input.views[0]; await say(0.05, 'Encaixando a moto no contorno');
  // a frente é o lado que combina melhor
  const fits = [false, true].map((flip) => fitBike(m.pos, m.tri, m.wheel, main.shape, main.wheels, flip, input.pins)), fit = fits[0].match >= fits[1].match ? fits[0] : fits[1], p = moved(m.pos, m.wheel, fit.warp); await say(0.35, 'Medindo as cores de cada peça');
  if (input.front) { // largura: só vale se a foto for mesmo de frente ou de costas
    const box = (s: Shape) => { let a = s.w, b = 0, c = s.h, d = 0; for (let i = 0; i < s.mask.length; i++) if (s.mask[i]) { const x = i % s.w, y = (i / s.w) | 0; if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; } return (b - a + 1) / (d - c + 1); };
    let top = 0; for (let i = 1; i < p.length; i += 3) top = Math.max(top, p[i]); const k = (box(input.front) * top) / 0.816; if (k > 0.75 && k < 1.12) { const s = Math.min(1.06, Math.max(0.88, k)); for (let i = 0, v = 0; i < p.length; i += 3, v++) if (!m.wheel[v]) p[i + 2] *= s; }
  }
  const l = lookAt(input, m, p, main, fit), now = census(l, mold), seen = mold.seen[fit.frame.flip ? 1 : 0], others = input.views.slice(1).map((v) => { const [q, z] = [false, true].map((flip) => fitBike(m.pos, m.tri, m.wheel, v.shape, v.wheels, flip)), f = q.match >= z.match ? q : z; return sameArt(lookAt(input, m, moved(m.pos, m.wheel, f.warp), v, f), mold); }), art0 = Math.max(sameArt(l, mold), ...others), same = art0 > 0.86, art = same ? null : flatten(l, mold); await say(0.55, 'Pintando');
  /** Se a foto é mais clara que a de referência, soma a diferença; se é mais escura, escurece na mesma proporção. */
  const turn = (c: RGB, was: RGB, is: RGB) => c.map((v, i) => Math.min(0.85, is[i] > was[i] ? v + (is[i] - was[i]) : v * Math.max(0.15, is[i] / Math.max(1e-4, was[i])))) as RGB;
  const blue = mold.mats.findIndex(([n]) => n === 'azul'), base = mold.mats[blue][1], was = seen['|azul'], inks = art?.color.map((c) => turn(base, was, c));
  const memo = new Map<number, RGB>(), colorOf = (part: number, k: number): RGB => {
    const id = part * 64 + k; let r = memo.get(id); if (r) return r; const [mat, c] = mold.mats[k], name = mold.parts[part], from = name === 'raio' ? 'aro' : name === 'garupa' ? 'banco' : name;
    const one = (key: string) => { const s = seen[key], n = now.get(key); return s && n && n.n > 60 ? { is: n.c, was: s, c: turn(c, s, n.c) } : null; }, q = one(`${from}|${mat}`) ?? (COLORED.includes(from) || METAL.test(from) ? one(`|${mat}`) : null), gray = (v: number): RGB => [v, v, v * 1.02], sat = (v: RGB) => (Math.max(...v) - Math.min(...v)) / (Math.max(...v) + 0.01);
    r = c;
    if (q && PAINTED.includes(name) && (same || k === blue)) r = q.c;
    else if (q && COLORED.includes(name)) { const t = Math.min(1, sat(q.is) / Math.max(0.05, sat(q.was) * 0.8)) ** 2, g = gray(Math.min(0.5, Math.max(0.05, lum(q.is) * 1.5))); r = c.map((v, i) => v * t + g[i] * (1 - t)) as RGB; }
    else if (q && METAL.test(name)) { const was = lum(q.was), is = lum(q.is), v = lum(c), m = is > was * 1.6 ? Math.min(0.55, v + (is - was * 1.6)) : is < was * 0.5 ? v * Math.max(0.12, (is / was) * 2) : v; r = c.map((x) => (x * m) / v) as RGB; }
    else if (q && (PLASTIC.includes(name) || RIM.includes(name)) && !same) {
      // liso: uma das tintas da carenagem, se for colorido; senão um cinza
      const cand = [...(inks ?? []), gray(lum(q.c))], f = feel(...q.c); r = sat(q.c) > 0.3 ? cand.reduce((a, b) => { const d = (z: RGB) => { const e = feel(...z); return Math.hypot(e[0] - f[0], e[1] - f[1], e[2] - f[2]); }; return d(b) < d(a) ? b : a; }) : gray(Math.min(0.6, lum(q.c)));
    }
    memo.set(id, r); return r;
  };
  const out = new Uint8ClampedArray(skin.rgba), done = new Uint8Array(skin.w * skin.h), mat = matOf(mold.mats), paint = new Set(PAINTED.map((n) => mold.parts.indexOf(n))), drawn = new Set([blue, ...mold.mats.map(([n], i) => (ACCENT.includes(n) ? i : -1))]);
  const N = turned(m, fit); // direção nova de cada ponto
  for (let t = 0; t < m.tri.length; t += 3) {
    if (t % 30000 === 0) await say(0.55 + (0.35 * t) / m.tri.length, 'Pintando');
    const [a, b, c] = [m.tri[t], m.tri[t + 1], m.tri[t + 2]], X = [a, b, c].map((i) => m.uv[i * 2] * skin.w - 0.5), Y = [a, b, c].map((i) => m.uv[i * 2 + 1] * skin.h - 0.5), D = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0]); if (Math.abs(D) < 1e-9) continue;
    const part = m.part[a], ink = inks && paint.has(part), e = 1.5 / Math.sqrt(Math.abs(D) + 1);
    for (let y = Math.max(0, Math.floor(Math.min(...Y)) - 1); y <= Math.min(skin.h - 1, Math.max(...Y) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(...X)) - 1); x <= Math.min(skin.w - 1, Math.max(...X) + 1); x++) {
      const s = ((x - X[0]) * (Y[2] - Y[0]) - (y - Y[0]) * (X[2] - X[0])) / D, r = ((X[1] - X[0]) * (y - Y[0]) - (Y[1] - Y[0]) * (x - X[0])) / D, o = 1 - s - r, i = y * skin.w + x, inside = s >= 0 && r >= 0 && o >= 0; if (!inside && (done[i] || s < -e || r < -e || o < -e)) continue; if (done[i] === 2) continue; done[i] = inside ? 2 : 1;
      const q = i * 4, h = 0.42 + 0.58 * (shade.rgba[(Math.min(shade.h - 1, ((y + 0.5) * shade.h / skin.h) | 0) * shade.w + Math.min(shade.w - 1, ((x + 0.5) * shade.w / skin.w) | 0)) * 4] / 255), R = LIN[skin.rgba[q]], G = LIN[skin.rgba[q + 1]], B = LIN[skin.rgba[q + 2]], k = mat(R / h, G / h, B / h);
      if (ink && drawn.has(k)) {
        const px = (p[a * 3] * o + p[b * 3] * s + p[c * 3] * r - Z.x) / Z.step, py = (p[a * 3 + 1] * o + p[b * 3 + 1] * s + p[c * 3 + 1] * r - Z.y) / Z.step, nz = Math.abs(N[a * 3 + 2] * o + N[b * 3 + 2] * s + N[c * 3 + 2] * r); let v = art!.usual(part), best = 0;
        if (nz > 0.22 && px > 1 && py > 1 && px < Z.w - 2 && py < Z.h - 2) { const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, j = iy * Z.w + ix; art!.map.forEach((M, w) => { const z = (M[j] * (1 - fx) + M[j + 1] * fx) * (1 - fy) + (M[j + Z.w] * (1 - fx) + M[j + Z.w + 1] * fx) * fy; if (z > best) { best = z; v = w; } }); }
        for (let w = 0; w < 3; w++) out[q + w] = srgb(inks![v][w] * h);
      } else { const c0 = mold.mats[k][1], c1 = colorOf(part, k), src = [R, G, B]; for (let w = 0; w < 3; w++) out[q + w] = srgb((src[w] * c1[w]) / Math.max(1e-4, c0[w])); }
    }
  }
  await say(0.92, 'Juntando as peças'); const size = write(g, m, p, N, fit); return { glb: g, skin: { w: skin.w, h: skin.h, rgba: out }, fit, triangles: m.tri.length / 3, size, same, art: art0 };
}

/** As direções da superfície depois da deformação. */
function turned(m: Mesh, fit: Fitted): Float32Array {
  const N = m.nor.slice(), e = 0.004;
  for (let v = 0, i = 0; i < N.length; i += 3, v++) {
    if (m.wheel[v]) continue; const x = m.pos[i], y = m.pos[i + 1], a = fit.warp.move(x + e, y), b = fit.warp.move(x - e, y), c = fit.warp.move(x, y + e), d = fit.warp.move(x, y - e), xx = (a[0] - b[0]) / (2 * e), yx = (a[1] - b[1]) / (2 * e), xy = (c[0] - d[0]) / (2 * e), yy = (c[1] - d[1]) / (2 * e), D = xx * yy - xy * yx;
    if (D < 0.05) continue; const nx = (yy * N[i] - yx * N[i + 1]) / D, ny = (-xy * N[i] + xx * N[i + 1]) / D, l = Math.hypot(nx, ny, N[i + 2]) || 1; N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] /= l;
  }
  return N;
}
/** Põe tudo de volta no arquivo, com o eixo de cada peça no lugar novo. */
function write(g: Glb, m: Mesh, p: Float32Array, N: Float32Array, fit: Fitted): [number, number, number] {
  const nodes = g.json.nodes, up = new Map<number, number>(), home = new Map<number, number[]>(); nodes.forEach((n: any, i: number) => (n.children ?? []).forEach((c: number) => up.set(c, i)));
  nodes.forEach((n: any, i: number) => { const o = m.at.get(i)!; home.set(i, n.name === 'roda_traseira' ? [0, fit.warp.rear, 0] : n.name === 'roda_dianteira' ? [fit.warp.axles, fit.warp.front, 0] : n.name === 'corpo' ? [0, 0, 0] : [...fit.warp.move(o[0], o[1]), 0]); });
  nodes.forEach((n: any, i: number) => { const u = up.get(i), a = home.get(i)!, b = u === undefined ? [0, 0, 0] : home.get(u)!; n.translation = a.map((v, k) => v - b[k]); });
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const s of m.spans) {
    const P = numbers(g, s.pos) as Float32Array, Q = numbers(g, s.nor) as Float32Array, o = home.get(s.node)!, a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
    for (let i = 0; i < s.count * 3; i++) { const k = i % 3, w = p[s.from * 3 + i]; P[i] = w - o[k]; Q[i] = N[s.from * 3 + i]; a[k] = Math.min(a[k], P[i]); b[k] = Math.max(b[k], P[i]); lo[k] = Math.min(lo[k], w); hi[k] = Math.max(hi[k], w); }
    g.json.accessors[s.pos].min = a; g.json.accessors[s.pos].max = b;
  }
  for (const me of g.json.meshes) for (const q of me.primitives) delete q.attributes._PECA;
  return [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
}
/** O número da imagem de cor dentro do arquivo. */
export function skinIndex(g: Glb): number { const m = g.json.materials.find((x: any) => x.pbrMetallicRoughness?.baseColorTexture); return g.json.textures[m.pbrMetallicRoughness.baseColorTexture.index].source; }
export { imageOf, numbers as numbersOf, openGlb, saveGlb };
