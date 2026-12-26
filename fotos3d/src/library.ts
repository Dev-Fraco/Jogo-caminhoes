import { isApp, saveFiles, shareFile, type Item } from './native';

/** Modelos prontos ficam no IndexedDB deste navegador. */
export interface Model { id: string; name: string; glb: ArrayBuffer; thumb: string; info: string; at: number }

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('fotos3d', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('modelos', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((ok, no) => { const t = db.transaction('modelos', mode), r = f(t.objectStore('modelos')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
  } finally { db.close(); }
}
export const listModels = async () => ((await run('readonly', (s) => s.getAll())) as Model[]).sort((a, b) => b.at - a.at);
export const saveModel = (m: Model) => run('readwrite', (s) => s.put(m));
export const deleteModel = (id: string) => run('readwrite', (s) => s.delete(id));

export const fileName = (name: string, ext = 'glb') => `${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'modelo'}.${ext}`;
const blobOf = (glb: ArrayBuffer) => new Blob([glb], { type: 'model/gltf-binary' });
export const share = (name: string, glb: ArrayBuffer) => shareFile(fileName(name), blobOf(glb));
/** Salva o arquivo no aparelho e diz onde ficou. */
export async function download(name: string, glb: ArrayBuffer): Promise<string> {
  const filename = fileName(name), data = blobOf(glb);
  if (isApp) { const [f] = await saveFiles([{ filename, data }]); return f ? `Salvo em Documentos, pasta Fotos para 3D: ${f}` : ''; }
  if ((window as any).claude?.use) { // o claude.ai não aceita .glb: vai dentro de um .zip
    const zipName = fileName(name, 'zip'); return (await downloadBlob(zipName, await zip((async function* () { yield { filename, data }; })()))) ? `Baixado em ${zipName}. Abra o .zip para pegar o .glb.` : '';
  }
  await downloadBlob(filename, data); return '';
}
/** Download do navegador. Dentro do claude.ai ele passa pela permissão da página. Devolve false se a pessoa recusou. */
export async function downloadBlob(filename: string, data: Blob): Promise<boolean> {
  const claude = (window as any).claude;
  if (claude?.use) {
    const d = await claude.use('downloads');
    if (!d) throw new Error('Este visualizador não permite baixar arquivos. Abra o app no navegador.');
    try { await d.save({ filename, data }); return true; } catch (e) { if ((e as any)?.code === 'declined') return false; throw new Error('Este visualizador não deixou baixar o arquivo. Abra o app no navegador.'); }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}
/** Salva os recortes. No navegador, vários vão num .zip só: downloads em seguida seriam bloqueados ou pediriam permissão um a um. */
export async function saveImages(images: AsyncIterable<Item>, count: number, zipName: string): Promise<string> {
  const some = (n: number) => (n === 1 ? 'PNG salvo' : `${n} PNGs salvos`);
  if (isApp) { const n = (await saveFiles(images)).length; return n ? `${some(n)} em Documentos, pasta Fotos para 3D.` : ''; }
  if (count > 1) return (await downloadBlob(zipName, await zip(images))) ? `${count} PNGs baixados no arquivo ${zipName}.` : '';
  for await (const i of images) if (await downloadBlob(i.filename, i.data)) return `PNG baixado: ${i.filename}`;
  return '';
}

const TABLE = Uint32Array.from({ length: 256 }, (_, c) => { for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
/** .zip sem compressão: PNG já vem comprimido. */
export async function zip(items: AsyncIterable<Item>): Promise<Blob> {
  const parts: BlobPart[] = [], index: BlobPart[] = [], d = new Date(); let at = 0, size = 0, n = 0;
  const record = (sign: number, v: [number, 2 | 4][]) => { const b = new DataView(new ArrayBuffer(4 + v.reduce((s, [, w]) => s + w, 0))); b.setUint32(0, sign, true); let o = 4; for (const [x, w] of v) { if (w === 2) b.setUint16(o, x, true); else b.setUint32(o, x, true); o += w; } return b.buffer; };
  for await (const { filename, data } of items) {
    const name = new TextEncoder().encode(filename), bytes = new Uint8Array(await data.arrayBuffer()); let crc = ~0;
    for (const b of bytes) crc = TABLE[(crc ^ b) & 255] ^ (crc >>> 8);
    const both: [number, 2 | 4][] = [[20, 2], [0x800, 2], [0, 2], [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), 2], [((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), 2], [~crc >>> 0, 4], [data.size, 4], [data.size, 4], [name.length, 2], [0, 2]];
    parts.push(record(0x04034b50, both), name, data);
    index.push(record(0x02014b50, [[20, 2], ...both, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), name);
    at += 30 + name.length + data.size; size += 46 + name.length; n++;
  }
  return new Blob([...parts, ...index, record(0x06054b50, [[0, 2], [0, 2], [n, 2], [n, 2], [size, 4], [at, 4], [0, 2]])], { type: 'application/zip' });
}
