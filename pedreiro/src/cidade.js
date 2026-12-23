import * as T from 'three';
import { NU, NV, AVU, AVV, U, V, BU, BV, meia, corr, blocoU, blocoV, px, pz, H, solo, aplainar, plataforma, frente, normalSolo, CALC } from './terreno.js';
import { Geo, Pincel } from './geo.js';
import { M, PLACAS } from './materiais.js';
import { rng, clamp } from './util.js';
import { Colisoes } from './colisao.js';
import { casca, registrar } from './interiores.js';

export const col = new Colisoes();
export const POI = [];          // lugares com que dá para interagir
export const LOTES_OBRA = [];   // terrenos das obras
export const VAGAS = [];        // carros estacionados
export const LAMPADAS = [];     // luzes de rua
export const chunks = [];
export const mapa = [];         // retângulos do minimapa
const TINTAS = ['#e9c46a', '#f0dcae', '#e6e1d3', '#7fb3c8', '#9cc59a', '#d98f6c', '#c9665a', '#dfa7a0', '#b9c8a0', '#efe9dc', '#86a9b8', '#e0b04a', '#cfd6d8', '#a8553f', '#d9c9a4', '#6f9f8f'];
const ESPEC = {}; // blocos especiais: 'i,j' -> [esquerda, direita] ou [inteiro]
const esp = (i, j, ...f) => ESPEC[i + ',' + j] = f;
esp(6, 7, 'praca'); esp(7, 7, 'concessionaria', 'posto'); esp(6, 8, 'supermercado'); esp(7, 8, 'upa', 'hotel'); esp(4, 9, 'deposito', 'oficina'); esp(9, 6, 'campo'); esp(4, 5, 'escola'); esp(10, 10, 'praca2'); esp(2, 7, 'posto', 'deposito'); esp(11, 7, 'supermercado'); esp(8, 12, 'campo'); esp(5, 2, 'praca2'); esp(11, 3, 'escola'); esp(2, 12, 'praca');
// quarteirões com terreno de obra: bloco, fila (0 = rua de cima, 1 = de baixo), lote inicial
const OBRAS = [[5, 9, 0, 3], [6, 9, 1, 4], [5, 6, 1, 2], [8, 8, 1, 4], [3, 7, 0, 3], [8, 5, 0, 2]];
const CASA_JOGADOR = [5, 9, 1, 4];
const centro = (i, j) => { const [a, b] = blocoU(i), [c, d] = blocoV(j); return [(a + b) / 2, (c + d) / 2]; };
for (const k in ESPEC) { const [i, j] = k.split(',').map(Number), [u, v] = centro(i, j); aplainar(px(u, v), pz(u, v), 62, 190); }
for (const [i, j, f, l] of OBRAS) { const [a] = blocoU(i), [c, d] = blocoV(j), u = a + 2 + 12 * (l + 1), v = f ? d - 12 : c + 12; aplainar(px(u, v), pz(u, v), 16, 95); }

const zonaCentro = (u, v) => Math.hypot(u / 1.2, v);

