import type { AnnyModel } from './aberto/model/anny.ts';
import type { HairAsset } from './aberto/model/hair.ts';
import { DOF, fitShape, neutralPhenotype, poseOf, rigOf, shapeOf, skeleton, posed, type View } from './corpo.ts';
import { computeNormals } from './aberto/model/color-space.ts';
import { draw, fitBody, kindAt, moved, type Body } from './contorno.ts';
import { bearded, headOn, ownModel, palette, type Codec } from './cabeca.ts';
import { dress, garment, Mesh, skinAt, welded, type Atlas, type Sheet } from './roupa.ts';
import { clothPaint, LIN, metre, pixels, project, skinPaint, source, toSrgb, unbrand, type Photo } from './pintura.ts';
import { footwear } from './calcado.ts';
import { clipsOf } from './animar.ts';
import { writeGlb, type Piece } from './montar.ts';
import type { Seen, Shot } from './olhar.ts';
import type { Face, HeadShot } from './rosto.ts';
import { portrait } from './retrato.ts';

/** Do que a IA viu ao personagem pronto. Aqui é só conta: roda igual no app e nos testes. */
export interface Kit { model: AnnyModel; atlas: Atlas; skin: Photo; hair: HairAsset; codec: Codec }
export interface Input { shots: Pick<Shot, 'w' | 'h' | 'alpha'>[]; looks: (Seen | null)[]; faces: Face[]; heads: HeadShot[]; heightCm: number; photo: (i: number) => Promise<Photo> }
export interface Made { glb: Uint8Array; triangles: number; height: number; match: number; used: number; wears: string[]; clips: string[]; debug: { views: View[]; body: Body; pieces: Piece[]; idx: number[] } }

