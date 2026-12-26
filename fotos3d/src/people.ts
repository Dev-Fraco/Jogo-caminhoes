import type { Photo } from '../../motor/src/scan/mask';

/** O modelador de pessoas, visto de fora: um trabalhador à parte olha as fotos e devolve o personagem. Nada sai do aparelho. */
export interface Person { glb: ArrayBuffer; triangles: number; height: number; match: number; used: number; wears: string[]; clips: string[] }
export class People {
  private w = new Worker('gente/gente.js', { type: 'module' }); private n = 0;
  private wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void; say?: (f: number, s: string) => void }>();
  constructor() {
    this.w.onmessage = ({ data: d }) => { const j = this.wait.get(d.id); if (!j) return; if (d.step) { j.say?.(d.f, d.step); return; } this.wait.delete(d.id); if (d.error) j.no(new Error(d.error)); else j.ok(d); };
    this.w.onerror = (e) => { for (const j of this.wait.values()) j.no(new Error(e.message || 'O modelador de pessoas parou.')); this.wait.clear(); };
  }
  private ask(msg: object, say?: (f: number, s: string) => void) { return new Promise<any>((ok, no) => { const id = ++this.n; this.wait.set(id, { ok, no, say }); this.w.postMessage({ id, ...msg }); }); }
  /** Olha uma foto. Devolve de 0 a 1 o quanto parece uma pessoa em pé, de corpo inteiro. */
  async see(p: Photo, alpha: Uint8Array): Promise<number> { return (await this.ask({ kind: 'olhar', file: await fileOf(p), w: p.w, h: p.h, alpha })).person; }
  async model(photos: Photo[], alphas: Uint8Array[], heightCm: number, say: (f: number, s: string) => void): Promise<Person> {
    return this.ask({ kind: 'modelar', heightCm, photos: await Promise.all(photos.map(async (p, i) => ({ file: await fileOf(p), w: p.w, h: p.h, alpha: alphas[i] }))) }, say);
  }
  /** Cancela na hora: o trabalhador some com tudo o que tinha na memória. */
  close() { this.w.terminate(); for (const j of this.wait.values()) j.no(new Error('cancelado')); this.wait.clear(); }
}
async function fileOf(p: Photo): Promise<Blob> {
  if (p.file) return p.file;
  const c = document.createElement('canvas'); c.width = p.w; c.height = p.h; c.getContext('2d')!.putImageData(new ImageData(p.rgba as any, p.w, p.h), 0, 0);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Faltou memória para abrir a foto.'))), 'image/png'));
}
