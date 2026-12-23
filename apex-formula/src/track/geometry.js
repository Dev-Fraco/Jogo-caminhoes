/**
 * Malhas do circuito como vetores puros. As mesmas malhas servem ao desenho e à colisão.
 * Ordem dos vértices anti-horária vista de cima (normal para +Y).
 */

/** Quanto o terreno é rebaixado sob a pista, para nunca furar o asfalto. */
const UNDER_ROAD = 0.35;
/** O rebaixo vai até 3 m além da borda e a célula de transição tem até 2,83 m: o acostamento precisa cobrir 6 m. */
const LOWER_MARGIN = 3;
export const SHOULDER = [1.5, 3.2, 6];

/** Cópia do terreno com a faixa sob a pista rebaixada. */
export function carveTerrain(track) {
  const out = track.terrain.slice();
  const reach = 16;
  const touched = new Set();
  const { terrainStep: d, columns, rows } = track;
  for (let i = 0; i < track.count; i += 1) {
    const c0 = Math.ceil((track.x[i] - reach + track.sizeX / 2) / d);
    const r0 = Math.ceil((track.z[i] - reach + track.sizeZ / 2) / d);
    for (let r = r0; r * d - track.sizeZ / 2 <= track.z[i] + reach; r += 1) {
      for (let c = c0; c * d - track.sizeX / 2 <= track.x[i] + reach; c += 1) {
        if (r >= 0 && c >= 0 && r < rows && c < columns) touched.add(r * columns + c);
      }
    }
  }
  for (const o of touched) {
    const p = track.project((o % columns) * d - track.sizeX / 2, Math.floor(o / columns) * d - track.sizeZ / 2);
    if (p && p.lateral < track.left[p.station] + LOWER_MARGIN && -p.lateral < track.right[p.station] + LOWER_MARGIN) out[o] -= UNDER_ROAD;
  }
  if (track.pit) {
    // A faixa de boxes tem malha própria: o terreno sob ela também desce, sem descer duas vezes.
    const { pit } = track;
    const near = new Set();
    for (let i = 0; i < pit.count; i += 1) {
      for (let r = Math.ceil((pit.z[i] - 20 + track.sizeZ / 2) / d); r * d - track.sizeZ / 2 <= pit.z[i] + 20; r += 1) {
        for (let c = Math.ceil((pit.x[i] - 20 + track.sizeX / 2) / d); c * d - track.sizeX / 2 <= pit.x[i] + 20; c += 1) near.add(r * columns + c);
      }
    }
    for (const o of near) {
      if (out[o] !== track.terrain[o]) continue;
      const p = pit.project((o % columns) * d - track.sizeX / 2, Math.floor(o / columns) * d - track.sizeZ / 2);
      if (p && p.a < pit.end && p.outside < LOWER_MARGIN) out[o] -= UNDER_ROAD;
    }
    for (const o of near) {
      // Junto do muro de arrimo o terreno some por baixo dos dois pisos.
      const at = track.divide.locate((o % columns) * d - track.sizeX / 2, Math.floor(o / columns) * d - track.sizeZ / 2);
      if (!at) continue;
      const { road, pit: lane } = track.divide.levels(at.s);
      out[o] = Math.min(out[o], Math.min(road, lane) - UNDER_ROAD);
    }
  }
  return out;
}

export function stitch(rows, columns, closed) {
  const quads = (closed ? rows : rows - 1) * (columns - 1);
  const indices = new Uint32Array(quads * 6);
  let k = 0;
  for (let r = 0; r < (closed ? rows : rows - 1); r += 1) {
    const next = ((r + 1) % rows) * columns;
    for (let c = 0; c < columns - 1; c += 1) {
      const a = r * columns + c;
      const b = next + c;
      // Colunas vão da esquerda para a direita e fileiras no sentido da corrida.
      indices.set([a, a + 1, b, a + 1, b + 1, b], k);
      k += 6;
    }
  }
  return indices;
}

