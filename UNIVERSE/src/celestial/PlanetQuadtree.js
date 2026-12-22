/**
 * Superfície planetária em blocos: cubo-esfera com quadtree por face. Lógica pura.
 *
 * Cada bloco guarda seu centro em double e os vértices em Float32 RELATIVOS a ele, então um vértice
 * a 6.371 km do centro da Terra mantém precisão submilimétrica na GPU.
 */
import { clamp, dot, length, scale } from '../core/vec3.js';
import { FACES, facePoint } from './terrain/cube.js';

export { facePoint };
/** Período do ruído de detalhe (m). Potência de 2: o resto da divisão é exato. */
export const DETAIL_PERIOD = 4096;

const cache = new Map();
function node(face, level, ix, iy) {
  const id = `${face}/${level}/${ix}/${iy}`;
  let n = cache.get(id);
  if (!n) {
    const s = 2 / 2 ** level, u0 = -1 + ix * s, v0 = -1 + iy * s;
    const center = facePoint(face, u0 + s / 2, v0 + s / 2);
    let c = 1;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) c = Math.min(c, dot(center, facePoint(face, u0 + a * s, v0 + b * s)));
    n = { id, face, level, ix, iy, u0, v0, size: s, center, angularRadius: Math.acos(Math.min(1, c)) };
    if (cache.size > 20_000) cache.clear();
    cache.set(id, n);
  }
  return n;
}
const childrenOf = (n) => [0, 1, 2, 3].map((k) => node(n.face, n.level + 1, n.ix * 2 + (k & 1), n.iy * 2 + (k >> 1)));

/**
 * Escolhe os blocos a desenhar e a pedir.
 * Um bloco só é trocado pelos filhos quando TODOS os filhos visíveis estão prontos: nunca há buraco.
 * @param {{camera:number[], radius:number, detail:number, maxLevel:number, isReady:(id:string)=>boolean, ground?:number, maxHeight?:number}} o
 *   camera: posição nos eixos fixos ao corpo (m); ground: raio do solo sob a câmera; maxHeight: pico mais alto (m)
 */
export function selectChunks({ camera, radius, detail, maxLevel, isReady, ground = radius, maxHeight = 0 }) {
  const l = length(camera), r = Math.max(l, radius * (1 + 1e-9)), dir = scale(camera, 1 / l), above = Math.max(1, l - ground);
  // Um pico além do horizonte ainda aparece: soma o horizonte visto do alto dele.
  const horizon = Math.acos(Math.min(1, radius / r)) + Math.acos(radius / (radius + maxHeight));
  const draw = [], want = [];
  const angle = (n) => Math.acos(clamp(dot(dir, n.center), -1, 1));
  const visible = (n) => angle(n) <= horizon + n.angularRadius + 0.002;
  const nearest = (n) => Math.hypot(above, Math.max(0, angle(n) - n.angularRadius) * radius);
  const visit = (n) => {
    const extent = Math.SQRT2 * n.angularRadius * radius;      // lado do bloco
    if (n.level < maxLevel && nearest(n) < extent * detail) {
      const kids = childrenOf(n).filter(visible);
      let ready = true;
      for (const k of kids) {
        want.push({ node: k, priority: (2 * k.angularRadius * radius) / Math.max(1, nearest(k)) });
        if (!isReady(k.id)) ready = false;
      }
      if (ready) { for (const k of kids) visit(k); return; }
    }
    if (isReady(n.id)) draw.push(n);
  };
  for (let f = 0; f < 6; f++) {
    const root = node(f, 0, 0, 0);
    want.push({ node: root, priority: 1e6 });
    if (visible(root)) visit(root);
  }
  return { draw, want };
}

/** Índices de uma grade n×n com saia nas quatro bordas. Compartilhado por todos os blocos. */
export function chunkIndices(n) {
  const row = n + 1, idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  // Borda percorrida no sentido anti-horário; a saia desce para o centro do planeta.
  const edge = borderVertices(n), base = row * row;
  for (let k = 0; k < edge.length; k++) {
    const m = (k + 1) % edge.length;
    idx.push(edge[k], base + k, base + m, edge[k], base + m, edge[m]);
  }
  return new Uint16Array(idx);
}
function borderVertices(n) {
  const row = n + 1, e = [];
  for (let i = 0; i < n; i++) e.push(i);
  for (let j = 0; j < n; j++) e.push(j * row + n);
  for (let i = n; i > 0; i--) e.push(n * row + i);
  for (let j = n; j > 0; j--) e.push(j * row);
  return e;
}

/**
 * Malha de um bloco com relevo.
 * direction: direção geocêntrica; gradient: inclinação que o mapa do bloco de dados NÃO contém
 * (detalhe procedural, mar, terraplenagem); uv: 0–1 dentro do bloco.
 * @param {import('./terrain/TerrainField.js').TerrainField} field
 * @param {object} tile bloco de relevo já carregado
 */
export function buildChunk(nodeInfo, field, tile, n) {
  const { face, u0, v0, size } = nodeInfo, { shape } = field, R = shape.a, [N, A, B] = FACES[face];
  const row = n + 1, wide = n + 3, edge = borderVertices(n), total = row * row + edge.length;
  const step = size / n, cell = step * R * 0.75, minWave = cell * 2.5;
  const mid = nodeInfo.center, center = scale(mid, shape.radiusAt(mid[2]) + field.heightFrom(tile, face, u0 + size / 2, v0 + size / 2, mid, minWave));
  const position = new Float32Array(total * 3), direction = new Float32Array(total * 3), detail = new Float32Array(total * 3);
  const gradient = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const base = center.map((c) => ((c % DETAIL_PERIOD) + DETAIL_PERIOD) % DETAIL_PERIOD);
  // Grade com um anel extra, para a derivada nas bordas coincidir com a do vizinho.
  const extra = new Float64Array(wide * wide), height = new Float64Array(wide * wide);
  for (let j = 0, k = 0; j < wide; j++) for (let i = 0; i < wide; i++, k++) {
    const u = u0 + (i - 1) * step, v = v0 + (j - 1) * step, d = facePoint(face, u, v);
    height[k] = field.heightFrom(tile, face, u, v, d, minWave);
    extra[k] = height[k] - field.base(tile, u, v);
  }
  const skirt = (cell * cell) / R + cell * 0.35;
  let lo = Infinity, hi = -Infinity;
  const put = (k, i, j, drop) => {
    const u = u0 + i * step, v = v0 + j * step, d = facePoint(face, u, v), w = (j + 1) * wide + i + 1, h = height[w];
    lo = Math.min(lo, h); hi = Math.max(hi, h);
    const r = shape.radiusAt(d[2]) + h - drop;
    const hu = (extra[w + 1] - extra[w - 1]) / (2 * step), hv = (extra[w + wide] - extra[w - wide]) / (2 * step);
    const s = Math.sqrt(1 + u * u + v * v) / R, hn = -(u * hu + v * hv);
    for (let c = 0; c < 3; c++) {
      const local = d[c] * r - center[c];
      position[k * 3 + c] = local; direction[k * 3 + c] = d[c]; detail[k * 3 + c] = base[c] + local;
      gradient[k * 3 + c] = s * (A[c] * hu + B[c] * hv + N[c] * hn);
    }
    uv[k * 2] = i / n; uv[k * 2 + 1] = j / n;
  };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(j * row + i, i, j, 0);
  edge.forEach((v, k) => put(row * row + k, v % row, Math.floor(v / row), skirt));
  return { center, position, direction, detail, gradient, uv, lo, hi, bytes: total * 56 };
}