const lum = (c: number[]) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1;
export async function modelPerson(kit: Kit, input: Input, say: (f: number, s: string) => void): Promise<Made> {
  const { model, atlas, codec } = kit, rig = rigOf(model), idx: number[] = [], views: View[] = [];
  input.looks.forEach((seen, i) => { if (!seen) return; const shot = input.shots[i]; idx.push(i); views.push({ shot: shot as Shot, seen, mask: shot.alpha, f: 0.75 * Math.max(shot.w, shot.h), pose: new Float64Array(DOF), error: 0, yaw: 0 }); });
  if (!views.length) throw new Error('Não achei uma pessoa de corpo inteiro nas fotos.');
  const face = input.faces[0]; if (!face) throw new Error('Preciso de pelo menos uma foto de frente, com o rosto aparecendo.');
  const beard = bearded(face), first = { ...neutralPhenotype, gender: beard ? 1 : 0.5 }, start = shapeOf(model, first);
  say(0.05, 'Achando a pose de cada foto'); for (const v of views) poseOf(rig, v, start.bones);
  // foto em que a pose não bate com a pessoa atrapalha mais do que ajuda
  const mid = views.map((v) => v.error).sort((a, b) => a - b)[views.length >> 1]; for (let i = views.length - 1; i >= 0; i--) if (views.length > 1 && views[i].error > Math.max(0.6, mid * 2.5)) { views.splice(i, 1); idx.splice(i, 1); }
  const shape = fitShape(rig, views, first, beard ? ['height', 'proportions'] : ['height', 'proportions', 'gender']);
  say(0.12, 'Moldando o corpo no contorno'); const body = fitBody(rig, views, shape.phenotype, (f) => say(0.12 + 0.2 * f, 'Moldando o corpo no contorno'));
  say(0.34, 'Fazendo o rosto e o cabelo'); const own = ownModel(model, body.rest, body.bones), head = await headOn(own, face, kit.hair, codec), { character } = head, main = character.meshes[0];
  say(0.44, 'Conferindo o rosto e o cabelo em todas as fotos'); const lin = (c: ArrayLike<number>) => [0, 1, 2].map((k) => LIN[Math.round(c[k])]), face3 = portrait(rig, body, views, idx, input.heads, character, lin(head.colors.skin), lin(head.colors.hair), head.hairLong); if (face3) { head.skin = face3.skin; if ((globalThis as any).LOG) console.log('retrato', face3.miss.toFixed(2), face3.faces); }
  palette(character, head.skin, lin(head.colors.skin)); const extra = character.meshes.slice(1).filter((m) => !(face3?.hair.length && (m.name === 'hair' || m.name === 'beard')));
  // o corpo segue o pescoço que a cabeça refez, senão abre uma fresta
  const whole = main.positions.slice(0, model.vertexCount * 3); body.rest = whole as Float32Array; body.normals = main.normals.slice(0, model.vertexCount * 3) as Float32Array;
  say(0.5, 'Costurando a roupa'); const wear = dress(model, views, body, shape.phenotype.gender < 0.35 ? 1 : 0), cloth = garment(model, atlas, body, wear), feet = footwear(model, body, wear);
  // pele: tudo o que não some debaixo da roupa
  const mesh = new Mesh(), made = new Map<number, number>(), F = model.faces, all = new Mesh(), madeAll = new Map<number, number>(); const put = (m: Mesh, map: Map<number, number>, t: number) => { for (let k = 0; k < 3; k++) { const v = F[t * 3 + k], c = atlas.corner[t * 3 + k], key = v * 65536 + c; let id = map.get(key); if (id === undefined) { id = m.add([body.rest[v * 3], body.rest[v * 3 + 1], body.rest[v * 3 + 2]], [atlas.uv[c * 2], atlas.uv[c * 2 + 1]], skinAt(model, v)); m.from[id] = [v, v, 0]; map.set(key, id); } m.i.push(id); } };
  for (const t of character.plain ?? []) { if (atlas.corner[t * 3] === 65535) continue; put(all, madeAll, t); if (![0, 1, 2].every((k) => wear.cloth[F[t * 3 + k]] > 0.45 || feet.hide[F[t * 3 + k]])) put(mesh, made, t); }
  const smooth = (m: Mesh): Sheet => { const s = m.sheet(); for (let v = 0; v < s.normals.length / 3; v++) for (let k = 0; k < 3; k++) s.normals[v * 3 + k] = body.normals[m.from[v][0] * 3 + k]; return s; };
  const skin = smooth(mesh), bare: Sheet = { positions: body.rest, normals: body.normals, uvs: new Float32Array(model.vertexCount * 2), joints: model.skinJoints, weights: model.skinWeights, indices: Uint32Array.from(F) }, blockers = [bare, cloth, ...feet.pieces.map((p) => p.sheet)];
  say(0.62, 'Pintando com as fotos');
  const photos: Photo[] = []; for (const i of idx) photos.push(await input.photo(i));
  const kPx = (v: View, p: Photo) => (metre(v) * p.width) / v.shot.w, skins = views.map((v, i) => source(photos[i], v, [2], kPx(v, photos[i]) * 0.022)), tone = head.colors.skin.map((v) => LIN[Math.round(v)]);
  const gains = skins.map((s) => { const m = lum(s.median); return m > 0 ? s.median.map((c, k) => { const g = tone[k] / Math.max(0.004, c); return Math.min(6, Math.max(0.25, g)); }) : [1, 1, 1]; });
  const size = 2048, skinColor = skinPaint(model, rig, body.bones, skin, blockers, views, skins, tone, kit.skin, size); neck(model, main, head.skin, skin, body, skinColor, size, tone); skins.length = 0;
  say(0.76, 'Pintando a roupa'); const cloths = views.map((v, i) => source(photos[i], v, [4], kPx(v, photos[i]) * 0.02)); cloths.forEach((s, i) => unbrand(s, kPx(views[i], photos[i]))); const clothColor = clothPaint(model, rig, body.bones, cloth, blockers, views, cloths, gains, size);
  feet.paint(views.map((v, i) => source(photos[i], v, wear.shoes === 'fechado' ? [4, 5] : [5], 4)), gains, tone, (sheet, sources, n) => { const o = project(model, rig, body.bones, sheet, blockers, views, n, (vi, x, y, out) => { const s = sources[vi], u = Math.floor(x * s.k) - s.x, w = Math.floor(y * s.k) - s.y, i = w * s.w + u; if (u < 0 || w < 0 || u >= s.w || w >= s.h || !s.ok[i]) return 0; for (let k = 0; k < 3; k++) out[k] = s.rgb[i * 3 + k] * gains[vi][k]; return s.ok[i]; }); return o; });
  say(0.9, 'Montando o arquivo');
  const asSheet = (m: typeof main): Sheet => { const n = m.positions.length / 3, joints = new Uint8Array(n * 4), weights = new Uint8Array(n * 4); for (let v = 0; v < n; v++) { if (m.skin) { joints.set(m.skin.joints.subarray(v * 4, v * 4 + 4), v * 4); weights.set(m.skin.weights.subarray(v * 4, v * 4 + 4), v * 4); } else if (m === main) { const o = v < model.vertexCount ? v : m.copies![v - model.vertexCount]; for (let s = 0; s < 4; s++) { const w = model.skinWeights[o * 4 + s]; joints[v * 4 + s] = w ? model.skinJoints[o * 4 + s] : 0; weights[v * 4 + s] = w; } } else { joints[v * 4] = m.joint?.[v] ?? 0; weights[v * 4] = 255; } } return tidy({ positions: m.positions, normals: m.normals, uvs: m.uvs ?? new Float32Array(n * 2), joints, weights, indices: Uint32Array.from(m.indices) }); };
  const pieces: Piece[] = [{ name: 'Cabeca', sheet: asSheet(main), image: await codec.encode(head.skin, 'image/jpeg'), roughness: 0.62 }, { name: 'Pele', sheet: skin, image: await codec.encode(pixels(skinColor, size), 'image/jpeg'), roughness: 0.62 }, { name: 'Roupa', sheet: cloth, image: await codec.encode(pixels(clothColor, size), 'image/jpeg'), roughness: 0.88 }];
  for (const p of feet.pieces) pieces.push({ name: p.name, sheet: p.sheet, ...(p.color ? { color: p.color } : {}), ...(p.pixels ? { image: await codec.encode(p.pixels, 'image/jpeg') } : {}), roughness: 0.8 });
  for (const [i, h] of (face3?.hair ?? []).entries()) pieces.push({ name: i ? `Fios ${i}` : 'Cabelo', sheet: h.sheet, image: await codec.encode(h.pixels, 'image/png'), cut: true, roughness: 1 });
  for (const m of extra) {
    const sheet = asSheet(m); if (m.name === 'hair' || m.name === 'beard') { const h = hairSheet(m, sheet, m.material?.color ? await codec.decode(m.material.color) : null); pieces.push({ name: m.name === 'hair' ? 'Cabelo' : 'Barba', sheet: h.sheet, ...(h.pixels ? { image: await codec.encode(h.pixels, 'image/png'), cut: true } : { color: h.color }), roughness: 1 }); continue; }
    pieces.push({ name: { eyes: 'Olhos', glasses: 'Oculos', lenses: 'Lentes', arms: 'Hastes' }[m.name as 'eyes'] ?? m.name, sheet, ...(m.material?.color ? { image: m.material.color, ...(m.name === 'eyes' ? { color: [0.62, 0.6, 0.6] } : {}) } : { color: [m.colors[0], m.colors[1], m.colors[2]] }), roughness: m.name === 'eyes' ? 0.9 : 0.4, ...(m.material?.alpha ? { cut: true } : {}) });
  }
  const clips = clipsOf(own, body.rest, body.bones); let a = Infinity, b = -Infinity; for (let i = 1; i < body.rest.length; i += 3) { a = Math.min(a, body.rest[i]); b = Math.max(b, body.rest[i]); }
  const g = shape.phenotype.gender, real = input.heightCm ? input.heightCm / 100 : 1.62 + 0.12 * g, used = pieces.filter((p) => p.sheet.indices.length), glb = writeGlb(model, body.bones, used, clips, real / (b - a));
  return { glb, triangles: used.reduce((s, p) => s + p.sheet.indices.length / 3, 0), height: real, match: match(model, rig, body, blockers, views), used: views.length, wears: [wear.shoes], clips: clips.map((c) => c.name), debug: { views, body, pieces: used, idx } };
}

