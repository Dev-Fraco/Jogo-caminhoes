// Baixa os assets realistas (CC0 do Poly Haven + carro CC-BY do repositório do three.js),
// reduz polígonos/texturas para caber no Meta Quest e grava em public/assets.
// Uso: node scripts/fetch-assets.mjs   (os arquivos gerados já vão no git; só rode para atualizar)
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, resample, textureCompress, meshopt, join, flatten } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'assets-src');
const OUT = path.join(ROOT, 'public', 'assets');
const PH = 'https://api.polyhaven.com/files/';

async function get(url, dest) {
  if (existsSync(dest)) return;
  await mkdir(path.dirname(dest), { recursive: true });
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  await writeFile(dest, Buffer.from(await r.arrayBuffer()));
}
const json = async (u) => (await fetch(u)).json();

// ---------- texturas de chão (PBR) ----------
const TEXTURES = {
  asphalt: 'asphalt_02', sidewalk: 'concrete_pavement', grass: 'sparse_grass',
  // construções dos jogadores
  wall: 'grey_plaster_02', floor: 'large_floor_tiles_02', wood: 'laminate_floor_02', slab: 'concrete_floor_02',
};
async function textures() {
  for (const [name, id] of Object.entries(TEXTURES)) {
    const f = await json(PH + id);
    for (const [key, map] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['arm', 'arm']]) {
      const src = path.join(SRC, 'tex', `${id}_${map}.jpg`);
      await get(f[key]['1k'].jpg.url, src);
      await mkdir(path.join(OUT, 'tex'), { recursive: true });
      const size = ['asphalt', 'sidewalk', 'grass'].includes(name) ? 1024 : 512;
      let img = sharp(src).resize(size, size);
      // A grama do Poly Haven é seca (avermelhada): puxamos para um verde de gramado.
      if (name === 'grass' && map === 'diff') img = img.modulate({ hue: 28, saturation: 1.2, brightness: 1.2 });
      await img.jpeg({ quality: 82 }).toFile(path.join(OUT, 'tex', `${name}_${map}.jpg`));
    }
  }
}

// ---------- céu ----------
async function sky() {
  const id = 'kloofendal_48d_partly_cloudy_puresky';
  const f = await json(PH + id);
  await get(f.hdri['1k'].hdr.url, path.join(OUT, 'sky', 'sky_1k.hdr'));
  const jpg = path.join(SRC, 'sky.jpg');
  await get(f.tonemapped.url, jpg);
  await sharp(jpg).resize(4096, 2048).jpeg({ quality: 85 }).toFile(path.join(OUT, 'sky', 'sky.jpg'));
}

// ---------- modelos ----------
// ratio = fração de triângulos mantida; tex = tamanho máximo das texturas.
const MODELS = {
  fire_hydrant: { ratio: 0.1, tex: 512 },
  metal_trash_can: { ratio: 0.3, tex: 512 },
  modular_street_seating: { ratio: 0.5, tex: 512 },
  Shelf_01: { ratio: 1, tex: 512 },
  cardboard_box_01: { ratio: 0.2, tex: 512 },
  Television_01: { ratio: 0.5, tex: 512 },
  bleach_bottle: { ratio: 0.5, tex: 512 },
  american_football: { ratio: 0.5, tex: 512 },
  concrete_road_barrier: { ratio: 0.15, tex: 512 },
};

async function io() {
  await MeshoptDecoder.ready; await MeshoptEncoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
  });
}

async function optimize(doc, { ratio, tex }) {
  await doc.transform(
    dedup(), flatten(), join(), weld(),
    ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002 })] : []),
    resample(), prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex] }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
}

async function models() {
  const nio = await io();
  await mkdir(path.join(OUT, 'models'), { recursive: true });
  for (const [id, opt] of Object.entries(MODELS)) {
    const src = opt.from ?? id; // versões "_lo" (longe) saem do mesmo modelo, mais simplificadas
    const f = await json(PH + src);
    const g = f.gltf['1k'].gltf;
    const dir = path.join(SRC, 'models', src);
    await get(g.url, path.join(dir, `${src}.gltf`));
    for (const [rel, inc] of Object.entries(g.include)) await get(inc.url, path.join(dir, rel));
    const doc = await nio.read(path.join(dir, `${src}.gltf`));
    await optimize(doc, opt);
    await nio.write(path.join(OUT, 'models', `${id}.glb`), doc);
    console.log('modelo', id);
  }
  // Carro: "Ferrari 458 Italia" por vicent091036, CC-BY 4.0 (exemplo oficial do three.js).
  const car = path.join(SRC, 'models', 'ferrari.glb');
  await get('https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/ferrari.glb', car);
  // Dois níveis de detalhe: perto (≈ 20 mil triângulos) e longe (≈ 2 mil).
  for (const [name, ratio, error] of [['car_hi', 0.14, 0.004], ['car_lo', 0.012, 0.04]]) {
    const doc = await nio.read(car);
    for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === 'KHR_draco_mesh_compression') ext.dispose();
    // O carro não usa texturas: tirar UV e normais deixa o simplificador juntar as "costuras" do modelo
    // (as normais são recalculadas no jogo). O interior some atrás dos vidros escuros.
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial()?.getName() ?? '';
      if (/Leather|Interior|Carpet/.test(mat)) { prim.dispose(); continue; }
      prim.setAttribute('TEXCOORD_0', null); prim.setAttribute('NORMAL', null);
    }
    await doc.transform(dedup(), flatten(), join(), weld({ tolerance: 0.0005 }), simplify({ simplifier: MeshoptSimplifier, ratio, error }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await nio.write(path.join(OUT, 'models', `${name}.glb`), doc);
  }
  console.log('modelo car');
}

// Árvore (jacarandá): o modelo completo é pesado demais para o óculos. Fica em assets-src e
// scripts/bake-tree.mjs tira "fotos" dele que viram árvores-impostor no jogo.
async function tree() {
  const id = 'jacaranda_tree', f = await json(PH + id), g = f.gltf['1k'].gltf, dir = path.join(SRC, 'models', id);
  await get(g.url, path.join(dir, `${id}.gltf`));
  for (const [rel, inc] of Object.entries(g.include)) await get(inc.url, path.join(dir, rel));
}

await tree();
await textures();
await sky();
await models();
console.log('pronto');
