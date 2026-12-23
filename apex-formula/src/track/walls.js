import { MeshBuffer } from '../geometry/MeshBuffer.js';

const SEGMENT = 4; // m: distância entre postes; dois trechos formam um painel de 8 m
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Medidas de cada tipo. A posição vem do laser; altura e espessura são limitadas a valores usuais, porque a medida mistura muro e grade. */
const KINDS = {
  wall: { thickness: 0.3, low: 0.9, high: 1.2, surface: 'concrete' },
  fence: { thickness: 0.3, low: 1.0, high: 1.2, surface: 'concrete' },
  tyre: { thickness: 1.1, low: 0.95, high: 1.3, surface: 'rubber' },
};

/** Altura do chão pronto: asfalto, faixa de boxes ou terreno. */
export function groundHeight(track, x, z) {
  const p = track.project(x, z);
  if (p?.inside) return track.roadHeight(p.s, p.lateral);
  const q = track.pit?.project(x, z);
  if (q && q.outside === 0) return track.pit.height(q.a, q.lateral);
  return track.terrainHeight(x, z);
}

/** Reamostra a linha medida em trechos iguais de ~4 m, com a normal média em cada ponto. */
export function layoutWalls(track) {
  return track.scene.walls.map(({ kind, height, fence, points }, index) => {
    const pts = [];
    for (let i = 0; i < points.length; i += 2) pts.push([points[i], points[i + 1]]);
    const d = [0];
    for (let i = 1; i < pts.length; i += 1) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = d[d.length - 1];
    const n = Math.max(1, Math.round(total / SEGMENT));
    const line = [];
    for (let i = 0, k = 0; i <= n; i += 1) {
      const t = (total * i) / n;
      while (k < d.length - 2 && d[k + 1] < t) k += 1;
      const u = (t - d[k]) / (d[k + 1] - d[k]);
      const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u;
      const z = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u;
      const y = groundHeight(track, x, z);
      line.push({ x, z, y, base: y - 0.6 });
      const s = track.project(x, z)?.s;
      if (index > 1 || s === undefined || track.divide.face(s) === null) continue;
      // Muros entre a reta e os boxes: o primeiro é o arrimo (vai do piso mais baixo ao mais alto); o segundo fica no piso dos boxes.
      const { road, pit } = track.divide.levels(s);
      const p = line[line.length - 1];
      p.y = index === 0 ? Math.max(road, pit) : pit;
      p.base = Math.min(road, pit) - 0.1;
    }
    line.forEach((p, i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(n, i + 1)]];
      const inv = 1 / Math.hypot(b.x - a.x, b.z - a.z);
      p.nx = (b.z - a.z) * inv; // aponta para a esquerda de quem percorre a linha
      p.nz = -(b.x - a.x) * inv;
    });
    const k = KINDS[kind];
    return { kind, line, length: total, thickness: k.thickness, height: clamp(height, k.low, k.high), fence: kind === 'fence' ? clamp(fence || 3.5, 3, 4.5) : 0, surface: k.surface };
  });
}

/**
 * Colisão: uma malha contínua e fechada por muro, com vértices compartilhados, para o carro raspar sem tropeçar em emendas.
 * A grade também segura o carro, por isso entra na altura.
 */
export function wallColliders(walls) {
  return walls.map((w) => {
    const positions = [];
    const indices = [];
    const top = Math.max(w.height, w.fence);
    // Quatro cantos por seção: esquerda-baixo, esquerda-cima, direita-cima, direita-baixo.
    for (const p of w.line) {
      for (const [side, y] of [[1, p.base], [1, p.y + top], [-1, p.y + top], [-1, p.base]]) {
        positions.push(p.x + p.nx * side * (w.thickness / 2), y, p.z + p.nz * side * (w.thickness / 2));
      }
    }
    const n = w.line.length;
    for (let i = 0; i + 1 < n; i += 1) {
      for (let k = 0; k < 4; k += 1) {
        const [a, b] = [i * 4 + k, i * 4 + ((k + 1) % 4)];
        indices.push(a, b, a + 4, b, b + 4, a + 4);
      }
    }
    const e = (n - 1) * 4;
    indices.push(0, 2, 1, 0, 3, 2, e, e + 1, e + 2, e, e + 2, e + 3);
    return { positions: new Float32Array(positions), indices: new Uint32Array(indices), surface: w.surface };
  });
}

