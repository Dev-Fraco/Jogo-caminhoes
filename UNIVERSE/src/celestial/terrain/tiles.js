/**
 * Blocos de relevo: formato, amostragem e mapa de normais. Lógica pura, usada pela página e pelo worker.
 *
 * Bloco = 512×512 texels; o texel k está em x = (k − 3,5)/504 do bloco. Os 4 texels de borda repetem os
 * vizinhos, então filtro e derivada não têm emenda (mesma convenção de tools/terrain_common.py).
 */
import { FACES, facePoint } from './cube.js';
import { clamp, dot } from '../../core/vec3.js';

export const TILE = 512, BORDER = 4, INNER = 504;
export const SLOPE_MAX = 1.5;
export const tileKey = (level, face, x, y) => `${level}-${face}-${x}-${y}`;

/** Bytes já descomprimidos → alturas inteiras (altura em metros = valor × passo). Preditor MED. */
export function decodeHeights(raw) {
  const n = TILE, size = n * n, h = new Int16Array(size);
  if (raw.length !== size * 2) throw new Error('bloco de relevo corrompido');
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
    const z = raw[k] | (raw[size + k] << 8), r = z & 1 ? -((z + 1) >> 1) : z >> 1;
    const left = i ? h[k - 1] : 0, up = j ? h[k - n] : 0;
    let p;
    if (!j) p = left; else if (!i) p = up; else {
      const dg = h[k - n - 1], hi = left > up ? left : up, lo = left > up ? up : left;
      p = dg >= hi ? lo : dg <= lo ? hi : left + up - dg;
    }
    h[k] = p + r;
  }
  return h;
}

/** Catmull-Rom em coordenadas de texel. Suave também entre amostras muito espaçadas. */
export function bicubic(h, fx, fy) {
  const n = TILE, x = clamp(fx, 1, n - 2.001), y = clamp(fy, 1, n - 2.001), i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
  const a0 = ((-0.5 * s + 1) * s - 0.5) * s, a1 = (1.5 * s - 2.5) * s * s + 1, a2 = ((-1.5 * s + 2) * s + 0.5) * s, a3 = (0.5 * s - 0.5) * s * s;
  const row = (k) => a0 * h[k - 1] + a1 * h[k] + a2 * h[k + 1] + a3 * h[k + 2];
  const k = j * n + i;
  return (((-0.5 * t + 1) * t - 0.5) * t) * row(k - n) + ((1.5 * t - 2.5) * t * t + 1) * row(k)
    + (((-1.5 * t + 2) * t + 0.5) * t) * row(k + n) + ((0.5 * t - 0.5) * t * t) * row(k + 2 * n);
}

const encode = (x) => { const a = Math.sqrt(Math.min(1, Math.abs(x) / SLOPE_MAX)); return Math.round(127.5 + (x < 0 ? -127.5 : 127.5) * a); };

/**
 * RGBA8: R,G = inclinação (dh/du, dh/dv)/raio em raiz com sinal; B = luz direta do Sol (sombra
 * projetada pelo relevo); A livre.
 * @param {{face:number, level:number, x:number, y:number, h:Int16Array, q:number}} tile
 * @param {number[]|null} sun direção do Sol nos eixos do corpo
 * @param {(face:number,u:number,v:number)=>number} [outside] altura fora do bloco (m), para sombras vindas do vizinho
 */
export function buildReliefMap(tile, radius, sun, out = new Uint8Array(TILE * TILE * 4), outside = null) {
  const { h, q, level } = tile, n = TILE, du = 2 / 2 ** level / INNER, k = q / (2 * du * radius);
  for (let j = 0, p = 0; j < n; j++) {
    const jm = (j ? j - 1 : 0) * n, jp = (j < n - 1 ? j + 1 : j) * n;
    for (let i = 0; i < n; i++, p += 4) {
      const o = j * n + i;
      out[p] = encode((h[i < n - 1 ? o + 1 : o] - h[i ? o - 1 : o]) * k);
      out[p + 1] = encode((h[jp + i] - h[jm + i]) * k);
      out[p + 3] = 255;
    }
  }
  castShadows(tile, radius, sun, out, outside);
  return out;
}

