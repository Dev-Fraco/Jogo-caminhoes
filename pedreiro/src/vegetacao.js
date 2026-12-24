import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from './materiais.js';
import { rng } from './util.js';
const branco = g => { const n = g.attributes.position.count; g.setAttribute('color', new T.BufferAttribute(new Uint8Array(n * 3).fill(200), 3, true)); return g; };
function carta(w, h, p, r, k = 1) { const g = new T.PlaneGeometry(w, h); const n = g.attributes.normal; g.applyMatrix4(new T.Matrix4().compose(p, new T.Quaternion().setFromEuler(r), new T.Vector3(1, 1, 1))); const c = p.clone().setY(p.y - 2.6).normalize(); for (let i = 0; i < n.count; i++) n.setXYZ(i, c.x, c.y * .8 + .35, c.z); branco(g); if (k !== 1) { const a = g.attributes.color.array; for (let i = 0; i < a.length; i++) a[i] *= k; } return g; }
function galho(a, b, r0, r1, n = 6) { const d = b.clone().sub(a), g = new T.CylinderGeometry(r1, r0, d.length(), n, 1, true); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize())); g.translate(a.x, a.y, a.z); return branco(g); }
function arvore(sd, folhas = 104, R = 2.5) {
  const r = rng(sd), t = [], f = [], V3 = (x, y, z) => new T.Vector3(x, y, z), topo = V3(.1, 2.3, .05); t.push(galho(V3(0, -.5, 0), topo, .2, .13, 7));
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + r() * .6, p = V3(Math.cos(a) * r.entre(1, 1.6), r.entre(3.3, 4.5), Math.sin(a) * r.entre(1, 1.6)); t.push(galho(topo, p, .09, .03, 5)); }
  for (let i = 0; i < folhas; i++) { const y = r.entre(-1, 1), a = r() * 6.283, q = Math.sqrt(1 - y * y) * R * r.entre(.62, 1), p = V3(Math.cos(a) * q, 4.3 + y * 1.55, Math.sin(a) * q), s = r.entre(.95, 1.5); f.push(carta(s, s, p, new T.Euler(r.entre(-.9, .9), r() * 6.28, r.entre(-.7, .7)), .62 + .38 * (y + 1) / 2 + r() * .12)); }
  return [mergeGeometries(t), mergeGeometries(f)];
}
// coqueiro: folhas em arco, cada uma com folíolos de verdade
function palmeira() {
  const r = rng(9), t = [], V3 = (x, y, z) => new T.Vector3(x, y, z); t.push(galho(V3(0, -.5, 0), V3(.05, 2.2, 0), .19, .14, 9), galho(V3(.05, 2.2, 0), V3(.16, 4.6, .04), .14, .115, 9), galho(V3(.16, 4.6, .04), V3(.12, 6.6, .05), .115, .1, 9)); for (let i = 0; i < 5; i++) { const a = i * 1.3; const g = new T.SphereGeometry(.13, 7, 5); g.translate(.12 + Math.cos(a) * .2, 6.38, .05 + Math.sin(a) * .2); g.setIndex(g.index); t.push(branco(g)); }
  const P = [], N = [], C = [], U_ = [], I = []; for (let i = 0; i < 19; i++) { const a = i * 2.39996 + r() * .3, el = 1.05 - i / 18 * 1.35, L = r.entre(2.3, 2.9), ca = Math.cos(a), sa = Math.sin(a), tom = .75 + r() * .3 - (el < 0 ? .16 : 0); const eixo = q => { const h = L * q * Math.cos(el) * (1 - .1 * q), y = Math.sin(el) * L * q - q * q * L * (.62 + .2 * (el > .3 ? 1 : 0)); return [.12 + sa * h, 6.6 + y, .05 + ca * h]; };
    const v = (p, n, c) => { P.push(...p); N.push(...n); C.push(c * .92, c, c * .74); U_.push(.5, .5); return P.length / 3 - 1; }; for (let k = 0; k < 4; k++) { const p0 = eixo(k / 4), p1 = eixo((k + 1) / 4), w = .028 * (1 - k / 5); const n = [0, 1, 0], i0 = v([p0[0] + ca * w, p0[1], p0[2] - sa * w], n, .9), i1 = v([p0[0] - ca * w, p0[1], p0[2] + sa * w], n, .9), i2 = v([p1[0] + ca * w * .8, p1[1], p1[2] - sa * w * .8], n, .9), i3 = v([p1[0] - ca * w * .8, p1[1], p1[2] + sa * w * .8], n, .9); I.push(i0, i1, i2, i2, i1, i3); }
    const F = 17; for (let k = 1; k <= F; k++) { const q = k / F, p = eixo(q), p2 = eixo(Math.max(0, q - .06)), l = .62 * Math.sin(Math.min(1, q * 1.15 + .12) * 2.7) + .16; for (const s of [-1, 1]) { const dx = ca * s * .82 + sa * .5, dz = -sa * s * .82 + ca * .5, n = [ca * s * .35, .9, -sa * s * .35], m = [p[0] + dx * l * .55, p[1] - l * .1, p[2] + dz * l * .55], f = [p[0] + dx * l, p[1] - l * .5 - r() * .08, p[2] + dz * l], w = .035; const a0 = v(p2, n, tom * .72), a1 = v(p, n, tom * .8), b0 = v([m[0] - sa * w, m[1], m[2] - ca * w], n, tom), b1 = v([m[0] + sa * w, m[1], m[2] + ca * w], n, tom), c0 = v(f, n, tom * 1.12); I.push(a0, a1, b0, b0, a1, b1, b0, b1, c0); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U_, 2)); g.setAttribute('color', new T.BufferAttribute(new Uint8Array(C.map(x => Math.min(255, x * 230))), 3, true)); g.setIndex(I); return [mergeGeometries(t.map(x => x.index ? x.toNonIndexed() : x)), g];
}
function tufo() { const l = []; for (let i = 0; i < 3; i++) { const g = new T.PlaneGeometry(.75, .5); g.translate(0, .24, 0); g.rotateY(i * 1.05); const n = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); l.push(branco(g)); } return [mergeGeometries(l)]; }
export const TIPOS = {};
export function prepararVegetacao(cadeira, cimento) {
  const a = arvore(3), i = arvore(8, 88, 2.1), p = palmeira(); const tr = M.madeira.clone(); tr.color.set('#a5927a'); const tp = M.concreto.clone(); tp.color.set('#c9c2b0');
  TIPOS.arvore = [[a[0], tr], [a[1], M.folha]]; TIPOS.ipe = [[i[0], tr], [i[1], M.ipe]]; TIPOS.palmeira = [[p[0], tp], [p[1], M.coqueiro]]; TIPOS.capim = [[tufo()[0], M.capim]];
  TIPOS.cadeira = [[cadeira.geometry, cadeira.material]]; TIPOS.cimento = [[cimento.geometry, cimento.material]];
}
const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(), p = new T.Vector3();
export function instanciar(tipo, lista, sombra = true) { return TIPOS[tipo].map(([g, m]) => { const o = new T.InstancedMesh(g, m, lista.length); lista.forEach((l, i) => o.setMatrixAt(i, m4.compose(p.set(l[0], l[1], l[2]), q.setFromEuler(e.set(0, l[4], 0)), s.setScalar(l[3])))); o.castShadow = sombra && tipo !== 'capim'; o.receiveShadow = true; o.computeBoundingSphere(); return o; }); }