/** Asfalto da volta inteira, com 9 pontos por seção medidos e 3 de acostamento de cada lado. */
export function buildRoad(track) {
  const columns = 9 + SHOULDER.length * 2;
  const positions = new Float32Array(track.count * columns * 3);
  let k = 0;
  for (let i = 0; i < track.count; i += 1) {
    const [l, r] = [track.left[i], track.right[i]];
    const laterals = [
      ...SHOULDER.map((d) => l + d).reverse(),
      ...Array.from({ length: 9 }, (_, j) => (j < 4 ? l * (1 - j / 4) : -r * (j / 4 - 1))),
      ...SHOULDER.map((d) => -r - d),
    ];
    const wall = track.divide?.face(i * track.step) ?? null;
    laterals.forEach((lateral, j) => {
      if (wall !== null && j < SHOULDER.length) {
        // Piso plano da beira do asfalto até o muro dos boxes; a coluna de fora entra por baixo do muro.
        const at = [wall + 0.12, wall, (l + wall) / 2][j];
        positions.set([track.x[i] + track.tz[i] * at, track.heights[i * 9] - (j === 0 ? 0.02 : 0), track.z[i] - track.tx[i] * at], k);
        k += 3;
        return;
      }
      const x = track.x[i] + track.tz[i] * lateral;
      const z = track.z[i] - track.tx[i] * lateral;
      const onRoad = j >= SHOULDER.length && j < SHOULDER.length + 9;
      const y = onRoad ? track.heights[i * 9 + j - SHOULDER.length] : track.terrainHeight(x, z) - (j === 0 || j === columns - 1 ? 0.04 : 0);
      // Perto dos boxes o acostamento da pista cede lugar ao da faixa de boxes, que encosta na borda do asfalto.
      const q = !onRoad && j < SHOULDER.length ? track.pit?.project(x, z) : null;
      const covered = q && q.a < track.pit.end && q.outside < SHOULDER[SHOULDER.length - 1];
      positions.set([x, covered ? y - UNDER_ROAD : y, z], k);
      k += 3;
    });
  }
  return { positions, indices: stitch(track.count, columns, true) };
}

/** Faixa pintada que acompanha a pista. `lateral(s, frame)` dá o centro da faixa. */
function ribbon(track, s0, s1, width, lateral, lift = 0.012) {
  const n = Math.max(1, Math.round((s1 - s0) / track.step));
  const positions = [];
  const p = {};
  for (let i = 0; i <= n; i += 1) {
    const s = s0 + ((s1 - s0) * i) / n;
    const c = lateral(s, track.at(s, p));
    for (const e of [c + width / 2, c - width / 2]) {
      track.point(s, e, p);
      positions.push(p.px, track.roadHeight(s, e) + lift, p.pz);
    }
  }
  return { positions, indices: stitch(n + 1, 2, false) };
}

/** Retângulo pintado atravessado na pista, de `from` (esquerda) a `to` (direita), acompanhando a inclinação. */
function crossStripe(track, s, length, from, to) {
  const n = Math.max(1, Math.ceil(Math.abs(from - to) / 1.5));
  const positions = [];
  const p = {};
  for (const ds of [0, length]) {
    for (let j = 0; j <= n; j += 1) {
      const lateral = from + ((to - from) * j) / n;
      track.point(s + ds, lateral, p);
      positions.push(p.px, track.roadHeight(s + ds, lateral) + 0.012, p.pz);
    }
  }
  return { positions, indices: stitch(2, n + 1, false) };
}

export function mergeArrays(parts) {
  const positions = new Float32Array(parts.reduce((n, p) => n + p.positions.length, 0));
  const indices = new Uint32Array(parts.reduce((n, p) => n + p.indices.length, 0));
  let [v, k] = [0, 0];
  for (const part of parts) {
    positions.set(part.positions, v);
    for (let i = 0; i < part.indices.length; i += 1) indices[k + i] = part.indices[i] + v / 3;
    v += part.positions.length;
    k += part.indices.length;
  }
  return { positions, indices };
}

