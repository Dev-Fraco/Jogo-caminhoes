import { PitDivide } from './pitDivide.js';
import { PitLane } from './PitLane.js';

/**
 * Dados de um circuito, prontos para consulta. Não depende de navegador nem de Three.js.
 *
 * Coordenadas: x = leste, z = sul, y = altitude - baseAltitude. `s` é a distância percorrida em metros a partir da linha de chegada.
 * Lateral: positivo para a ESQUERDA de quem corre, negativo para a direita.
 */
const LATERAL_SAMPLES = 9;
export const SURFACE_KINDS = Object.freeze(['grass', 'asphalt', 'paintedRunoff', 'concrete']);

export class TrackData {
  /**
   * @param {object} json conteúdo de track.json
   * @param {Uint16Array} terrain alturas em centímetros + 100 m, linhas de norte para sul
   * @param {Int16Array} trees x, z, y, altura em decímetros
   * @param {object} [scene] conteúdo de scene.json: faixa de boxes, muros e construções
   */
  constructor(json, terrain, trees, scene = null) {
    Object.assign(this, {
      id: json.id, name: json.name, place: json.place, officialLength: json.officialLength, length: json.length,
      baseAltitude: json.baseAltitude, kerbs: json.kerbs, sections: json.sections, provenance: json.provenance,
      startLineAt: json.startLineAt, grid: json.grid, pitExitLine: json.pitExitLine, photoStep: json.photoStep,
    });
    this.count = json.x.length;
    this.step = this.length / this.count;
    this.x = Float64Array.from(json.x);
    this.z = Float64Array.from(json.z);
    this.left = Float32Array.from(json.left);
    this.right = Float32Array.from(json.right);
    this.heights = Float32Array.from(json.heights);
    [this.sizeX, this.sizeZ] = json.size;
    this.terrainStep = json.terrainStep;
    this.columns = Math.floor(this.sizeX / this.terrainStep) + 1;
    this.rows = Math.floor(this.sizeZ / this.terrainStep) + 1;
    if (terrain.length !== this.columns * this.rows) throw new Error(`Terreno com tamanho inesperado: ${terrain.length}`);
    this.terrain = Float32Array.from(terrain, (v) => v / 100 - 100);
    this.trees = trees;
    this.#computeFrames();
    this.#buildIndex();
    this.scene = scene;
    this.pit = scene && new PitLane(scene.pit, this);
    this.divide = scene && new PitDivide(this);
  }

