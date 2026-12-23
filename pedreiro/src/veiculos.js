import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const CORES = ['#b3b6b8', '#e9e9e6', '#17181a', '#a81c1c', '#5a5e62', '#1c4f8c', '#c9ccd0', '#6b1220', '#2c4a38', '#d8b13a', '#7c5a3c', '#30506e'];
export const FICHA = { // preço, velocidade m/s, aceleração, nome
  hatch: { nome: 'Pardal 1.0', preco: 18000, vmax: 36, ac: 4.2, tanque: 45, entre: 2.44 }, sedan: { nome: 'Capital 1.6', preco: 34000, vmax: 42, ac: 5, tanque: 50, entre: 2.7 }, pickup: { nome: 'Boiadeiro CD', preco: 42000, vmax: 38, ac: 4.8, tanque: 60, entre: 2.95 }, furgao: { nome: 'Entrega Max', preco: 39000, vmax: 32, ac: 3.6, tanque: 60, entre: 2.9 }, suv: { nome: 'Serra 2.0', preco: 78000, vmax: 45, ac: 5.8, tanque: 55, entre: 2.62 }, caminhao: { nome: 'Carga 710', preco: 65000, vmax: 26, ac: 2.4, tanque: 120, entre: 4.45 }, onibus: { vmax: 20, ac: 1.8, entre: 6.4 },
};
const CAP = 70, ESC = new T.Matrix4(), RODA = new T.Matrix4(), RR = new T.Matrix4(), FR = new T.Frustum(), PM = new T.Matrix4(), SP = new T.Sphere(), k = new T.Color();
export class Frota {
  async carregar(ld, cena, q) {
    this.t = {}; this.uNoite = { value: 0 }; this.q = q;
    const pintura = new T.MeshPhysicalMaterial({ roughness: .38, metalness: .25, clearcoat: .8, clearcoatRoughness: .12, envMapIntensity: 1.1 }), vidro = new T.MeshStandardMaterial({ color: 0x0d1216, roughness: .06, metalness: .3, envMapIntensity: 1.4 }), resto = new T.MeshStandardMaterial({ vertexColors: true, roughness: .55, side: T.DoubleSide }), luz = new T.MeshStandardMaterial({ vertexColors: true, roughness: .15 });
    luz.onBeforeCompile = s => { s.uniforms.uN = this.uNoite; s.fragmentShader = 'uniform float uN;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * (uN * 4. + .04);'); };
    await Promise.all(Object.keys(FICHA).map(async n => { const g = (await ld('m/' + n + '.glb')).scene, car = g.getObjectByName('carro'), roda = g.getObjectByName('roda'), partes = { p: [], v: [], r: [], l: [], w: [] };
      const cor = (m, lista) => { const h = m.geometry.clone(), c = m.material.color, N = h.attributes.position.count, a = new Float32Array(N * 3); for (let i = 0; i < N; i++) a.set([c.r, c.g, c.b], i * 3); h.setAttribute('color', new T.BufferAttribute(a, 3)); lista.push(h); };
      car.traverse(m => { if (!m.isMesh) return; const b = m.material.name; b === 'lataria' ? partes.p.push(m.geometry) : b === 'vidroC' ? partes.v.push(m.geometry) : /farol|lanterna/.test(b) ? cor(m, partes.l) : cor(m, partes.r); }); roda.traverse(m => m.isMesh && cor(m, partes.w));
      const I = (l, m, cap, s) => { if (!l.length) return null; const o = new T.InstancedMesh(mergeGeometries(l), m, cap); o.frustumCulled = false; o.castShadow = s; o.receiveShadow = true; o.count = 0; cena.add(o); return o; };
      const u = car.userData; this.t[n] = { u, comp: (u.comp[1] - u.comp[0]) / 2, larg: u.larg / 2, meio: -(u.comp[0] + u.comp[1]) / 2, p: I(partes.p, pintura, CAP, true), v: I(partes.v, vidro, CAP, true), r: I(partes.r, resto, CAP, true), l: I(partes.l, luz, CAP, false), w: I(partes.w, resto, CAP * 4, true), n: 0 }; const pp = this.t[n].p; pp.setColorAt(0, k); }));
  }
  comeca(cam) { cam.updateMatrixWorld(); FR.setFromProjectionMatrix(PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.c = cam.position; for (const n in this.t) this.t[n].n = 0; }
  desenha(tipo, cor, m, giro = 0, est = 0, dentro = false) {
    const t = this.t[tipo], i = t.n; if (i >= CAP) return; SP.center.setFromMatrixPosition(m); SP.radius = t.comp + 12; const d = SP.center.distanceTo(this.c); if (d > this.q.carros || !FR.intersectsSphere(SP)) return; t.n++;
    for (const p of [t.p, t.v, t.r, t.l]) p?.setMatrixAt(i, dentro && p === t.v ? ZERO : m); if (dentro) t.p.setMatrixAt(i, ZERO); t.p.setColorAt(i, k.set(typeof cor === 'number' ? CORES[cor % CORES.length] : cor));
    for (let r = 0; r < 4; r++) { const [x, y, z] = t.u.rodas[r]; RODA.makeTranslation(x, y, -z); if (r < 2) RODA.multiply(RR.makeRotationY(est)); RODA.multiply(RR.makeRotationX(giro)); t.w.setMatrixAt(i * 4 + r, ESC.multiplyMatrices(m, RODA)); }
  }
  termina(noite) { this.uNoite.value = noite; for (const n in this.t) { const t = this.t[n]; for (const p of [t.p, t.v, t.r, t.l, t.w]) if (p) { p.count = p === t.w ? t.n * 4 : t.n; p.visible = p.count > 0; p.instanceMatrix.needsUpdate = true; if (p.instanceColor) p.instanceColor.needsUpdate = true; } } }
}
const ZERO = new T.Matrix4().makeScale(0, 0, 0);
