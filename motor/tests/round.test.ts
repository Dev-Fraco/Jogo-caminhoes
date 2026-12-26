import { expect, it } from 'vitest';
import { parseGLB } from '../src/engine/assets';
import type { ScanView } from '../src/scan/reconstruct';
import { reconstructRound } from '../src/scan/round';
import { dropHand } from '../src/scan/mask';

const TURN = [0, 48, 80, 131, 170, 214, 262, 301, 338], R = 0.38;
const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Lata com rótulo de quadradinhos, na mão: torta, inclinada e em giros desiguais. `flat` achata um lado. */
function can(turn: number, k: number, flat = 1): ScanView {
  const w = 240, h = 320, f = 256, mask = new Uint8Array(w * h), rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  const roll = 0.07 * Math.sin(k * 2), e = 0.22 + 0.05 * Math.cos(k), dist = 1.75 + 0.08 * Math.sin(k * 3), ox = 0.06 * Math.cos(k * 5), oy = 0.05 * Math.sin(k * 7), a = (turn * Math.PI) / 180;
  const back = (X: number, Y: number, Z: number) => { const x = Math.cos(roll) * X + Math.sin(roll) * Y, y = -Math.sin(roll) * X + Math.cos(roll) * Y, y2 = y * Math.cos(e) + Z * Math.sin(e), z2 = -y * Math.sin(e) + Z * Math.cos(e); return [x * Math.cos(a) + z2 * Math.sin(a), y2, (-x * Math.sin(a) + z2 * Math.cos(a)) / flat]; };
  const O = back(-ox, -oy, dist);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const D = back((px + 0.5 - w / 2) / f, (h / 2 - py - 0.5) / f, -1), A = D[0] ** 2 + D[2] ** 2, B = O[0] * D[0] + O[2] * D[2], q = B * B - A * (O[0] ** 2 + O[2] ** 2 - R * R);
    let t = Infinity, side = false; if (q >= 0) { const s = (-B - Math.sqrt(q)) / A; if (Math.abs(O[1] + D[1] * s) <= 0.5) { t = s; side = true; } }
    for (const y of [-0.5, 0.5]) { const s = (y - O[1]) / D[1]; if (s > 0 && s < t && (O[0] + D[0] * s) ** 2 + (O[2] + D[2] * s) ** 2 <= R * R) { t = s; side = false; } }
    if (t === Infinity) continue;
    const i = py * w + px, ang = Math.atan2(O[0] + D[0] * t, O[2] + D[2] * t); mask[i] = 1;
    const c = side ? 40 + 180 * hash(Math.floor(((ang / Math.PI + 1) / 2) * 40), Math.floor((O[1] + D[1] * t + 0.5) * 14)) : 90; for (let j = 0; j < 3; j++) rgba[i * 4 + j] = c;
  }
  return { w, h, rgba, mask };
}

it('objeto redondo: acha o tamanho e o giro de cada foto, mesmo fora de ordem', async () => {
  const order = [3, 0, 7, 5, 1, 8, 2, 6, 4], r = (await reconstructRound(order.map((k) => can(TURN[k], k)), { height: 1, width: 512 }))!;
  expect(r).not.toBeNull();
  expect(r.mesh.size[0]).toBeGreaterThan(2 * R * 0.94); expect(r.mesh.size[0]).toBeLessThan(2 * R * 1.06);
  // O giro é medido a partir da câmera; fora do centro da foto ela vê a lata um pouco de lado, por isso a folga
  const base = r.yaw[1]; order.forEach((k, i) => { const d = r.yaw[i] - base - TURN[k]; expect(Math.abs(d - 360 * Math.round(d / 360))).toBeLessThan(7); });
  // O que vale é o rótulo montado: cada trecho de 45 graus, comparado com o verdadeiro, com folga de poucos graus na posição
  const { w, rgba } = r.image, rows = Math.round(w / (2 * Math.PI * R)), zero = TURN[order[0]];
  const match = (part: number, s: number) => {
    let xy = 0, x = 0, y = 0, xx = 0, yy = 0, c = 0;
    for (let j = 6; j < rows - 6; j += 3) for (let i = Math.floor((part * w) / 8); i < ((part + 1) * w) / 8; i += 2) { const p = rgba[(j * w + i) * 4], q = hash(Math.floor(((i / w + (zero + s) / 360 + 1.5) % 1) * 40), Math.floor((1 - j / rows) * 14)); xy += p * q; x += p; y += q; xx += p * p; yy += q * q; c++; }
    return (c * xy - x * y) / Math.sqrt((c * xx - x * x) * (c * yy - y * y));
  };
  for (let part = 0; part < 8; part++) expect(Math.max(...Array.from({ length: 33 }, (_, s) => match(part, s / 2 - 8)))).toBeGreaterThan(0.75);
  expect(r.mesh.indices.length).toBeGreaterThan(1000); for (const v of r.mesh.uvs) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
}, 60000);

it('objeto achatado não passa por redondo', async () => { expect(await reconstructRound(TURN.map((t, k) => can(t, k, 0.6)), { height: 1, width: 256 })).toBeNull(); }, 60000);

it('tira a mão que entra pela borda e deixa o objeto', () => {
  const w = 120, h = 160, rgba = new Uint8ClampedArray(w * h * 4).fill(255), alpha = new Uint8Array(w * h), put = (x: number, y: number, c: number[]) => { rgba.set(c, (y * w + x) * 4); alpha[y * w + x] = 255; };
  for (let y = 100; y < h; y++) for (let x = 40; x < 80; x++) put(x, y, [205, 150, 130]);
  for (let y = 30; y < 105; y++) for (let x = 30; x < 90; x++) put(x, y, y > 60 && y < 70 ? [150, 100, 60] : [30, 80, 190]); // faixa marrom do rótulo não é mão
  expect(dropHand({ w, h, rgba }, alpha)).toBe(true);
  expect(alpha[130 * w + 60]).toBe(0); expect(alpha[65 * w + 60]).toBe(255); expect(alpha[90 * w + 60]).toBe(255);
});

it('lê a textura WebP que a IA da nuvem devolve no GLB', async () => {
  (globalThis as any).createImageBitmap = async () => ({ width: 1, height: 1 });
  const json = JSON.stringify({ asset: { version: '2.0' }, extensionsRequired: ['EXT_texture_webp'], scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ extensions: { EXT_texture_webp: { source: 0 } } }], images: [{ bufferView: 1, mimeType: 'image/webp' }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }], bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 4 }], buffers: [{ byteLength: 40 }] });
  const j = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4)), out = new ArrayBuffer(12 + 8 + j.length + 8 + 40), d = new DataView(out);
  [0x46546c67, 2, out.byteLength, j.length, 0x4e4f534a].forEach((v, i) => d.setUint32(i * 4, v, true)); new Uint8Array(out, 20).set(j); d.setUint32(20 + j.length, 40, true); d.setUint32(24 + j.length, 0x004e4942, true);
  expect((await parseGLB(out, 'x')).root.children[0].components[0].props.texture).toBe('glb:x:img0');
});
