/** Acumula faces planas (posição, uv, cor) para virar uma única malha. Cada face tem vértices próprios, então as arestas ficam vivas. */
export class MeshBuffer {
  positions = [];
  uvs = [];
  colors = [];
  indices = [];

  /** Quadrilátero a-b-c-d em ordem anti-horária para quem olha a frente. `uv` = [u0, v0, u1, v1], com a em (u0, v0) e c em (u1, v1). */
  quad(a, b, c, d, { color = [1, 1, 1], uv = [0, 0, 1, 1] } = {}) {
    const o = this.positions.length / 3;
    this.positions.push(...a, ...b, ...c, ...d);
    this.uvs.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    for (let i = 0; i < 4; i += 1) this.colors.push(...color);
    this.indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }

  /** Bloco com base horizontal: centro (x, z), eixo unitário (ux, uz), meias-medidas e alturas. */
  block(x, z, ux, uz, halfLength, halfWidth, y0, y1, options) {
    const corner = (l, w, y) => [x + ux * l - uz * w, y, z + uz * l + ux * w];
    const [L, W] = [halfLength, halfWidth];
    const ring = [[-L, W], [L, W], [L, -W], [-L, -W]];
    ring.forEach(([l, w], i) => {
      const [m, v] = ring[(i + 1) % 4];
      this.quad(corner(l, w, y0), corner(m, v, y0), corner(m, v, y1), corner(l, w, y1), options);
    });
    this.quad(corner(-L, W, y1), corner(L, W, y1), corner(L, -W, y1), corner(-L, -W, y1), options);
    this.quad(corner(-L, -W, y0), corner(L, -W, y0), corner(L, W, y0), corner(-L, W, y0), options);
  }

  /** Superfície de polígono horizontal já triangulado. */
  polygon(points, triangles, y, color) {
    const o = this.positions.length / 3;
    for (const [x, z] of points) {
      this.positions.push(x, y, z);
      this.uvs.push(x, z);
      this.colors.push(...color);
    }
    for (const [a, b, c] of triangles) this.indices.push(o + a, o + b, o + c);
  }

  toArrays() {
    return { positions: new Float32Array(this.positions), uvs: new Float32Array(this.uvs), colors: new Float32Array(this.colors), indices: new Uint32Array(this.indices) };
  }
}