export function gerarCidade(cena, progresso) {
  const passos = []; for (let j = 0; j < NV; j += 2) for (let i = 0; i < NU; i += 2) passos.push([i, j]);
  prepararPlataformas();
  let k = 0; return new Promise(ok => { const f = () => { const t = performance.now(); while (k < passos.length && performance.now() - t < 40) { chunk(cena, ...passos[k++]); } progresso(k / passos.length); k < passos.length ? setTimeout(f) : (entorno(cena), ok()); }; f(); });
}
const PLATS = {};
const LOJAS = {}, comuns = PLACAS.map((q, i) => i).filter(i => i < 24); let nLoja = 0;
function ehLoja(i, j, f, l) { if (ESPEC[i + ',' + j] || CASA_JOGADOR.join() === [i, j, f, l].join() || OBRAS.some(o => o[0] === i && o[1] === j && o[2] === f && (o[3] === l || o[3] + 1 === l))) return null; const [a, b] = blocoU(i), [c, d] = blocoV(j), D0 = zonaCentro((a + b) / 2, (c + d) / 2), r = rng(i * 7919 + j * 104729 + f * 331 + l * 31 + 5), h = r(); const naAv = (f ? j + 1 : j) === AVV, esqAv = (l === 0 && i === AVU) || (l === 7 && i + 1 === AVU); return naAv || esqAv || (D0 < 230 ? h < .42 : (l === 0 || l === 7) && h < .3) ? r : null; }
export const pisos = new Map();
function prepararPlataformas() {
  const faz = (chave, u, v, lado, hx, D, b) => { const f = frente(u, v, lado), cx = f.x - Math.sin(f.r) * D / 2, cz = f.z - Math.cos(f.r) * D / 2, y = H(f.x, f.z); plataforma({ x: cx, z: cz, y, r: f.r, hx, hz: D / 2 - .1, b }); PLATS[chave] = { ...f, y: y + CALC }; };
  for (const k in ESPEC) { const [i, j] = k.split(',').map(Number), [a, b] = blocoU(i), [c, d] = blocoV(j), l = ESPEC[k]; const lado = j < AVV ? 1 : -1, v = lado > 0 ? d : c; l.length == 1 ? faz(k + 0, (a + b) / 2, v, lado, 44, 43, 4) : l.forEach((_, n) => faz(k + n, a + 26 + n * 48, v, lado, 21, 43, 3.5)); }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) for (let f = 0; f < 2; f++) for (let l = 0; l < 8; l++) { const r = ehLoja(i, j, f, l); if (!r) continue; const [a] = blocoU(i), [c, d] = blocoV(j), id = comuns[nLoja++ % comuns.length], D = r.entre(14, 19), F = frente(a + 2 + 12 * (l + .5), f ? d : c, f ? 1 : -1), y = H(F.x, F.z), P = { x: F.x - Math.sin(F.r) * (D / 2 + .1), z: F.z - Math.cos(F.r) * (D / 2 + .1), y, r: F.r, hx: 5.93, hz: D / 2, b: .04 }; plataforma(P); LOJAS[[i, j, f, l]] = { id, D, r }; const k = i + ',' + j; pisos.has(k) ? pisos.get(k).push(P) : pisos.set(k, [P]); }
  OBRAS.forEach(([i, j, f, l], n) => { const [a] = blocoU(i), [c, d] = blocoV(j); faz('obra' + n, a + 2 + 12 * (l + 1), f ? d : c, f ? 1 : -1, 11.2, 23, 1.6); const P = PLATS['obra' + n]; LOTES_OBRA.push({ x: P.x, z: P.z, y: P.y, r: P.r, larg: 22, prof: 22 }); });
}
// ---------- chão ----------
function faixa(g, us, vs, m, dy, plano) {
  const nu = us.length, nv = vs.length, b = g.buf(m), o = b.p.length / 3, e = { asfalto: .3, calcada: .4, terra: .2, grama: .15 }[m] || .3, n = [0, 1, 0];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const x = px(us[i], vs[j]), z = pz(us[i], vs[j]); normalSolo(x, z, n); b.p.push(x, solo(x, z, 1) + dy, z); b.n.push(...n); b.t.push(us[i] * e, -vs[j] * e); b.c.push(1, 1, 1); }
  for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) { const a = o + j * nu + i; b.i.push(a, a + nu, a + 1, a + 1, a + nu, a + nu + 1); }
}
// chão do quarteirão recortado em volta do piso das lojas
function chaoLote(g, us, vs, m, dy, L) {
  const e = { terra: .2, grama: .15 }[m], b = g.buf(m), n = [0, 1, 0], pt = (u, v) => [px(u, v), pz(u, v), u, v];
  const poe = P => { const o = b.p.length / 3; for (const [x, z, u, v] of P) { let X = x, Z = z; for (const q of L) { const c = Math.cos(q.r), s = Math.sin(q.r), A = (x - q.x) * c - (z - q.z) * s, B = (x - q.x) * s + (z - q.z) * c; if (Math.abs(A) < q.hx + .05 && Math.abs(B) < q.hz + .05) { const da = q.hx + .06 - Math.abs(A), db = q.hz + .06 - Math.abs(B); let a = A, d = B; if (da < db) a = Math.sign(A) * (q.hx + .06); else d = Math.sign(B) * (q.hz + .06); X = q.x + a * c + d * s; Z = q.z - a * s + d * c; } } normalSolo(X, Z, n); b.p.push(x, solo(X, Z, 1) + dy, z); b.n.push(...n); b.t.push(u * e, -v * e); b.c.push(1, 1, 1); } for (let i = 1; i < P.length - 1; i++) b.i.push(o, o + i, o + i + 1); };
  const corta = (P, k) => { if (P.length < 3) return; if (k >= L.length) return poe(P); const q = L[k], R = Math.hypot(q.hx, q.hz) + 6; if (Math.hypot(P[0][0] - q.x, P[0][1] - q.z) > R) return corta(P, k + 1); const c = Math.cos(q.r), s = Math.sin(q.r); let dentro = P; for (const [A, B, D] of [[1, 0, q.hx], [-1, 0, q.hx], [0, 1, q.hz], [0, -1, q.hz]]) { const f = p => ((p[0] - q.x) * c - (p[1] - q.z) * s) * A + ((p[0] - q.x) * s + (p[1] - q.z) * c) * B - D, I = [], O = []; for (let i = 0; i < dentro.length; i++) { const a = dentro[i], b_ = dentro[(i + 1) % dentro.length], fa = f(a), fb = f(b_); (fa <= 0 ? I : O).push(a); if (fa * fb < 0) { const t = fa / (fa - fb), M_ = a.map((v, n) => v + (b_[n] - v) * t); I.push(M_); O.push(M_); } } if (O.length > 2) corta(O, k + 1); if (I.length < 3) return; dentro = I; } };
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) { const a = pt(us[i], vs[j]), c = pt(us[i + 1], vs[j]), d = pt(us[i + 1], vs[j + 1]), f = pt(us[i], vs[j + 1]); corta([a, f, d], 0); corta([a, d, c], 0); }
}
const amostra = (a, b, s) => { const n = Math.max(1, Math.round((b - a) / s)), r = []; for (let i = 0; i <= n; i++) r.push(a + (b - a) * i / n); return r; };
function guia(g, u0, v0, u1, v1, dir) { // meio-fio
  const n = Math.max(1, Math.round(Math.hypot(u1 - u0, v1 - v0) / 5)); for (let i = 0; i < n; i++) { const p = t => { const u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t, x = px(u, v), z = pz(u, v); return [x, solo(x, z, 1), z]; }, a = p(i / n), b = p((i + 1) / n), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), k = [.95, .95, .92]; const A = a, B = b, nn = [-dz / l * dir, 0, dx / l * dir]; const q = dir > 0 ? [A, B] : [B, A]; g.quad('concreto', [q[0][0], q[0][1] - .05, q[0][2]], [q[1][0], q[1][1] - .05, q[1][2]], [q[1][0], q[1][1] + CALC, q[1][2]], [q[0][0], q[0][1] + CALC, q[0][2]], nn, [0, 0, l * .4, 0, l * .4, .08, 0, .08], k); }
}
function risca(g, u0, v0, u1, v1, w, cr) { // faixa pintada no asfalto
  const n = Math.max(1, Math.round(Math.hypot(u1 - u0, v1 - v0) / 4)), hor = Math.abs(u1 - u0) > Math.abs(v1 - v0); for (let i = 0; i < n; i++) { const P = (t, s) => { const u = u0 + (u1 - u0) * t + (hor ? 0 : s), v = v0 + (v1 - v0) * t + (hor ? s : 0), x = px(u, v), z = pz(u, v); return [x, solo(x, z, 1) + .02, z]; }, t0 = i / n, t1 = (i + 1) / n; const Q = hor ? [P(t0, w / 2), P(t1, w / 2), P(t1, -w / 2), P(t0, -w / 2)] : [P(t0, -w / 2), P(t1, -w / 2), P(t1, w / 2), P(t0, w / 2)]; if (hor ? u1 < u0 : v1 > v0) Q.reverse(); g.quad('tinta', ...Q, [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], cr); }
}
const BR = [.95, .95, .92], AM = [.95, .68, .1];
function ruas(g, d, i, j, r, pr) {
  const avu = i === AVU, avv = j === AVV, u = U[i], v = V[j], hu = meia(avu), hv = meia(avv), cu = corr(avu), cv = corr(avv);
  const ub = i < NU ? blocoU(i) : null, vb = j < NV ? blocoV(j) : null;
  faixa(g, amostra(u - cu, u + cu, 4), amostra(v - cv, v + cv, 4), 'asfalto', 0); // cruzamento
  // cantos da calçada
  for (const su of [-1, 1]) for (const sv of [-1, 1]) { const a = u + su * hu, b = u + su * cu, c = v + sv * hv, e = v + sv * cv; faixa(g, amostra(Math.min(a, b), Math.max(a, b), 3), amostra(Math.min(c, e), Math.max(c, e), 3), 'calcada', CALC); guia(g, a, c, a, e, su * sv > 0 ? 1 : -1); guia(g, a, c, b, c, su * sv > 0 ? -1 : 1); }
  const trecho = (hor, a, b, cen, h, c, av) => {
    const L = amostra(a, b, 5), X = (s, m, dy) => hor ? faixa(g, L, s, m, dy) : faixa(g, s, L, m, dy), G = (off, dir) => hor ? guia(g, a, cen + off, b, cen + off, dir) : guia(g, cen + off, a, cen + off, b, -dir), K = (o, a, b, w, cr) => hor ? risca(d, a, cen + o, b, cen + o, w, cr) : risca(d, cen + o, a, cen + o, b, w, cr);
    X([cen - h, cen - h / 2, cen, cen + h / 2, cen + h], 'asfalto', 0); X([cen - c, cen - h], 'calcada', CALC); X([cen + h, cen + c], 'calcada', CALC); G(h, -1); G(-h, 1);
    if (av) { X([cen - 1.3, cen + 1.3], 'grama', CALC); G(1.3, 1); G(-1.3, -1); for (const s of [-1, 1]) for (let q = a + 3; q < b - 3; q += 8) K(s * 5.5, q, q + 3.5, .13, BR); for (const s of [-1, 1]) for (const e of [a - .6, b - 2.2]) for (let o = 2; o < 9.4; o += .95) K(s * o, e, e + 2.8, .5, BR); }
    else { for (let q = a + 5; q < b - 5; q += 7) K(0, q, q + 3, .12, AM); for (const [e, s] of [[a + 1, -1], [b - 1.4, 1]]) for (let o = .4; o < 4.3; o += .55) K(o * s * (hor ? 1 : -1), e, e + .4, .55, BR); }
    // postes, lâmpadas e árvores
    const esp = 33, nP = Math.floor((b - a) / esp); let ant = null;
    for (let n = 0; n <= nP; n++) { const q = a + 1 + n * esp, off = av ? 0 : (c - .5), uu = hor ? q : cen + off, vv = hor ? cen + off : q; if (q > b) continue; const x = px(uu, vv), z = pz(uu, vv), y = solo(x, z), p = new Pincel(d, x, y, z, hor ? 0 : Math.PI / 2, col); poste(p, av, !av && n === 1 && r() < .5); ant = [x, y, z]; pr.fios.push([hor ? 'h' + i + ',' + j : 'v' + i + ',' + j, x, y, z, av]); }
    for (let q = a + 9; q < b - 4; q += r.entre(9, 17)) { if (av) { const uu = hor ? q : cen, vv = hor ? cen : q; pr.add('palmeira', uu, vv, r.entre(.85, 1.2), r() * 6); } else if (r() < .62) { const o = -(c - .7), uu = hor ? q : cen + o, vv = hor ? cen + o : q; pr.add(r() < .14 ? 'ipe' : 'arvore', uu, vv, r.entre(.55, .85), r() * 6); } }
    // carros parados
    if (!av) for (let q = a + 9; q < b - 9; q += r.entre(7, 26)) { const s = r() < .5 ? 1 : -1, uu = hor ? q : cen + s * 3.65, vv = hor ? cen + s * 3.65 : q, w = .5, x = px(uu, vv), z = pz(uu, vv), dx = px(uu + (hor ? w : 0), vv + (hor ? 0 : w)) - x, dz = pz(uu + (hor ? w : 0), vv + (hor ? 0 : w)) - z; if (r() < .45) VAGAS.push({ x, z, r: Math.atan2(dx, dz) + ((hor ? s > 0 : s < 0) ? 0 : Math.PI), tipo: r.um(['hatch', 'hatch', 'sedan', 'sedan', 'suv', 'pickup', 'furgao', 'onix', 'onix', 'gol_bolinha', 'gol_bolinha', 'gol_quadrado', 'uno', 'uno', 'saveiro', 'ranger', 'amarok', 'kombi', 'fan160', 'cg150', 'bros160']), cor: Math.floor(r() * 12) }); }
  };
  if (ub) trecho(true, ub[0] + (0), ub[1], v, hv, cv, avv);
  if (vb) trecho(false, vb[0], vb[1], u, hu, cu, avu);
}
function poste(p, av, trafo) {
  const h = av ? 9.5 : 8.6; p.cil('concreto', 0, 0, 0, .15, .1, h, 7, '#c9c6be'); p.bloq(-.15, -.15, .15, .15, 0, h);
  const L = av ? [-1, 1] : [-1]; for (const s of L) { p.barra('metal', [0, h - .9, 0], [0, h - .4, s * 2.1], .035, '#999'); p.cx('metal', -.12, h - .47, s * 2.1 - .3, .12, h - .37, s * 2.1 + .3, '#777', 'ftdec'); p.cx('luz', -.09, h - .5, s * 2.1 - .26, .09, h - .47, s * 2.1 + .26, '#fff3d8', 'b'); const w = p.w(0, h - .5, s * 2.1); LAMPADAS.push(w); }
  if (!av) { p.cx('madeira', -.06, h - .35, -1, .06, h - .23, 1, '#8a7a66', 'ftdecb'); for (const z of [-.85, -.35, .35, .85]) p.cil('liso', 0, h - .23, z, .05, .035, .16, 6, '#6d3b28'); p.cx('fosco', -.05, h - 2.1, .12, .05, h - 1.75, .22, '#222'); }
  if (trafo) { p.cil('metal', 0, h - 3.2, .42, .3, .3, .85, 12, '#8d9494'); }
}
// ---------- pequenos modelos ----------
const caixaDagua = (p, x, y, z) => p.cil('liso', x, y, z, .62, .78, .95, 14, '#2a5f9e');
const jan = (r, v) => v ?? (r() < .3 ? 12 : r() < .5 ? 0 : 1);
function muroFrente(p, W, h, cr, r, opt = {}) {
  const x0 = -W / 2 + .05, x1 = W / 2 - .05, gx = opt.gx ?? -W / 2 + 1, gw = 3, m = cr ? 'reboco' : 'tijolo', c = cr || '#fff';
  for (const [a, b] of [[x0, gx], [gx + gw, x1]]) { if (b - a < .2) continue; p.cx(m, a, -1.6, -.16, b, h, 0, c, 'ftde'); p.cx('concreto', a - .03, h, -.2, b + .03, h + .06, .04, '#ddd', 'ftdec'); p.bloq(a, -.16, b, 0, -1.6, h); }
  p.fa(opt.pg ?? r.um([8, 9, 9]), gx + gw / 2, .05, -.08, gw, h + .1, 'f', r.um(['#ffffff', '#8fa2b5', '#7d5b46', '#4e5b52'])); p.bloq(gx, -.12, gx + gw, -.04, 0, h);
}
const lateral = (p, W, D, h, cr) => { const m = cr ? 'reboco' : 'tijolo', c = cr || '#fff'; p.cx(m, W / 2 - .08, -3, -D, W / 2 + .06, h, 0, c, 'ftdec'); p.bloq(W / 2 - .08, -D, W / 2 + .06, 0, -3, h); };
function casaTelha(p, r, W, cr) {
  const w = W - 2.2, d = r.entre(8, 11), h = 2.9, z = -r.entre(3.2, 5), cum = h + d / 2 * .48, x0 = -w / 2, x1 = w / 2, pr = r.um(['#7a3b2a', '#54616b', cr, '#8c7a5a']);
  p.cx('reboco', x0, -3.5, z - d, x1, h, z, cr, 'ftde'); p.cx('reboco', x0 - .012, 0, z - d, x1 + .012, .42, z + .012, pr, 'fde'); p.bloq(x0, z - d, x1, z, -3.5, h + .2);
  p.tri('reboco', [x1, h, z], [x1, h, z - d], [x1, cum, z - d / 2], [1, 0, 0], cr); p.tri('reboco', [x0, h, z - d], [x0, h, z], [x0, cum, z - d / 2], [-1, 0, 0], cr);
  const o = .55, k = .48; p.agua('telha', x0 - .4, x1 + .4, h - o * k + .08, z + o, cum + .08, z - d / 2, r.um(['#fff', '#e8d8cc', '#d8c0b0'])); p.agua('telha', x0 - .4, x1 + .4, h - o * k + .08, z - d - o, cum + .08, z - d / 2, '#eee');
  p.barra('telha', [x0 - .4, cum + .1, z - d / 2], [x1 + .4, cum + .1, z - d / 2], .14, '#d9a48c');
  const px_ = r() < .5 ? 0 : w * .28; p.fa(r.um([4, 5, 7, 4]), px_, 0, z + .02, .95, 2.15); const a = r.um([0, 12, 1, 2]); for (const x of [-w / 2 + 1.5, px_ > .5 ? -.4 : w / 2 - 1.5]) { p.fa(a, x, 1, z + .02, 1.5, 1.15); p.cx('concreto', x - .82, .92, z, x + .82, 1, z + .12, '#ddd', 'fcdeb'); }
  p.fa(1, x1 + .02, 1.2, z - d * .35, 1.2, 1, 'd'); p.fa(1, x0 - .02, 1.2, z - d * .6, 1, .8, 'e'); if (r() < .3) caixaDagua(p, 0, cum - .1, z - d / 2);
}
function casaVaranda(p, r, W, cr) {
  const w = W - 1.6, d = 8.5, z = -5.6, h = 3, x0 = -w / 2, x1 = w / 2, cum = h + d / 2 * .46, az = r.um(['#2a5596', '#7a2f24', '#2d6b4a', '#6b4a2c']);
  p.cx('piso', x0 - .2, -3, z - d, x1 + .2, .3, z + 2.4, '#ffffff', 'ftdec'); const q = p.sub(0, .3, 0);
  q.cx('reboco', x0, 0, z - d, x1, h, z, cr, 'ftde'); q.cx('reboco', x0 - .012, 0, z - d, x1 + .012, .55, z + .012, az, 'fde'); q.bloq(x0, z - d, x1, z, -3, h + .2); p.bloq(x0 - .2, z - d, x1 + .2, z + 2.4, -3, .3);
  q.tri('reboco', [x1, h, z], [x1, h, z - d], [x1, cum, z - d / 2], [1, 0, 0], cr); q.tri('reboco', [x0, h, z - d], [x0, h, z], [x0, cum, z - d / 2], [-1, 0, 0], cr);
  q.agua('telha', x0 - .4, x1 + .4, h - .2, z + .5, cum + .08, z - d / 2, '#fff'); q.agua('telha', x0 - .4, x1 + .4, h - .2, z - d - .5, cum + .08, z - d / 2, '#eee'); q.agua('telha', x0 - .4, x1 + .4, h - 1, z + 2.7, h - .15, z + .1, '#fff'); q.barra('telha', [x0 - .4, cum + .1, z - d / 2], [x1 + .4, cum + .1, z - d / 2], .14, '#d9a48c');
  for (let i = 0; i < 5; i++) { const x = x0 + .1 + i * (w - .2) / 4; q.cx('madeira', x - .08, 0, z + 2.05, x + .08, h - .85, z + 2.21, '#c49a70'); } q.cx('madeira', x0 - .1, h - .95, z + 2.03, x1 + .1, h - .8, z + 2.23, '#c49a70', 'ftbde');
  q.fa(7, -.4, 0, z + .02, 1, 2.2, 'f', az); for (const x of [-w / 2 + 1.6, w / 2 - 1.6]) q.fa(2, x, .9, z + .02, 1.5, 1.25, 'f', '#fff'); q.fa(1, x1 + .02, 1, z - 3, 1.3, 1.1, 'd');
}
function sobrado(p, r, W, cr) {
  const w = W - r.entre(1, 3), d = r.entre(9, 13), z = -r.entre(1.6, 3.4), x0 = -w / 2, x1 = w / 2, h = 2.95, cru = r() < .55, m2 = cru ? 'tijolo' : 'reboco', c2 = cru ? '#fff' : cr;
  p.cx('reboco', x0, -3.5, z - d, x1, h, z, cr, 'ftde'); p.cx('concreto', x0 - .12, h, z - d - .1, x1 + .12, h + .18, z + 1.1, '#cfccc4', 'ftdecb');
  const u = p.sub(0, h + .18, 0); u.cx(m2, x0, 0, z - d, x1, 2.8, z, c2, 'ftde'); for (const x of [x0, x1 - .2]) u.cx('concreto', x - .015, 0, z - .2, x + .215, 2.8, z + .015, '#cfccc4', 'fde'); u.cx('concreto', x0 - .1, 2.8, z - d - .1, x1 + .1, 2.95, z + .75, '#cfccc4', 'ftdecb'); p.bloq(x0, z - d, x1, z, -3.5, h + 3.15);
  p.fa(r.um([8, 10, 8]), x0 + 1.9, 0, z + .02, 2.9, 2.4, 'f', r.um(['#fff', '#b9c4cc', '#8a6a52'])); p.fa(r.um([5, 4]), x1 - 1.0, 0, z + .02, .9, 2.1); if (w > 7) p.fa(jan(r), x1 - 2.8, 1.05, z + .02, 1.3, 1.1);
  u.fa(jan(r), x0 + 1.8, .95, z + .02, 1.6, 1.15); u.fa(r.um([6, 5]), x1 - 1.9, 0, z + .02, 1.3, 2.15); u.fa(1, x1 + .02, 1, z - d * .4, 1.2, 1.1, 'd'); u.fa(1, x0 - .02, 1, z - d * .5, 1, 1, 'e');
  for (const y of [.5, 1]) u.barra('metal', [x0 - .08, y, z + 1.05], [x1 + .08, y, z + 1.05], .02, '#eee'); u.fa(14, 0, 0, z + 1.05, w, 1.0, 'f', '#fff');
  const t = u.sub(0, 2.95, 0); if (cru) for (const x of [x0 + .15, 0, x1 - .15]) for (const q of [z - .15, z - d + .15]) for (const [a, b] of [[-.05, -.05], [.05, .05], [.05, -.05]]) t.barra('metal', [x + a, 0, q + b], [x + a * 1.6, .75, q + b], .009, '#8b4a2b'); t.cx('concreto', x1 - 2.2, 0, z - d + .5, x1 - .6, .9, z - d + 2.1, '#bbb', 'ftdec'); caixaDagua(t, x1 - 1.4, .9, z - d + 1.3);
}
function moderna(p, r, W) {
  const w = W - 1.4, z = -4.5, d = 11, x0 = -w / 2, x1 = w / 2, br = r.um(['#f1f0ec', '#e4e2dc', '#d8d8d6']), cz = '#54585b';
  p.cx('reboco', x0, -3.5, z - d, x1 - 3.6, 3, z, br, 'ftde'); p.cx('reboco', x1 - 3.6, -3.5, z - d, x1, 3, z - 5, cz, 'ftde'); p.cx('concreto', x0 - .1, 3, z - d, x1 + .1, 3.25, z + 1, br, 'ftdecb'); p.cx('reboco', x1 - .25, 0, z + .7, x1, 3, z + .95, br);
  const u = p.sub(0, 3.25, 0); u.cx('reboco', x0 + 1.2, 0, z - d + 2, x1, 3, z + .8, br, 'ftde'); u.cx('reboco', x0 + 1.1, 3, z - d + 1.9, x1 + .1, 3.45, z + .95, cz, 'ftdecb'); p.bloq(x0, z - d, x1 - 3.6, z, -3.5, 6.6); p.bloq(x1 - 3.6, z - d, x1, z - 5, -3.5, 6.6); p.bloq(x1 - .25, z + .7, x1, z + .95, 0, 3);
  p.fa(4, x0 + 1.1, 0, z + .02, 1.2, 2.5); p.fa(1, x0 + 3.9, .3, z + .02, 2.6, 2.2, 'f', '#777'); p.fa(8, x1 - 1.9, 0, z - 4.98, 3.1, 2.6, 'f', '#666'); u.fa(1, -.2, .1, z + .82, 3.2, 2.4, 'f', '#777'); u.fa(r() < .5 ? 3 : 1, x1 - 1.7, .9, z + .82, 2, 1.5, 'f', '#888'); u.cx('madeira', 1.5, 0, z + .8, 2.4, 3, z + .86, '#d08a50', 'fde'); u.painel('vidro', -.2, 0, z + 1.15, 3.6, 1, 'f', [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
}
function vazio(p, r, W, D, pr) { p.cx('reboco', -W / 2 + .1, -1, -.14, W / 2 - .1, .5, 0, '#cfc8b8', 'ftdec'); p.bloq(-W / 2, -.14, W / 2, 0, -1, .5); p.placa(31, 0, .9, -.05, 2.2, .6); for (const x of [-1, 1]) p.cx('madeira', x - .04, 0, -.12, x + .04, 1.5, -.06, '#bbb'); for (let i = 0; i < 26; i++) { const w = p.w(r.entre(-W / 2 + 1, W / 2 - 1), 0, -r.entre(1.5, D - 1)); pr.addW('capim', w[0], w[2], r.entre(1, 2.2), r() * 6); } if (r() < .5) { const w = p.w(r.entre(-3, 3), 0, -14); pr.addW('arvore', w[0], w[2], 1.1, 1); } }
function comercio(p, r, W, andares, esq, pr, lj) {
  const id = lj.id, [nome, bg, , tipo] = PLACAS[id], w = W - .1, d = lj.D, x0 = -w / 2, x1 = w / 2, cr = r.um(TINTAS), h = 3.6, z = -.1;
  if (tipo === 'igreja') { casca(p, x0, x1, z - d, z, 6, '#e9e5da', [{ x: 0, w: 2.2, y0: 0, y1: 2.8, porta: 1 }, { x: -4, w: 1.1, y0: 1.2, y1: 3.8 }, { x: 4, w: 1.1, y0: 1.2, y1: 3.8 }]); registrar(p.sub(0, .02, z), 'igreja', nome, w, d, 6, id * 77 + Math.floor(Math.abs(p.x))); p.agua('telha', x0 - .2, x1 + .2, 6, z + .2, 8.4, z - d / 2, '#fff'); p.agua('telha', x0 - .2, x1 + .2, 6, z - d - .2, 8.4, z - d / 2, '#fff'); p.placa(id, 0, 4.2, .02, 8, 1); for (const s of [-1, 1]) p.tri('reboco', [s * w / 2, 6, s > 0 ? z : z - d], [s * w / 2, 6, s > 0 ? z - d : z], [s * w / 2, 8.4, z - d / 2], [s, 0, 0], '#e9e5da'); return; }
  const food = ['lanche', 'padaria'].includes(tipo), aberto = true, larga = tipo === 'oficina', pxr = .35, pw = larga ? 3.4 : 1.5;
  casca(p, x0, x1, z - d, z, h, cr, [{ x: pxr, w: pw, y0: 0, y1: 2.6, porta: 1 }, { x: (x0 + .4 + pxr - pw / 2 - .25) / 2, w: pxr - pw / 2 - .25 - x0 - .4, y0: .45, y1: 2.6 }, { x: (x1 - .4 + pxr + pw / 2 + .25) / 2, w: x1 - .4 - pxr - pw / 2 - .25, y0: .45, y1: 2.6 }], { cp: r.um(['#ffffff', '#f3e6cf', '#d9dfe2']), dentro: food ? '#f6ead2' : r.um(['#f4f2ec', '#e9eef0', '#f1ead8']) });
  const reg = registrar(p.sub(0, .02, z), tipo, nome, w, d, h, id * 131 + Math.floor(Math.abs(p.x * 7 + p.z)));
  p.placa(id, 0, 2.85, z + .1, w - .6, .85); p.cx('metal', -w / 2 + .3, 2.8, z, w / 2 - .3, 3.75, z + .09, bg, 'cbde');
  if (food || r() < .4) { const a = '#fff', L = 10; for (let i = 0; i < L; i++) { const xa = x0 + .3 + i * (w - .6) / L, xb = xa + (w - .6) / L; p.g.quad('fosco', p.w(xa, 2.35, z + 1.5), p.w(xb, 2.35, z + 1.5), p.w(xb, 2.8, z + .08), p.w(xa, 2.8, z + .08), p.d(0, .95, .3), [0, 0, 1, 0, 1, 1, 0, 1], i % 2 ? [1, 1, 1] : hex(bg)); p.g.quad('fosco', p.w(xb, 2.34, z + 1.5), p.w(xa, 2.34, z + 1.5), p.w(xa, 2.79, z + .08), p.w(xb, 2.79, z + .08), p.d(0, -.95, -.3), [0, 0, 1, 0, 1, 1, 0, 1], [.45, .45, .45]); } }
  if (food) for (const x of [-w / 3, w / 3]) mesa(p, x, .75, pr);
  let y = h; for (let a = 0; a < andares; a++) { p.cx('concreto', x0 - .02, y, z - d, x1 + .02, y + .16, z + .12, '#cfccc4', 'ftdeb'); y += .16; p.cx('reboco', x0, y, z - d, x1, y + 2.8, z, cr, 'ftde'); for (let i = 0; i < 4; i++) { const x = x0 + (i + .5) * w / 4; p.fa(jan(r, r() < .35 ? 3 : undefined), x, y + .95, z + .02, 1.5, 1.2); if (esq) p.fa(jan(r), esq * (w / 2 + .02), y + .95, z - 2 - i * 3, 1.5, 1.2, esq > 0 ? 'd' : 'e'); } if (r() < .5) p.cx('metal', x0 + 2.6, y + .5, z, x0 + 3.4, y + 1, z + .3, '#d8d8d4', 'fdec'); y += 2.8; }
  if (esq) { p.placa(id, esq * (w / 2 + .03), 2.85, z - d / 2, Math.min(9, d - 2), .8, esq > 0 ? 'd' : 'e'); for (let i = 0; i < 3; i++) p.fa(1, esq * (w / 2 + .02), 0, z - 2.6 - i * 4, 3, 2.6, esq > 0 ? 'd' : 'e'); }
  p.cx('reboco', x0, y, z - d, x1, y + .8, z, cr, 'ftde'); p.cx('concreto', x0 - .04, y + .8, z - d - .04, x1 + .04, y + .88, z + .04, '#ddd', 'ftdec'); p.cx('concreto', x0, y + .1, z - d, x1, y + .11, z, '#aaa', 'c'); caixaDagua(p, x1 - 2, y + .1, z - d + 2); p.bloq(x0, z - d, x1, z, h - .1, y + .88);
  POI.push({ tipo, nome, x: reg.x, z: reg.z, raio: 2.2, I: reg.I });
}
const hex = c => { const k = new T.Color(c); return [k.r, k.g, k.b]; };
function mesa(p, x, z, pr) { p.cil('liso', x, .7, z, .42, .42, .03, 12, '#f2c21a'); p.cil('metal', x, 0, z, .04, .04, .7, 6, '#ccc', false); for (const s of [-1, 1]) { const w = p.w(x + s * .72, 0, z); pr.addW('cadeira', w[0], w[2], 1, p.r + s * Math.PI / 2 * -1 + Math.PI); } p.bloq(x - .4, z - .4, x + .4, z + .4, 0, .75); }
function predio(p, r, W, n) {
  const w = W - 1.6, d = 15, z = -2.5, x0 = -w / 2, x1 = w / 2, cr = r.um(['#e8e2d2', '#d9d4c6', '#c7d0d2', '#e2c9a8', '#d8b49a', '#eeeae0']), c2 = r.um(['#8a5a44', '#4f6472', '#7a8a6a', '#a8553f', '#5c5c5c']), sac = r() < .6;
  p.cx('reboco', x0, -3.5, z - d, x1, 3.6, z, c2, 'ftde'); p.fa(6, 0, 0, z + .02, 2.4, 2.7); for (const s of [-1, 1]) p.fa(r.um([15, 8]), s * w * .33, .3, z + .02, w * .26, 2.4); p.cx('concreto', -2, 2.95, z, 2, 3.15, z + 1.8, '#ddd', 'ftdecb');
  let y = 3.6; for (let a = 0; a < n; a++) { p.cx('reboco', x0, y, z - d, x1, y + 2.9, z, cr, 'ftde'); p.cx('reboco', -w * .1, y, z, w * .1, y + 2.9, z + .12, c2, 'fde'); for (const s of [-1, 1]) { const x = s * w * .3; if (sac) { p.cx('concreto', x - 1.5, y - .08, z, x + 1.5, y + .06, z + 1.15, '#e8e4da', 'ftdecb'); p.painel('vidro', x, y + .06, z + 1.13, 3, .95, 'f', [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]); p.cx('metal', x - 1.5, y + 1, z + 1.1, x + 1.5, y + 1.05, z + 1.15, '#ddd'); p.fa(r() < .4 ? 3 : 1, x, y + .1, z + .02, 2.5, 2.2); } else p.fa(r() < .4 ? 3 : 1, x, y + .9, z + .02, 1.9, 1.35); } for (let i = 0; i < 4; i++) { const zz = z - 2 - i * 3.6, a1 = r() < .35 ? 3 : 1; p.fa(a1, x1 + .02, y + .95, zz, 1.4, 1.3, 'd'); p.fa(a1, x0 - .02, y + .95, zz, 1.4, 1.3, 'e'); } for (const x of [-w * .3, w * .3]) p.fa(1, x, y + .95, z - d - .02, 1.4, 1.3, 't'); y += 2.9; }
  p.cx('reboco', x0, y, z - d, x1, y + 1, z, cr, 'ftde'); p.cx('concreto', x0, y + .1, z - d, x1, y + .11, z, '#999', 'c'); p.cx('reboco', -2, y, z - d / 2 - 2, 2, y + 3, z - d / 2 + 2, c2, 'ftdec'); caixaDagua(p, 0, y + 3, z - d / 2); p.bloq(x0, z - d, x1, z, -3.5, y + 1); muroFrente(p, W, 1.6, cr, r, { gx: -1.5, pg: 14 });
}
// ---------- quarteirões especiais: p na frente, centro; largura W, fundo 43 ----------
const POSTO = (p, r, pr) => {
  p.cx('concreto', -21, -.4, -42, 21, .02, 0, '#d6d4cc', 'c'); const c = p.sub(0, 0, -12); for (const [x, z] of [[-8, -4], [8, -4], [-8, 4], [8, 4]]) { c.cil('metal', x, 0, z, .18, .18, 5, 10, '#f4f4f0', false); c.bloq(x - .2, z - .2, x + .2, z + .2, 0, 5); } c.cx('liso', -11, 5, -6.5, 11, 5.9, 6.5, '#0b7a44', 'ftde'); c.cx('liso', -11, 5, -6.5, 11, 5.9, 6.5, '#f4f4f0', 'cb'); c.cx('liso', -11.02, 5.55, -6.52, 11.02, 5.75, 6.52, '#ffe14a'); c.placa(26, 0, 5.03, 6.54, 7, .84); for (const x of [-6, 0, 6]) c.cx('luz', x - .6, 4.97, -.3, x + .6, 4.99, .3, '#fff', 'b');
  for (const x of [-4.5, 4.5]) for (const z of [-2.2, 2.2]) { c.cx('concreto', x - .6, 0, z - 1.3, x + .6, .18, z + 1.3, '#e8d24a', 'ftdec'); c.cx('liso', x - .3, .18, z - .5, x + .3, 1.9, z + .5, '#0b7a44'); c.cx('liso', x - .31, 1.1, z - .4, x + .31, 1.6, z + .4, '#101010', 'de'); c.bloq(x - .6, z - 1.3, x + .6, z + 1.3, 0, 1.9); }
  const l = p.sub(-6, 0, -31); casca(l, -8, 8, -9, 0, 3.6, '#f4f4f0', [{ x: 2, w: 1.6, y0: 0, y1: 2.6, porta: 1 }, { x: -3.3, w: 8.4, y0: .3, y1: 2.6 }, { x: 5.4, w: 4.4, y0: .3, y1: 2.6 }]); l.bloq(-8, -9, 8, 0, 3.4, 3.6); const lr = registrar(l.sub(0, .02, 0), 'mercado', 'Conveniência do Posto', 15.8, 9, 3.6, 91 + Math.floor(Math.abs(p.x))); l.cx('liso', -8, 2.9, 0, 8, 3.6, .1, '#ffe14a', 'fcbde'); const a = p.w(0, 0, -12), b = lr; POI.push({ tipo: 'posto', nome: 'Posto Estrela', x: a[0], z: a[2], raio: 9 }, { tipo: 'mercado', nome: 'Conveniência do Posto', x: b.x, z: b.z, raio: 2.2, I: b.I });
  const t = p.sub(16, 0, -2.5); t.cx('liso', -.9, 0, -.2, .9, 6, .2, '#0b7a44'); ['GASOLINA 5,89', 'ETANOL 3,79'].forEach((_, i) => t.cx('liso', -.8, 3.2 + i * .8, .2, .8, 3.8 + i * .8, .23, '#111', 'f')); t.placa(26, 0, 5, .22, 1.7, .7); t.bloq(-.9, -.2, .9, .2, 0, 6);
};
export const VITRINE = [], BOX = [], PATIO = {}; // BOX: vagas dos veículos à venda
const CONCESS = (p, r, pr) => {
  p.cx('piso', -21, -.4, -42, 21, .02, 0, '#e9e9e6', 'c'); const s = p.sub(0, .02, -16); const W = 18, D = 16, h = 5.2;
  s.cx('ceram', -W, 0, -D, W, .04, 0, '#d9dcde', 'c'); s.cx('reboco', -W, 0, -D - .2, W, h, -D, '#f0f0ee', 'ftde'); s.bloq(-W, -D - .2, W, -D, 0, h); for (const e of [-1, 1]) { s.cx('reboco', e * W - .15, 0, -D, e * W + .15, h, 0, '#f0f0ee'); s.bloq(e * W - .15, -D, e * W + .15, 0, 0, h); }
  s.cx('liso', -W - .4, h, -D - .4, W + .4, h + 1.4, .8, '#0e4d8f', 'ftdec'); s.cx('liso', -W, h - .01, -D, W, h, .8, '#f4f4f2', 'b'); for (let i = -2; i <= 2; i++) for (const z of [-4, -11]) s.cx('luz', i * 6 - .8, h - .06, z - .15, i * 6 + .8, h - .02, z + .15, '#fff', 'b');
  for (let i = 0; i < 7; i++) { if (i === 3) continue; const x = -W + 2.57 + i * 5.14; s.painel('vidro', x, 0, 0, 5.1, h, 'f', [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]); s.bloq(x - 2.55, -.06, x + 2.55, .06, 0, h); s.cx('metal', x - 2.6, 0, -.05, x - 2.5, h, .05, '#888'); } s.placa(25, 0, h + .15, .83, 12, 1.1);
  registrar(s, 'concess', 'Trevo Veículos', 36, 16, 5.2, 3); s.cx('liso', -W, 0, -D, W, h, -D + .02, '#dcdeda', 'f'); s.cx('liso', -W, 3.4, -D, W, 4.1, -D + .03, '#0e4d8f', 'f'); s.placa(25, 0, 3.42, -D + .045, 6, .66); for (const e of [-1, 1]) s.cx('liso', e * W - .17, 0, -D, e * W + .17, h, -.05, '#d5d8d6', e > 0 ? 'e' : 'd'); const e = s.w(0, 0, -7); POI.push({ tipo: 'concessionaria', nome: 'Trevo Veículos', x: e[0], z: e[2], raio: 12 });
  const vg = (a, x, z, g, moto) => { const w = a.w(x, 0, z); BOX.push({ loja: 'c', x: w[0], z: w[2], r: p.r + g, moto, y: w[1] + (a === s ? .04 : .02) }); };
  for (const [x, g] of [[-9.2, .4], [-3.4, .25], [3.4, -.25], [9.2, -.4], [-14.9, .4], [14.9, -.4]]) vg(s, x, -7.6, g); for (let i = 0; i < 6; i++) vg(s, -5 + i * 2 + (i > 2 ? .0 : 0), -13.2, .35, true); for (const x of [-18, -13.4, -8.8, 8.8, 13.4, 18]) { vg(p, x, -4, 0); } for (const x of [-13.4, -8.8, 8.8, 13.4]) vg(p, x, -11.6, 0);
  Object.assign(PATIO, { c: { x: e[0], z: e[2], base: s.w(10.8, 0, -11.6), entra: s.w(0, 0, 1), r: p.r, raio: 25, dentro: [s, 18, 16] } });
  for (const x of [-20, 20]) { p.cil('metal', x, 0, -1, .06, .05, 7, 6, '#eee'); p.cx('fosco', x, 4.6, -1.02, x + 1, 6.9, -1, '#e8b81c', 'ftde'); }
};
const DEPOSITO = (p, r, pr) => {
  p.cx('concreto', -21, -.4, -42, 21, .02, 0, '#c9c4b8', 'c'); const g = p.sub(0, 0, -20), W = 18, h = 6; g.cx('tijolo', -W, -.5, -20, W, h, -19.8, '#fff', 'ftde'); for (const e of [-1, 1]) { g.cx('tijolo', e * W - .1, -.5, -20, e * W + .1, h, 0, '#fff'); g.bloq(e * W - .1, -20, e * W + .1, 0, 0, h); } g.bloq(-W, -20, W, -19.8, 0, h);
  g.agua('metal', -W - .5, W + .5, h, 1, h + 2.4, -10, '#b8bcbc'); g.agua('metal', -W - .5, W + .5, h, -21, h + 2.4, -10, '#b8bcbc'); for (const e of [-1, 1]) g.tri('reboco', [e * W, h, e > 0 ? 0 : -20], [e * W, h, e > 0 ? -20 : 0], [e * W, h + 2.3, -10], [e, 0, 0], '#c9b89a'); g.cx('metal', -W, h - .9, -.1, W, h, 0, '#e07a12', 'ftb'); g.placa(24, 0, h - .88, .03, 9, .86);
  for (const x of [-W + .1, -6, 6, W - .3]) g.cx('concreto', x, 0, -.2, x + .25, h, .05, '#bbb'); for (let i = 0; i < 4; i++) { const x = -14 + i * 4; g.cx('tijolo', x, 0, -17, x + 2.6, 2.2, -14, '#fff', 'ftdec'); g.bloq(x, -17, x + 2.6, -14, 0, 2.2); } for (let i = 0; i < 9; i++) { const w = g.w(4 + (i % 3) * .55, Math.floor(i / 3) * .17, -15); pr.addM('cimento', w[0], w[1] + .02, w[2], 1, p.r); } for (const [x, m] of [[-14, 'areia'], [-7, 'areia'], [-1, 'pedra']]) monte(p.sub(x, 0, -9), 2.4, 1.5, m, m === 'pedra' ? '#ccc' : '#f0dfb8', r);
  g.cx('madeira', 8, 0, -6, 14, 1.1, -5.2, '#dcb48a', 'ftdec'); g.bloq(8, -6, 14, -5.2, 0, 1.1); const e = p.w(5, 0, -14); POI.push({ tipo: 'deposito', nome: 'Depósito São Jorge', x: e[0], z: e[2], raio: 9 }); const w = p.w(14, 0, -8); VITRINE.push({ x: w[0], z: w[2], r: p.r, tipo: 'caminhao', cor: 5, dy: .02 });
};
function monte(p, R, h, m, cr, r) { const n = 14; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const P = (a, t) => { const q = R * t * (1 + .12 * Math.sin(a * 3 + R)); return p.w(Math.sin(a) * q, h * Math.pow(1 - t, 1.15), Math.cos(a) * q); }, a = i / n * 6.2832, b = (i + 1) / n * 6.2832, t0 = 1 - k / 4, t1 = 1 - (k + 1) / 4, md = (a + b) / 2; p.g.quad(m, P(a, t0), P(b, t0), P(b, t1), P(a, t1), p.d(Math.sin(md) * .55, .83, Math.cos(md) * .55), [Math.sin(a) * t0 * R * .5, Math.cos(a) * t0 * R * .5, Math.sin(b) * t0 * R * .5, Math.cos(b) * t0 * R * .5, Math.sin(b) * t1 * R * .5, Math.cos(b) * t1 * R * .5, Math.sin(a) * t1 * R * .5, Math.cos(a) * t1 * R * .5], new T.Color(cr).toArray()); } p.bloq(-R * .6, -R * .6, R * .6, R * .6, 0, h * .5); }
const OFICINA = (p, r, pr) => { p.cx('concreto', -21, -.4, -42, 21, .02, 0, '#b5b2a8', 'c'); const g = p.sub(0, 0, -15); g.cx('reboco', -16, -.5, -18, 16, 5.5, -17.8, '#c8c8c2', 'ftde'); for (const x of [-16, -5.3, 5.3, 16]) { g.cx('reboco', x - .15, -.5, -18, x + .15, 5.5, 0, '#dadad4'); g.bloq(x - .15, -18, x + .15, 0, 0, 5.5); } g.bloq(-16, -18, 16, -17.8, 0, 5.5); g.cx('concreto', -16.4, 5.5, -18.2, 16.4, 5.8, 1, '#aaa', 'ftdecb'); g.cx('metal', -16, 4.2, -.1, 16, 5.5, .05, '#24303a', 'ftb'); g.placa(14, 0, 4.4, .08, 10, .95); for (const x of [-10.6, 10.6]) { for (const s of [-1.4, 1.4]) g.cx('metal', x + s - .15, 0, -8, x + s + .15, 3, -7.6, '#c5301c'); } const vo = (x, z, g, moto, dy = 0) => { const w = g ? p.w(x, 0, z) : p.w(x, 0, z); BOX.push({ loja: 'o', x: w[0], z: w[2], r: p.r + (g || 0), moto, y: w[1] + .02 + dy, dy }); }; vo(10.6, -23, 0, false, 1.3); vo(-10.6, -23.5, 0, false, .75); for (const [x, z] of [[-17.6, -4.2], [-13, -4.2], [-8.4, -4.2], [8.4, -4.2], [13, -4.2], [17.6, -4.2], [-8.5, -10.8], [8.5, -10.8], [18.6, -11.6]]) vo(x, z, .0001); BOX.at(-1).gr = 1; for (const x of [-1.8, -.6, .6, 1.8]) vo(x, -25, .3, true); registrar(g.sub(0, .02, 0), 'galpao', 'Oficina do Alemão', 32, 18, 5.5, 8); const w = p.w(0, 0, -14), bo = p.w(0, 0, -19); PATIO.o = { x: bo[0], z: bo[2], base: p.w(2.6, 0, -20), entra: p.w(0, 0, -14), r: p.r, raio: 23 }; POI.push({ tipo: 'oficina', nome: 'Oficina do Alemão', x: bo[0], z: bo[2], raio: 6 }); for (let i = 0; i < 5; i++) g.cil('fosco', -14.6, i * .2, -3, .32, .32, .19, 14, '#1b1b1c'); };
const SUPER = (p, r, pr) => { p.cx('asfalto', -44, -.4, -42, 44, .02, 0, '#fff', 'c'); const s = p.sub(0, 0, -20); casca(s, -34, 34, -21, 0, 7.5, '#f0ede4', [{ x: 0, w: 4, y0: 0, y1: 3.4, porta: 1 }, ...[-28, -21, -14, -7, 7, 14, 21, 28].map(x => ({ x, w: 6, y0: .3, y1: 3.4 }))]); s.bloq(-34, -21, 34, 0, 7.2, 7.5); const sr = registrar(s.sub(0, .02, 0), 'mercado', 'Supermercado Bom Preço', 68, 21, 7.5, 5 + Math.floor(Math.abs(p.x)), { grande: true, balc: { x: 8, z: -3, r: Math.PI / 2 } }); s.cx('metal', -34.2, 5.2, -.2, 34.2, 7.7, .5, '#d12a24', 'fdecb'); s.placa(27, 0, 5.45, .53, 20, 2);  s.cx('concreto', -12, 4, 0, 12, 4.3, 3.5, '#ddd', 'ftdecb'); for (const x of [-11.5, 11.5]) s.cil('metal', x, 0, 3.2, .1, .1, 4, 8, '#ddd'); for (let i = 0; i < 26; i++) p.cx('tinta', -40 + i * 3.1, .03, -13, -39.88 + i * 3.1, .035, -8, '#fff', 'c'); for (let i = 0; i < 25; i++) if (r() < .55) { const w = p.w(-38.4 + i * 3.1, 0, -10.6); VITRINE.push({ x: w[0], z: w[2], r: p.r + (r() < .5 ? Math.PI : 0), tipo: r.um(['hatch', 'sedan', 'suv', 'pickup', 'onix', 'gol_bolinha', 'gol_quadrado', 'uno', 'saveiro', 'ranger', 'amarok', 'kombi']), cor: Math.floor(r() * 12), dy: .02 }); } POI.push({ tipo: 'mercado', nome: 'Supermercado Bom Preço', x: sr.x, z: sr.z, raio: 2.4, I: sr.I }); for (const x of [-43, 43]) for (const z of [-3, -17]) { const w = p.w(x, 0, z); pr.addW('palmeira', w[0], w[2], 1, 0); } };
const PRACA = (p, r, pr, igreja) => {
  p.cx('grama', -44, -.4, -42, 44, .02, 0, '#fff', 'c'); p.cx('calcada', -44, .02, -23, 44, .05, -19, '#fff', 'c'); p.cx('calcada', -2.5, .02, -42, 2.5, .055, 0, '#fff', 'c'); for (const s of [-1, 1]) for (const q of [-19, -23]) for (let i = 0; i < 4; i++) { const b = p.sub(s * (8 + i * 9), .05, q + (q === -19 ? .6 : -.6), q === -19 ? Math.PI : 0); b.cx('concreto', -.8, .38, -.22, .8, .46, .22, '#ddd', 'ftdecb'); for (const x of [-.6, .6]) b.cx('concreto', x - .07, 0, -.18, x + .07, .38, .18, '#ccc'); b.bloq(-.8, -.22, .8, .22, 0, .46); }
  const f = p.sub(0, 0, -21); f.cil('concreto', 0, 0, 0, 4.2, 4.2, .6, 24, '#ddd'); f.cil('agua', 0, .5, 0, 3.8, 3.8, .12, 24, '#fff'); f.cil('concreto', 0, .5, 0, .35, .25, 1.6, 10, '#ddd'); f.cil('concreto', 0, 2.1, 0, .3, 1.2, .3, 16, '#ddd'); f.bloq(-3.7, -3.7, 3.7, 3.7, 0, .6);
  for (let i = 0; i < 26; i++) { const x = r.entre(-42, 42), z = -r.entre(2, 40); if (Math.abs(x) < 7 || Math.abs(z + 21) < 4 || (igreja && x > 8 && z < -23)) continue; const w = p.w(x, 0, z); pr.addW(r.um(['arvore', 'arvore', 'ipe', 'palmeira']), w[0], w[2], r.entre(.9, 1.35), r() * 6); }
  if (igreja) { const c = p.sub(26, 0, -25); casca(c, -6, 6, -16, 0, 8, '#f3ecd8', [{ x: 0, w: 2.2, y0: 0, y1: 3, porta: 1 }, { x: -4, w: 1.2, y0: 2, y1: 4.4 }, { x: 4, w: 1.2, y0: 2, y1: 4.4 }]); registrar(c.sub(0, .02, 0), 'igreja', 'Igreja Matriz', 12, 16, 8, 12); c.agua('telha', -6.4, 6.4, 7.8, .3, 8, -.2, '#fff'); for (const s of [-1, 1]) c.g.quad('telha', ...(s > 0 ? [c.w(6.5, 7.7, .3), c.w(6.5, 7.7, -16.3), c.w(0, 11.8, -16.3), c.w(0, 11.8, .3)] : [c.w(-6.5, 7.7, -16.3), c.w(-6.5, 7.7, .3), c.w(0, 11.8, .3), c.w(0, 11.8, -16.3)]), c.d(s * .55, .83, 0), [0, 0, 14, 0, 14, 6.5, 0, 6.5], [1, 1, 1]); c.tri('reboco', [-6, 8, 0], [6, 8, 0], [0, 11.8, 0], [0, 0, 1], '#f3ecd8'); c.tri('reboco', [6, 8, -16], [-6, 8, -16], [0, 11.8, -16], [0, 0, -1], '#f3ecd8'); for (const s of [-1, 1]) { c.cx('reboco', s > 0 ? 1.1 : -2, 0, -.02, s > 0 ? 2 : -1.1, 3, 3, '#f3ecd8'); c.bloq(s > 0 ? 1.1 : -2, 0, s > 0 ? 2 : -1.1, 3, 0, 14); } c.cx('reboco', -2, 3, -.5, 2, 14, 3, '#f3ecd8', 'ftdeb'); for (const [a, b, d, e] of [[-2, 3, 2, 3], [2, 3, 2, -.5], [2, -.5, -2, -.5], [-2, -.5, -2, 3]]) c.g.quad('telha', c.w(a, 14, b), c.w(d, 14, e), c.w(0, 18, 1.25), c.w(0, 18, 1.25), c.d((a + d) / 4, .4, ((b + e) / 2 - 1.25) / 1.75), [0, 0, 3, 0, 1.5, 3, 1.5, 3], [1, 1, 1]); c.cx('metal', -.05, 18, 1.2, .05, 19.6, 1.3, '#e8d28a'); c.cx('metal', -.45, 19, 1.2, .45, 19.1, 1.3, '#e8d28a'); c.cx('reboco', -2.1, 10, -.6, 2.1, 10.2, 3.1, '#c9a24a', 'ftdecb'); for (const l of 'fde') c.fa(2, l === 'f' ? 0 : l === 'd' ? 2.02 : -2.02, 11, l === 'f' ? 3.02 : 1.25, 1.2, 2, l); c.bloq(-6, -16, 6, 0, 7.8, 9); c.bloq(-2, -.5, 2, 3, 3, 14); }
  const t = p.sub(-24, .02, -9); t.cx('liso', -2.2, .5, -1, 2.2, 2.7, 1, '#d8301f', 'ftdec'); t.fa(13, 0, .9, 1.02, 3.6, 1.6); t.placa(2, 0, 2.75, 1.0, 4.2, .7); for (const x of [-1.4, 1.4]) t.cx('fosco', x - .3, 0, -.9, x + .3, .6, .9, '#151515'); t.bloq(-2.2, -1, 2.2, 1, 0, 3); for (const x of [-3, 0, 3]) mesa(t, x, 3.2, pr); const w = t.w(0, 0, 2); POI.push({ tipo: 'lanche', nome: 'X-Tudo da Praça', x: w[0], z: w[2] });
};
const CAMPO = (p, r, pr) => { p.cx('grama', -44, -.4, -42, 44, .02, 0, '#e8ffd8', 'c'); const L = (a, b, c, d) => p.cx('tinta', a, .03, b, c, .035, d, '#fff', 'c'); L(-36, -37, 36, -36.85); L(-36, -5, 36, -4.85); L(-36, -37, -35.85, -5); L(35.85, -37, 36, -5); L(-.07, -37, .07, -5); for (const s of [-1, 1]) { L(Math.min(s * 36, s * 28), -29, Math.max(s * 36, s * 28), -28.9); L(Math.min(s * 36, s * 28), -13, Math.max(s * 36, s * 28), -12.9); L(s * 28 - .06, -29, s * 28 + .06, -13); const g = p.sub(s * 36, 0, -21); for (const z of [-2.5, 2.5]) { g.cil('metal', 0, 0, z, .06, .06, 2.4, 6, '#fff'); g.bloq(-.07, z - .07, .07, z + .07, 0, 2.4); } g.barra('metal', [0, 2.4, -2.5], [0, 2.4, 2.5], .06, '#fff'); } for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283, b = (i + 1) / 24 * 6.283; p.barra('tinta', [Math.sin(a) * 5, .03, -21 + Math.cos(a) * 5], [Math.sin(b) * 5, .03, -21 + Math.cos(b) * 5], .05, '#fff'); } for (let i = 0; i < 4; i++) { p.cx('concreto', -14, i * .4, -41.5 + i * -.0 + (3 - i) * -.0 + (i ? .0 : 0), 14, (i + 1) * .4, -39.5 - i * .5, '#ddd', 'ftdec'); } p.bloq(-14, -41.5, 14, -39.5, 0, 1); for (const [x, z] of [[-42, -2], [42, -2], [-42, -40], [42, -40]]) { p.cil('metal', x, 0, z, .15, .1, 12, 8, '#ccc'); p.cx('luz', x - .8, 11.6, z - .2, x + .8, 12.3, z + .2, '#fff', 'ftdecb'); p.bloq(x - .15, z - .15, x + .15, z + .15, 0, 12); } };
const PUBLICO = (id, cr, c2, tipo) => (p, r, pr) => { p.cx(tipo === 'escola' ? 'piso' : 'calcada', -21, -.4, -42, 21, .02, 0, '#fff', 'c'); const an = tipo === 'loja' ? 7 : 2, s = p.sub(0, 0, -9); casca(s, -18, 18, -20, 0, 3.4, cr, [{ x: 0, w: 2.6, y0: 0, y1: 2.8, porta: 1 }, ...[-16, -12, -8, -4, 4, 8, 12, 16].map(x => ({ x, w: 2.6, y0: .9, y1: 2.7 }))]); s.cx('reboco', -18, 3.4, -20, 18, 3.4 * an, 0, cr, 'ftdec'); s.bloq(-18, -20, 18, 0, 3.3, 3.4 * an); const nm = PLACAS[id][0], rg = registrar(s.sub(0, .02, 0), tipo === 'loja' ? 'hotel' : tipo, nm, 36, 20, 3.4, id, { balc: tipo === 'upa' ? { x: 0, z: -11, r: 0 } : tipo === 'escola' ? { x: 0, z: -17, r: 0 } : { x: 0, z: -17, r: 0 } }); for (let a = 0; a < an; a++) { s.cx('reboco', -18.05, a * 3.4 + 3.05, -20.05, 18.05, a * 3.4 + 3.4, .05, c2, 'ftde'); for (let i = 0; i < 9; i++) { if (!a) continue; s.fa(r() < .4 ? 3 : 1, -16 + i * 4, a * 3.4 + 1, .02, 2.4, 1.6); if (i < 5) for (const l of 'de') s.fa(1, l === 'd' ? 18.02 : -18.02, a * 3.4 + 1, -2 - i * 4, 2, 1.5, l); } } s.cx('concreto', -4, 3, 0, 4, 3.25, 3, '#ddd', 'ftdecb'); for (const x of [-3.7, 3.7]) s.cil('metal', x, 0, 2.7, .08, .08, 3, 8, '#ddd'); s.placa(id, 0, 3.3, .08, 9, 1.05); POI.push({ tipo: tipo === 'loja' ? 'hotel' : tipo, nome: nm, x: rg.x, z: rg.z, raio: 2.4, I: rg.I }); for (const x of [-19, -12, 12, 19]) { const q = p.w(x, 0, -3); pr.addW(r.um(['arvore', 'ipe', 'palmeira']), q[0], q[2], .9, x); } };
const TIPOS = { posto: POSTO, concessionaria: CONCESS, deposito: DEPOSITO, oficina: OFICINA, supermercado: SUPER, praca: (p, r, q) => PRACA(p, r, q, true), praca2: (p, r, q) => PRACA(p, r, q, false), campo: CAMPO, upa: PUBLICO(28, '#eef1f1', '#1d6fb0', 'upa'), escola: (p, r, q) => { PUBLICO(29, '#e8e2c8', '#1f6f4a', 'escola')(p.sub(-20, 0, 0), r, q); p.cx('concreto', 2, -.4, -42, 44, .02, 0, '#b8c8b0', 'c'); }, hotel: PUBLICO(30, '#d8cdb4', '#5a3a2a', 'loja') };

