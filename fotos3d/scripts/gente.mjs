// Prepara o modelador de pessoas em public/gente: junta o trabalhador num arquivo e baixa as IAs do MediaPipe (Apache 2.0). As IAs ficam fora do git.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const dir = new URL('../public/gente/', import.meta.url), wasm = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url); mkdirSync(dir, { recursive: true });
for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) copyFileSync(new URL(f, wasm), new URL(f, dir));
const G = 'https://storage.googleapis.com/mediapipe-models/', models = {
  'face_landmarker.task': ['face_landmarker/face_landmarker/float16/1/', '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'],
  'pose_landmarker_full.task': ['pose_landmarker/pose_landmarker_full/float16/1/', '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1'],
  'hair_segmenter.tflite': ['image_segmenter/hair_segmenter/float32/1/', '2628cf3ce5f695f604cbea2841e00befcaa3624bf80caf3664bef2656d59bf84'],
  'selfie_multiclass_256x256.tflite': ['image_segmenter/selfie_multiclass_256x256/float32/1/', 'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0'],
};
const sha = (b) => createHash('sha256').update(b).digest('hex');
await Promise.all(Object.entries(models).map(async ([name, [path, sum]]) => {
  const at = new URL(name, dir); if (existsSync(at) && sha(readFileSync(at)) === sum) return;
  const r = await fetch(G + path + name); if (!r.ok) throw new Error(`Download de ${name} falhou: ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); if (sha(b) !== sum) throw new Error(`${name} veio diferente do esperado.`); writeFileSync(at, b);
}));
await build({ entryPoints: [new URL('../src/gente/worker.ts', import.meta.url).pathname], bundle: true, minify: true, format: 'esm', target: 'chrome100', outfile: new URL('gente.js', dir).pathname, logLevel: 'error' });
