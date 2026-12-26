import { M4, Vec3, type Mat4, type Ray } from './math';
import type { GameObject } from './scene';

/** Malha em memória: posição (3), normal (3) e uv (2) por vértice, intercalados. */
export interface MeshData { vertices: Float32Array; indices: Uint32Array; center: Vec3; radius: number; min: Vec3; max: Vec3; /** Aumente depois de mexer em `vertices`: o renderizador reenvia. */ rev?: number }

export function makeMesh(v: number[] | Float32Array, idx: ArrayLike<number>): MeshData {
  const vertices = v instanceof Float32Array ? v : new Float32Array(v);
  const min = new Vec3(Infinity, Infinity, Infinity), max = new Vec3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < vertices.length; i += 8) {
    min.set(Math.min(min.x, vertices[i]), Math.min(min.y, vertices[i + 1]), Math.min(min.z, vertices[i + 2]));
    max.set(Math.max(max.x, vertices[i]), Math.max(max.y, vertices[i + 1]), Math.max(max.z, vertices[i + 2]));
  }
  if (!vertices.length) { min.set(0, 0, 0); max.set(0, 0, 0); }
  const center = min.add(max).scale(0.5);
  let radius = 0;
  for (let i = 0; i < vertices.length; i += 8) radius = Math.max(radius, Math.hypot(vertices[i] - center.x, vertices[i + 1] - center.y, vertices[i + 2] - center.z));
  return { vertices, indices: Uint32Array.from(idx), center, radius, min, max };
}

/** Malha facetada a partir de polígonos convexos em sentido anti-horário. */
function fromPolygons(polys: number[][][]): MeshData {
  const v: number[] = [], idx: number[] = [];
  for (const p of polys) {
    const a = Vec3.from(p[0]), n = Vec3.from(p[1]).sub(a).cross(Vec3.from(p[2]).sub(a)).normalize(), base = v.length / 8;
    const t = (Math.abs(n.y) > 0.9 ? new Vec3(1, 0, 0) : new Vec3(0, 1, 0).cross(n)).normalize(), b = n.cross(t);
    for (const q of p) { const P = Vec3.from(q); v.push(...q, ...n.toArray(), P.dot(t) + 0.5, P.dot(b) + 0.5); }
    for (let i = 1; i < p.length - 1; i++) idx.push(base, base + i, base + i + 1);
  }
  return makeMesh(v, idx);
}