/** Tira os pontos que nenhum triângulo usa. */
function tidy(s: Sheet): Sheet { const map = new Int32Array(s.positions.length / 3).fill(-1), keep: number[] = []; const indices = s.indices.map((v) => { if (map[v] < 0) { map[v] = keep.length; keep.push(v); } return map[v]; }); const cut = <T extends Float32Array | Uint8Array>(a: T, n: number): T => { const o = new (a.constructor as any)(keep.length * n) as T; keep.forEach((v, i) => o.set(a.subarray(v * n, v * n + n) as any, i * n)); return o; }; return { positions: cut(s.positions, 3), normals: cut(s.normals, 3), uvs: cut(s.uvs, 2), joints: cut(s.joints, 4), weights: cut(s.weights, 4), indices }; }

/** Cabelo sem cor por ponto: quatro tons lado a lado na própria textura das mechas, e cada mecha usa o seu. */
function hairSheet(m: { colors: Float32Array; indices: ArrayLike<number> }, sheet: Sheet, strands: { width: number; height: number; data: Uint8ClampedArray } | null) {
  const n = m.colors.length / 3, tot = [0, 0, 0]; for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) tot[k] += m.colors[v * 3 + k] / n; if (!strands) return { sheet, color: tot, pixels: null };
  const ls = Float32Array.from({ length: n }, (_, v) => lum([m.colors[v * 3], m.colors[v * 3 + 1], m.colors[v * 3 + 2]]) / Math.max(1e-4, lum(tot))), rows = 4, tones = [0.45, 0.8, 1.15, 1.6], W = strands.width, H = strands.height / 2, data = new Uint8ClampedArray(W * H * rows * 4);
  for (let r = 0; r < rows; r++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * 2 * W + x) * 4, o = ((r * H + y) * W + x) * 4, shade = LIN[strands.data[i]] * tones[r] * (0.75 + (0.4 * y) / H); for (let k = 0; k < 3; k++) data[o + k] = toSrgb(tot[k] * shade * 1.5); data[o + 3] = strands.data[i + 3]; }
  // mechas = pedaços ligados; o tom médio de cada uma escolhe a linha
  const up = Int32Array.from({ length: sheet.positions.length / 3 }, (_, i) => i), find = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let t = 0; t < sheet.indices.length; t += 3) { up[find(sheet.indices[t])] = find(sheet.indices[t + 1]); up[find(sheet.indices[t + 2])] = find(sheet.indices[t + 1]); }
  const s = new Map<number, [number, number]>(), order: number[] = []; { const seen = new Set<number>(); for (let i = 0; i < m.indices.length; i++) if (!seen.has(m.indices[i])) { seen.add(m.indices[i]); order.push(m.indices[i]); } }
  order.forEach((old, v) => { const r = find(v), q = s.get(r) ?? [0, 0]; q[0] += ls[old]; q[1]++; s.set(r, q); }); const uvs = sheet.uvs.slice(); for (let v = 0; v < up.length; v++) { const [a, b] = s.get(find(v))!, g = a / b; let r = 0; tones.forEach((t, i) => { if (Math.abs(t - g) < Math.abs(tones[r] - g)) r = i; }); uvs[v * 2 + 1] = (r + 0.01 + 0.98 * Math.min(1, Math.max(0, uvs[v * 2 + 1]))) / rows; }
  return { sheet: { ...sheet, uvs }, color: tot, pixels: { width: W, height: H * rows, data } };
}
/** No pescoço as duas peles se encontram na mesma cor lisa, então a emenda some. */
function neck(model: AnnyModel, main: { uvs?: Float32Array; indices: ArrayLike<number>; copies?: Uint16Array; positions: Float32Array }, skin: Photo, sheet: Sheet, body: Body, color: Float32Array, size: number, tone: number[]) {
  const inHead = new Uint8Array(model.vertexCount), low = Array.from({ length: main.uvs!.length / 2 }, (_, v) => (v < model.vertexCount ? v : main.copies![v - model.vertexCount])); for (let i = 0; i < main.indices.length; i++) inHead[low[main.indices[i]]] = 1;
  const at = new Set<string>(), key = (p: ArrayLike<number>, v: number) => `${Math.round(p[v * 3] * 1e4)},${Math.round(p[v * 3 + 1] * 1e4)},${Math.round(p[v * 3 + 2] * 1e4)}`; for (let v = 0; v < model.vertexCount; v++) if (inHead[v]) at.add(key(body.rest, v));
  const ring: number[][] = [], done = new Set<string>(); for (let v = 0; v < sheet.positions.length / 3; v++) { const k = key(sheet.positions, v); if (at.has(k) && !done.has(k)) { done.add(k); ring.push([0, 1, 2].map((q) => sheet.positions[v * 3 + q])); } } if (!ring.length) return;
  const mix = (P: Float32Array, reach: number) => Float32Array.from({ length: P.length / 3 }, (_, v) => { let near = 1e9; for (const r of ring) near = Math.min(near, Math.hypot(P[v * 3] - r[0], P[v * 3 + 1] - r[1], P[v * 3 + 2] - r[2])); const f = Math.max(0, 1 - near / reach); return f * f * (3 - 2 * f); });
  const over = (uvs: Float32Array, T: ArrayLike<number>, w: Float32Array, n: number, put: (i: number, w: number) => void) => { const paint = new Uint8Array(n * n); for (const pad of [0, 0.35]) for (let t = 0; t < T.length; t += 3) { const [a, b, c] = [T[t], T[t + 1], T[t + 2]]; if (Math.max(w[a], w[b], w[c]) < 0.002) continue; const q = [a, b, c].map((v) => [uvs[v * 2] * n, uvs[v * 2 + 1] * n]), A = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]); if (Math.abs(A) < 1e-6 || Math.max(...q.map((x) => x[0])) - Math.min(...q.map((x) => x[0])) > n * 0.12) continue; const lo = (k: number) => Math.max(0, Math.floor(Math.min(q[0][k], q[1][k], q[2][k]) - 3)), hi = (k: number) => Math.min(n - 1, Math.ceil(Math.max(q[0][k], q[1][k], q[2][k]) + 3)); for (let y = lo(1); y <= hi(1); y++) for (let x = lo(0); x <= hi(0); x++) { const px = x + 0.5 - q[0][0], py = y + 0.5 - q[0][1], m = (px * (q[2][1] - q[0][1]) - py * (q[2][0] - q[0][0])) / A, r = ((q[1][0] - q[0][0]) * py - (q[1][1] - q[0][1]) * px) / A, l = 1 - m - r, i = y * n + x; if (Math.min(m, r, l) < -pad || paint[i]) continue; paint[i] = 1; put(i, Math.min(1, Math.max(0, l * w[a] + m * w[b] + r * w[c]))); } } };
  over(sheet.uvs, sheet.indices, mix(sheet.positions, 0.07), size, (i, w) => { for (let k = 0; k < 3; k++) color[i * 3 + k] += w * (tone[k] - color[i * 3 + k]); });
  const flat = tone.map(toSrgb); over(main.uvs!, main.indices, mix(main.positions, 0.045), skin.width, (i, w) => { if (i % skin.width < skin.width * 0.09 && i / skin.width < skin.width * 0.09) return; for (let k = 0; k < 3; k++) skin.data[i * 4 + k] += w * (flat[k] - skin.data[i * 4 + k]); });
}
/** Quanto a silhueta do modelo vestido coincide com a das fotos (interseção sobre união), sem contar o que a mão segura. */
function match(model: AnnyModel, rig: ReturnType<typeof rigOf>, body: Body, parts: Sheet[], views: View[]): number {
  let sum = 0; for (const v of views) { const { w, h } = v.shot, on = new Uint8Array(w * h), sk = skeleton(rig, body.bones, v.pose); for (const p of parts) { const { tri } = draw(posed(model, sk, body.bones, p.positions, p.joints, p.weights), p.indices, v.f, w, h); for (let i = 0; i < on.length; i++) if (tri[i] >= 0) on[i] = 1; } let a = 0, b = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = kindAt(v, x, y) > 0, q = on[y * w + x] > 0; if (p && q) a++; if (p || q) b++; } sum += a / Math.max(1, b); } return sum / views.length;
}
export { computeNormals, moved, welded };