/**
 * Malhas dos muros. `rows` é o número de faixas do atlas de painéis: a faixa 0 é concreto liso e as demais são anúncios.
 * @returns {{ concrete: object, tyres: object, mesh: object, posts: object }}
 */
export function buildWalls(walls, rows) {
  const [concrete, tyres, mesh, posts] = Array.from({ length: 4 }, () => new MeshBuffer());
  walls.forEach((w, index) => {
    const side = (p, sign, y) => [p.x + p.nx * sign * (w.thickness / 2), p.y + y, p.z + p.nz * sign * (w.thickness / 2)];
    const buffer = w.kind === 'tyre' ? tyres : concrete;
    for (let i = 0; i + 1 < w.line.length; i += 1) {
      const [a, b] = [w.line[i], w.line[i + 1]];
      const panel = Math.floor(i / 2);
      const half = (i % 2) / 2;
      // Anúncios em dois de cada três painéis dos muros com grade e em um de cada três nos demais.
      const pick = (panel * 7 + index * 3) % 3;
      const row = (w.kind === 'fence' ? pick > 0 : pick === 0) ? 1 + ((Math.floor(panel / 2) * 5 + index) % (rows - 1)) : 0;
      const [v0, v1] = [1 - (row + 0.98) / rows, 1 - (row + 0.02) / rows];
      const uv = (from, to) => (w.kind === 'tyre' ? [from, 0, to, 1] : [from, v0, to, v1]);
      // Face esquerda: quem olha para ela vê a linha correr da direita para a esquerda; a direita, o contrário. Assim o texto nunca sai espelhado.
      const [da, db] = [a.base - a.y, b.base - b.y];
      const plain = { uv: [0, 1 - 0.98 / rows, 1, 1 - 0.02 / rows], color: [0.8, 0.8, 0.8] };
      const foot = w.kind === 'tyre' ? { uv: [0, 0, 0.01, 0], color: [0.6, 0.6, 0.6] } : plain;
      buffer.quad(side(b, 1, db), side(a, 1, da), side(a, 1, 0), side(b, 1, 0), foot);
      buffer.quad(side(a, -1, da), side(b, -1, db), side(b, -1, 0), side(a, -1, 0), foot);
      buffer.quad(side(b, 1, 0), side(a, 1, 0), side(a, 1, w.height), side(b, 1, w.height), { uv: uv(0.5 - half, 1 - half) });
      buffer.quad(side(a, -1, 0), side(b, -1, 0), side(b, -1, w.height), side(a, -1, w.height), { uv: uv(half, half + 0.5) });
      const top = w.height;
      buffer.quad(side(a, -1, top), side(b, -1, top), side(b, 1, top), side(a, 1, top), { uv: w.kind === 'tyre' ? [0, 0.4, 0.5, 0.5] : [0, 1 - 0.6 / rows, 0.1, 1 - 0.4 / rows], color: w.kind === 'tyre' ? [0.5, 0.5, 0.5] : [1, 1, 1] });
      if (!w.fence) continue;
      const c = (p, y) => [p.x, p.y + y, p.z];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      mesh.quad(c(a, w.height), c(b, w.height), c(b, w.fence), c(a, w.fence), { uv: [0, 0, length, w.fence - w.height] });
      posts.block(a.x, a.z, a.nz, -a.nx, 0.045, 0.045, a.y + w.height - 0.3, a.y + w.fence + 0.05);
    }
    // Tampas das pontas.
    for (const [p, s] of [[w.line[0], 1], [w.line[w.line.length - 1], -1]]) {
      buffer.quad(side(p, s, -0.4), side(p, -s, -0.4), side(p, -s, w.height), side(p, s, w.height), { uv: w.kind === 'tyre' ? [0, 0, 0.14, 1] : [0, 1 - 0.98 / rows, 0.05, 1 - 0.02 / rows] });
    }
  });
  return { concrete: concrete.toArrays(), tyres: tyres.toArrays(), mesh: mesh.toArrays(), posts: posts.toArrays() };
}
