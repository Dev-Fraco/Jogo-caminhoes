import type { Detectors, FaceDetection, PersonMask } from './aberto/scan/detect.ts';
import { cropReach, type FaceParts } from './aberto/likeness/parts.ts';
import { readHairMasks } from './aberto/scan/hair-mask.ts';

/** O rosto visto de perto, tirado da foto em tamanho cheio. Tudo o que a IA precisa dizer está aqui; o resto é conta. */
export interface Face { image: { width: number; height: number; data: Uint8ClampedArray }; face: FaceDetection; hair: PersonMask; beard: PersonMask; parts: FaceParts; turn: number; score: number }

const SIDE = 900;
/** `nose`, `ears` e `shoulders` em pixels da foto reduzida; `scale` leva da reduzida para a cheia. */
export async function closeUp(ai: Detectors, file: Blob, head: { x: number; y: number; size: number }, scale: { w: number; h: number }): Promise<Face | null> {
  const full = await createImageBitmap(file), k = full.width / scale.w, side = head.size * 2.4 * k, x = head.x * k - side / 2, y = head.y * k - side * 0.5;
  const c = new OffscreenCanvas(SIDE, SIDE), g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.fillStyle = '#888'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(full, x, y, side, side, 0, 0, SIDE, SIDE); full.close();
  const image = await createImageBitmap(c), data = g.getImageData(0, 0, SIDE, SIDE); c.width = c.height = 1;
  try {
    const face = ai.detectFace(image); if (!face) return null; const L = face.landmarks, at = (i: number) => [L[i * 3], L[i * 3 + 1]];
    // De frente: o nariz fica no meio dos dois lados do rosto
    const [l] = at(234), [r] = at(454), [n] = at(1), turn = (2 * n - l - r) / Math.max(1e-3, Math.abs(r - l)), wide = Math.abs(r - l) * side;
    const { hair, beard } = readHairMasks(ai.detectHair(image), ai.detectParts(image, L, cropReach.head), L, face);
    return { image: { width: SIDE, height: SIDE, data: data.data }, face, hair, beard, parts: ai.detectParts(image, L, cropReach.face), turn, score: wide * Math.max(0.05, 1 - 1.6 * Math.abs(turn)) };
  } finally { image.close(); }
}
/** Onde está a cabeça: entre as orelhas, com o tamanho tirado do tronco quando ela está de lado. */
export function headOf(L: Float32Array, w: number, h: number): { x: number; y: number; size: number; front: boolean } {
  const p = (i: number) => [L[i * 4] * w, L[i * 4 + 1] * h], [ax, ay] = p(7), [bx, by] = p(8), [nx] = p(0), [lx] = p(11), [rx] = p(12), top = (p(11)[1] + p(12)[1]) / 2, torso = (p(23)[1] + p(24)[1]) / 2 - top;
  return { x: ((ax + bx) / 2 + nx) / 2, y: (ay + by) / 2, size: Math.max(torso * 0.45, Math.hypot(ax - bx, ay - by) * 1.3), front: lx - rx > torso * 0.35 };
}

/** A cabeça de perto em qualquer foto, até de costas: recorte, cabelo, classes e, se der para ver, os pontos do rosto. */
export interface HeadShot { photo: number; x: number; y: number; side: number; fullW: number; fullH: number; image: { width: number; height: number; data: Uint8ClampedArray }; hair: PersonMask; kinds: Uint8Array; size: number; face: FaceDetection | null }
export async function headShot(ai: Detectors, file: Blob, photo: number, head: { x: number; y: number; size: number }, scale: { w: number }): Promise<HeadShot> {
  const full = await createImageBitmap(file), k = full.width / scale.w, side = head.size * 2.4 * k, x = head.x * k - side / 2, y = head.y * k - side * 0.5, fullW = full.width, fullH = full.height;
  const c = new OffscreenCanvas(SIDE, SIDE), g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.fillStyle = '#888'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(full, x, y, side, side, 0, 0, SIDE, SIDE); full.close(); const image = await createImageBitmap(c), data = g.getImageData(0, 0, SIDE, SIDE).data; c.width = c.height = 1;
  try {
    const face = ai.detectFace(image), hair = ai.detectHair(image)!, p = ai.detectSquare(image, { left: 0, top: 0, side: SIDE }), kinds = new Uint8Array(p.size * p.size); for (let i = 0; i < kinds.length; i++) { let b = 0; for (let q = 1; q < 6; q++) if (p.classes[q][i] > p.classes[b][i]) b = q; kinds[i] = b; }
    return { photo, x, y, side, fullW, fullH, image: { width: SIDE, height: SIDE, data }, hair, kinds, size: p.size, face };
  } finally { image.close(); }
}
