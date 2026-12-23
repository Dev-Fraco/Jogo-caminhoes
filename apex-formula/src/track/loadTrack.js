import { TrackData } from './TrackData.js';

async function download(url, read) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Não foi possível baixar ${url.split('/').pop()} (${response.status})`);
  return read(response);
}

export const downloadImage = (url) => download(url, async (r) => createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));

/** Texturas de natureza e de piso, comuns a qualquer circuito. */
export async function loadTextures(base = './textures/') {
  const [asphalt, asphaltNormal, grass, trees] = await Promise.all(['asphalt', 'asphalt-normal', 'grass', 'trees'].map((name) => downloadImage(`${base}${name}.webp`)));
  return { asphalt, asphaltNormal, grass, trees };
}

/** Baixa os arquivos de um circuito. `base` termina em barra, ex.: './tracks/interlagos/'. */
export async function loadTrack(base) {
  const get = (file, read) => download(base + file, read);
  const image = (file) => downloadImage(base + file);
  const [json, terrain, trees, photo, surface, scene] = await Promise.all([
    get('track.json', (r) => r.json()),
    get('terrain.bin', async (r) => new Uint16Array(await r.arrayBuffer())),
    get('trees.bin', async (r) => new Int16Array(await r.arrayBuffer())),
    image('photo.webp'),
    image('surface.png'),
    get('scene.json', (r) => r.json()),
  ]);
  const data = new TrackData(json, terrain, trees, scene);
  data.setSurface(decodeSurface(surface));
  return { data, photo, surface: data.surface };
}

/** Converte a imagem de tipos de solo em um byte por célula (índice de SURFACE_KINDS). */
function decodeSurface(bitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0);
  const rgba = g.getImageData(0, 0, bitmap.width, bitmap.height).data;
  const kinds = new Uint8Array(bitmap.width * bitmap.height);
  for (let i = 0; i < kinds.length; i += 1) kinds[i] = Math.round(rgba[i * 4] / 60);
  return { kinds, width: bitmap.width, height: bitmap.height };
}