/** Superfície de revolução em torno de Y. O perfil traz [raio, y, normalRaio, normalY], de cima para baixo. */
function lathe(profile: number[][], seg = 24): MeshData {
  const v: number[] = [], idx: number[] = [], n = profile.length;
  for (let s = 0; s <= seg; s++) {
    const a = (s / seg) * Math.PI * 2, c = Math.cos(a), k = Math.sin(a);
    profile.forEach(([r, y, nr, ny], i) => v.push(r * c, y, r * k, nr * c, ny, nr * k, s / seg, i / (n - 1)));
  }
  for (let s = 0; s < seg; s++) for (let i = 0; i < n - 1; i++) {
    const a = s * n + i, b = a + n;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return makeMesh(v, idx);
}

function cube(): MeshData {
  const h = 0.5;
  return fromPolygons([
    [[h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]], [[-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]],
    [[-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h]], [[-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]],
    [[-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]], [[h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]],
  ]);
}

/** Cubo de lado 1 com arestas arredondadas: projeta uma grade fina do cubo sobre um núcleo menor. */
function roundedCube(r = 0.05): MeshData {
  const ticks = [-0.5, -0.5 + r * 0.3, -0.5 + r * 0.65, -0.5 + r, 0.5 - r, 0.5 - r * 0.65, 0.5 - r * 0.3, 0.5], n = ticks.length, core = 0.5 - r;
  const v: number[] = [], idx: number[] = [];
  const faces: [Vec3, Vec3, Vec3][] = [
    [new Vec3(1, 0, 0), new Vec3(0, 0, -1), new Vec3(0, 1, 0)], [new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 1, 0)],
    [new Vec3(0, 1, 0), new Vec3(1, 0, 0), new Vec3(0, 0, -1)], [new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(0, 0, 1)],
    [new Vec3(0, 0, 1), new Vec3(1, 0, 0), new Vec3(0, 1, 0)], [new Vec3(0, 0, -1), new Vec3(-1, 0, 0), new Vec3(0, 1, 0)],
  ];
  const c = (x: number) => Math.max(-core, Math.min(core, x));
  for (const [f, u, w] of faces) {
    const base = v.length / 8;
    for (const a of ticks) for (const b of ticks) {
      const p = f.scale(0.5).add(u.scale(a)).add(w.scale(b)), q = new Vec3(c(p.x), c(p.y), c(p.z)), nor = p.sub(q).normalize();
      v.push(...q.add(nor.scale(r)).toArray(), ...nor.toArray(), a + 0.5, b + 0.5);
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) {
      const a = base + i * n + j, b = a + n;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return makeMesh(v, idx);
}

/** Plano de 10 x 10 subdividido: um chão de 1 km em 2 triângulos perde precisão de profundidade perto da câmera. */
function plane(n = 16): MeshData {
  const v: number[] = [], idx: number[] = [];
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) v.push((x / n - 0.5) * 10, 0, (z / n - 0.5) * 10, 0, 1, 0, x / n, z / n);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const a = z * (n + 1) + x, b = a + n + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  return makeMesh(v, idx);
}

const arc = (cy: number, r: number, from: number, to: number, steps: number) => Array.from({ length: steps + 1 }, (_, i) => {
  const a = from + ((to - from) * i) / steps;
  return [Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
});

function torus(R = 0.36, r = 0.14, seg = 40, ring = 18): MeshData {
  return lathe(Array.from({ length: ring + 1 }, (_, i) => {
    const a = Math.PI - (i / ring) * Math.PI * 2;
    return [R + Math.cos(a) * r, Math.sin(a) * r, Math.cos(a), Math.sin(a)];
  }), seg);
}

/** Vértices da rampa: base em y=-0.5, sobe na direção da frente (-Z). A física usa os mesmos pontos. */
export const WEDGE_POINTS = [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]];
export const WEDGE_FACES = [[3, 2, 1, 0], [0, 1, 4, 5], [2, 3, 5, 4], [1, 2, 4], [0, 5, 3]];

const builders: Record<string, () => MeshData> = {
  Cubo: cube,
  'Cubo chanfrado': roundedCube,
  Esfera: () => lathe(arc(0, 0.5, Math.PI / 2, -Math.PI / 2, 16), 28),
  Cilindro: () => lathe([[0, 0.5, 0, 1], [0.5, 0.5, 0, 1], [0.5, 0.5, 1, 0], [0.5, -0.5, 1, 0], [0.5, -0.5, 0, -1], [0, -0.5, 0, -1]]),
  Cone: () => lathe([[0, 0.5, 0.894, 0.447], [0.5, -0.5, 0.894, 0.447], [0.5, -0.5, 0, -1], [0, -0.5, 0, -1]], 24),
  Cápsula: () => lathe([...arc(0.5, 0.5, Math.PI / 2, 0, 10), ...arc(-0.5, 0.5, 0, -Math.PI / 2, 10)]),
  Plano: plane,
  Rampa: () => fromPolygons(WEDGE_FACES.map((f) => f.map((i) => WEDGE_POINTS[i]))),
  Rosca: torus,
};
const cache = new Map<string, MeshData>();
export function primitive(name: string): MeshData | undefined {
  let m = cache.get(name);
  if (!m && builders[name]) cache.set(name, (m = builders[name]()));
  return m;
}

/** Pontos da estrada em espaço local: curva Catmull-Rom que passa pelos filhos do objeto. */
export function roadCurve(go: GameObject, closed: boolean, detail: number): Vec3[] {
  const p = go.children.filter((c) => c.active).map((c) => c.position), n = p.length;
  if (n < 2) return [];
  const loop = closed && n > 2, at = (i: number) => (loop ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  const out: Vec3[] = [], spans = loop ? n : n - 1;
  for (let i = 0; i < spans; i++) for (let k = 0; k < detail; k++) {
    const t = k / detail, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
    out.push(new Vec3(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z)));
  }
  out.push(loop ? p[0].clone() : p[n - 1].clone());
  return out;
}

export function roadMesh(go: GameObject, props: Record<string, any>): MeshData {
  const c = roadCurve(go, props.closed, Math.round(props.detail)), v: number[] = [], idx: number[] = [];
  const loop = props.closed && c.length > 3 && c[0].distance(c[c.length - 1]) < 1e-3;
  let dist = 0;
  c.forEach((p, i) => {
    const prev = i > 0 ? c[i - 1] : loop ? c[c.length - 2] : p, next = i < c.length - 1 ? c[i + 1] : loop ? c[1] : p;
    const side = next.sub(prev).cross(new Vec3(0, 1, 0)).normalize().scale(props.width / 2);
    if (i > 0) dist += p.distance(c[i - 1]);
    const l = p.sub(side), r = p.add(side);
    v.push(...l.toArray(), 0, 1, 0, 0, dist / 8, ...r.toArray(), 0, 1, 0, 1, dist / 8);
    if (i > 0) { const b = i * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); }
  });
  return makeMesh(v, idx);
}

/** Distância do raio até a malha (em unidades de mundo) ou null. */
export function raycastMesh(ray: Ray, mesh: MeshData, world: Mat4): number | null {
  const inv = M4.invert(world), o = M4.point(inv, ray.origin), d = M4.dir(inv, ray.dir);
  // Esfera envolvente em espaço local, para descartar rápido
  const oc = o.sub(mesh.center), a = d.dot(d), b = oc.dot(d), c = oc.dot(oc) - mesh.radius ** 2;
  if (a < 1e-12 || b * b - a * c < 0) return null;
  const V = mesh.vertices, I = mesh.indices;
  let best = Infinity;
  for (let i = 0; i < I.length; i += 3) {
    const p = I[i] * 8, q = I[i + 1] * 8, r = I[i + 2] * 8;
    const e1x = V[q] - V[p], e1y = V[q + 1] - V[p + 1], e1z = V[q + 2] - V[p + 2], e2x = V[r] - V[p], e2y = V[r + 1] - V[p + 1], e2z = V[r + 2] - V[p + 2];
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const tx = o.x - V[p], ty = o.y - V[p + 1], tz = o.z - V[p + 2], u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (d.x * qx + d.y * qy + d.z * qz) / det;
    if (w < 0 || u + w > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (t > 1e-6 && t < best) best = t;
  }
  return best < Infinity ? best : null; // o parâmetro t é o mesmo em local e mundo (transformação afim)
}