/** Linhas brancas de limite, chegada, largada, saída dos boxes e posições do grid. */
export function buildWhitePaint(track) {
  const w = 0.15;
  const parts = [
    ribbon(track, 0, track.length, w, (_s, f) => f.left - w / 2),
    ribbon(track, 0, track.length, w, (_s, f) => -f.right + w / 2),
  ];
  const { offsets, start, step } = track.pitExitLine;
  parts.push(ribbon(track, start, start + (offsets.length - 1) * step, w, (s) => {
    const f = Math.min(offsets.length - 1.001, Math.max(0, (s - start) / step));
    const i = Math.floor(f);
    return offsets[i] + (offsets[i + 1] - offsets[i]) * (f - i);
  }));
  const finish = track.at(0);
  parts.push(crossStripe(track, -0.5, 0.5, finish.left, -finish.right));
  const start_ = track.at(track.startLineAt);
  parts.push(crossStripe(track, track.startLineAt - 0.2, 0.2, start_.left, -start_.right));
  const { slots, poleAt, spacing, poleLateral, otherLateral } = track.grid;
  for (let i = 0; i < slots; i += 1) {
    const s = poleAt - i * spacing;
    const lateral = i % 2 === 0 ? poleLateral : otherLateral;
    parts.push(crossStripe(track, s - 0.12, 0.12, lateral + 1.25, lateral - 1.25));
    parts.push(crossStripe(track, s - 0.8, 0.8, lateral + 1.25, lateral + 1.13), crossStripe(track, s - 0.8, 0.8, lateral - 1.13, lateral - 1.25));
  }
  return mergeArrays(parts);
}

/** Perfil da zebra: fração da largura e da altura. A altura é estimada; posição e largura são medidas. */
const KERB_PROFILE = [[0, 0], [0.3, 0.55], [0.65, 0.9], [0.93, 1], [1, 0]];
const KERB_HEIGHT = 0.05;
const KERB_TOOTH = 0.65;

/** Todas as zebras numa malha. `stripes` dá o índice da cor de cada triângulo. */
export function buildKerbs(track) {
  const positions = [];
  const indices = [];
  const stripes = [];
  const p = {};
  for (const { side, start, end, width } of track.kerbs) {
    const sign = side === 'left' ? 1 : -1;
    const teeth = Math.round((end - start) / KERB_TOOTH);
    for (let t = 0; t < teeth; t += 1) {
      const h = t % 2 === 0 ? KERB_HEIGHT : KERB_HEIGHT - 0.012;
      const base = positions.length / 3;
      // As pontas nascem rente ao chão em cerca de 2 m.
      const fade = Math.min(1, (t + 1) / 4, (teeth - t) / 4);
      for (const s of [start + t * KERB_TOOTH, start + (t + 1) * KERB_TOOTH]) {
        const f = track.at(s);
        const edge = side === 'left' ? f.left : f.right;
        track.point(s, sign * (edge + width), p);
        const outer = track.terrainHeight(p.px, p.pz);
        const inner = track.roadHeight(s, sign * edge);
        for (const [u, v] of KERB_PROFILE) {
          track.point(s, sign * (edge + u * width), p);
          // A última coluna desce abaixo do solo para fechar a borda.
          positions.push(p.px, inner + (outer - inner) * u + v * h * fade + (u === 0 ? 0.004 : u === 1 ? -0.06 : 0), p.pz);
        }
      }
      const cols = KERB_PROFILE.length;
      for (let c = 0; c < cols - 1; c += 1) {
        const [a, b] = [base + c, base + c + cols];
        if (sign > 0) indices.push(a, b, a + 1, a + 1, b, b + 1);
        else indices.push(a, a + 1, b, a + 1, b + 1, b);
        stripes.push(t % 4, t % 4);
      }
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), stripes: new Uint8Array(stripes) };
}
