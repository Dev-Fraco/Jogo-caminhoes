import { ShapeUtils, Vector2 } from 'three';
import { MeshBuffer } from '../geometry/MeshBuffer.js';

/** Cores provisórias das onze garagens; na Etapa 5 passam a vir dos dados das equipes. */
const GARAGE_COLORS = [0x1f5fbf, 0xc8202f, 0xe9e9ec, 0x0f8f7a, 0xf07a13, 0x1d2430, 0x7a35b5, 0xe3b81c, 0x4aa3df, 0x2f7d32, 0xd6468a];
const rgb = (hex) => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((c) => c ** 2.2);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/**
 * Degraus entre uma linha de frente e uma de fundo, com público.
 * @param {{ f: number[], b: number[] }[]} stations pontos [x, y, z]; vistos da pista, correm da direita para a esquerda
 */
function terrace(out, stations, rows, { shade = 1, ground }) {
  const concrete = [0.62, 0.61, 0.58].map((v) => v * shade);
  const people = [shade, shade, shade];
  const level = (s, r, y) => { const p = mix(s.f, s.b, r / rows); return [p[0], mix(s.f, s.b, y / rows)[1], p[2]]; };
  let u = 0;
  for (let i = 0; i + 1 < stations.length; i += 1) {
    const [p, q] = [stations[i], stations[i + 1]];
    const length = Math.hypot(q.f[0] - p.f[0], q.f[2] - p.f[2]);
    for (let r = 0; r < rows; r += 1) {
      // Espelho do degrau, piso e a fileira de pessoas em pé ou sentadas.
      if (r > 0) out.solid.quad(level(q, r, r - 1), level(p, r, r - 1), level(p, r, r), level(q, r, r), { color: concrete.map((v) => v * 0.8) });
      out.solid.quad(level(q, r, r), level(p, r, r), level(p, r + 1, r), level(q, r + 1, r), { color: concrete });
      const stand = (s, h) => { const c = level(s, r + 0.55, r); return [c[0], c[1] + h, c[2]]; };
      const shift = ((r * 37) % 16) / 16;
      const band = (r * 5 + i) % 4;
      out.crowd.quad(stand(q, 0), stand(p, 0), stand(p, 1.25), stand(q, 1.25), { color: people, uv: [u + length / 8 + shift, band / 4, u + shift, (band + 1) / 4] });
    }
    // Frente e fundo até o chão.
    const drop = (v) => [v[0], ground(v[0], v[2]) - 1, v[2]];
    const back = (s) => level(s, rows, rows - 1);
    out.solid.quad(drop(q.f), drop(p.f), p.f, q.f, { color: concrete });
    out.solid.quad(drop(back(p)), drop(back(q)), back(q), back(p), { color: concrete.map((v) => v * 0.8) });
    u += length / 8;
  }
  // Laterais.
  for (const [s, flip] of [[stations[0], true], [stations[stations.length - 1], false]]) {
    for (let r = 0; r < rows; r += 1) {
      const [a, b] = [level(s, r, r), level(s, r + 1, r)];
      const [c, d] = [[b[0], ground(b[0], b[2]) - 1, b[2]], [a[0], ground(a[0], a[2]) - 1, a[2]]];
      if (flip) out.solid.quad(d, c, b, a, { color: concrete });
      else out.solid.quad(c, d, a, b, { color: concrete });
    }
  }
}

function nearestStation(track, x, z) {
  let [best, bestD] = [0, Infinity];
  for (let i = 0; i < track.count; i += 1) {
    const d = (track.x[i] - x) ** 2 + (track.z[i] - z) ** 2;
    if (d < bestD) [bestD, best] = [d, i];
  }
  return best;
}

