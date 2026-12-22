/**
 * Agrupa os blocos de terreno de um build em pacotes de ~1,5 MB, para hospedagens com limite de arquivos.
 * Blocos vizinhos ficam no mesmo pacote. Uso: node tools/pack-terrain.mjs <pasta do build>
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '', 'terrain'), SIZE = 1.5e6;
if (!process.argv[2] || resolve(root, '../../public/terrain') === root) throw new Error('informe a pasta do build');
const index = JSON.parse(readFileSync(join(root, 'index.json')));
if (index.packs) throw new Error('este build já está empacotado');
const morton = (x, y) => { let m = 0n; for (let b = 0n; b < 20n; b++) m |= ((BigInt(x) >> b) & 1n) << (2n * b) | ((BigInt(y) >> b) & 1n) << (2n * b + 1n); return m; };
const HEAD = Buffer.from('UTPACK1\0', 'latin1');       // sem cabeçalho próprio, o pacote pareceria uma imagem WebP
const packs = {}; let count = 0;
for (const body of Object.keys(index)) for (const kind of ['h', 'c']) {
  const table = (packs[body] ??= {})[kind] = {}, ext = kind === 'h' ? '.bin' : '.webp';
  const order = index[body][kind].map((key) => { const [l, f, x, y] = key.split('-').map(Number); return { key, l, f, m: morton(x, y) }; })
    .sort((a, b) => a.l - b.l || a.f - b.f || (a.m < b.m ? -1 : 1));
  let parts = [HEAD], size = HEAD.length, n = 0;
  const flush = () => { if (parts.length > 1) { writeFileSync(join(root, `${body}-${kind}-${n++}.bin`), Buffer.concat(parts)); count++; } parts = [HEAD]; size = HEAD.length; };
  for (const { key } of order) {
    const data = readFileSync(join(root, body, kind, key + ext));
    if (parts.length > 1 && size + data.length > SIZE) flush();
    table[key] = [n, size, data.length]; parts.push(data); size += data.length;
  }
  flush();
}
for (const body of Object.keys(packs)) rmSync(join(root, body), { recursive: true });
writeFileSync(join(root, 'index.json'), JSON.stringify({ ...index, packs }));
console.log(count, 'pacotes;', readdirSync(root).length, 'arquivos em terrain/');
