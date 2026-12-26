/** Recorte do objeto na foto e mapas de distância. Tudo em pixels da foto reduzida. */
export interface Photo { w: number; h: number; rgba: Uint8ClampedArray; /** arquivo original, para buscar mais detalhe na hora da textura */ file?: Blob;
  /** recorte feito na resolução de `file`, com meio-tom na borda (0 a 255), e a máscara que saiu dele antes de qualquer correção */ fine?: { w: number; h: number; alpha: Uint8Array; mask?: Uint8Array } }

function lab(rgba: Uint8ClampedArray, n: number) {
  const out = new Float32Array(n * 3), lin = new Float32Array(256), f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 0.1379);
  for (let i = 0; i < 256; i++) lin[i] = i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4;
  for (let i = 0; i < n; i++) {
    const r = lin[rgba[i * 4]], g = lin[rgba[i * 4 + 1]], b = lin[rgba[i * 4 + 2]];
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    out[i * 3] = (116 * y - 16) * 0.6; /* luz pesa menos: sombra no fundo ainda é fundo */ out[i * 3 + 1] = 500 * (x - y); out[i * 3 + 2] = 200 * (y - z);
  }
  return out;
}

/** Distância de cada pixel às cores da borda da foto (o fundo). Calculada uma vez; o ajuste depois é instantâneo. */
export function backgroundDistance({ w, h, rgba }: Photo): Float32Array {
  const n = w * h, out = new Float32Array(n);
  let clear = 0;
  for (let i = 0; i < n; i++) if (rgba[i * 4 + 3] < 128) clear++;
  if (clear > n * 0.02) { for (let i = 0; i < n; i++) out[i] = rgba[i * 4 + 3] < 128 ? 0 : 1000; return out; } // já veio recortada
  const L = lab(rgba, n), border: number[] = [], m = Math.max(2, Math.round(Math.min(w, h) * 0.025));
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (x < m || y < m || x >= w - m || y >= h - m) border.push(y * w + x);
  const K = 6;
  border.sort((a, b) => L[a * 3] - L[b * 3]);
  const c = Array.from({ length: K }, (_, k) => { const i = border[Math.floor(((k + 0.5) / K) * border.length)]; return [L[i * 3], L[i * 3 + 1], L[i * 3 + 2]]; });
  const near = (i: number) => { let b = Infinity, bk = 0; for (let k = 0; k < K; k++) { const d = (L[i * 3] - c[k][0]) ** 2 + (L[i * 3 + 1] - c[k][1]) ** 2 + (L[i * 3 + 2] - c[k][2]) ** 2; if (d < b) { b = d; bk = k; } } return [b, bk]; };
  for (let it = 0; it < 8; it++) {
    const s = c.map(() => [0, 0, 0, 0]);
    for (const i of border) { const k = s[near(i)[1]]; k[0] += L[i * 3]; k[1] += L[i * 3 + 1]; k[2] += L[i * 3 + 2]; k[3]++; }
    s.forEach((v, k) => { if (v[3]) c[k] = [v[0] / v[3], v[1] / v[3], v[2] / v[3]]; });
  }
  for (let i = 0; i < n; i++) out[i] = Math.sqrt(near(i)[0]);
  // Uma borda nítida conta como objeto, mesmo com cor parecida: segura o vazamento do fundo para dentro
  const edge = (i: number, j: number) => Math.hypot(L[i * 3] - L[j * 3], L[i * 3 + 1] - L[j * 3 + 1], L[i * 3 + 2] - L[j * 3 + 2]);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; out[i] += Math.min(12, Math.max(0, Math.max(edge(i - 1, i + 1), edge(i - w, i + w)) - 5)); }
  return out;
}

/** Fundo = tudo que se alcança a partir da borda sem sair das cores do fundo. `fix`: 1 pintado, 2 apagado à mão. `whole`: não tira peças finas nem soltas. */
export function buildMask(dist: Float32Array, w: number, h: number, tolerance: number, fix?: Uint8Array, holes = false, whole = false): Uint8Array {
  const n = w * h, bg = new Uint8Array(n), stack: number[] = [], isBg = (i: number) => (fix?.[i] === 1 ? false : fix?.[i] === 2 || dist[i] < tolerance);
  const seed = (i: number) => { if (!bg[i] && isBg(i)) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  if (fix) for (let i = 0; i < n; i++) if (fix[i] === 2) seed(i);
  if (holes) for (let i = 0; i < n; i++) seed(i); // o recorte já é confiável: um vão no meio, como a alça da caneca, também é fundo
  while (stack.length) { const i = stack.pop()!, x = i % w; if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (i >= w) seed(i - w); if (i < n - w) seed(i + w); }
  if (whole) { for (let i = 0; i < n; i++) bg[i] ^= 1; return bg; }
  // Tira fiapos de 1 pixel (abertura) e sujeira solta. Peças grandes ficam: uma roda pode parecer solta do chassi
  const er = new Uint8Array(n), mask = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; er[i] = bg[i] | bg[i - 1] | bg[i + 1] | bg[i - w] | bg[i + w] ? 0 : 1; }
  for (let i = 0; i < n; i++) if (er[i]) { const x = i % w; mask[i] = mask[i - w] = mask[i + w] = 1; if (x > 0) mask[i - 1] = 1; if (x < w - 1) mask[i + 1] = 1; }
  const label = new Int32Array(n); const sizes = [0]; let id = 0;
  for (let i = 0; i < n; i++) if (mask[i] && !label[i]) {
    let count = 0; label[i] = ++id; stack.push(i);
    while (stack.length) { const j = stack.pop()!, x = j % w; count++; for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < n && mask[k] && !label[k]) { label[k] = id; stack.push(k); } }
    sizes.push(count);
  }
  const least = Math.max(...sizes) * 0.03;
  for (let i = 0; i < n; i++) mask[i] = label[i] && sizes[label[i]] >= least ? 1 : 0;
  return mask;
}