/** Arquibancada coberta: planta e telhado medidos; degraus e pilares estimados. */
function coveredStand(track, out, { center, along, half, roof }) {
  const [cx, cz] = center;
  let [ux, uz] = along;
  const i = nearestStation(track, cx, cz);
  let [r0, r1] = roof;
  // (nx, nz) aponta para a pista e (ux, uz) corre da direita para a esquerda de quem olha da pista.
  let [nx, nz] = [uz, -ux];
  if ((track.x[i] - cx) * nx + (track.z[i] - cz) * nz < 0) { [ux, uz, nx, nz] = [-ux, -uz, -nx, -nz]; [r0, r1] = [r1, r0]; }
  const [L, W] = half;
  const at = (l, w, y) => [cx + ux * l + nx * w, y, cz + uz * l + nz * w];
  const ground = (x, z) => track.terrainHeight(x, z);
  const roofY = (l) => r0 + ((r1 - r0) * (l + L)) / (2 * L);
  const n = Math.max(2, Math.round((2 * L) / 12));
  const stations = [];
  for (let k = 0; k <= n; k += 1) {
    const l = -L + (2 * L * k) / n;
    const f = at(l, W - 1.5, 0);
    const base = Math.max(ground(f[0], f[2]), track.heights[i * 9 + 4]);
    stations.push({ l, f: [f[0], base + 2.2, f[2]], b: at(l, -W + 1, Math.min(base + 14, roofY(l) - 4)) });
  }
  terrace(out, stations, Math.round((2 * W - 2.5) / 0.95), { shade: 0.62, ground });
  const white = [0.86, 0.87, 0.87];
  const grey = [0.42, 0.45, 0.48];
  // Telhado com testeira.
  const slab = 0.7;
  for (let k = 0; k < n; k += 1) {
    const [a, b] = [stations[k].l, stations[k + 1].l];
    const [ya, yb] = [roofY(a), roofY(b)];
    const [w0, w1] = [-W, W + 1.5];
    out.solid.quad(at(b, w1, yb), at(a, w1, ya), at(a, w0, ya), at(b, w0, yb), { color: white });
    out.solid.quad(at(a, w1, ya - slab), at(b, w1, yb - slab), at(b, w0, yb - slab), at(a, w0, ya - slab), { color: [0.3, 0.32, 0.34] });
    out.solid.quad(at(b, w1, yb - slab), at(a, w1, ya - slab), at(a, w1, ya), at(b, w1, yb), { color: white });
    // Parede de fundo.
    const [p, q] = [at(a, -W, 0), at(b, -W, 0)];
    out.facade.quad(at(a, -W, ground(p[0], p[2]) - 1), at(b, -W, ground(q[0], q[2]) - 1), at(b, -W, yb), at(a, -W, ya), { color: grey, uv: [0, 0, (b - a) / 3, 6] });
    // Anúncio na mureta da frente.
    const banner = (l, y) => { const c = at(l, W - 1.42, y); return c; };
    out.banners.push([banner(b, stations[k + 1].f[1] - 1.5), banner(a, stations[k].f[1] - 1.5), banner(a, stations[k].f[1]), banner(b, stations[k + 1].f[1])]);
  }
  for (const l of [-L, L]) {
    const y = roofY(l);
    const quad = [at(l, -W + 9, 0), at(l, -W, 0)].map(([x, , z]) => [x, ground(x, z) - 1, z]);
    const tops = [at(l, -W, y - slab), at(l, -W + 9, y - slab)];
    const face = [quad[0], quad[1], tops[0], tops[1]];
    for (const f of [face, [face[1], face[0], face[3], face[2]]]) out.facade.quad(...f, { color: grey, uv: [0, 0, 3, 6] });
  }
  for (const { l } of stations) {
    const p = at(l, -W + 9, 0);
    out.solid.block(p[0], p[2], ux, uz, 0.25, 0.25, ground(p[0], p[2]), roofY(l) - slab, { color: white });
  }
}

