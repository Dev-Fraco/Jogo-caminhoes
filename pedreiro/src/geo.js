// Montador de malhas: junta tudo por material para poucos desenhos por quarteirão
import * as T from 'three';
import { M, ESC } from './materiais.js';
const _c = new T.Color(), cores = new Map();
const cor = c => { if (Array.isArray(c)) return c; let r = cores.get(c); if (!r) { _c.set(c ?? 0xffffff); cores.set(c, r = [_c.r, _c.g, _c.b]); } return r; };
export class Geo {
  constructor() { this.b = new Map(); }
  buf(m) { let b = this.b.get(m); if (!b) this.b.set(m, b = { p: [], n: [], t: [], c: [], i: [] }); return b; }
  quad(m, a, b, c, d, n, uv, k) { const q = this.buf(m), o = q.p.length / 3; q.p.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { q.n.push(n[0], n[1], n[2]); q.c.push(k[0], k[1], k[2]); } q.t.push(...uv); q.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  malhas(sombra = true) {
    const r = []; for (const [m, q] of this.b) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(q.p, 3)); const n = new Int8Array(q.n.length); for (let i = 0; i < n.length; i++) n[i] = Math.round(q.n[i] * 127); g.setAttribute('normal', new T.BufferAttribute(n, 3, true)); g.setAttribute('uv', new T.Float32BufferAttribute(q.t, 2)); const c = new Uint8Array(q.c.length); for (let i = 0; i < c.length; i++) c[i] = Math.min(255, q.c[i] * 200); g.setAttribute('color', new T.BufferAttribute(c, 3, true)); g.setIndex(q.p.length / 3 > 65535 ? new T.Uint32BufferAttribute(q.i, 1) : new T.Uint16BufferAttribute(q.i, 1)); g.computeBoundingSphere(); const o = new T.Mesh(g, M[m]); o.castShadow = sombra && m !== 'tinta' && m !== 'vidro' && m !== 'asfalto'; o.receiveShadow = m !== 'vidro'; o.matrixAutoUpdate = false; if (m === 'vidro') o.renderOrder = 2; r.push(o); }
    this.b.clear(); return r;
  }
}
// pincel com posição e rotação em Y
export class Pincel {
  constructor(g, x, y, z, r, col) { Object.assign(this, { g, x, y, z, r, col, c: Math.cos(r), s: Math.sin(r) }); }
  sub(x, y, z, r = 0) { const p = this.w(x, y, z); return new Pincel(this.g, p[0], p[1], p[2], this.r + r, this.col); }
  w(x, y, z) { return [this.x + x * this.c + z * this.s, this.y + y, this.z - x * this.s + z * this.c]; }
  d(x, y, z) { return [x * this.c + z * this.s, y, -x * this.s + z * this.c]; }
  // faces: letras f(+z) t(-z) d(+x) e(-x) c(+y) b(-y)
  cx(m, x0, y0, z0, x1, y1, z1, cr, faces = 'ftdec') {
    const k = cor(cr), e = ESC[m] || 1, W = (a, b, c) => this.w(a, b, c), Y = this.y, g = this.g;
    if (faces.includes('f')) g.quad(m, W(x0, y0, z1), W(x1, y0, z1), W(x1, y1, z1), W(x0, y1, z1), this.d(0, 0, 1), [x0 * e, y0 * e, x1 * e, y0 * e, x1 * e, y1 * e, x0 * e, y1 * e], k);
    if (faces.includes('t')) g.quad(m, W(x1, y0, z0), W(x0, y0, z0), W(x0, y1, z0), W(x1, y1, z0), this.d(0, 0, -1), [-x1 * e, y0 * e, -x0 * e, y0 * e, -x0 * e, y1 * e, -x1 * e, y1 * e], k);
    if (faces.includes('d')) g.quad(m, W(x1, y0, z1), W(x1, y0, z0), W(x1, y1, z0), W(x1, y1, z1), this.d(1, 0, 0), [-z1 * e, y0 * e, -z0 * e, y0 * e, -z0 * e, y1 * e, -z1 * e, y1 * e], k);
    if (faces.includes('e')) g.quad(m, W(x0, y0, z0), W(x0, y0, z1), W(x0, y1, z1), W(x0, y1, z0), this.d(-1, 0, 0), [z0 * e, y0 * e, z1 * e, y0 * e, z1 * e, y1 * e, z0 * e, y1 * e], k);
    if (faces.includes('c')) g.quad(m, W(x0, y1, z1), W(x1, y1, z1), W(x1, y1, z0), W(x0, y1, z0), [0, 1, 0], [x0 * e, -z1 * e, x1 * e, -z1 * e, x1 * e, -z0 * e, x0 * e, -z0 * e], k);
    if (faces.includes('b')) g.quad(m, W(x0, y0, z0), W(x1, y0, z0), W(x1, y0, z1), W(x0, y0, z1), [0, -1, 0], [x0 * e, z0 * e, x1 * e, z0 * e, x1 * e, z1 * e, x0 * e, z1 * e], k);
  }
  // face do atlas de fachada (i = célula 0..15); lado f,t,d,e; rep = repetições na largura
  fa(i, x, y, z, w, h, lado = 'f', cr, m = 'fachada') {
    const k = cor(cr), a = (i % 4) / 4 + .002, b = a + .246, t = 1 - (i >> 2) / 4 - .002, s = t - .246; this.painel(m, x, y, z, w, h, lado, [a, s, b, s, b, t, a, t], k);
  }
  placa(i, x, y, z, w, h, lado = 'f') { const a = (i % 2) / 2 + .001, b = a + .498, t = 1 - (i >> 1) / 16 - .001, s = t - .0605; this.painel('placa', x, y, z, w, h, lado, [a, s, b, s, b, t, a, t], [1.2, 1.2, 1.2]); }
  painel(m, x, y, z, w, h, lado, uv, k) {
    let ax = 1, az = 0, n; if (lado == 'f') { n = [0, 0, 1]; } else if (lado == 't') { ax = -1; n = [0, 0, -1]; } else if (lado == 'd') { ax = 0; az = -1; n = [1, 0, 0]; } else { ax = 0; az = 1; n = [-1, 0, 0]; }
    const p = (s, q) => this.w(x + ax * s, y + q, z + az * s); this.g.quad(m, p(-w / 2, 0), p(w / 2, 0), p(w / 2, h), p(-w / 2, h), this.d(...n), uv, k);
  }
  // água de telhado: beiral em (x0..x1, y0, z0) subindo até (y1, z1)
  agua(m, x0, x1, y0, z0, y1, z1, cr) { const k = cor(cr), e = ESC[m] || 1, l = Math.hypot(y1 - y0, z1 - z0), s = Math.sign(z0 - z1), n = this.d(0, Math.abs(z1 - z0) / l, s * Math.abs(y1 - y0) / l), a = s > 0 ? x0 : x1, b = s > 0 ? x1 : x0; this.g.quad(m, this.w(a, y0, z0), this.w(b, y0, z0), this.w(b, y1, z1), this.w(a, y1, z1), n, [0, 0, (x1 - x0) * e, 0, (x1 - x0) * e, l * e, 0, l * e], k); this.g.quad(m, this.w(b, y0 - .07, z0), this.w(a, y0 - .07, z0), this.w(a, y1 - .07, z1), this.w(b, y1 - .07, z1), n.map(v => -v), [0, 0, 1, 0, 1, 1, 0, 1], k.map(v => v * .45)); }
  tri(m, a, b, c, n, cr) { const e = ESC[m] || 1, k = cor(cr), f = p => [(Math.abs(n[0]) > .5 ? p[2] : p[0]) * e, p[1] * e]; this.g.quad(m, this.w(...a), this.w(...b), this.w(...c), this.w(...c), this.d(...n), [...f(a), ...f(b), ...f(c), ...f(c)], k); }
  // cilindro vertical
  cil(m, x, y, z, r0, r1, h, n = 8, cr, tampa = true) { const k = cor(cr), e = ESC[m] || 1; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, P = (t, r, q) => this.w(x + Math.sin(t) * r, y + q, z + Math.cos(t) * r), mid = (a + b) / 2; this.g.quad(m, P(a, r0, 0), P(b, r0, 0), P(b, r1, h), P(a, r1, h), this.d(Math.sin(mid), 0, Math.cos(mid)), [i / n * 2, 0, (i + 1) / n * 2, 0, (i + 1) / n * 2, h * e, i / n * 2, h * e], k); if (tampa) this.g.quad(m, P(a, r1, h), P(b, r1, h), this.w(x, y + h, z), this.w(x, y + h, z), [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], k); } }
  // barra entre dois pontos
  barra(m, a, b, r, cr) { const A = this.w(...a), B = this.w(...b), k = cor(cr), d = new T.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]), l = d.length(); d.normalize(); const s = Math.abs(d.y) > .9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0), u = s.cross(d).normalize(), v = d.clone().cross(u); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + .785, q = t + Math.PI / 2, P = (o, t) => [o[0] + (u.x * Math.cos(t) + v.x * Math.sin(t)) * r, o[1] + (u.y * Math.cos(t) + v.y * Math.sin(t)) * r, o[2] + (u.z * Math.cos(t) + v.z * Math.sin(t)) * r], mm = (t + q) / 2; this.g.quad(m, P(A, t), P(A, q), P(B, q), P(B, t), [u.x * Math.cos(mm) + v.x * Math.sin(mm), u.y * Math.cos(mm) + v.y * Math.sin(mm), u.z * Math.cos(mm) + v.z * Math.sin(mm)], [0, 0, 1, 0, 1, l, 0, l], k); } }
  bloq(x0, z0, x1, z1, y0, y1) { const p = this.w((x0 + x1) / 2, 0, (z0 + z1) / 2); this.col.add(p[0], p[2], Math.abs(x1 - x0) / 2, Math.abs(z1 - z0) / 2, this.r, this.y + y0, this.y + y1); }
}
