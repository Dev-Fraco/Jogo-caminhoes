/** Trabalho do bloco de relevo. Roda no worker; se ele não existir, na própria página. */
import { toFace, facePoint } from '../celestial/terrain/cube.js';
import { INNER, bicubic, buildReliefMap, decodeHeights, tileKey } from '../celestial/terrain/tiles.js';
import { clamp } from '../core/vec3.js';
import { buildCloudNoise } from './cloudNoise.js';
import { readTile } from './tileSource.js';

async function fetchTile(source) {
  const buf = await readTile(source), view = new DataView(buf);
  if (buf.byteLength < 8 || view.getUint32(0) !== 0x55543100) throw new Error('bloco de relevo inválido');
  const q = view.getFloat32(4, true);
  const raw = await new Response(new Blob([new Uint8Array(buf, 8)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  return { q, h: decodeHeights(new Uint8Array(raw)) };
}

export function createReliefBuilder() {
  const cache = new Map();                     // blocos globais já lidos: respondem à sombra que vem do vizinho
  const outside = (body) => (face, u, v) => {
    if (Math.abs(u) > 1 || Math.abs(v) > 1) [face, u, v] = toFace(facePoint(face, u, v));
    for (let l = 3; l >= 0; l--) {
      const n = 2 ** l, x = clamp(Math.floor((u + 1) / 2 * n), 0, n - 1), y = clamp(Math.floor((v + 1) / 2 * n), 0, n - 1);
      const t = cache.get(`${body}/${tileKey(l, face, x, y)}`);
      if (t) return bicubic(t.h, ((u + 1) / 2 * n - x) * INNER + 3.5, ((v + 1) / 2 * n - y) * INNER + 3.5) * t.q;
    }
    return null;
  };
  return async (job) => (job.kind === 'cloud-noise' ? { noise: buildCloudNoise() } : relief(job));

  async function relief({ source, body, face, level, x, y, radius, sun, h, q }) {
    const reshade = !!h;
    if (!reshade) ({ h, q } = await fetchTile(source));
    const tile = { face, level, x, y, h, q };
    if (!reshade && level <= 3) {
      cache.set(`${body}/${tileKey(level, face, x, y)}`, { ...tile, h: h.slice() });
      if (cache.size > 40) for (const [k, t] of cache) if (t.level === 3) { cache.delete(k); break; }
    }
    // O vizinho só existe aqui em baixa resolução, e a altura dele pode diferir dezenas de metros da do bloco fino.
    // Sem acertar a borda, a diferença viraria uma parede e projetaria uma faixa de sombra que não existe.
    const coarse = outside(body), n = 2 ** level, lo = [x, y].map((c) => (c / n) * 2 - 1), hi = lo.map((c) => c + 2 / n);
    const near = level <= 3 ? coarse : (f, u, v) => {
      const o = coarse(f, u, v); if (o === null || f !== face) return o;
      const a = clamp(u, lo[0], hi[0]), b = clamp(v, lo[1], hi[1]), edge = coarse(f, a, b); if (edge === null) return o;
      return o - edge + bicubic(h, ((a + 1) / 2 * n - x) * INNER + 3.5, ((b + 1) / 2 * n - y) * INNER + 3.5) * q;
    };
    const map = buildReliefMap(tile, radius, sun, undefined, near);
    return reshade ? { map } : { map, h, q };
  }
}