/** Arquibancada descoberta da subida: frente, fundo e alturas medidos a cada 4 m. */
function openStand(track, out) {
  const { bleacher } = track.scene;
  const stations = [];
  for (let k = 0; k < bleacher.length; k += 3) {
    const [s, front, back, rise, zero] = bleacher[k];
    const y = track.roadHeight(s, 0);
    const place = (d) => { const p = track.point(s, -d); return [p.px, y + Math.max(0.7, rise * d + zero), p.pz]; };
    stations.push({ f: place(front), b: place(back) });
  }
  // Trechos de ~70 m separados por escadas de 4 m. Vista da pista (lado direito dela), a direita é o sentido contrário à corrida.
  const ground = (x, z) => track.terrainHeight(x, z);
  for (let k = 0; k + 1 < stations.length; k += 6) {
    const part = stations.slice(k, k + 7).map((s) => ({ f: [...s.f], b: [...s.b] }));
    const last = part.length - 1;
    if (last < 1) break;
    for (const key of ['f', 'b']) part[last][key] = mix(part[last - 1][key], part[last][key], 0.66);
    terrace(out, part, 24, { ground });
  }
}

/** Prédio dos boxes: fachada, profundidade e telhado medidos; divisão interna e desenho são nossos. */
function pitBuilding(track, out) {
  const { front, depth, tops } = track.scene.garages;
  // Percorre a fachada da direita para a esquerda de quem olha da pista, como nas arquibancadas.
  const [bx, bz, ax, az] = front;
  const length = Math.hypot(bx - ax, bz - az);
  const [ux, uz] = [(bx - ax) / length, (bz - az) / length];
  const [nx, nz] = [uz, -ux]; // aponta para a faixa de boxes
  const roof = tops.map((t) => t[1]).sort((a, b) => a - b)[Math.floor(tops.length / 2)];
  const floor = roof - 6.6;
  const at = (l, w, y) => [ax + ux * l + nx * w, y, az + uz * l + nz * w];
  const ground = (l, w = 0) => {
    const [x, , z] = at(l, w, 0);
    const q = track.pit.project(x, z);
    return q ? track.pit.height(q.a, q.lateral) : track.terrainHeight(x, z);
  };
  const bays = 46;
  const wide = length / bays;
  const white = [0.8, 0.81, 0.82];
  const wall = (buffer, l0, l1, w, y0a, y0b, y1, options) => buffer.quad(at(l1, w, y0b), at(l0, w, y0a), at(l0, w, y1), at(l1, w, y1), options);
  for (let i = 0; i < bays; i += 1) {
    const [l0, l1] = [i * wide, (i + 1) * wide];
    const color = i < 44 ? rgb(GARAGE_COLORS[Math.floor(i / 4)]) : [0.4, 0.4, 0.42];
    const g = (ground(l0) + ground(l1)) / 2 + 0.02;
    const [d0, d1] = [l0 + 0.35, l1 - 0.35];
    const lintel = Math.min(g + 3.4, floor - 0.4);
    const deep = 9;
    wall(out.solid, l0, d0, 0, g - 1, g - 1, lintel, { color: white });
    wall(out.solid, d1, l1, 0, g - 1, g - 1, lintel, { color: white });
    wall(out.solid, l0, l1, 0, lintel, lintel, floor, { color });
    // Interior aberto da garagem.
    const dark = color.map((c) => 0.1 + c * 0.35);
    wall(out.solid, d0, d1, -deep, g, g, lintel, { color: dark });
    out.solid.quad(at(d1, 0, g), at(d0, 0, g), at(d0, -deep, g), at(d1, -deep, g), { color: [0.42, 0.42, 0.43] });
    out.solid.quad(at(d0, 0, lintel), at(d1, 0, lintel), at(d1, -deep, lintel), at(d0, -deep, lintel), { color: [0.75, 0.75, 0.72] });
    out.solid.quad(at(d0, -deep, g), at(d0, 0, g), at(d0, 0, lintel), at(d0, -deep, lintel), { color: dark });
    out.solid.quad(at(d1, 0, g), at(d1, -deep, g), at(d1, -deep, lintel), at(d1, 0, lintel), { color: dark });
    // Andar de cima envidraçado, recuado, com sacada.
    wall(out.glass, l0, l1, -1.6, floor, floor, roof - 0.6, { uv: [2, 0, 0, 2] });
  }
  const band = (l0, l1, w0, w1, y0, y1, color) => {
    const [mx, , mz] = at((l0 + l1) / 2, (w0 + w1) / 2, 0);
    out.solid.block(mx, mz, ux, uz, (l1 - l0) / 2, (w1 - w0) / 2, y0, y1, { color });
  };
  band(0, length, -2, 1.6, floor - 0.35, floor, white);
  band(0, length, 1.5, 1.6, floor, floor + 1, [0.55, 0.6, 0.64]);
  band(-0.5, length + 0.5, -depth, 2.2, roof - 0.6, roof, [0.88, 0.88, 0.87]);
  // Fundo e laterais.
  const [ga, gb] = [track.terrainHeight(...[0, 2].map((k) => at(0, -depth, 0)[k])), track.terrainHeight(...[0, 2].map((k) => at(length, -depth, 0)[k]))];
  out.facade.quad(at(0, -depth, ga - 2), at(length, -depth, gb - 2), at(length, -depth, roof), at(0, -depth, roof), { color: white, uv: [0, 0, length / 3, 4] });
  out.facade.quad(at(0, 0, ga - 2), at(0, -depth, ga - 2), at(0, -depth, roof), at(0, 0, roof), { color: white, uv: [0, 0, depth / 3, 4] });
  out.facade.quad(at(length, -depth, gb - 2), at(length, 0, gb - 2), at(length, 0, roof), at(length, -depth, roof), { color: white, uv: [0, 0, depth / 3, 4] });
}

