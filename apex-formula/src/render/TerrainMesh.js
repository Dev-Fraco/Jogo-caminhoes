import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3 } from 'three';

const CELLS = 32; // células por bloco: 64 m com grade de 2 m
const SKIRT = 1.5; // aba vertical que esconde as frestas entre blocos de detalhes diferentes

/** Índices de um bloco com passo `step`, incluindo a aba. A numeração é igual em todos os blocos, então os índices são compartilhados. */
function blockIndices(step) {
  const n = CELLS + 1;
  const out = [];
  for (let r = 0; r < CELLS; r += step) {
    for (let c = 0; c < CELLS; c += step) {
      const a = r * n + c;
      const b = a + step;
      const d = a + step * n;
      out.push(a, d, b, b, d, d + step);
    }
  }
  const edges = [(i) => i, (i) => CELLS * n + i, (i) => i * n, (i) => i * n + CELLS];
  edges.forEach((edge, e) => {
    const skirt = n * n + e * n;
    for (let i = 0; i < CELLS; i += step) {
      const [a, b, c, d] = [edge(i), edge(i + step), skirt + i, skirt + i + step];
      if (e === 0 || e === 3) out.push(a, b, c, b, d, c);
      else out.push(a, c, b, b, c, d);
    }
  });
  return new BufferAttribute(new Uint16Array(out), 1);
}

/** Terreno em blocos, cada um com três níveis de detalhe escolhidos pela distância da câmera. */
export class TerrainMesh {
  constructor({ heights, columns, rows, step, sizeX, sizeZ, material, metersPerTile }) {
    this.object = new Group();
    this.levels = [1, 2, 4].map(blockIndices);
    this.blocks = [];
    const n = CELLS + 1;
    const at = (c, r) => heights[Math.min(rows - 1, Math.max(0, r)) * columns + Math.min(columns - 1, Math.max(0, c))];
    for (let r0 = 0; r0 < rows - 1; r0 += CELLS) {
      for (let c0 = 0; c0 < columns - 1; c0 += CELLS) {
        const count = n * n + 4 * n;
        const position = new Float32Array(count * 3);
        const normal = new Float32Array(count * 3);
        const uv = new Float32Array(count * 2);
        const put = (o, c, r, drop) => {
          const [cc, rr] = [Math.min(columns - 1, c0 + c), Math.min(rows - 1, r0 + r)];
          const [x, z] = [cc * step - sizeX / 2, rr * step - sizeZ / 2];
          position.set([x, at(cc, rr) - drop, z], o * 3);
          const [nx, nz] = [at(cc - 1, rr) - at(cc + 1, rr), at(cc, rr - 1) - at(cc, rr + 1)];
          const inv = 1 / Math.hypot(nx, 2 * step, nz);
          normal.set([nx * inv, 2 * step * inv, nz * inv], o * 3);
          uv.set([x / metersPerTile, z / metersPerTile], o * 2);
        };
        for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) put(r * n + c, c, r, 0);
        for (let i = 0; i < n; i += 1) {
          put(n * n + i, i, 0, SKIRT);
          put(n * n + n + i, i, CELLS, SKIRT);
          put(n * n + 2 * n + i, 0, i, SKIRT);
          put(n * n + 3 * n + i, CELLS, i, SKIRT);
        }
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(position, 3));
        g.setAttribute('normal', new BufferAttribute(normal, 3));
        g.setAttribute('uv', new BufferAttribute(uv, 2));
        g.setIndex(this.levels[0]);
        g.computeBoundingSphere();
        const mesh = new Mesh(g, material);
        mesh.receiveShadow = true;
        this.object.add(mesh);
        this.blocks.push({ geometry: g, center: g.boundingSphere.center, level: 0 });
      }
    }
  }

  /** @param {Vector3} eye @param {number} scale maior que 1 mantém o detalhe até mais longe */
  update(eye, scale = 1) {
    for (const block of this.blocks) {
      const d = block.center.distanceTo(eye) / scale;
      const level = d < 130 ? 0 : d < 330 ? 1 : 2;
      if (level === block.level) continue;
      block.level = level;
      block.geometry.setIndex(this.levels[level]);
    }
  }
}
