// Baixa a IA de recorte (ISNet, 44 MB, licença MIT/Apache) para public/ia. Fica fora do git: rode "npm run ia" uma vez.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('../public/ia/', import.meta.url), ort = new URL('../node_modules/onnxruntime-web/dist/', import.meta.url);
const URL_MODEL = 'https://huggingface.co/xrds/isnet-general-onnx-int8/resolve/71eff2372ec9c8edbc6ca637ded591423d23b65a/onnx/model_quantized.onnx';
const SHA = '3b21a6706dc8d6e4ba9f5b31ebc6940f6c785b58862e27bb25daa9dd4424b87f';
mkdirSync(dir, { recursive: true });
for (const f of ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copyFileSync(new URL(f, ort), new URL(f, dir));
const part = (i) => new URL(`isnet.${i}.bin`, dir);
const good = (b) => createHash('sha256').update(b).digest('hex') === SHA;
if (existsSync(part(1)) && good(Buffer.concat([readFileSync(part(0)), readFileSync(part(1))]))) process.exit(0);
const r = await fetch(URL_MODEL);
if (!r.ok) throw new Error(`Download da IA falhou: ${r.status}`);
const b = Buffer.from(await r.arrayBuffer());
if (!good(b)) throw new Error('O arquivo da IA veio diferente do esperado.');
const half = Math.ceil(b.length / 2);
writeFileSync(part(0), b.subarray(0, half)); writeFileSync(part(1), b.subarray(half)); // dois pedaços: o limite por arquivo da página é 32 MB
