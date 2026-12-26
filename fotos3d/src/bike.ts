import { canvas, fullPhoto, toJPEG } from '../../motor/src/scan/capture';
import { buildBike, imageOf, openGlb, saveGlb, skinIndex, type BikeView, type Mold, type Rgba } from '../../motor/src/scan/moto-cor';
import { findWheels } from '../../motor/src/scan/moto';
import type { Photo } from '../../motor/src/scan/mask';

/** O modelador de motos do app: escolhe as fotos, abre a moto-base que vem junto e devolve o .glb pronto para jogo. */
export type Cut = Photo & { mask: Uint8Array; box: [number, number, number, number] | null };
export interface Ride { side: number; other: number; front: number; score: number }
/** Acima disso o app trata como moto sem perguntar. Medido em 13 motos: 11 passam de 0,95 e as 2 em foto torta ficam em 0,5; em 9 fotos de caminhão, lata e brinquedos, o máximo foi 0,07. */
export const SURE = 0.75;

/** Qual foto mostra a moto de lado, qual mostra o outro lado e qual serve para a largura. */
export function findRide(shots: Cut[]): Ride | null {
  const s = shots.map((x) => (x.box && x.box[2] > x.box[3] * 1.2 ? findWheels(x)?.score ?? -1 : -1)), side = s.indexOf(Math.max(...s)); if (side < 0 || s[side] <= 0.2) return null;
  const rest = s.map((v, i) => (i === side ? -1 : v)), other = rest.indexOf(Math.max(...rest)), slim = shots.map((x) => (x.box ? x.box[2] / x.box[3] : 9)), front = slim.indexOf(Math.min(...slim));
  return { side, other: rest[other] > 0.75 ? other : -1, front: slim[front] < 0.72 ? front : -1, score: s[side] };
}
async function get(name: string) { const r = await fetch(`moto/${name}`); if (!r.ok) throw new Error('A moto-base não abriu. Feche e abra o app de novo.'); return r; }
async function pixels(data: Blob): Promise<Rgba> { const b = await createImageBitmap(data), [, c] = canvas(b.width, b.height); c.drawImage(b, 0, 0); const i = c.getImageData(0, 0, b.width, b.height); b.close(); return { w: i.width, h: i.height, rgba: i.data }; }

export async function rideOf(shots: Cut[], ride: Ride, fine: boolean, say: (f: number, step: string) => Promise<void>) {
  await say(0.02, 'Abrindo a moto-base');
  const [glb, shade, mold] = await Promise.all([get(fine ? 'moto.glb' : 'moto-leve.glb').then((r) => r.arrayBuffer()), get('som.jpg').then((r) => r.blob()).then(pixels), get('molde.json').then((r) => r.json() as Promise<Mold>)]);
  const g = openGlb(glb), im = imageOf(g, skinIndex(g)), skin = await pixels(new Blob([im.data.slice()], { type: im.mime })), views: BikeView[] = [];
  for (const i of [ride.side, ride.other]) if (i >= 0) { const s = shots[i], wheels = findWheels(s); if (wheels) views.push({ shape: s, photo: await fullPhoto(s), wheels }); }
  const r = await buildBike({ glb, mold, skin, shade, views, front: ride.front >= 0 ? shots[ride.front] : undefined, onProgress: say });
  await say(0.95, 'Gravando o modelo'); r.glb.swap.set(skinIndex(r.glb), { data: await toJPEG(r.skin), mime: 'image/jpeg' });
  return { glb: saveGlb(r.glb), match: r.fit.match, triangles: r.triangles, size: r.size, same: r.same };
}