/** Quanto o recorte é cheio: área dividida pela do menor contorno convexo em volta. -1 se o fundo entrou no recorte. */
function solidity(mask: Uint8Array, w: number, h: number) {
  const p: [number, number][] = []; let area = 0, edge = 0;
  for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (a < 0) a = x; b = x; area++; if (x < 3 || y < 3 || x > w - 4 || y > h - 4) edge++; } if (a >= 0) p.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]); }
  if (!area || edge > (w + h) * 0.1) return -1;
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: [number, number][]) => { const o: [number, number][] = []; for (const c of q) { while (o.length > 1) { const [a, b] = o.slice(-2); if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break; o.pop(); } o.push(c); } return o.slice(0, -1); };
  const hull = [...half(p), ...half(p.reverse())];
  return area / Math.abs(hull.reduce((t, a, i) => { const b = hull[(i + 1) % hull.length]; return t + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0));
}
/** Tolerância inicial. Se apertar menos deixa o objeto bem mais cheio, o fundo estava vazando para dentro dele. */
export function autoTolerance(dist: Float32Array, w: number, h: number) {
  const area = (m: Uint8Array) => m.reduce((a, b) => a + b, 0), first = buildMask(dist, w, h, 14), most = area(first) * 1.6; // cresceu demais: entrou a mesa ou o prato, não o objeto
  let tol = 14, top = solidity(first, w, h);
  for (const t of [10, 7, 4.5]) { const m = buildMask(dist, w, h, t), s = solidity(m, w, h); if (s > top + 0.03 && area(m) < most) { tol = t; top = s; } }
  return tol;
}

/** Distância euclidiana exata (Felzenszwalb) até o pixel ligado mais próximo, e qual é ele. */
export function distanceTo(on: (i: number) => boolean, w: number, h: number) {
  const n = w * h, INF = 1e12, d = new Float64Array(n), src = new Int32Array(n), m = Math.max(w, h), v = new Int32Array(m), z = new Float64Array(m + 1), f = new Float64Array(m), s = new Int32Array(m);
  for (let i = 0; i < n; i++) { d[i] = on(i) ? 0 : INF; src[i] = i; }
  const pass = (start: number, step: number, len: number) => {
    for (let i = 0; i < len; i++) { f[i] = d[start + i * step]; s[i] = src[start + i * step]; }
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let x: number;
      while ((x = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])) <= z[k] && k > 0) k--;
      if (x > z[k]) { k++; v[k] = q; z[k] = x; z[k + 1] = INF; } else { v[k] = q; z[k + 1] = INF; }
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[start + q * step] = (q - v[k]) ** 2 + f[v[k]]; src[start + q * step] = s[v[k]]; }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
  return { dist: Float32Array.from(d, Math.sqrt), src };
}
/** Positivo dentro do objeto, negativo fora. */
export function signedDistance(mask: Uint8Array, w: number, h: number) {
  const inside = distanceTo((i) => !mask[i], w, h).dist, out = distanceTo((i) => !!mask[i], w, h);
  const sd = new Float32Array(w * h);
  for (let i = 0; i < sd.length; i++) sd[i] = mask[i] ? inside[i] - 0.5 : 0.5 - out.dist[i];
  return { sd, nearest: out.src };
}

/** Mão segurando o objeto: tira a parte com cor de pele que entra pela borda da foto. Mexe em `alpha` (0 a 255). Devolve se tirou. */
export function dropHand({ w, h, rgba }: Photo, alpha: Uint8Array): boolean {
  const n = w * h, skin = new Uint8Array(n), border: number[] = []; let area = 0;
  for (let i = 0; i < n; i++) if (alpha[i] > 100) { area++; const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2]; if (r > 60 && r > g * 1.08 && r > b * 1.12 && r - Math.min(g, b) > 14) skin[i] = 1; }
  for (let x = 0; x < w; x++) for (const y of [2, h - 3]) if (skin[y * w + x]) border.push(y * w + x);
  for (let y = 0; y < h; y++) for (const x of [2, w - 3]) if (skin[y * w + x]) border.push(y * w + x);
  if (border.length < w * 0.06) return false;
  // Afina antes de seguir a pele, para não pular para uma cor parecida do objeto
  const off = distanceTo((i) => !skin[i], w, h).dist, R = Math.max(3, w * 0.008), hand = new Uint8Array(n), stack: number[] = [], add = (i: number) => { if (!hand[i] && off[i] > R) { hand[i] = 1; stack.push(i); } };
  for (const i of border) for (let d = -R * 2; d <= R * 2; d++) { const x = (i % w) + Math.round(d), y = Math.max(0, Math.min(h - 1, ((i / w) | 0) + (((i / w) | 0) > h / 2 ? -1 : 1) * Math.round(R * 1.5))); if (x >= 0 && x < w) add(y * w + x); }
  while (stack.length) { const i = stack.pop()!, x = i % w; if (x > 0) add(i - 1); if (x < w - 1) add(i + 1); if (i >= w) add(i - w); if (i < n - w) add(i + w); }
  const near = distanceTo((i) => !!hand[i], w, h).dist; let gone = 0;
  const out = alpha.slice(); for (let i = 0; i < n; i++) if (alpha[i] > 100 && near[i] <= R + 2 + (skin[i] ? 3 : 0)) { out[i] = 0; gone++; }
  if (!gone || gone > area * 0.7) return false; // sobrou quase nada: era o próprio objeto
  alpha.set(out); return true;
}
