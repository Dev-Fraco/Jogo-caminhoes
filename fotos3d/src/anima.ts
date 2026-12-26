import type { MeshData } from '../../motor/src/engine/geometry';

/** Toca as animações de um .glb com esqueleto movendo os pontos das malhas. Usado só para ver o personagem no app; no jogo quem faz isso é o motor. */
interface Bone { node: number; up: number; t: number[]; r: number[]; bind: Float32Array }
interface Skin { mesh: number; joints: Uint8Array; weights: Uint8Array; base: Float32Array }
interface Track { bone: number; path: 'rotation' | 'translation'; times: Float32Array; values: Float32Array }
export class Puppet {
  readonly clips: { name: string; length: number; tracks: Track[] }[] = []; private bones: Bone[] = []; private skins: Skin[] = [];
  /** Nulo quando o arquivo não tem esqueleto e animação. */
  static from(glb: ArrayBuffer, mesh: (i: number) => MeshData | undefined): Puppet | null {
    const d = new DataView(glb), n = d.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, n))); if (!j.skins?.length || !j.animations?.length) return null;
    const bin = 28 + n, raw = (i: number) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], k = ({ SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 } as Record<string, number>)[a.type], o = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), m = a.count * k; return a.componentType === 5126 ? new Float32Array(glb.slice(o, o + m * 4)) : new Uint8Array(glb.slice(o, o + m)); };
    const p = new Puppet(), s = j.skins[0], up = new Map<number, number>(), at = new Map<number, number>(s.joints.map((x: number, i: number) => [x, i])); j.nodes.forEach((x: any, i: number) => x.children?.forEach((c: number) => up.set(c, i)));
    const bind = raw(s.inverseBindMatrices) as Float32Array; p.bones = s.joints.map((node: number, i: number) => ({ node, up: at.get(up.get(node) ?? -1) ?? -1, t: j.nodes[node].translation ?? [0, 0, 0], r: j.nodes[node].rotation ?? [0, 0, 0, 1], bind: bind.slice(i * 16, i * 16 + 16) }));
    for (const x of j.nodes) if (x.skin !== undefined) { const a = j.meshes[x.mesh].primitives[0].attributes, m = mesh(x.mesh); if (m && j.accessors[a.JOINTS_0]?.componentType === 5121) p.skins.push({ mesh: x.mesh, joints: raw(a.JOINTS_0) as Uint8Array, weights: raw(a.WEIGHTS_0) as Uint8Array, base: m.vertices.slice() }); }
    for (const a of j.animations) { const tracks = a.channels.map((c: any) => ({ bone: at.get(c.target.node) ?? -1, path: c.target.path, times: raw(a.samplers[c.sampler].input), values: raw(a.samplers[c.sampler].output) })).filter((t: Track) => t.bone >= 0); p.clips.push({ name: a.name, length: Math.max(...tracks.map((t: Track) => t.times[t.times.length - 1])), tracks }); }
    return p.skins.length ? p : null;
  }
  /** `clip` -1 volta ao repouso, de braços abertos. */
  pose(clip: number, time: number, mesh: (i: number) => MeshData | undefined) {
    const c = this.clips[clip], n = this.bones.length, R = new Float32Array(n * 9), T = new Float32Array(n * 3), t0 = c ? time % c.length : 0, turn = this.bones.map((b) => b.r), move = this.bones.map((b) => b.t);
    if (c) for (const k of c.tracks) { let i = 0; while (i < k.times.length - 2 && k.times[i + 1] < t0) i++; const e = Math.min(i + 1, k.times.length - 1), span = k.times[e] - k.times[i], f = span > 0 ? Math.min(1, (t0 - k.times[i]) / span) : 0, m = k.path === 'rotation' ? 4 : 3, v = Array.from({ length: m }, (_, q) => k.values[i * m + q] * (1 - f) + k.values[e * m + q] * f); if (m === 4) { const l = Math.hypot(...v); turn[k.bone] = v.map((x) => x / l); } else move[k.bone] = v; }
    for (let i = 0; i < n; i++) {
      const [x, y, z, w] = turn[i], L = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], u = this.bones[i].up, m = move[i];
      if (u < 0) { R.set(L, i * 9); T.set(m, i * 3); continue; }
      for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) R[i * 9 + a * 3 + b] = R[u * 9 + a * 3] * L[b] + R[u * 9 + a * 3 + 1] * L[3 + b] + R[u * 9 + a * 3 + 2] * L[6 + b]; T[i * 3 + a] = T[u * 3 + a] + R[u * 9 + a * 3] * m[0] + R[u * 9 + a * 3 + 1] * m[1] + R[u * 9 + a * 3 + 2] * m[2]; }
    }
    for (let i = 0; i < n; i++) { const b = this.bones[i].bind; for (let a = 0; a < 3; a++) T[i * 3 + a] += R[i * 9 + a * 3] * b[12] + R[i * 9 + a * 3 + 1] * b[13] + R[i * 9 + a * 3 + 2] * b[14]; }
    for (const s of this.skins) {
      const m = mesh(s.mesh); if (!m) continue; const o = m.vertices, B = s.base;
      for (let v = 0, k = 0; v < o.length; v += 8, k += 4) { let x = 0, y = 0, z = 0, a = 0, b = 0, c1 = 0; const px = B[v], py = B[v + 1], pz = B[v + 2], nx = B[v + 3], ny = B[v + 4], nz = B[v + 5]; for (let q = 0; q < 4; q++) { const w = s.weights[k + q] / 255; if (!w) continue; const i = s.joints[k + q], r = i * 9, t = i * 3; x += w * (R[r] * px + R[r + 1] * py + R[r + 2] * pz + T[t]); y += w * (R[r + 3] * px + R[r + 4] * py + R[r + 5] * pz + T[t + 1]); z += w * (R[r + 6] * px + R[r + 7] * py + R[r + 8] * pz + T[t + 2]); a += w * (R[r] * nx + R[r + 1] * ny + R[r + 2] * nz); b += w * (R[r + 3] * nx + R[r + 4] * ny + R[r + 5] * nz); c1 += w * (R[r + 6] * nx + R[r + 7] * ny + R[r + 8] * nz); } o[v] = x; o[v + 1] = y; o[v + 2] = z; o[v + 3] = a; o[v + 4] = b; o[v + 5] = c1; }
      m.rev = (m.rev ?? 0) + 1;
    }
  }
}