/** Varredura única no sentido da luz: cada texel herda a altura da sombra do anterior. */
export function castShadows(tile, radius, sun, out, outside = null) {
  const n = TILE, { h, q, face, level, x, y } = tile;
  const s = 2 / 2 ** level, u0 = -1 + x * s, v0 = -1 + y * s, [N, A, B] = FACES[face];
  const mid = facePoint(face, u0 + s / 2, v0 + s / 2);
  // Níveis 0–1 cobrem dezenas de graus: a direção da luz não é constante e a sombra é subpixel.
  if (!sun || level < 2 || dot(mid, sun) > 0.985) { for (let p = 2; p < out.length; p += 4) out[p] = 255; return; }
  // Componente horizontal do Sol na grade: move-se (du, dv) ao andar na direção da luz.
  const qn = 1 / dot(mid, N), su = (dot(sun, A) - dot(sun, N) * dot(mid, A) * qn), sv = (dot(sun, B) - dot(sun, N) * dot(mid, B) * qn);
  const alongU = Math.abs(su) >= Math.abs(sv), major = alongU ? Math.sign(su) || 1 : Math.sign(sv) || 1;
  const minor = alongU ? sv / Math.abs(su || 1) : su / Math.abs(sv || 1);       // texels laterais por passo rumo ao Sol
  // Distância horizontal real de um passo (m), medida na esfera.
  const e = 1e-3 * s, c1 = facePoint(face, u0 + s / 2 + (alongU ? major : minor) * e, v0 + s / 2 + (alongU ? minor : major) * e);
  const step = (Math.acos(Math.min(1, dot(mid, c1))) / e) * (s / INNER) * radius;
  const elev = (i, j) => dot(facePoint(face, u0 + ((i - 3.5) / INNER) * s, v0 + ((j - 3.5) / INNER) * s), sun);
  const c = [elev(0, 0), elev(n - 1, 0), elev(0, n - 1), elev(n - 1, n - 1)];
  const S = new Float32Array(n * n), at = (m, k) => (alongU ? k * n + m : m * n + k);
  const first = major > 0 ? n - 1 : 0;
  for (let a = 0; a < n; a++) {
    const m = first - major * a;                                              // do lado do Sol para o lado oposto
    for (let k = 0; k < n; k++) {
      const o = at(m, k), i = alongU ? m : k, j = alongU ? k : m;
      const sx = i / (n - 1), sy = j / (n - 1), mu = (c[0] * (1 - sx) + c[1] * sx) * (1 - sy) + (c[2] * (1 - sx) + c[3] * sx) * sy;
      const tan = mu / Math.sqrt(Math.max(1e-6, 1 - mu * mu)), drop = tan * step, here = h[o] * q;
      const kf = k + minor;
      let up;
      if (a === 0 || kf < 0 || kf > n - 1) up = outside ? horizon(outside, face, u0, v0, s, i, j, alongU, major, minor, tan, step) : -1e9;
      else {
        const k0 = Math.min(n - 2, Math.floor(kf)), f = kf - k0, p0 = at(m + major, k0), p1 = at(m + major, k0 + 1);
        up = (Math.max(S[p0], h[p0] * q) * (1 - f) + Math.max(S[p1], h[p1] * q) * f) - drop;
      }
      S[o] = up;
      // Penumbra: ±¼° do disco solar somado à incerteza de um texel.
      const pen = Math.max(4, Math.abs(drop) * 0.5 + q);
      const v = clamp((here - up) / pen * 0.5 + 0.5, 0, 1);
      out[o * 4 + 2] = Math.round(255 * v);
    }
  }
}
/** Altura da sombra que entra pela borda, marchando no relevo já carregado ao redor. */
function horizon(outside, face, u0, v0, s, i, j, alongU, major, minor, tan, step) {
  let top = -1e9;
  for (let k = 1, d = 1; k <= 14; k++, d *= 1.5) {
    const di = (alongU ? major : minor) * d, dj = (alongU ? minor : major) * d;
    const H = outside(face, u0 + ((i + di - 3.5) / INNER) * s, v0 + ((j + dj - 3.5) / INNER) * s);
    if (H === null) break;
    top = Math.max(top, H - tan * step * d);
  }
  return top;
}