/** Passarela sobre a reta e pórtico da largada, com posição e altura medidas. */
function crossings(track, out) {
  const { bridge, gantry } = track.scene;
  const [cx, cz] = bridge.center;
  const [ux, uz] = bridge.along; // da direita para a esquerda da pista
  const w = bridge.halfWidth;
  const [y0, y1] = bridge.y;
  const [from, to] = [-19, 34];
  const mid = (from + to) / 2;
  out.solid.block(cx + ux * mid, cz + uz * mid, ux, uz, (to - from) / 2, w, y0, y1, { color: [0.82, 0.83, 0.84] });
  // Anúncios nas duas faces; o sinal troca o lado e a ordem para o texto não sair espelhado.
  for (const s of [1, -1]) {
    for (let l = from; l + 8 <= to; l += 8.6) {
      const p = (d, y) => [cx + ux * d - uz * s * (w + 0.04), y, cz + uz * d + ux * s * (w + 0.04)];
      const [a, b] = s > 0 ? [l, l + 8] : [l + 8, l];
      const m = (y0 + y1) / 2;
      out.banners.push([p(a, m - 0.6), p(b, m - 0.6), p(b, m + 0.6), p(a, m + 0.6)]);
    }
  }
  const pillar = (l) => {
    const [x, z] = [cx + ux * l, cz + uz * l];
    out.solid.block(x, z, ux, uz, 0.35, 0.6, track.terrainHeight(x, z) - 1, y0, { color: [0.7, 0.7, 0.7] });
  };
  [from + 0.6, 7.6, to - 0.6].forEach(pillar);

  if (!gantry) return;
  const f = track.at(gantry.at);
  const [low, high] = gantry.above.map((v) => f.y + v);
  const [l, r] = [f.left + 3.2, -f.right - 2.6];
  const pos = (lateral) => [f.x + f.tz * lateral, f.z - f.tx * lateral];
  const steel = { color: [0.2, 0.22, 0.24] };
  const [mx, mz] = pos((l + r) / 2);
  for (const y of [low, high - 0.15]) for (const e of [-0.5, 0.5]) out.solid.block(mx + f.tx * e, mz + f.tz * e, f.tz, -f.tx, (l - r) / 2, 0.07, y, y + 0.15, steel);
  for (let k = 0; k <= 16; k += 1) {
    const [x, z] = pos(r + ((l - r) * k) / 16);
    for (const e of [-0.5, 0.5]) out.solid.block(x + f.tx * e, z + f.tz * e, f.tz, -f.tx, 0.04, 0.04, low, high, steel);
  }
  for (const lateral of [l, r]) {
    const [x, z] = pos(lateral);
    out.solid.block(x, z, f.tz, -f.tx, 0.2, 0.55, track.terrainHeight(x, z) - 1, high, steel);
  }
  // Cinco colunas de luzes, viradas para o grid; ficam apagadas até existir a largada (Etapa 5).
  for (let k = 0; k < 5; k += 1) {
    const [x, z] = pos((k - 2) * 0.9);
    out.solid.block(x - f.tx * 0.75, z - f.tz * 0.75, f.tz, -f.tx, 0.32, 0.12, low - 0.5, low + 1, { color: [0.03, 0.03, 0.03] });
    for (let n = 0; n < 2; n += 1) out.solid.block(x - f.tx * 0.88, z - f.tz * 0.88, f.tz, -f.tx, 0.2, 0.03, low - 0.3 + n * 0.65, low + 0.1 + n * 0.65, { color: [0.25, 0.02, 0.02] });
  }
}

