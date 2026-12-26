import type { AnnyModel } from './aberto/model/anny.ts';
import { evaluateShape } from './aberto/model/anny.ts';
import faceMap from './aberto/assets/anny/face-landmarks.json' with { type: 'json' };
import facePriorData from './aberto/assets/anny/face-prior.json' with { type: 'json' };
import { captureLikeness } from './aberto/likeness/capture.ts';
import type { EncodedImage, Pixels } from './aberto/likeness/codec.ts';
import type { Projection } from './aberto/likeness/skin.ts';
import { blur, fillHoles, LIN, pixels, toSrgb } from './pintura.ts';
import { textureSize, whitePatch } from './aberto/likeness/head-map.ts';
import { likenessTextures } from './aberto/likeness/textures.ts';
import type { Character, CharacterColors } from './aberto/model/character.ts';
import { hairStyle } from './aberto/model/hair.ts';
import { buildLikeCharacter } from './aberto/model/like-character.ts';
import { headFrame, meshParts } from './aberto/model/regions.ts';
import { hairColor, sampleFaceColors } from './aberto/scan/colors.ts';
import { fitFace, type FaceLandmarkMap } from './aberto/scan/fit-face.ts';
import { fitHairToPhoto, viewHead } from './aberto/scan/fit-hair.ts';
import { outlineThresholds, readHairOutline } from './aberto/scan/hair-outline.ts';
import type { HairAsset } from './aberto/model/hair.ts';
import { alignedFaceShape, predictLinear, type FacePrior } from './aberto/scan/priors.ts';
import { readHairTexture, textureThresholds } from './aberto/scan/texture.ts';
import type { Face } from './rosto.ts';

export interface Codec { encode: (p: Pixels, type: EncodedImage['type']) => Promise<EncodedImage>; decode: (i: EncodedImage) => Promise<Pixels> }
export interface Head { character: Character; colors: CharacterColors; skin: Pixels; hairLong: boolean; error: number }
/** Um corpo-base novo que já nasce com as medidas da pessoa: daqui em diante só o rosto ainda muda. */
export function ownModel(model: AnnyModel, rest: Float32Array, bones: Float32Array): AnnyModel { return { ...model, meanVertices: rest, meanBones: bones, bodyRank: 0 }; }

/** Barba de verdade é a melhor pista de corpo masculino que o rosto dá. */
export const bearded = (f: Face): boolean => { let n = 0; for (const v of f.beard.data) if (v > 140) n++; const L = f.face.landmarks, wide = Math.abs(L[454 * 3] - L[234 * 3]) * f.beard.width; return n > 0.05 * wide * wide; };

