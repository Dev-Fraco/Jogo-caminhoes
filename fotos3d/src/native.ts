import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isApp = Capacitor.isNativePlatform();
const Recorte = registerPlugin<{ warm(): Promise<void>; cut(o: { image: string }): Promise<{ alpha: string }> }>('Recorte');
if (isApp) void Recorte.warm().catch(() => {});
/** Recorte nativo: foto quadrada em, quanto cada ponto é objeto para fora. */
export async function nativeCut(c: HTMLCanvasElement): Promise<Uint8Array> {
  const { alpha } = await Recorte.cut({ image: c.toDataURL('image/jpeg', 0.95).split(',')[1] }), raw = atob(alpha), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok((r.result as string).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(b); });

/** Guarda em Documentos; onde o Android não deixa, abre o Compartilhar para a pessoa escolher o lugar. */
export async function saveFile(filename: string, blob: Blob): Promise<string> {
  const data = await base64(blob);
  try { await Filesystem.writeFile({ path: `Fotos para 3D/${filename}`, data, directory: Directory.Documents, recursive: true }); return `Salvo em Documentos, pasta Fotos para 3D: ${filename}`; }
  catch { await shareData(filename, data); return ''; }
}
export const shareFile = async (filename: string, blob: Blob) => shareData(filename, await base64(blob));
async function shareData(filename: string, data: string) {
  const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
  try { await Share.share({ title: filename, files: [uri] }); } catch (e) { if (!/cancel/i.test((e as Error).message)) throw e; }
}
/** Botão voltar do Android. `f` devolve false na tela inicial, e aí o app fecha. */
export function onBack(f: () => boolean) {
  if (!isApp) return () => {};
  const h = App.addListener('backButton', () => { if (!f()) void App.minimizeApp(); });
  return () => { void h.then((x) => x.remove()); };
}