/** Demais construções: contorno, altura e cor do telhado medidos; fachada genérica. */
function surroundings(track, out) {
  const walls = [0xd9cdb8, 0xc9b79c, 0xe2ddd2, 0xb98f74, 0xbfc4c6, 0xd8c9a0, 0xc7a892].map(rgb);
  track.scene.buildings.forEach(({ p, y: [base, top], c }, index) => {
    const points = [];
    for (let i = 0; i < p.length; i += 2) points.push([p[i], p[i + 1]]);
    const area = points.reduce((s, [x, z], i) => { const [q, w] = points[(i + 1) % points.length]; return s + x * w - q * z; }, 0);
    if (area > 0) points.reverse(); // anti-horário visto de cima (z aponta para o sul)
    const color = walls[(index * 5) % walls.length];
    points.forEach(([x, z], i) => {
      const [q, w] = points[(i + 1) % points.length];
      const length = Math.hypot(q - x, w - z);
      out.facade.quad([x, base, z], [q, base, w], [q, top, w], [x, top, z], { color, uv: [0, 0, Math.max(1, Math.round(length / 3)), Math.max(1, Math.round((top - base) / 3))] });
    });
    const triangles = ShapeUtils.triangulateShape(points.map(([x, z]) => new Vector2(x, -z)), []);
    out.roofs.polygon(points, triangles, top, rgb(parseInt(c, 16)));
  });
}

/** Todas as construções, agrupadas por material. `solid: true` = também entra na colisão. */
export function buildStructures(track) {
  const out = { solid: new MeshBuffer(), facade: new MeshBuffer(), roofs: new MeshBuffer(), glass: new MeshBuffer(), crowd: new MeshBuffer(), banners: [] };
  for (const stand of track.scene.covered) coveredStand(track, out, stand);
  openStand(track, out);
  pitBuilding(track, out);
  crossings(track, out);
  surroundings(track, out);
  const banners = new MeshBuffer();
  const BANNER_ROWS = 8;
  out.banners.forEach((q, i) => {
    const row = 1 + ((i * 3) % (BANNER_ROWS - 1));
    banners.quad(...q, { uv: [0, 1 - (row + 0.98) / BANNER_ROWS, 1, 1 - (row + 0.02) / BANNER_ROWS] });
  });
  return {
    solid: { ...out.solid.toArrays(), solid: true },
    facade: { ...out.facade.toArrays(), solid: true },
    roofs: { ...out.roofs.toArrays(), solid: true },
    glass: out.glass.toArrays(),
    crowd: out.crowd.toArrays(),
    banners: banners.toArrays(),
  };
}