/** Pinta a cabeça com a foto: só a luz larga sai; barba, sobrancelha, boca e sombra dos olhos ficam como na foto. */
function bakeFace({ color, weight, hairline, features }: Projection, tone: number[]) {
  const n = textureSize, all = n * n, Y = (i: number) => 0.2126 * color[i * 3] + 0.7152 * color[i * 3 + 1] + 0.0722 * color[i * 3 + 2], near = blur(features, n, n, 1, 5), skin = new Float32Array(all); for (let i = 0; i < all; i++) skin[i] = weight[i] * (near[i] < 0.12 && hairline[i] < 0.2 ? 1 : 0);
  let light = new Float32Array(all * 4); for (let pass = 0; pass < 3; pass++) { const q = new Float32Array(all * 4); for (let i = 0; i < all; i++) { let w = skin[i]; if (pass && w) { const l = 0.2126 * light[i * 4] + 0.7152 * light[i * 4 + 1] + 0.0722 * light[i * 4 + 2], r = Y(i) / Math.max(1e-5, l); if (r < 0.5 || r > 1.6) w = 0; } if (!w) continue; for (let k = 0; k < 3; k++) q[i * 4 + k] = color[i * 3 + k] * w; q[i * 4 + 3] = w; } const a = blur(q, n, n, 4, 26), wide = blur(q, n, n, 4, 90), out = new Float32Array(all * 4); for (let i = 0; i < all; i++) { const s = a[i * 4 + 3] + 0.05 * wide[i * 4 + 3] + 1e-7; for (let k = 0; k < 3; k++) out[i * 4 + k] = (a[i * 4 + k] + 0.05 * wide[i * 4 + k]) / s; } light = out; }
  const out = new Float32Array(all * 3), known = blur(weight, n, n, 1, 5); for (let i = 0; i < all; i++) { known[i] = weight[i] * Math.min(1, Math.max(0, (known[i] - 0.5) / 0.4)); const l = 0.2126 * light[i * 4] + 0.7152 * light[i * 4 + 1] + 0.0722 * light[i * 4 + 2]; const floor = near[i] < 0.45 && hairline[i] < 0.1 ? 0.84 * (1 - near[i] * 1.1) : 0; for (let k = 0; k < 3; k++) { const hue = 0.06 + 0.5 * Math.min(1, near[i] * 2), g = Math.max(floor, Y(i) / Math.max(1e-5, l)), warm = color[i * 3] / Math.max(1e-5, light[i * 4]) / Math.max(1e-4, g), r = g * (1 + (warm > 1.02 ? hue : 0) * (color[i * 3 + k] / Math.max(1e-5, light[i * 4 + k]) / Math.max(1e-4, g) - 1)); out[i * 3 + k] = tone[k] * (r > 1.12 ? 1.12 + 0.25 * (1 - Math.exp(-(r - 1.12) / 0.25)) : r); } }
  // Rosto é simétrico e lâmpada não: a diferença larga entre os lados é luz que sobrou
  { const q = new Float32Array(all * 2); for (let i = 0; i < all; i++) { q[i * 2] = (0.2126 * out[i * 3] + 0.7152 * out[i * 3 + 1] + 0.0722 * out[i * 3 + 2]) * known[i]; q[i * 2 + 1] = known[i]; } const slow = blur(q, n, n, 2, 14); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, j = y * n + n - 1 - x, a = slow[i * 2 + 1], b = slow[j * 2 + 1]; if (a < 0.2 || b < 0.2) continue; const A = slow[i * 2] / a, B = slow[j * 2] / b, f = Math.min(2, Math.max(0.6, (Math.max(A, 0.35 * A + 0.65 * B) / Math.max(1e-4, A)) ** 0.9)); for (let k = 0; k < 3; k++) out[i * 3 + k] *= f; } }
  // O lado que a foto não mostra copia o outro; o resto é pele lisa
  const full = out.slice(), have = known.slice(); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, j = y * n + n - 1 - x, w = known[i], o = known[j] * (1 - w), t = w + o; if (o > 0) { for (let k = 0; k < 3; k++) full[i * 3 + k] = (out[i * 3 + k] * w + out[j * 3 + k] * o) / t; have[i] = Math.min(1, t); } const r = Math.hypot(x / n - 0.5, y / n - 0.5) * 2, plain = Math.min(1, Math.max(0, (r - 0.5) / 0.2)); const a = have[i] * (1 - plain), s = a + plain; if (s > 0) for (let k = 0; k < 3; k++) full[i * 3 + k] = (full[i * 3 + k] * a + tone[k] * plain) / s; have[i] = Math.min(1, s); }
  fillHoles(full, have, n, 1); const flat = new Uint8ClampedArray(all * 4); for (let i = 0; i < all; i++) flat.set([128, 128, 255, 255], i * 4); return { color: pixels(full, n).data, normal: flat };
}
/** Máscara ou mão na frente da boca: a IA vê outra coisa onde devia haver pele, e o leitor de óculos se engana com ela. */
function covered({ parts: p, face }: Face): boolean { const L = face.landmarks; let skin = 0, all = 0; for (const i of [1, 2, 0, 17, 61, 291, 50, 280, 205, 425, 199, 152]) { const x = Math.floor(((L[i * 3] * face.width - p.left) / p.side) * p.size), y = Math.floor(((L[i * 3 + 1] * face.height - p.top) / p.side) * p.size); if (x < 0 || y < 0 || x >= p.size || y >= p.size) continue; const q = y * p.size + x; all++; if (p.classes[2][q] + p.classes[3][q] + p.classes[1][q] > 0.5) skin++; } return all > 0 && skin / all < 0.6; }
/** Cor do cabelo sem os fios que brilham contra a luz: a parte mais escura é a cor de verdade. */
function hairTone(f: Face, photoSkin: number[], tone: number[]): [number, number, number] | null {
  const { data, width: w, height: h } = f.image, m = f.hair, list: number[][] = []; for (let y = 4; y < h - 4; y += 3) for (let x = 4; x < w - 4; x += 3) { const at = (a: number, b: number) => m.data[Math.floor(((y + b) / h) * m.height) * m.width + Math.floor(((x + a) / w) * m.width)]; if (Math.min(at(0, 0), at(-4, 0), at(4, 0), at(0, -4), at(0, 4)) < 200) continue; const i = (y * w + x) * 4; list.push([LIN[data[i]], LIN[data[i + 1]], LIN[data[i + 2]]]); }
  if (list.length < 150) return null; const Y = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; list.sort((a, b) => Y(a) - Y(b)); const mid = list.slice(Math.floor(list.length * 0.1), Math.floor(list.length * 0.4)), c = [0, 1, 2].map((k) => (mid.reduce((s, q) => s + q[k], 0) / mid.length) * Math.min(4, Y(tone) / Math.max(1e-4, Y(photoSkin))));
  // cabelo escuro nunca é azulado: isso é cor do céu refletida
  { const y = Y(c), dark = Math.min(1, y / 0.12) ** 0.5; for (let k = 0; k < 3; k++) c[k] *= 0.25 + 0.6 * dark; } c[1] = Math.min(c[1], c[0] * 0.76); c[2] = Math.min(c[2], c[1] * 0.78); return c.map((v) => Math.round(toSrgb(Math.min(0.75, Math.max(0.004, v))))) as [number, number, number];
}