  /** Tangente unitária em cada estação, por diferença central. */
  #computeFrames() {
    const n = this.count;
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      const a = (i + n - 1) % n;
      const b = (i + 1) % n;
      const dx = this.x[b] - this.x[a];
      const dz = this.z[b] - this.z[a];
      const inv = 1 / Math.hypot(dx, dz);
      this.tx[i] = dx * inv;
      this.tz[i] = dz * inv;
    }
  }

  /** Grade de 20 m para achar a estação mais próxima sem varrer a volta inteira. */
  #buildIndex() {
    this.cell = 20;
    this.index = new Map();
    for (let i = 0; i < this.count; i += 1) {
      const key = this.#key(this.x[i], this.z[i]);
      if (!this.index.has(key)) this.index.set(key, []);
      this.index.get(key).push(i);
    }
  }

  #key(x, z) {
    return Math.floor(x / this.cell) * 4096 + Math.floor(z / this.cell);
  }

  wrap(s) {
    return ((s % this.length) + this.length) % this.length;
  }

  /** Posição, direção, larguras, rampa e inclinação lateral em `s`, interpoladas. */
  at(s, out = {}) {
    const f = this.wrap(s) / this.step;
    const i = Math.floor(f) % this.count;
    const j = (i + 1) % this.count;
    const t = f - Math.floor(f);
    const mix = (a) => a[i] + (a[j] - a[i]) * t;
    out.x = mix(this.x);
    out.z = mix(this.z);
    const tx = mix(this.tx);
    const tz = mix(this.tz);
    const inv = 1 / Math.hypot(tx, tz);
    out.tx = tx * inv;
    out.tz = tz * inv;
    out.left = mix(this.left);
    out.right = mix(this.right);
    out.y = this.roadHeight(s, 0);
    const width = out.left + out.right;
    out.width = width;
    /** Positivo = lado direito mais alto. */
    out.camber = Math.atan2(this.roadHeight(s, -out.right) - this.roadHeight(s, out.left), width);
    out.slope = (this.roadHeight(s + 5, 0) - this.roadHeight(s - 5, 0)) / 10;
    return out;
  }

  /** Altura do asfalto em (s, lateral); fora das bordas repete a altura da borda. */
  roadHeight(s, lateral) {
    const f = this.wrap(s) / this.step;
    const i = Math.floor(f) % this.count;
    const t = f - Math.floor(f);
    const a = this.#stationHeight(i, lateral);
    return a + (this.#stationHeight((i + 1) % this.count, lateral) - a) * t;
  }

  #stationHeight(i, lateral) {
    // As 9 amostras vão da borda esquerda (0) à direita (8), com o eixo na 4.
    const side = lateral >= 0 ? -lateral / this.left[i] : -lateral / this.right[i];
    const u = (Math.min(1, Math.max(-1, side)) + 1) * ((LATERAL_SAMPLES - 1) / 2);
    const k = Math.min(LATERAL_SAMPLES - 2, Math.floor(u));
    const o = i * LATERAL_SAMPLES + k;
    return this.heights[o] + (this.heights[o + 1] - this.heights[o]) * (u - k);
  }

  /** Ponto do mundo em (s, lateral) sobre o plano horizontal. */
  point(s, lateral, out = {}) {
    const p = this.at(s, out);
    p.px = p.x + p.tz * lateral;
    p.pz = p.z - p.tx * lateral;
    return p;
  }

  /** Projeta (x, z) na pista. Devolve null a mais de ~20 m do eixo. */
  project(x, z) {
    let best = -1;
    let bestD = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (const i of this.index.get(this.#key(x + dx * this.cell, z + dz * this.cell)) ?? []) {
          const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
          if (d < bestD) [bestD, best] = [d, i];
        }
      }
    }
    if (best < 0) return null;
    const vx = x - this.x[best];
    const vz = z - this.z[best];
    const along = vx * this.tx[best] + vz * this.tz[best];
    const lateral = vx * this.tz[best] - vz * this.tx[best];
    return { s: this.wrap(best * this.step + along), lateral, station: best, inside: lateral <= this.left[best] && lateral >= -this.right[best] };
  }

  /** Altura do terreno medido em (x, z), bilinear. */
  terrainHeight(x, z, grid = this.terrain) {
    const u = Math.min(this.columns - 1.001, Math.max(0, (x + this.sizeX / 2) / this.terrainStep));
    const v = Math.min(this.rows - 1.001, Math.max(0, (z + this.sizeZ / 2) / this.terrainStep));
    const c = Math.floor(u);
    const r = Math.floor(v);
    const [fu, fv] = [u - c, v - r];
    const o = r * this.columns + c;
    const top = grid[o] + (grid[o + 1] - grid[o]) * fu;
    const bottom = grid[o + this.columns] + (grid[o + this.columns + 1] - grid[o + this.columns]) * fu;
    return top + (bottom - top) * fv;
  }

  /** Liga o mapa de tipos de solo (um byte por célula de `photoStep` metros, índice de SURFACE_KINDS). */
  setSurface({ kinds, width, height }) {
    this.surface = { kinds, width, height };
  }

  /** Tipo de solo em (x, z); fora do mapa é grama. */
  surfaceAt(x, z) {
    const { kinds, width, height } = this.surface;
    const c = Math.floor((x + this.sizeX / 2) / this.photoStep);
    const r = Math.floor((z + this.sizeZ / 2) / this.photoStep);
    return c < 0 || r < 0 || c >= width || r >= height ? 'grass' : SURFACE_KINDS[kinds[r * width + c]];
  }

  /** Trecho nomeado mais próximo de `s`. */
  sectionAt(s) {
    let best = this.sections[0];
    let bestD = Infinity;
    for (const section of this.sections) {
      const d = Math.abs(this.wrap(s - section.at + this.length / 2) - this.length / 2);
      if (d < bestD) [bestD, best] = [d, section];
    }
    return best;
  }
}
