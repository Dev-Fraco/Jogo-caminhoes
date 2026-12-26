import type { Project } from '../engine/engine';

/** O projeto aberto fica no IndexedDB deste navegador (cabe modelo e textura, ao contrário do localStorage). */
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('boleia', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('projetos');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
export async function loadLocal(): Promise<Project | null> {
  const db = await open();
  return new Promise((ok, no) => { const r = db.transaction('projetos').objectStore('projetos').get('atual'); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => no(r.error); });
}
export async function saveLocal(p: Project) {
  const db = await open();
  return new Promise<void>((ok, no) => { const t = db.transaction('projetos', 'readwrite'); t.objectStore('projetos').put(p, 'atual'); t.oncomplete = () => ok(); t.onerror = () => no(t.error); });
}

/** Salva um arquivo no aparelho. Dentro do claude.ai o download passa pela permissão da página. */
export async function exportFile(filename: string, data: string | Blob): Promise<boolean> {
  const claude = (window as any).claude;
  if (claude?.use) {
    const d = await claude.use('downloads');
    if (!d) return false;
    await d.save({ filename, data });
    return true;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'application/json' })); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}
