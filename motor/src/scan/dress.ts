import { parseGLB } from '../engine/assets';
import { M4, Quat, Vec3 } from '../engine/math';
import type { GameObjectData } from '../engine/scene';
import { fillCore, onlyObject } from './core';
import { fitMesh } from './fit';
import type { Photo } from './mask';
import { paint, type PaintResult } from './paint';
import { cameraMatrix, type Cam, type ScanMesh } from './reconstruct';

export interface DressOptions { height: number; size?: number; photo?: (k: number) => Photo | Promise<Photo>; onProgress?: (fraction: number, step: string) => void | Promise<void> }

/** Só a forma de um .glb, numa malha única. Pontos no mesmo lugar viram um: a IA repete pontos nas emendas da textura, e ali a pintura abriria riscos. */
export async function shapeOf(glb: ArrayBuffer): Promise<{ positions: Float32Array; indices: Uint32Array }> {
  const g = await parseGLB(glb, 'forma'), P: number[] = [], I: number[] = [], seen = new Map<string, number>(); for (const t of g.textures.values()) t.close();
  const walk = (o: GameObjectData, up: (p: Vec3) => Vec3) => {
    const m = M4.compose(Vec3.from(o.pos), new Quat(o.rot[0], o.rot[1], o.rot[2], o.rot[3]), Vec3.from(o.scl)), at = (p: Vec3) => up(new Vec3(m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14]));
    const flip = det(at) < 0;
    for (const c of o.components) {
      const mesh = c.type === 'MeshRenderer' && g.meshes.get(c.props.mesh as string); if (!mesh) continue;
      const v = mesh.vertices, map = new Uint32Array(v.length / 8);
      for (let i = 0; i < map.length; i++) { const q = at(new Vec3(v[i * 8], v[i * 8 + 1], v[i * 8 + 2])), key = `${Math.fround(q.x)} ${Math.fround(q.y)} ${Math.fround(q.z)}`; let n = seen.get(key); if (n === undefined) { n = P.length / 3; seen.set(key, n); P.push(q.x, q.y, q.z); } map[i] = n; }
      for (let t = 0; t < mesh.indices.length; t += 3) { const a = map[mesh.indices[t]], b = map[mesh.indices[t + 1]], d = map[mesh.indices[t + 2]]; if (a === b || b === d || a === d) continue; if (flip) I.push(a, d, b); else I.push(a, b, d); }
    }
    for (const c of o.children) walk(c, at);
  };
  walk(g.root, (p) => p); if (!I.length) throw new Error('O modelo da IA veio vazio.');
  return { positions: Float32Array.from(P), indices: Uint32Array.from(I) };
}
/** Sinal do volume de uma transformação: negativo quando ela espelha. */
function det(f: (p: Vec3) => Vec3) { const o = f(new Vec3(0, 0, 0)), [x, y, z] = [new Vec3(1, 0, 0), new Vec3(0, 1, 0), new Vec3(0, 0, 1)].map((p) => f(p).sub(o)), c = y.cross(z); return x.x * c.x + x.y * c.y + x.z * c.z; }

/**
 * Junta o melhor dos dois: a forma que a IA criou, encaixada nos contornos das fotos, com as cores das próprias fotos.
 * Devolve null se a forma não combina com as fotos.
 */
export async function dress(positions: Float32Array, indices: Uint32Array, views: (Photo & { mask: Uint8Array })[], cams: Cam[], opt: DressOptions): Promise<{ mesh: ScanMesh; image: PaintResult['image']; stats: PaintResult['stats']; cameras: { matrix: number[] }[] } | null> {
  const f = await fitMesh(positions, indices, cams, { onProgress: (x, s) => opt.onProgress?.(x * 0.5, s) }); if (!f) return null;
  const full = fillCore(f.positions, indices, cams), photo = opt.photo;
  const o = await paint({ positions: full.positions, indices: full.indices, views: views.map((v) => ({ ...v, rgba: onlyObject(v, v).rgba })), cameras: cams.map((c) => cameraMatrix(c)) }, { size: opt.size, photo: photo && (async (k) => onlyObject(await photo(k), views[k])), onProgress: (x, s) => opt.onProgress?.(0.5 + x * 0.5, s) });
  // Só agora vai para o tamanho real, com a base no chão: a pintura precisa do espaço das câmeras
  const p = o.positions, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const a = i % 3; if (p[i] < lo[a]) lo[a] = p[i]; if (p[i] > hi[a]) hi[a] = p[i]; }
  const k = opt.height / (hi[1] - lo[1]), off = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; for (let i = 0; i < p.length; i++) p[i] = (p[i] - off[i % 3]) * k;
  return { mesh: { positions: p, normals: o.normals, uvs: o.uvs, indices: o.indices, size: [0, 1, 2].map((a) => (hi[a] - lo[a]) * k) as [number, number, number], agreement: f.agreement }, image: o.image, stats: o.stats, cameras: cams.map((c) => cameraMatrix(c, k, off)) };
}
