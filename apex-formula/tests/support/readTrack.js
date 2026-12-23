import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { TrackData } from '../../src/track/TrackData.js';

const file = (name) => readFileSync(new URL(`../../public/tracks/interlagos/${name}`, import.meta.url));
const buffer = (name) => { const b = file(name); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

/** Carrega o circuito direto do disco, com o mapa de tipos de solo. */
export function readTrack() {
  const track = new TrackData(JSON.parse(file('track.json')), new Uint16Array(buffer('terrain.bin')), new Int16Array(buffer('trees.bin')), JSON.parse(file('scene.json')));
  const { pixels, width, height } = decodeGray(file('surface.png'));
  track.setSurface({ kinds: pixels.map((v) => Math.round(v / 60)), width, height });
  return track;
}

/** PNG de 8 bits em tons de cinza, sem entrelaçamento: o suficiente para surface.png. */
function decodeGray(png) {
  const parts = [];
  let [width, height] = [0, 0];
  for (let o = 8; o < png.length;) {
    const size = png.readUInt32BE(o);
    const type = png.toString('latin1', o + 4, o + 8);
    const data = png.subarray(o + 8, o + 8 + size);
    if (type === 'IHDR') {
      [width, height] = [data.readUInt32BE(0), data.readUInt32BE(4)];
      if (data[8] !== 8 || data[9] !== 0 || data[12] !== 0) throw new Error('surface.png: formato inesperado');
    } else if (type === 'IDAT') parts.push(data);
    o += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (width + 1)];
    for (let x = 0; x < width; x += 1) {
      const a = x ? pixels[y * width + x - 1] : 0;
      const b = y ? pixels[(y - 1) * width + x] : 0;
      const c = x && y ? pixels[(y - 1) * width + x - 1] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      pixels[y * width + x] = raw[y * (width + 1) + 1 + x] + [0, a, b, (a + b) >> 1, paeth][filter];
    }
  }
  return { pixels, width, height };
}
