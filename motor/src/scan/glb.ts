/** Lê um .glb, deixa mexer nos números e nas imagens no lugar, e grava de novo. */
export interface Glb { json: any; bin: Uint8Array; /** imagem nova no lugar da antiga, pelo número */ swap: Map<number, { data: Uint8Array; mime: string }> }
export function openGlb(buf: ArrayBuffer): Glb {
  const d = new DataView(buf); if (buf.byteLength < 20 || d.getUint32(0, true) !== 0x46546c67) throw new Error('O arquivo da moto-base está incompleto.');
  const n = d.getUint32(12, true); return { json: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))), bin: new Uint8Array(buf.slice(28 + n, 28 + n + d.getUint32(20 + n, true))), swap: new Map() };
}
/** Os números de um accessor, ligados ao arquivo quando são float: mudar aqui muda o modelo. */
export function numbers(g: Glb, i: number): Float32Array | Uint32Array {
  const a = g.json.accessors[i], v = g.json.bufferViews[a.bufferView], n = a.count * ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as any)[a.type], at = g.bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (a.componentType === 5126) return new Float32Array(g.bin.buffer, at, n);
  return Uint32Array.from(a.componentType === 5125 ? new Uint32Array(g.bin.buffer, at, n) : a.componentType === 5123 ? new Uint16Array(g.bin.buffer, at, n) : new Uint8Array(g.bin.buffer, at, n));
}
export function imageOf(g: Glb, i: number): { data: Uint8Array; mime: string } { const m = g.json.images[i], v = g.json.bufferViews[m.bufferView]; return { data: g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), mime: m.mimeType }; }

/** Grava só o que está em uso, com as imagens trocadas. */
export function saveGlb(g: Glb): ArrayBuffer {
  const json = structuredClone(g.json), used = new Map<number, number>(), chunks: Uint8Array[] = [], views: any[] = []; let off = 0;
  const put = (data: Uint8Array, rest: object = {}) => { views.push({ ...rest, buffer: 0, byteOffset: off, byteLength: data.length }); chunks.push(data); off += Math.ceil(data.length / 4) * 4; return views.length - 1; };
  const keep = new Set<number>(); for (const m of json.meshes) for (const p of m.primitives) { for (const a of Object.values(p.attributes) as number[]) keep.add(a); keep.add(p.indices); }
  const order = [...keep].sort((a, b) => a - b), at = new Map(order.map((a, i) => [a, i]));
  json.accessors = order.map((i) => { const a = json.accessors[i], v = g.json.bufferViews[a.bufferView]; if (!used.has(a.bufferView)) { const { buffer, byteOffset, byteLength, ...rest } = v; used.set(a.bufferView, put(g.bin.subarray(byteOffset ?? 0, (byteOffset ?? 0) + byteLength), rest)); } return { ...a, bufferView: used.get(a.bufferView) }; });
  for (const m of json.meshes) for (const p of m.primitives) { for (const k of Object.keys(p.attributes)) p.attributes[k] = at.get(p.attributes[k]); p.indices = at.get(p.indices); }
  (json.images ?? []).forEach((im: any, i: number) => { const s = g.swap.get(i) ?? imageOf(g, i); im.mimeType = s.mime; im.bufferView = put(s.data); });
  json.bufferViews = views; json.buffers = [{ byteLength: off }];
  let text = JSON.stringify(json); while (new TextEncoder().encode(text).length % 4) text += ' ';
  const j = new TextEncoder().encode(text), out = new Uint8Array(28 + j.length + off), dv = new DataView(out.buffer);
  [0x46546c67, 2, out.length, j.length, 0x4e4f534a].forEach((v, i) => dv.setUint32(i * 4, v, true)); out.set(j, 20); dv.setUint32(20 + j.length, off, true); dv.setUint32(24 + j.length, 0x004e4942, true);
  let p = 28 + j.length; for (const c of chunks) { out.set(c, p); p += Math.ceil(c.length / 4) * 4; }
  return out.buffer;
}
