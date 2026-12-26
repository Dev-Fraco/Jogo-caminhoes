import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isApp = Capacitor.isNativePlatform();
const Recorte = registerPlugin<{ warm(): Promise<void>; cut(o: { image: string; raw?: boolean }): Promise<{ alpha: string }> }>('Recorte');
if (isApp) void Recorte.warm().catch(() => {});
/** Recorte nativo: foto quadrada em, quanto cada ponto é objeto para fora. `raw`: a nota da IA como veio. */
export async function nativeCut(c: HTMLCanvasElement, raw = false): Promise<Uint8Array> {
  const { alpha } = await Recorte.cut({ image: c.toDataURL('image/jpeg', 0.95).split(',')[1], raw }), text = atob(alpha), out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}
const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok((r.result as string).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(b); });

export interface Item { filename: string; data: Blob }
type Items = Iterable<Item> | AsyncIterable<Item>;
/** Nome livre na pasta: outro objeto já salvo com o mesmo nome não se perde. */
async function free(filename: string) {
  const dot = filename.lastIndexOf('.');
  for (let n = 1; ; n++) {
    const name = n > 1 ? `${filename.slice(0, dot)} (${n})${filename.slice(dot)}` : filename;
    try { await Filesystem.stat({ path: `Fotos para 3D/${name}`, directory: Directory.Documents }); } catch { return name; }
  }
}
/** Guarda em Documentos, um arquivo por vez. Onde o Android não deixa, abre uma vez o Compartilhar com os que faltaram. Devolve os nomes que ficaram em Documentos. */
export async function saveFiles(items: Items): Promise<string[]> {
  const saved: string[] = [], left: string[] = [];
  for await (const { filename, data: blob } of items) {
    const data = await base64(blob);
    if (!left.length) try {
      const name = await free(filename);
      await Filesystem.writeFile({ path: `Fotos para 3D/${name}`, data, directory: Directory.Documents, recursive: true }); saved.push(name); continue;
    } catch (e) { console.warn(e); }
    left.push(await cache(filename, data));
  }
  if (left.length) await openShare(left);
  return saved;
}
export const shareFile = async (filename: string, blob: Blob) => openShare([await cache(filename, await base64(blob))]);
const cache = async (path: string, data: string) => (await Filesystem.writeFile({ path, data, directory: Directory.Cache })).uri;
async function openShare(files: string[]) {
  try { await Share.share({ title: 'Fotos para 3D', files }); } catch (e) { if (!/cancel/i.test((e as Error).message)) throw e; }
}
/** Botão voltar do Android. `f` devolve false na tela inicial, e aí o app fecha. */
export function onBack(f: () => boolean) {
  if (!isApp) return () => {};
  const h = App.addListener('backButton', () => { if (!f()) void App.minimizeApp(); });
  return () => { void h.then((x) => x.remove()); };
}
