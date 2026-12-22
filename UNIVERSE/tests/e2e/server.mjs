/** Servidor estático mínimo para dist/. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL(process.env.DIST ? `file://${process.env.DIST}/` : '../../dist/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.woff': 'font/woff' };
export async function serve() {
  const s = createServer(async (q, r) => {
    const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
    if (p.includes('..')) { r.writeHead(400).end(); return; }
    try { const b = await readFile(join(root, p)), m = process.env.RANGE && /^bytes=(\d+)-(\d+)$/.exec(q.headers.range ?? '');
      if (m) { r.writeHead(206, { 'content-range': `bytes ${m[1]}-${m[2]}/${b.length}` }).end(b.subarray(+m[1], +m[2] + 1)); return; }
      r.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }).end(b); }
    catch { r.writeHead(404).end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() };
}
