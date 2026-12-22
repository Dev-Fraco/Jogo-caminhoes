/**
 * Superfície planetária em blocos: cubo-esfera com quadtree por face. Lógica pura.
 *
 * Cada bloco guarda seu centro em double e os vértices em Float32 RELATIVOS a ele, então um vértice
 * a 6.371 km do centro da Terra mantém precisão submilimétrica na GPU.
 * O bloco é a unidade de streaming; o relevo real (etapa 2) entra em `buildChunk`.
 */
import { dot, length, normalize, scale } from '../core/vec3.js';

/** normal, u, v por face, com u × v = normal (triângulos voltados para fora). */
const FACES = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]],
  [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];
/** Período do ruído de detalhe (m). Potência de 2: o resto da divisão é exato. */
export const DETAIL_PERIOD = 4096;

export const facePoint = (face, u, v) => {
  const [n, a, b] = FACES[face];
  return normalize([n[0] + a[0] * u + b[0] * v, n[1] + a[1] * u + b[1] * v, n[2] + a[2] * u + b[2] * v]);
};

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
 * @param {{camera:number[], radius:number, detail:number, maxLevel:number, isReady:(id:string)=>boolean}} o
 *   camera: posição nos eixos fixos ao corpo (m)
 */
export function selectChunks({ camera, radius, detail, maxLevel, isReady }) {
  const r = Math.max(length(camera), radius * (1 + 1e-9)), dir = scale(camera, 1 / length(camera));
  const horizon = Math.acos(Math.min(1, radius / r));
  const draw = [], want = [];
  const visible = (n) => Math.acos(Math.max(-1, Math.min(1, dot(dir, n.center)))) <= horizon + n.angularRadius + 0.002;
  const nearest = (n) => {
    const gap = Math.max(0, Math.acos(Math.max(-1, Math.min(1, dot(dir, n.center)))) - n.angularRadius);
    return Math.hypot(r - radius, gap * radius);
  };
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

/** @returns {{center:number[], position:Float32Array, normal:Float32Array, detail:Float32Array, bytes:number}} */
export function buildChunk(nodeInfo, radius, n) {
  const { face, u0, v0, size } = nodeInfo;
  const center = scale(nodeInfo.center, radius), row = n + 1, edge = borderVertices(n);
  const total = row * row + edge.length;
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), detail = new Float32Array(total * 3);
  const base = center.map((c) => ((c % DETAIL_PERIOD) + DETAIL_PERIOD) % DETAIL_PERIOD);
  const cell = (size * radius) / n, skirt = (cell * cell) / radius + cell * 0.01;
  const put = (k, d, drop) => {
    const p = scale(d, radius - drop);
    for (let i = 0; i < 3; i++) {
      const local = p[i] - center[i];
      position[k * 3 + i] = local; normal[k * 3 + i] = d[i]; detail[k * 3 + i] = base[i] + local;
    }
  };
  const dirs = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const d = facePoint(face, u0 + (i / n) * size, v0 + (j / n) * size);
    dirs.push(d); put(j * row + i, d, 0);
  }
  edge.forEach((v, k) => put(row * row + k, dirs[v], skirt));
  return { center, position, normal, detail, bytes: total * 36 };
}
