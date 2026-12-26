import { isApp, saveFile, shareFile } from './native';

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

const fileName = (name: string) => `${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'modelo'}.glb`, blobOf = (glb: ArrayBuffer) => new Blob([glb], { type: 'model/gltf-binary' });
export const share = (name: string, glb: ArrayBuffer) => shareFile(fileName(name), blobOf(glb));
/** Salva o arquivo no aparelho e diz onde ficou. Dentro do claude.ai o download passa pela permissão da página. */
export async function download(name: string, glb: ArrayBuffer): Promise<string> {
  const filename = fileName(name), data = blobOf(glb), claude = (window as any).claude;
  if (isApp) return saveFile(filename, data);
  if (claude?.use) {
    const d = await claude.use('downloads');
    if (!d) throw new Error('Este visualizador não permite baixar arquivos. Abra o app no navegador.');
    await d.save({ filename, data });
    return '';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return '';
}
