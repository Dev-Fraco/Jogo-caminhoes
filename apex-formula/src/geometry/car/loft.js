import { BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** Superfície que passa por uma sequência de anéis com o mesmo número de pontos [x, y, z]. */
export function skin(rings, { closed = true, capStart = false, capEnd = false, flip = false } = {}) {
  const positions = [];
  const indices = [];
  const m = rings[0].length;
  for (const ring of rings) for (const p of ring) positions.push(...p);
  const quad = (a, b, c, d) => (flip ? indices.push(a, c, b, b, c, d) : indices.push(a, b, c, b, d, c));
  for (let i = 0; i + 1 < rings.length; i += 1) {
    for (let j = 0; j < (closed ? m : m - 1); j += 1) {
      const k = (j + 1) % m;
      quad(i * m + j, i * m + k, (i + 1) * m + j, (i + 1) * m + k);
    }
  }
  const cap = (ring, reverse) => {
    const center = positions.length / 3;
    const mean = [0, 1, 2].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / m);
    positions.push(...mean);
    // Vértices próprios: a tampa é uma aresta viva, não deve suavizar com a lateral.
    for (const p of ring) positions.push(...p);
    for (let j = 0; j < m; j += 1) {
      const [a, b] = [center + 1 + j, center + 1 + ((j + 1) % m)];
      if (reverse !== flip) indices.push(center, b, a);
      else indices.push(center, a, b);
    }
  };
  if (capStart) cap(rings[0], true);
  if (capEnd) cap(rings.at(-1), false);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Interpolação suave (Catmull-Rom monótona o bastante) de uma tabela [chave, ...valores] em qualquer chave. */
export function table(rows) {
  return (key) => {
    const up = rows[0][0] < rows.at(-1)[0];
    let i = rows.findIndex((r, k) => k > 0 && (up ? key <= r[0] : key >= r[0]));
    if (i < 0) i = rows.length - 1;
    const [p0, p1, p2, p3] = [rows[Math.max(0, i - 2)], rows[i - 1], rows[i], rows[Math.min(rows.length - 1, i + 1)]];
    const h = p2[0] - p1[0];
    const t = Math.min(1, Math.max(0, (key - p1[0]) / h));
    const out = [];
    for (let k = 1; k < p1.length; k += 1) {
      const d = (p2[k] - p1[k]) / h;
      const slope = (a, b, c) => {
        // Inclinação que não ultrapassa os vizinhos (Fritsch-Carlson simplificado): sem "barrigas" indesejadas.
        const d0 = b[0] === a[0] ? d : (b[k] - a[k]) / (b[0] - a[0]);
        const d1 = c[0] === b[0] ? d : (c[k] - b[k]) / (c[0] - b[0]);
        return d0 * d1 <= 0 ? 0 : (2 * d0 * d1) / (d0 + d1);
      };
      const m1 = slope(p0, p1, p2) * h;
      const m2 = slope(p1, p2, p3) * h;
      const [t2, t3] = [t * t, t * t * t];
      out.push((2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2[k] + (t3 - t2) * m2);
    }
    return out;
  };
}

/** Pontos igualmente espaçados entre a e b, inclusive. */
export const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/**
 * Anel de superelipse no plano XY, percorrido a partir do topo pela esquerda (+X).
 * `square` arredonda (2) ou esquadra (4+) os cantos; `open` abre um vão no topo com essa meia-largura (cockpit).
 */
export function ring({ x = 0, w, y0, y1, z, square = 2.6, belly = square, open = 0, lean = 0 }, n) {
  const mid = (y0 + y1) / 2;
  const h = (y1 - y0) / 2;
  const start = open > 0 ? Math.asin(Math.min(1, (open / w) ** (belly && square / 2))) : 0;
  const points = [];
  for (let i = 0; i < n; i += 1) {
    // Com vão: o arco vai de uma borda à outra. Fechado: volta completa, sem repetir o primeiro ponto.
    const a = open > 0 ? start + ((2 * Math.PI - 2 * start) * i) / (n - 1) : (2 * Math.PI * i) / n;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const p = 2 / (c > 0 ? square : belly);
    const px = Math.sign(s) * Math.abs(s) ** p * w;
    const py = mid + Math.sign(c) * Math.abs(c) ** p * h;
    points.push([x + px + lean * (py - mid), py, z]);
  }
  return points;
}

/** Perfil de aerofólio invertido (gera força para baixo) no plano ZY; `chord` em metros, bordo de ataque na origem. */
export function airfoil(chord, thickness, camber, n = 10) {
  const top = [];
  const bottom = [];
  for (let i = 0; i <= n; i += 1) {
    const u = (1 - Math.cos((Math.PI * i) / n)) / 2;
    const t = thickness * chord * 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
    const line = -camber * chord * 4 * u * (1 - u);
    top.push([-u * chord, line + t]);
    bottom.push([-u * chord, line - t]);
  }
  return [...top, ...bottom.reverse().slice(1, -1)]; // [z, y]; frente em 0, trás em -chord
}

/**
 * Asa varrida ao longo de X. `at(x)` devolve { z, y, chord, angle, thickness, camber } do bordo de ataque.
 * angle positivo levanta o bordo de fuga.
 */
export function wing(xs, at, n = 9) {
  const rings = xs.map((x) => {
    const { z, y, chord, angle, thickness = 0.1, camber = 0.08 } = at(x);
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    return airfoil(chord, thickness, camber, n).map(([pz, py]) => [x, y + py * c - pz * s, z + pz * c + py * s]);
  });
  const g = skin(rings, { capStart: true, capEnd: true, flip: xs[0] > xs.at(-1) });
  return g;
}

/** Placa de contorno [z, y] com espessura em X, que pode variar de posição com `offset(z, y)`. */
export function plate(outline, x, thickness, offset = () => 0) {
  const side = (s) => outline.map(([z, y]) => [x + offset(z, y) + (s * thickness) / 2, y, z]);
  return skin([side(-1), side(1)], { capStart: true, capEnd: true, flip: area(outline) > 0 });
}

/** Arredonda um contorno fechado passando uma curva suave pelos pontos, com `k` divisões por lado. */
export function rounded(points, k) {
  const n = points.length;
  return points.flatMap((p1, i) => {
    const [p0, p2, p3] = [points[(i + n - 1) % n], points[(i + 1) % n], points[(i + 2) % n]];
    return Array.from({ length: k }, (_, j) => {
      const t = j / k;
      return [0, 1].map((a) => p1[a] + 0.5 * t * (p2[a] - p0[a] + t * (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a] + t * (3 * (p1[a] - p2[a]) + p3[a] - p0[a]))));
    });
  });
}

/** Placa horizontal de contorno [x, z] com altura `y(x, z)` e espessura para baixo. */
export function slab(outline, y, thickness) {
  const level = (d) => outline.map(([x, z]) => [x, y(x, z) - d, z]);
  return skin([level(thickness), level(0)], { capStart: true, capEnd: true, flip: area(outline) < 0 });
}

function area(points) {
  return points.reduce((sum, [a, b], i) => {
    const [c, d] = points[(i + 1) % points.length];
    return sum + a * d - c * b;
  }, 0);
}

/** Haste achatada (braço de suspensão): do ponto a ao b, com `width` ao longo do carro e `height` na vertical. */
export function strut(a, b, width, height, n = 8) {
  const at = (p, k) => Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    return [p[0], p[1] + Math.sin(t) * (height / 2) * k, p[2] + Math.cos(t) * (width / 2) * k];
  });
  return skin([at(a, 1), at(b, 0.9)], { flip: b[0] > a[0], capStart: true, capEnd: true });
}

/** Tubo de seção elíptica ao longo de uma curva do Three.js. */
export function tube(curve, segments, sides, radiusAt) {
  const frames = curve.computeFrenetFrames(segments, false);
  const rings = [];
  for (let i = 0; i <= segments; i += 1) {
    const p = curve.getPointAt(i / segments);
    const [rn, rb] = radiusAt(i / segments);
    rings.push(Array.from({ length: sides }, (_, j) => {
      const a = (2 * Math.PI * j) / sides;
      const v = p.clone().addScaledVector(frames.normals[i], Math.cos(a) * rn).addScaledVector(frames.binormals[i], Math.sin(a) * rb);
      return [v.x, v.y, v.z];
    }));
  }
  return skin(rings, { capStart: true, capEnd: true, flip: true });
}

/** Une vértices repetidos e recalcula as normais: some a emenda entre início e fim do anel. */
export function weld(geometry) {
  const g = geometry.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  const out = mergeVertices(g, 1e-4);
  out.computeVertexNormals();
  return out;
}
