import { SHOULDER, mergeArrays, stitch } from './geometry.js';

/** Se (x, z) cai sobre a pista, devolve o ponto na borda esquerda dela; as duas malhas passam a se tocar ali. */
function snapToRoad(track, x, z) {
  const p = track.project(x, z);
  if (!p) return null;
  const f = track.at(p.s);
  if (p.lateral > f.left - 0.04 || p.lateral < -f.right) return null;
  const q = track.point(p.s, f.left - 0.04);
  return [q.px, track.roadHeight(p.s, f.left - 0.04) - 0.006, q.pz];
}

/** Piso da faixa de boxes com acostamento. Mesmo formato de `buildRoad`, porém aberto nas pontas. */
export function buildPitLane(track) {
  const { pit } = track;
  const columns = 9 + SHOULDER.length * 2;
  const rows = Math.floor(pit.end / pit.step) + 1;
  const positions = new Float32Array(rows * columns * 3);
  const p = {};
  let k = 0;
  for (let i = 0; i < rows; i += 1) {
    const a = i * pit.step;
    const [l, r] = [pit.paved[i], pit.right[i]];
    const laterals = [...SHOULDER.map((d) => l + d).reverse(), ...Array.from({ length: 9 }, (_, j) => l + ((r - l) * j) / 8), ...SHOULDER.map((d) => r - d)];
    laterals.forEach((lateral, j) => {
      pit.point(a, lateral, p);
      const paved = j >= SHOULDER.length && j < SHOULDER.length + 9;
      let y = paved ? pit.heights[i * 9 + j - SHOULDER.length] : track.terrainHeight(p.px, p.pz) - (j === 0 || j === columns - 1 ? 0.04 : 0);
      // Por dentro de curva fechada o acostamento alcançaria outro trecho do piso: ali ele passa por baixo.
      if (!paved && pit.project(p.px, p.pz)?.outside < 0.6) y -= 0.3;
      if (!paved) {
        // Do lado dos boxes, o piso segue plano até o muro de arrimo e para nele.
        const at = track.divide.locate(p.px, p.pz);
        if (at) {
          y = pit.heights[i * 9 + (j < SHOULDER.length ? 0 : 8)] - 0.01;
          if (at.side === 'road') {
            const q = track.point(at.s, at.face + 0.18);
            [p.px, p.pz] = [q.px, q.pz];
          }
          positions.set([p.px, y, p.pz], k);
          k += 3;
          return;
        }
      }
      positions.set(snapToRoad(track, p.px, p.pz) ?? [p.px, y, p.pz], k);
      k += 3;
    });
  }
  // Descarta faces sem área: trechos em que a faixa está toda dentro da pista.
  const all = stitch(rows, columns, false);
  const paved = [];
  const shoulder = [];
  const at = (i) => [positions[i * 3], positions[i * 3 + 2]];
  for (let t = 0; t < all.length; t += 3) {
    const [[ax, az], [bx, bz], [cx, cz]] = [at(all[t]), at(all[t + 1]), at(all[t + 2])];
    // Também descarta faces viradas para baixo, das dobras do acostamento em curva fechada.
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 1e-3) continue;
    const column = Math.floor(t / 6) % (columns - 1);
    (column >= SHOULDER.length && column < SHOULDER.length + 8 ? paved : shoulder).push(all[t], all[t + 1], all[t + 2]);
  }
  return { positions, indices: new Uint32Array([...paved, ...shoulder]), pavedCount: paved.length };
}

/** Faixa pintada na faixa de boxes entre as laterais dadas por `edges(a, frame)`; pula o que cai sobre a pista. */
function strip(track, a0, a1, edges, lift) {
  const { pit } = track;
  const n = Math.max(1, Math.ceil((a1 - a0) / pit.step));
  const positions = [];
  const p = {};
  const hidden = [];
  for (let i = 0; i <= n; i += 1) {
    const a = a0 + ((a1 - a0) * i) / n;
    const [e0, e1] = edges(a, pit.at(a));
    hidden.push(false);
    for (let j = 0; j <= 2; j += 1) {
      const lateral = e0 + ((e1 - e0) * j) / 2;
      pit.point(a, lateral, p);
      const q = track.project(p.px, p.pz);
      if (q && q.inside) hidden[i] = true;
      positions.push(p.px, pit.height(a, lateral) + lift, p.pz);
    }
  }
  const all = stitch(n + 1, 3, false);
  const indices = [];
  for (let i = 0; i < n; i += 1) if (!hidden[i] && !hidden[i + 1]) indices.push(...all.subarray(i * 12, i * 12 + 12));
  return { positions, indices };
}

/** Linhas brancas, limites de velocidade e vagas. `concrete` é o piso claro diante das garagens. */
export function buildPitPaint(track) {
  const { pit } = track;
  const w = 0.15;
  const lift = 0.014;
  const box = (from, to, l0, l1) => strip(track, from, to, () => [l0, l1], lift);
  const white = [
    strip(track, 0, pit.end, (_a, f) => [f.left, f.left - w], lift),
    strip(track, 0, pit.end, (_a, f) => [f.right + w, f.right], lift),
    ...[pit.limitFrom, pit.limitTo].map((a) => strip(track, a, a + 0.4, (_a, f) => [f.left, f.right], lift)),
  ];
  for (const { at, lateral, length, width } of pit.stalls) {
    const [a, b, l, r] = [at - length / 2, at + length / 2, lateral + width / 2, lateral - width / 2];
    white.push(box(a, b, l, l - 0.1), box(a, b, r + 0.1, r), box(a, a + 0.1, l, r), box(b - 0.1, b, l, r));
  }
  const concrete = strip(track, pit.boxesFrom + 8, pit.boxesTo - 8, (_a, f) => [f.paved, f.left], 0.006);
  return { white: mergeArrays(white), concrete: mergeArrays([concrete]) };
}
