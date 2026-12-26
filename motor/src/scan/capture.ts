import { Assets } from '../engine/assets';
import { Quat, Vec3 } from '../engine/math';
import { Renderer } from '../engine/renderer';
import { Scene } from '../engine/scene';
import { truckProject } from '../samples';
import { bleed, type ScanView, type Tile } from './reconstruct';
import type { Photo } from './mask';

export const MAX_PHOTOS = 36;
const SIDE = 800;
const pause = () => new Promise<void>((r) => setTimeout(r));
export function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!] as const; }

export function shrink(src: CanvasImageSource, w: number, h: number, side = SIDE): Photo {
  const k = Math.min(1, side / Math.max(w, h)), W = Math.max(16, Math.round(w * k)), H = Math.max(16, Math.round(h * k)), [, ctx] = canvas(W, H);
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, W, H);
  return { w: W, h: H, rgba: ctx.getImageData(0, 0, W, H).data };
}

/** Fotos na ordem do nome do arquivo, que é a ordem em que a câmera tirou. */
export async function readPhotos(files: File[], tick: (t: string) => void): Promise<Photo[]> {
  const out: Photo[] = [], all = files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), n = Math.min(all.length, MAX_PHOTOS);
  const list = Array.from({ length: n }, (_, i) => all[Math.floor((i * all.length) / n)]); // passou do limite: pula fotos por igual, sem cortar o fim da volta
  for (const [i, f] of list.entries()) {
    tick(`Abrindo foto ${i + 1} de ${list.length}`); await pause();
    let b: ImageBitmap;
    try { b = await createImageBitmap(f); } catch { throw new Error(`Não consegui abrir ${f.name}. Use JPG, PNG ou WebP.`); }
    out.push({ ...shrink(b, b.width, b.height), file: f }); b.close();
  }
  return out;
}

/** A mesma foto em tamanho maior, para a textura. Abre uma de cada vez para caber na memória do celular. */
export async function fullPhoto(p: Photo): Promise<Photo> {
  if (!p.file) return p;
  const b = await createImageBitmap(p.file); try { return shrink(b, b.width, b.height, 1800); } finally { b.close(); }
}
export async function toJPEG(i: { w: number; h: number; rgba: Uint8ClampedArray }): Promise<Uint8Array> {
  const [cv, ctx] = canvas(i.w, i.h); ctx.putImageData(new ImageData(i.rgba as any, i.w, i.h), 0, 0);
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', 0.92)); if (!blob) throw new Error('Faltou memória para montar a textura.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Uma volta filmada vira fotos em intervalos iguais. */
export async function readVideo(file: File, count: number, tick: (t: string) => void): Promise<Photo[]> {
  const v = document.createElement('video'), url = URL.createObjectURL(file), out: Photo[] = [];
  const wait = (ev: string) => new Promise<void>((ok, no) => {
    const t = setTimeout(() => no(new Error('O vídeo demorou demais para responder.')), 15000);
    v.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true });
    v.addEventListener('error', () => { clearTimeout(t); no(new Error('Este navegador não abre esse vídeo. Tente MP4 ou envie fotos.')); }, { once: true });
  });
  try {
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    const ready = wait('loadeddata'); v.src = url; await ready;
    if (!Number.isFinite(v.duration)) throw new Error('Não consegui ler a duração do vídeo.');
    for (let i = 0; i < count; i++) {
      tick(`Tirando foto ${i + 1} de ${count} do vídeo`);
      const at = (i / count) * v.duration + 0.02, done = wait('seeked'); v.currentTime = at; await done;
      out.push(shrink(v, v.videoWidth, v.videoHeight));
    }
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  return out;
}

/** Exemplo: o próprio motor fotografa o caminhão dando a volta. */
export async function samplePhotos(tick: (t: string) => void, count = 24): Promise<Photo[]> {
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;left:-9999px;width:640px;height:480px'; document.body.append(cv);
  const out: Photo[] = [];
  try {
    const p = truckProject(), s = Scene.from({ ...p.scene, objects: p.scene.objects.filter((o) => o.name === 'Caminhão' || o.name === 'Sol') }), r = new Renderer(cv, new Assets());
    Object.assign(s.env, { clouds: 0, fogDensity: 0, bloom: 0, zenith: '#2fae4e', horizon: '#37bd58', ground: '#37bd58', ambient: 0.1 });
    const t = s.find('Caminhão')!; t.position = new Vec3(0, 0, 0); t.walk((g) => { const l = g.getComponent('Light'); if (l) l.enabled = false; const m = g.getComponent('MeshRenderer'); if (m) { m.props.metallic = 0; m.props.roughness = 0.8; } }); // fosco: cromado espelha o fundo e some no recorte
    s.find('Sol')!.getComponent('Light')!.props.intensity = 1;
    // Estúdio: luzes brancas em volta, para o verde do fundo não tingir o objeto
    for (const [x, z] of [[9, 9], [-9, 9], [9, -9], [-9, -9]]) { const l = s.create('Luz'); l.position = new Vec3(x, 5, z); l.add('Light', { kind: 'Ponto', intensity: 130, range: 60, color: '#ffffff' }); }
    s.updateWorld();
    for (let i = 0; i < count; i++) {
      tick(`Fotografando o exemplo, ${i + 1} de ${count}`); await pause();
      const q = Quat.euler(-8, (i / count) * 360, 0), at = new Vec3(0, 0.9, 0).sub(q.rotate(new Vec3(0, 0, -1)).scale(14));
      r.render(s, { position: at, rotation: q, fov: 34, near: 0.5, far: 200 }, [], { time: 0, pixelRatio: 1 });
      out.push(shrink(cv, cv.width, cv.height));
    }
    r.gl.getExtension('WEBGL_lose_context')?.loseContext();
  } finally { cv.remove(); }
  return out;
}

/** Junta as fotos na imagem única de textura e devolve o JPEG. */
export async function drawAtlas(views: ScanView[], nearest: Int32Array[], tiles: Tile[], size: number): Promise<Uint8Array> {
  const [cv, ctx] = canvas(size, size);
  ctx.imageSmoothingQuality = 'high';
  for (const t of tiles) {
    const v = views[t.view], [c, x] = canvas(v.w, v.h);
    x.putImageData(new ImageData(bleed(v, nearest[t.view]) as any, v.w, v.h), 0, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(t.x, t.y, t.size, t.size); ctx.clip();
    ctx.drawImage(c, t.x - t.sx * t.scale, t.y - t.sy * t.scale, v.w * t.scale, v.h * t.scale); ctx.restore();
  }
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', 0.9));
  if (!blob) throw new Error('Faltou memória para montar a textura. Tente com menos fotos.');
  return new Uint8Array(await blob.arrayBuffer());
}
