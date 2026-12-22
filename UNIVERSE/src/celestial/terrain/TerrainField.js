/**
 * Campo de altura de um astro: responde "qual a altura do solo aqui?" com o melhor bloco já carregado.
 * Fonte única para a malha, a colisão, o piso de voo e o altímetro.
 */
import { clamp, dot, normalize, smoothstep } from '../../core/vec3.js';
import { makeShape } from '../shape.js';
import { facePoint, toFace } from './cube.js';
import { craterDetail, fbmDetail } from './detail.js';
import { INNER, bicubic, tileKey } from './tiles.js';

/** Raios (m) do terreno preparado em torno da plataforma. */
const PAD_FLAT = 420, PAD_BLEND = 1500;

export class TerrainField {
  /** @param {{h:string[], c:string[]}} index blocos existentes, "nível-face-x-y" */
  constructor(body, index) {
    this.body = body;
    this.shape = makeShape(body);
    this.available = { h: new Set(index.h), c: new Set(index.c) };
    this.levels = { h: this.#levels(index.h), c: this.#levels(index.c) };
    this.tiles = new Map();
    this.loadedLevels = [];
    this.pad = null;
    this.version = 0;
  }
  #levels(list) { return [...new Set(list.map((k) => Number(k.split('-')[0])))].sort((a, b) => b - a); }

  /** Ancestral existente mais fino, até `maxLevel`, que cobre o ponto (face, u, v). */
  find(kind, face, u, v, maxLevel) {
    for (const l of this.levels[kind]) {
      if (l > maxLevel) continue;
      const n = 2 ** l, x = clamp(Math.floor((u + 1) / 2 * n), 0, n - 1), y = clamp(Math.floor((v + 1) / 2 * n), 0, n - 1);
      const key = tileKey(l, face, x, y);
      if (this.available[kind].has(key)) return { key, level: l, face, x, y };
    }
    return null;
  }
  addTile(key, tile) { this.tiles.set(key, tile); this.#index(); }
  removeTile(key) { this.tiles.delete(key); this.#index(); }
  #index() { this.loadedLevels = [...new Set([...this.tiles.values()].map((t) => t.level))].sort((a, b) => b - a); this.version++; }

  /** Terreno terraplenado em torno da plataforma. */
  setPad(fixed, elevation) { this.pad = { dir: normalize(fixed), elevation, r: this.shape.a }; this.version++; }

  /** Bloco carregado mais fino que cobre o ponto. */
  loaded(face, u, v) {
    for (const l of this.loadedLevels) {
      const n = 2 ** l, t = this.tiles.get(tileKey(l, face, clamp(Math.floor((u + 1) / 2 * n), 0, n - 1), clamp(Math.floor((v + 1) / 2 * n), 0, n - 1)));
      if (t) return t;
    }
    return null;
  }
  /** Altura medida (m), sem detalhe procedural. */
  base(tile, u, v) {
    const s = 2 / 2 ** tile.level;
    return bicubic(tile.h, ((u + 1) / s - tile.x) * INNER + 3.5, ((v + 1) / s - tile.y) * INNER + 3.5) * tile.q;
  }
  spacing(tile) { return (Math.PI / 2 * this.shape.a) / 2 ** tile.level / INNER; }

  /**
   * Altura final (m) sobre o elipsoide.
   * @param {number} minWave menor onda do detalhe procedural (m); a malha pede só o que consegue mostrar
   */
  heightFrom(tile, face, u, v, d, minWave) {
    const raw = this.base(tile, u, v), r = this.shape.a;
    let h = raw;
    const spacing = this.spacing(tile);
    if (minWave < spacing * 1.6) {
      const e = 2 / 2 ** tile.level / INNER, gx = this.base(tile, u + e, v) - this.base(tile, u - e, v), gy = this.base(tile, u, v + e) - this.base(tile, u, v - e);
      const slope = Math.hypot(gx, gy) / (2 * spacing);
      if (this.body.ocean) { if (raw > 0) h += fbmDetail(d[0] * r, d[1] * r, d[2] * r, spacing, minWave, clamp(slope * 1.4, 0.02, 0.8) * smoothstep(0, 60, raw)); }
      else if (this.body.atmosphere) h += craterDetail(d[0] * r, d[1] * r, d[2] * r, spacing, minWave) * 0.4 + fbmDetail(d[0] * r, d[1] * r, d[2] * r, spacing, minWave, clamp(slope * 1.1, 0.03, 0.6));
      else h += craterDetail(d[0] * r, d[1] * r, d[2] * r, spacing, minWave) + fbmDetail(d[0] * r, d[1] * r, d[2] * r, spacing, minWave, clamp(slope * 0.8, 0.03, 0.5));
    }
    if (this.body.ocean) h = Math.max(0, h);              // mar em 0; terras abaixo do nível do mar ficam em 0
    if (this.pad) {
      const c = dot(d, this.pad.dir);
      if (c > 0.99999) {
        const dist = Math.sqrt(Math.max(0, 2 - 2 * c)) * r;
        h = this.pad.elevation + (h - this.pad.elevation) * smoothstep(PAD_FLAT, PAD_BLEND, dist);
      }
    }
    return h;
  }
  /** Altura do solo (m) na direção unitária d, com o que estiver carregado. */
  height(d, minWave = 60) {
    const [face, u, v] = toFace(d), t = this.loaded(face, u, v);
    return t ? this.heightFrom(t, face, u, v, d, minWave) : 0;
  }
  /** Altura medida fora de um bloco, para a sombra que vem do vizinho; null se não há dado. */
  outside = (face, u, v) => {
    if (Math.abs(u) > 1 || Math.abs(v) > 1) [face, u, v] = toFace(facePoint(face, u, v));
    const t = this.loaded(face, u, v);
    return t ? this.base(t, u, v) : null;
  };
}