export async function headOn(own: AnnyModel, f: Face, asset: HairAsset, codec: Codec): Promise<Head> {
  const { face, image } = f, body = new Float32Array(0), prior = facePriorData as unknown as FacePrior, pixels = image as Pixels, L = face.landmarks;
  const seen = sampleFaceColors(pixels, L), { coherence, beard } = readHairTexture(pixels, L, f.hair, f.beard), colors: CharacterColors = { skin: seen.skin, eyes: seen.eyes, brows: seen.brows, hair: hairColor(pixels, f.hair) ?? seen.brows, beard: beard || bearded(f) ? seen.lowerFace : null };
  const fit = fitFace(own, faceMap as unknown as FaceLandmarkMap, body, face, { prior: predictLinear(prior, alignedFaceShape(L, face.width, face.height, prior.landmarks, prior.meanShape)), free: own.faceModifierLabels.map((_, i) => (prior.r2?.[i] ?? 0) >= 0.15), lambda: 2e-5 });
  const view = viewHead(own, evaluateShape(own, { body, face: fit.face }), fit.pose, face), outline = readHairOutline(f.hair, L, face), curly = coherence !== null && coherence < textureThresholds.curly, hair = fitHairToPhoto(asset, view, f.hair, { ...outline, curly });
  const got = await captureLikeness({ model: own, map: faceMap as unknown as FaceLandmarkMap, body, face: fit.face, expression: fit.expression, pose: fit.pose, detection: face, image: pixels, hair: outline.length === 'none' && outline.area < outlineThresholds.buzz ? null : f.hair, beard: f.beard, curly, colors, parts: f.parts, encode: codec.encode, bake: bakeFace });
  if (got.likeness.glasses && covered(f)) got.likeness.glasses = null;
  const tint = hairTone(f, seen.skin.map((v) => LIN[Math.round(v)]), got.colors.skin.map((v) => LIN[Math.round(v)])), c: CharacterColors = { ...got.colors, ...(tint ? { hair: tint, brows: tint } : {}), top: null }, style = hairStyle(hair.id), photoHair = got.likeness.hair !== null, shape = evaluateShape(own, { body, face: fit.face }), { eyeRadius } = headFrame(own, shape.bones, shape.vertices, meshParts(own, shape.vertices));
  const textures = await likenessTextures({ likeness: got.likeness, colors: c, hairy: photoHair || style.length !== 'none', cloth: null, irisShare: Math.min(0.0064 / eyeRadius, 0.72), ...codec });
  const character = buildLikeCharacter({ model: own, body, face: fit.face, colors: c, hair: style, hairProportions: hair.proportions, outfit: 'none', likeness: got.likeness, textures, photoHair });
  if (settle(own, character.meshes[0], face)) { const m = character.meshes[0]; for (let v = 0; v < m.colors.length / 3; v++) { const [r, g, b] = [m.colors[v * 3], m.colors[v * 3 + 1], m.colors[v * 3 + 2]]; if (r > 0.12 && b > r * 0.62 && r < 0.99) m.colors.set([0.05, 0.018, 0.016], v * 3); else if (r < 0.3 && r > g * 2.2) m.colors.set([0.05, 0.018, 0.016], v * 3); } } combed(character, own);
  const skin = await codec.decode(textures.skin);
  return { character, colors: c, skin, hairLong: !!got.likeness.hair?.long, error: fit.rmsMm };
}
/** Abertura dos olhos e da boca igual à da foto: a malha-base tende a arregalar os olhos e a deixar os lábios separados. */
function settle(own: AnnyModel, main: Character['meshes'][0], face: Face['face']): boolean {
  const map = (faceMap as unknown as FaceLandmarkMap).landmarks, P = main.positions, n = own.vertexCount, L = face.landmarks, at = (i: number) => [0, 1, 2].map((k) => map[i].v.reduce((s, v, q) => s + map[i].w[q] * P[v * 3 + k], 0)), ph = (i: number) => [L[i * 3] * face.width, L[i * 3 + 1] * face.height];
  const src = (v: number) => (v < n ? v : main.copies![v - n]), moves: { p: number[]; dy: number; r: number; side: number }[] = [];
  const fix = (pairs: [number, number][], a: number, b: number, reach: number, share: [number, number], cap: number) => {
    const pa = ph(a), pb = ph(b), wide = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]), A = at(a), B = at(b), mw = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
    for (const [u, l] of pairs) { const U = at(u), D = at(l); const pu = ph(u), pd = ph(l), want = Math.min(cap, Math.max(0, (Math.hypot(pu[0] - pd[0], pu[1] - pd[1]) / wide))) * mw, extra = U[1] - D[1] - want; moves.push({ p: U, dy: -extra * share[0], r: reach * mw, side: 1 }, { p: D, dy: extra * share[1], r: reach * mw, side: -1 }); }
  };
  fix([[160, 144], [159, 145], [158, 153]], 33, 133, 0.22, [0.9, 0.1], 0.27); fix([[387, 373], [386, 374], [385, 380]], 263, 362, 0.22, [0.9, 0.1], 0.27);
  const open = Math.hypot(...[0, 1].map((k) => ph(13)[k] - ph(14)[k])) / Math.hypot(...[0, 1].map((k) => ph(61)[k] - ph(291)[k])); if (open < 0.06) fix([[13, 14], [82, 87], [312, 317], [81, 178], [311, 402], [80, 88], [310, 318]], 61, 291, 0.11, [0.5, 0.5], -0.012);
  const out = P.slice(); for (let i = 0; i < P.length / 3; i++) { const v = src(i), x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; let s = 0, w = 0, top = 0; for (const m of moves) { const d = Math.hypot(x - m.p[0], y - m.p[1], z - m.p[2]) / m.r; if (d > 2.5 || (m.side > 0 ? y < m.p[1] - 0.0012 : y > m.p[1] + 0.0012)) continue; const g = Math.exp(-d * d); s += g * m.dy; w += g; top = Math.max(top, g); } if (w > 1e-4) out[i * 3 + 1] += (s / w) * top; }
  P.set(out); return open < 0.06;
}
/** Tira mechas soltas que caem no pescoço quando o cabelo é curto. */
function combed({ meshes, bones }: Character, own: AnnyModel) {
  const m = meshes.find((q) => q.name === 'hair'); if (!m) return; const eye = bones[own.boneLabels.indexOf('eye.L') * 3 + 1], d = Math.abs(bones[own.boneLabels.indexOf('eye.L') * 3] - bones[own.boneLabels.indexOf('eye.R') * 3]), ys: number[] = []; for (let i = 1; i < m.positions.length; i += 3) ys.push(m.positions[i]); ys.sort((a, b) => a - b); if (ys[Math.floor(ys.length * 0.03)] < eye - 2.2 * d) return;
  const lim = eye - 0.95 * d, bad = new Uint8Array(m.positions.length / 3), up = Int32Array.from(bad, (_, i) => i), find = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let t = 0; t < m.indices.length; t += 3) { up[find(m.indices[t])] = find(m.indices[t + 1]); up[find(m.indices[t + 2])] = find(m.indices[t + 1]); }
  const low = new Set<number>(); for (let v = 0; v < bad.length; v++) if (m.positions[v * 3 + 1] < lim && m.positions[v * 3 + 2] > bones[own.boneLabels.indexOf('head') * 3 + 2] - 0.02) low.add(find(v)); m.indices = Uint32Array.from(Array.from(m.indices).filter((_, i, a) => !low.has(find(a[i - (i % 3)]))));
}
/** Cílios, dentes e boca vinham pintados por ponto, e nem todo motor lê isso: vira um quadradinho de cor na própria textura. */
export function palette({ meshes }: Character, skin: Pixels, tone: number[]) {
  const m = meshes[0], uv = m.uvs!, side = Math.floor(skin.width * 0.09), step = Math.floor(side / 5), cells: number[][] = [], srgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  for (let v = 0; v < uv.length / 2; v++) {
    if (Math.abs(uv[v * 2] - whitePatch[0]) > 1e-4 || Math.abs(uv[v * 2 + 1] - whitePatch[1]) > 1e-4) continue; let c = [0, 1, 2].map((k) => m.colors[v * 3 + k]); if (Math.min(...c) > 0.97) c = tone; /* ponto sem cor: é pele */ let i = cells.findIndex((q) => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < 0.04);
    if (i < 0) { if (cells.length < 25) { i = cells.length; cells.push(c); } else i = cells.reduce((b, q, k) => (Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < Math.hypot(cells[b][0] - c[0], cells[b][1] - c[1], cells[b][2] - c[2]) ? k : b), 0); }
    uv[v * 2] = (((i % 5) + 0.5) * step) / skin.width; uv[v * 2 + 1] = ((Math.floor(i / 5) + 0.5) * step) / skin.height;
  }
  cells.forEach((c, i) => { for (let y = 0; y < step; y++) for (let x = 0; x < step; x++) skin.data.set([...c.map(srgb), 255], ((Math.floor(i / 5) * step + y) * skin.width + (i % 5) * step + x) * 4); });
}