// ---------- um pedaço 2x2 quarteirões ----------
export let casaJogador = null;
function chunk(cena, i0, j0) {
  const g = new Geo(), d = new Geo(), r = rng(i0 * 971 + j0 * 353 + 77), ins = {}, pr = { fios: [], add(t, u, v, s, a) { this.addW(t, px(u, v), pz(u, v), s, a); }, addW(t, x, z, s, a) { this.addM(t, x, solo(x, z), z, s, a); }, addM(t, x, y, z, s, a) { (ins[t] ||= []).push([x, y, z, s, a]); if (['arvore', 'ipe', 'palmeira'].includes(t)) col.add(x, z, .16, .16, 0, y, y + 3); } };
  for (let j = j0; j < Math.min(NV + 1, j0 + 2 + (j0 + 2 >= NV)); j++) for (let i = i0; i < Math.min(NU + 1, i0 + 2 + (i0 + 2 >= NU)); i++) { ruas(g, d, i, j, r, pr); if (i < NU && j < NV) quadra(g, d, i, j, r, pr); }
  const grupo = new T.Group(), det = new T.Group(); for (const m of g.malhas()) grupo.add(m); for (const m of d.malhas()) det.add(m);
  // fios entre postes da mesma rua
  const L = [], por = {}; for (const f of pr.fios) if (!f[4]) (por[f[0]] ||= []).push(f); for (const k in por) { const l = por[k]; for (let n = 0; n < l.length - 1; n++) { const a = l[n], b = l[n + 1], dx = b[1] - a[1], dz = b[3] - a[3], q = Math.hypot(dx, dz); for (const [o, h] of [[-.85, 8.55], [-.35, 8.55], [.35, 8.55], [.85, 8.55], [.17, 6.7]]) { let ant = null; for (let t = 0; t <= 8; t++) { const s = t / 8, P = [a[1] + dx * s - dz / q * o, a[2] + (b[2] - a[2]) * s + h - 2.4 * s * (1 - s), a[3] + dz * s + dx / q * o]; if (ant) L.push(...ant, ...P); ant = P; } } } }
  if (L.length) { const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(L, 3)); det.add(new T.LineSegments(b, FIO)); }
  const u = (U[i0] + U[Math.min(NU, i0 + 2)]) / 2, v = (V[j0] + V[Math.min(NV, j0 + 2)]) / 2, c = { x: px(u, v), z: pz(u, v), grupo, det, ins, props: null }; cena.add(grupo, det); chunks.push(c);
}
const FIO = new T.LineBasicMaterial({ color: 0x14140f });
function quadra(g, d, i, j, r, pr) {
  const [a, b] = blocoU(i), [c, e] = blocoV(j), k = i + ',' + j, um = (a + b) / 2, vm = (c + e) / 2, D0 = zonaCentro(um, vm);
  const esp = ESPEC[k]; const chao = pisos.get(k) ? (g, u, v, m, y) => chaoLote(g, u, v, m, y, pisos.get(k)) : faixa; chao(g, amostra(a, b, 4), amostra(c, e, 4), esp && !['deposito', 'oficina'].includes(esp[0]) ? 'grama' : D0 < 330 ? 'terra' : r() < .5 ? 'grama' : 'terra', CALC);
  if (esp) { esp.forEach((t, n) => { const P = PLATS[k + n]; TIPOS[t](new Pincel(g, P.x, P.y, P.z, P.r, col), r, pr); mapa.push([P.x, P.z, P.r, esp.length > 1 ? 40 : 86, 40, t]); }); return; }
  const verde = D0 > 520 && r() < .3;
  for (let f = 0; f < 2; f++) for (let l = 0; l < 8; l++) {
    const ob = OBRAS.findIndex(o => o[0] === i && o[1] === j && o[2] === f && (o[3] === l || o[3] + 1 === l)); if (ob >= 0) continue;
    const v = f ? e : c, uu = a + 2 + 12 * (l + .5), fr = frente(uu, v, f ? 1 : -1), y = solo(fr.x, fr.z), p = new Pincel(g, fr.x, y, fr.z, fr.r, col), W = 11.9, D = 23.5;
    if (CASA_JOGADOR.join() === [i, j, f, l].join()) { casaTelha(p, r, W, '#8fc0a0'); muroFrente(p, W, 1.1, '#f0ece0', r, { pg: 9 }); const w = p.w(.2, 0, 1); casaJogador = { x: w[0], z: w[2], r: fr.r }; POI.push({ tipo: 'casa', nome: 'Sua casa', x: w[0], z: w[2] }); continue; }
    const q = r();
    const lj = LOJAS[[i, j, f, l]]; if (lj) { const s = f ? 1 : -1, esq = l === 0 ? -s : l === 7 ? s : 0; comercio(p, r, W, D0 < 260 ? Math.floor(r.entre(0, 4)) : r() < .4 ? 1 : 0, esq, pr, lj); mapa.push([p.x, p.z, p.r, 10, 14, 'c']); continue; }
    if (verde && q < .75) { if (q < .5) vazio(p, r, W, D, pr); else casaTelha(p, r, W, r.um(TINTAS)); continue; }
    if (D0 < 270 && q < .38) { predio(p, r, W, Math.floor(r.entre(4, D0 < 150 ? 15 : 9))); mapa.push([p.x, p.z, p.r, 10, 16, 'p']); continue; }
    const cr = r.um(TINTAS), rico = D0 < 420 ? .14 : .05; mapa.push([p.x, p.z, p.r, 9, 12, 'r']);
    if (q < .06) { vazio(p, r, W, D, pr); continue; }
    lateral(p, W, D, 2, r() < .5 ? r.um(TINTAS) : null); p.cx('tijolo', -W / 2, -3, -D - .1, W / 2, 1.9, -D + .04, '#fff', 'ftdec');
    if (q > 1 - rico) { moderna(p, r, W); muroFrente(p, W, 1.2, '#e8e6e0', r, { pg: 14, gx: W / 2 - 4.2 }); }
    else if (q < .30) { sobrado(p, r, W, cr); if (r() < .4) muroFrente(p, W, 1.9, r() < .5 ? cr : null, r); }
    else if (q < .42) { casaVaranda(p, r, W, r.um(['#f0e6cf', '#e9e4d8', '#f0dcae', '#e6d3b4'])); muroFrente(p, W, .9, '#efe9dc', r, { pg: 14, gx: -1.5 }); }
    else { casaTelha(p, r, W, cr); muroFrente(p, W, r.um([1.1, 1.9, 1.9]), r() < .7 ? r.um([cr, '#efe9dc', '#d9c9a4']) : null, r); }
    if (r() < .35) { const w = p.w(W / 2 - 1.5, 0, -1.6); pr.addW(r.um(['arvore', 'arvore', 'palmeira']), w[0], w[2], r.entre(.4, .7), r() * 6); }
    if (r() < .5) { const w = p.w(r.entre(-4, 4), 0, -21); pr.addW('arvore', w[0], w[2], r.entre(.7, 1.2), r() * 6); }
  }
}
// morros em volta da cidade
function entorno(cena) {
  const N = 110, R = 2600, g = new T.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv, esp = v => Math.sign(v) * (Math.abs(v) * .34 + Math.abs(v) ** 3 * .66) * R;
  const mu = U[NU], mv = V[NV]; for (let i = 0; i < p.count; i++) { const x = esp(p.getX(i)), z = esp(p.getZ(i)), f = Math.max(Math.abs(x) - mu - 26, Math.abs(z) - mv - 26); p.setXYZ(i, x, H(x, z) - (f < 45 ? 7 : .2), z); uv.setXY(i, x * .1, z * .1); }
  g.computeVertexNormals(); const m = M.grama.clone(); m.vertexColors = false; m.color.set('#c6d2a0'); const o = new T.Mesh(g, m); o.receiveShadow = true; cena.add(o);
  // faixa de transição colada na cidade
  const G = new Geo(), a = U[0] - 6, b = U[NU] + 6, c = V[0] - 6, e = V[NV] + 6, k = 70; for (const [u0, u1, v0, v1] of [[a - k, a, c - k, e + k], [b, b + k, c - k, e + k], [a, b, c - k, c], [a, b, e, e + k]]) faixa(G, amostra(u0, u1, 12), amostra(v0, v1, 12), 'grama', .1); for (const q of G.malhas(false)) cena.add(q);
  const r = rng(5), ps = []; for (let i = 0; i < 2600 && ps.length < 1100; i++) { const x = r.entre(-1500, 1500), z = r.entre(-1300, 1300); if (Math.abs(x) < mu + 30 && Math.abs(z) < mv + 30) continue; if (r() < .35) continue; ps.push([x, H(x, z) - .8, z, r.entre(1, 2), r() * 6]); } cena.userData.mata = ps;
}
