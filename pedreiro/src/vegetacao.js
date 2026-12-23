import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from './materiais.js';
import { rng } from './util.js';
const branco = g => { const n = g.attributes.position.count; g.setAttribute('color', new T.BufferAttribute(new Uint8Array(n * 3).fill(200), 3, true)); return g; };
function carta(w, h, p, r, k = 1) { const g = new T.PlaneGeometry(w, h); const n = g.attributes.normal; g.applyMatrix4(new T.Matrix4().compose(p, new T.Quaternion().setFromEuler(r), new T.Vector3(1, 1, 1))); const c = p.clone().setY(p.y - 2.6).normalize(); for (let i = 0; i < n.count; i++) n.setXYZ(i, c.x, c.y * .8 + .35, c.z); branco(g); if (k !== 1) { const a = g.attributes.color.array; for (let i = 0; i < a.length; i++) a[i] *= k; } return g; }
function galho(a, b, r0, r1, n = 6) { const d = b.clone().sub(a), g = new T.CylinderGeometry(r1, r0, d.length(), n, 1, true); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize())); g.translate(a.x, a.y, a.z); return branco(g); }
function arvore(sd, folhas = 46, R = 2.5) {
  const r = rng(sd), t = [], f = [], V3 = (x, y, z) => new T.Vector3(x, y, z), topo = V3(.1, 2.3, .05); t.push(galho(V3(0, -.5, 0), topo, .2, .13, 7));
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + r() * .6, p = V3(Math.cos(a) * r.entre(1, 1.6), r.entre(3.3, 4.5), Math.sin(a) * r.entre(1, 1.6)); t.push(galho(topo, p, .09, .03, 5)); }
  for (let i = 0; i < folhas; i++) { const y = r.entre(-1, 1), a = r() * 6.283, q = Math.sqrt(1 - y * y) * R * r.entre(.62, 1), p = V3(Math.cos(a) * q, 4.3 + y * 1.55, Math.sin(a) * q), s = r.entre(1.5, 2.2); f.push(carta(s, s, p, new T.Euler(r.entre(-.9, .9), r() * 6.28, r.entre(-.7, .7)), .62 + .38 * (y + 1) / 2 + r() * .12)); }
  return [mergeGeometries(t), mergeGeometries(f)];
}
function palmeira() { const r = rng(9), t = [], f = [], V3 = (x, y, z) => new T.Vector3(x, y, z); t.push(galho(V3(0, -.5, 0), V3(.05, 3, 0), .2, .16, 8), galho(V3(.05, 3, 0), V3(.12, 6.6, .05), .16, .13, 8)); for (let i = 0; i < 15; i++) { const a = i / 15 * 6.28 + r() * .2, el = r.entre(-.35, .75); for (let s = 0; s < 1; s++) { const g = new T.PlaneGeometry(1.15, 3, 1, 5), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k) + 1.5, q = y / 3; p.setXYZ(k, p.getX(k), y * Math.cos(el - q * 1.0) * .0 + Math.sin(el) * y - q * q * 1.25, Math.cos(el * .7) * y * (1 - q * .12)); } g.applyMatrix4(new T.Matrix4().makeRotationY(a)); g.translate(.12, 6.55, .05); g.computeVertexNormals(); const n = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, Math.sin(a) * .3, .9, Math.cos(a) * .3); f.push(branco(g)); } } return [mergeGeometries(t), mergeGeometries(f)]; }
function tufo() { const l = []; for (let i = 0; i < 3; i++) { const g = new T.PlaneGeometry(.75, .5); g.translate(0, .24, 0); g.rotateY(i * 1.05); const n = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); l.push(branco(g)); } return [mergeGeometries(l)]; }
export const TIPOS = {};
export function prepararVegetacao(cadeira, cimento) {
  const a = arvore(3), i = arvore(8, 40, 2.1), p = palmeira(); const tr = M.madeira.clone(); tr.color.set('#a5927a'); const tp = M.concreto.clone(); tp.color.set('#c9c2b0');
  TIPOS.arvore = [[a[0], tr], [a[1], M.folha]]; TIPOS.ipe = [[i[0], tr], [i[1], M.ipe]]; TIPOS.palmeira = [[p[0], tp], [p[1], M.palma]]; TIPOS.capim = [[tufo()[0], M.capim]];
  TIPOS.cadeira = [[cadeira.geometry, cadeira.material]]; TIPOS.cimento = [[cimento.geometry, cimento.material]];
}
const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(), p = new T.Vector3();
export function instanciar(tipo, lista, sombra = true) { return TIPOS[tipo].map(([g, m]) => { const o = new T.InstancedMesh(g, m, lista.length); lista.forEach((l, i) => o.setMatrixAt(i, m4.compose(p.set(l[0], l[1], l[2]), q.setFromEuler(e.set(0, l[4], 0)), s.setScalar(l[3])))); o.castShadow = sombra && tipo !== 'capim'; o.receiveShadow = true; o.computeBoundingSphere(); return o; }); }
