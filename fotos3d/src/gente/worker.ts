import { createDetectors, requireWebgl2, type Detectors } from './aberto/scan/detect.ts';
import { closeUp, headOf, headShot, type HeadShot } from './rosto.ts';
import { look, personOf } from './olhar.ts';

import anny from './aberto/assets/anny/anny.json' with { type: 'json' };
import { decodeImage, encodeImage } from './aberto/likeness/codec.ts';
import { parseAnny, type AnnyManifest } from './aberto/model/anny.ts';
import { loadHairAsset } from './aberto/scan/hair-asset.ts';
import { modelPerson } from './modelar.ts';
import type { Photo } from './pintura.ts';
import type { Face } from './rosto.ts';
import { parseAtlas } from './roupa.ts';

/** Trabalhador do modelador de pessoas: tudo acontece aqui dentro do aparelho, nenhuma foto sai. */
let ai: Promise<Detectors> | null = null;
const base = self.location.href;
const file = async (name: string) => { const r = await fetch(new URL(name, base)); if (!r.ok) throw new Error(`Faltou o arquivo ${name} do app.`); return r.arrayBuffer(); };
/** Abre uma imagem com o lado maior em no máximo `max` pontos. */
const open = async (f: Blob, max: number): Promise<Photo> => { const b = await createImageBitmap(f), k = Math.min(1, max / Math.max(b.width, b.height)), c = new OffscreenCanvas(Math.round(b.width * k), Math.round(b.height * k)), x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); b.close(); return x.getImageData(0, 0, c.width, c.height); };
self.onmessage = async (e: MessageEvent) => {
  const { id, kind } = e.data, send = (m: object, move: Transferable[] = []) => (self as unknown as Worker).postMessage({ id, ...m }, move);
  try {
    requireWebgl2();
    const eyes = await (ai ??= createDetectors({ base, delegate: 'auto' }));
    if (kind === 'olhar') { const image = await createImageBitmap(e.data.file as Blob, { resizeWidth: e.data.w, resizeHeight: e.data.h, resizeQuality: 'high' }); const seen = look(eyes, image, e.data.alpha); image.close(); send({ seen, person: seen ? personOf(seen) : 0 }); }
    if (kind === 'modelar') {
      const photos = e.data.photos as { file: Blob; w: number; h: number; alpha: Uint8Array }[], looks: ReturnType<typeof look>[] = [], faces: Face[] = [], heads: HeadShot[] = [], say = (f: number, step: string) => send({ step, f });
      for (const [i, p] of photos.entries()) { say(0.12 * i / photos.length, `Procurando o corpo, foto ${i + 1} de ${photos.length}`); const image = await createImageBitmap(p.file, { resizeWidth: p.w, resizeHeight: p.h, resizeQuality: 'high' }); looks.push(look(eyes, image, p.alpha)); image.close(); }
      say(0.13, 'Procurando o rosto'); for (const [i, p] of photos.entries()) { const s = looks[i]; if (!s) continue; const head = headOf(s.body.landmarks, p.w, p.h); if (head.front) { const c = await closeUp(eyes, p.file, head, p); if (c) faces.push(c); } heads.push(await headShot(eyes, p.file, i, head, p)); } faces.sort((a, b) => b.score - a.score);
      // as IAs já viram tudo: solta a memória delas antes da conta pesada
      eyes.close(); ai = null;
      const [body, atlas, skin, hair] = await Promise.all([file('anny.bin'), file('corpo.bin'), file('pele.jpg'), loadHairAsset(base)]);
      const { debug, ...made } = await modelPerson({ model: parseAnny(body, anny as unknown as AnnyManifest), atlas: parseAtlas(atlas), skin: await open(new Blob([skin]), 2048), hair, codec: { encode: encodeImage, decode: decodeImage } }, { shots: photos, looks, faces, heads, heightCm: e.data.heightCm, photo: (i) => open(photos[i].file, 1600) }, (f, s) => say(0.16 + 0.84 * f, s));
      const glb = made.glb.buffer.slice(made.glb.byteOffset, made.glb.byteOffset + made.glb.byteLength) as ArrayBuffer; send({ ...made, glb }, [glb]);
    }
  } catch (x) { send({ error: (x as Error).message }); }
};
