/** Lista os blocos gravados em public/terrain para o jogo saber o que existe. Uso: node tools/build-terrain-index.mjs */
import { readdirSync, writeFileSync, statSync } from 'node:fs';
const root = new URL('../public/terrain/', import.meta.url), out = {};
let bytes = 0;
for (const body of ['earth', 'moon', 'mars', 'mercury']) {
  out[body] = {};
  for (const [kind, ext] of [['h', '.bin'], ['c', '.webp']]) {
    const dir = new URL(`${body}/${kind}/`, root), files = readdirSync(dir).filter((f) => f.endsWith(ext)).sort();
    for (const f of files) bytes += statSync(new URL(f, dir)).size;
    out[body][kind] = files.map((f) => f.slice(0, -ext.length));
  }
}
writeFileSync(new URL('index.json', root), JSON.stringify(out));
console.log(Object.entries(out).map(([b, k]) => `${b}: ${k.h.length} relevo, ${k.c.length} cor`).join(' · '), (bytes / 1e6).toFixed(1), 'MB');
