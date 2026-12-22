/**
 * Lê um bloco de terreno: arquivo próprio ou trecho de um pacote (tools/pack-terrain.mjs).
 * Usado pela página e pelo worker. Se o servidor ignorar pedidos parciais, baixa o pacote uma vez e recorta.
 */
const KEEP = 10;                               // pacotes inteiros guardados (~1,5 MB cada)
const whole = new Map();
let partial = null;                            // Promise<boolean>: o servidor aceita Range?

async function get(url, headers) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`terreno ${r.status}`);
  return r;
}
function pack(url) {
  let p = whole.get(url);
  whole.delete(url);
  if (!p) { p = get(url).then((r) => r.arrayBuffer()); p.catch(() => whole.delete(url)); }
  whole.set(url, p);                           // fim da fila = usado por último
  if (whole.size > KEEP) whole.delete(whole.keys().next().value);
  return p;
}
/** @param {{url:string, offset?:number, length?:number}} source */
export async function readTile({ url, offset, length }) {
  if (length === undefined) return (await get(url)).arrayBuffer();
  partial ??= get(url, { Range: 'bytes=0-0' }).then((r) => { r.body?.cancel().catch(() => {}); return r.status === 206; }).catch(() => false);
  if (await partial) {
    const b = await (await get(url, { Range: `bytes=${offset}-${offset + length - 1}` })).arrayBuffer();
    if (b.byteLength === length) return b;
    partial = Promise.resolve(false);          // resposta parcial inconsistente: usa o pacote inteiro
  }
  return (await pack(url)).slice(offset, offset + length);
}
