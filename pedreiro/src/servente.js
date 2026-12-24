import * as T from 'three';
import { Boneco } from './pessoas.js';
import { angDif, clamp } from './util.js';
import { LITROS } from './projetos.js';
import { solo } from './terreno.js';
const v = new T.Vector3(), w = new T.Vector3(), m = new T.Matrix4();
const NX = 44, NZ = 50, P = .5, CB = 60;
// caminho dentro do lote, desviando das paredes e dos montes
function rota(obra, de, para) {
  const b = new Uint8Array(NX * NZ), C = (x, z) => [Math.floor((x + 11) / P), Math.floor((2 - z) / P)], id = (i, k) => k * NX + i, X = i => (i + .5) * P - 11, Zz = k => 2 - (k + .5) * P;
  for (const [x, z, r] of [[-9.3, -6.2, 1.5], [-9.6, -2.6, .8], [8.3, -3, 1.6], [8.6, -6.4, 1.3]]) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) if (Math.hypot(X(i) - x, Zz(k) - z) < r) b[id(i, k)] = 1;
  const et = obra.alvs[0]; for (const q of et.ws) { if (!q.fi[0].some(k => et.feito[k])) continue; const n = Math.ceil(q.c / .2); for (let s = 0; s <= n; s++) { const a = q.c * s / n; if (q.vaos.some(o => o.y0 === 0 && a > o.a + .12 && a < o.b - .12)) continue; const x = q.x0 + q.dx * a, z = q.z0 + q.dz * a, [ci, ck] = C(x, z); for (let i = ci - 1; i <= ci + 1; i++) for (let k = ck - 1; k <= ck + 1; k++) if (i >= 0 && k >= 0 && i < NX && k < NZ && Math.hypot(X(i) - x, Zz(k) - z) < .36) b[id(i, k)] = 1; } }
  const [si, sk] = C(clamp(de.x, -10.9, 10.9), clamp(de.z, -22.9, 1.9)), ant = new Int32Array(NX * NZ).fill(-2), fila = [id(si, sk)]; ant[fila[0]] = -1; let m = fila[0], md = 1e9;
  for (let h = 0; h < fila.length; h++) { const c = fila[h], i = c % NX, k = (c - i) / NX, d = Math.hypot(X(i) - para.x, Zz(k) - para.z); if (d < md) { md = d; m = c; } for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = i + a, y = k + e; if (x < 0 || y < 0 || x >= NX || y >= NZ) continue; const n = id(x, y); if (b[n] || ant[n] !== -2 || (a && e && (b[id(x, k)] || b[id(i, y)]))) continue; ant[n] = c; fila.push(n); } }
  const r = []; for (let c = m; c >= 0; c = ant[c]) { const i = c % NX; r.push([X(i), Zz((c - i) / NX)]); } return r.reverse().filter((_, i, l) => i % 2 === 0 || i === l.length - 1);
}
export const FALAS = { fazer: ['Pode deixar, patrão. Vou virar a massa.', 'Já tô fazendo a massa.', 'É pra já!'], pronta: ['Massa pronta, tô levando.', 'Saiu a massa! Tô indo aí.'], entrega: ['Tá na mão, patrão!', 'Massa fresquinha. Aproveita que ela endurece.', 'Pode meter a colher!'], falta: ['Patrão, falta cimento ou areia.', 'Acabou o material da massa. Tem que comprar.'], tijolo: ['Vou buscar os tijolos.', 'Trazendo tijolo!'], tijoloOk: ['Tijolo tá aí do lado.', 'Pronto, mais tijolo pra você.'], semTijolo: ['Não tem mais tijolo na obra, patrão.'], molha: ['Tijolo molhado gruda melhor. Deixa comigo.'], limpa: ['Vou dar uma geral na obra.'] };
export class Servente {
  constructor(cena, gltf, car, pas) {
    this.b = new Boneco(gltf); cena.add(this.b.o); this.car = new T.Group(); this.corpo = car.getObjectByName('carrinho'); this.massa = car.getObjectByName('carrinhoMassa'); this.car.add(this.corpo, this.massa); this.massa.traverse(o => o.isMesh && (o.material.roughness = .55)); this.car.traverse(o => { o.castShadow = o.receiveShadow = true; }); cena.add(this.car); this.pa = pas; cena.add(pas); this.est = 'ocioso'; this.t = 0; this.fila = []; this.litros = 0; this.auto = true; this.vida = 0; this.inc = 0; this.pilha = 0; this.pilhaPos = new T.Vector3();
  }
  chegar(obra) { this.obra = obra; const p = obra.mundo(v.set(-6, 0, -4.5)); this.x = p.x; this.z = p.z; this.r = obra.lote.r; this.est = 'ocioso'; this.fila = []; this.litros = 0; this.canteiro = this.canteiro || 0; this.pilha = 0; this.bx = -7; this.soltarEm(-4.8, -3.2, Math.PI / 2); this.preso = false; }
  soltarEm(lx, lz, lr) { const p = this.obra.mundo(v.set(lx, 0, lz)); this.cx = p.x; this.cz = p.z; this.cr = this.obra.lote.r + lr; }
  mandar(o, jogo) { if (this.est !== 'ocioso' && !this.fila.includes(o)) { this.fila.push(o); jogo.fala('Zé', 'Assim que terminar aqui eu faço.'); return; } this.comecar(o, jogo); }
  comecar(o, j) {
    const F = k => FALAS[k][Math.floor(Math.random() * FALAS[k].length)]; this.ordem = o; j.avisoFalta = 0;
    if ((o === 'trazer' || o === 'massa') && this.litros > (o === 'massa' ? CB - 6 : 4)) { j.fala('Zé', 'Já tô levando a massa.'); this.irCarrinho(() => { this.ir(...this.lado(j), 'entregar'); }); }
    else if (o === 'massa' || o === 'trazer') { if (this.canteiro < 5 && (j.est.cimento < 1 || j.est.areia < 1)) { j.fala('Zé', F('falta')); this.est = 'ocioso'; this.auto && (this.pausa = 25); return; } j.fala('Zé', F('fazer')); this.preso ? this.ir(-6, -5, 'chegouMassa') : this.irCarrinho(() => this.ir(-6, -5, 'chegouMassa')); }
    else if (o === 'tijolo') { if (j.est.tijolo < 1) { j.fala('Zé', F('semTijolo')); this.est = 'ocioso'; return; } j.fala('Zé', F('tijolo')); this.ir(6.4, -3.4, 'pegouTijolo'); }
    else if (o === 'molhar') { j.fala('Zé', F('molha')); this.ir(6.4, -3.4, 'molhar'); } else if (o === 'limpar') { j.fala('Zé', F('limpa')); this.ir(0, -5, 'limpar'); }
  }
  irCarrinho(f) { const p = this.obra.local(v.set(this.cx - Math.sin(this.cr) * 1.55, 0, this.cz - Math.cos(this.cr) * 1.55)); this.depois = f; this.ir(p.x, p.z, 'pegarCarrinho'); }
  ir(lx, lz, fim) { const de = this.obra.local(w.set(this.x, 0, this.z)); this.cam = rota(this.obra, de, { x: lx, z: lz }); this.pi = 0; this.fim = fim; this.est = 'indo'; }
  passo(dt, j) { if (j.cfg.facil && this.ordem === 'massa' && this.est !== 'ocioso') dt *= 1.7;
    const o = this.obra; if (!o) return; this.b.limpa(); this.t += dt; const F = k => FALAS[k][Math.floor(Math.random() * FALAS[k].length)]; if (this.litros > 0) { this.vida -= dt; if (this.vida <= 0) { this.litros = 0; j.fala('Zé', 'Essa massa endureceu, patrão. Joguei fora.'); } } this.pausa = Math.max(0, (this.pausa || 0) - dt);
    let anda = 0; const jl = o.local(w.copy(j.jog.p)), px = jl.x, pz = jl.z; this.pa.visible = false;
    if (this.est === 'indo') {
      const c = this.cam[this.pi]; if (!c) this.chegou(j, F); else { const p = o.mundo(v.set(c[0], 0, c[1])), dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz), al = Math.atan2(dx, dz), vv = this.preso ? 1.25 : 1.75; this.r += angDif(this.r, al) * Math.min(1, dt * (this.preso ? 5 : 8)); const f = Math.max(.15, Math.cos(angDif(this.r, al))); anda = vv * f; if (d < .28) this.pi++; else { this.x += dx / d * anda * dt; this.z += dz / d * anda * dt; } if (this.fim === 'entregar' && Math.hypot(p.x - j.jog.p.x, p.z - j.jog.p.z) < 1.9 && Math.hypot(this.x - j.jog.p.x, this.z - j.jog.p.z) < 2.4) this.pi = 99; }
    } else if (this.est === 'misturar') { this.virar(dt, o, 14); if (this.t > 13) { this.canteiro += LITROS; j.som.t('pa'); this.est = 'encher'; this.t = 0; } else if (Math.floor(this.t / 1.05) !== Math.floor((this.t - dt) / 1.05)) j.som.t('pa', this.x, this.z); j.progMassa = this.t / 13; }
    else if (this.est === 'encher') { this.virar(dt, o); if (this.t > 3.2) { const q = Math.min(CB - this.litros, this.canteiro); this.canteiro -= q; this.litros += q; this.vida = 420; j.fala('Zé', F('pronta')); this.ir(...this.lado(j), 'entregar'); } }
    else if (this.est === 'molhar' || this.est === 'limpar') { this.b.parado(dt); this.b.rx('chest', .35); if (this.t > 5) { if (this.est === 'molhar') j.molhado = 120; else { let n = 0; for (let i = j.fis.b.length - 1; i >= 0; i--) { if (j.fis.b[i].esc === 1) n++; j.fis.apaga(i); } j.est.tijolo += n; j.fala('Zé', n ? `Tudo limpo. Salvei ${n} tijolos.` : 'Tudo limpo.'); } this.livre(j); } }
    else { this.b.parado(dt); const al = Math.atan2(j.jog.p.x - this.x, j.jog.p.z - this.z); this.r += angDif(this.r, al) * Math.min(1, dt * 2); if (this.auto && !this.pausa && o.atual && o.atual.massa && !o.pronta && Math.hypot(px, pz + 8) < 26) { if (this.litros < (j.cfg.facil ? 26 : 8)) this.comecar('massa', j); else if (j.distCarrinho() > 6.5) { this.pausa = 8; this.comecar('trazer', j); } } }
    if (anda) { const s = this.b.andar(dt, anda); if (this.preso) this.b.rx('chest', .16); else this.b.bracosSoltos(s); }
    const y = solo(this.x, this.z); this.b.o.position.set(this.x, y, this.z); this.b.o.rotation.y = this.r;
    this.inc += ((this.preso ? .25 : 0) - this.inc) * Math.min(1, dt * 6); if (this.preso) { this.cx = this.x + Math.sin(this.r) * 1.56; this.cz = this.z + Math.cos(this.r) * 1.56; this.cr = this.r; for (const [l, s] of [['L', 1], ['R', -1]]) { const ci = Math.cos(this.inc), si = Math.sin(this.inc); this.b.ik(l, s * .3, .18 + .34 * ci + 1.36 * si + .07, 1.56 + .34 * si - 1.36 * ci - .03, s * .5, .1, -1); } }
    this.car.position.set(this.cx, solo(this.cx, this.cz) + .18, this.cz); this.car.rotation.set(this.inc, this.cr, 0, 'YXZ'); this.massa.visible = this.litros > .5; this.massa.position.y = -.13 * (1 - this.litros / CB); this.massa.scale.setScalar(.9 + .1 * this.litros / CB); if (this.preso && anda && Math.random() < dt * 3) j.som.t('roda', this.x, this.z);
  }
  virar(dt, o) { const b = this.b, f = this.t * 6, k = Math.sin(f), al = o.lote.r - Math.PI / 2 - .35; this.r += angDif(this.r, al) * Math.min(1, dt * 6); b.rx('hips', .18); b.rx('thighL', -.55); b.rx('shinL', .5); b.rx('thighR', .05); b.rx('shinR', .25); b.rx('chest', .32 + k * .1); b.rx('head', .15); const A = [-.12, 1.02 + k * .1, .38], B = [.18, .16 + Math.max(0, k) * .28, 1.15 + k * .12]; const L = t => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; b.ik('R', ...L(.03), -.8, .2, -.7); b.ik('L', ...L(.48), .8, .3, -.4); this.pa.visible = true; m.makeRotationY(this.r).setPosition(this.x, solo(this.x, this.z), this.z); const a = v.set(...A).applyMatrix4(m).clone(), c = w.set(...B).applyMatrix4(m); this.pa.position.copy(a); this.pa.lookAt(c); }
  // ponto ao lado do pedreiro, para não tapar a visão
  lado(j) { const p = j.jog.p, g = j.jog.g, a = [1, -1].map(s => { const q = this.obra.local(w.set(p.x + Math.cos(g) * 1.5 * s + Math.sin(g) * .9, 0, p.z - Math.sin(g) * 1.5 * s + Math.cos(g) * .9)); return [q.x, q.z]; }), m = this.obra.local(w.set(this.x, 0, this.z)), d = q => Math.hypot(q[0] - m.x, q[1] - m.z); return d(a[0]) < d(a[1]) ? a[0] : a[1]; }
  livre(j) { this.est = 'ocioso'; const n = this.fila.shift(); if (n) this.comecar(n, j); }
  chegou(j, F) {
    this.t = 0; const o = this.obra; switch (this.fim) {
      case 'pegarCarrinho': this.preso = true; this.r = this.cr; this.depois(); break;
      case 'chegouMassa': this.preso = false; this.soltarEm(-4.6, -5.2, -.4); this.ir(-5.6, -3.7, 'naMassa'); break;
      case 'naMassa': if (this.canteiro >= 20) this.est = 'encher0'; if (this.est === 'encher0') { this.est = 'encher'; } else if (j.est.cimento >= 1 && j.est.areia >= 1) { j.est.cimento--; j.est.areia--; this.est = 'misturar'; } else if (this.canteiro > 0) this.est = 'encher'; else { j.fala('Zé', F('falta')); this.pausa = 25; this.livre(j); } break;
      case 'entregar': if (!this.preso) { const f = () => this.ir(...this.lado(j), 'entregar'); this.irCarrinho(f); break; } this.preso = false; j.som.t('solta', this.x, this.z); j.fala('Zé', F('entrega')); this.ir(-5.6, -2.8, 'fim'); break;
      case 'pegouTijolo': { const p = o.local(w.copy(j.jog.p)); this.ir(p.x + .9, p.z + .5, 'largouTijolo'); break; }
      case 'largouTijolo': { const n = Math.min(60, j.est.tijolo - this.pilha); this.pilha = Math.max(0, this.pilha) + Math.max(0, n); if (this.pilha > j.est.tijolo) this.pilha = j.est.tijolo; this.pilhaPos.set(this.x + Math.sin(this.r) * .6, 0, this.z + Math.cos(this.r) * .6); j.som.t('tijolo', this.x, this.z); j.fala('Zé', F('tijoloOk')); this.livre(j); break; }
      case 'molhar': this.est = 'molhar'; break; case 'limpar': this.est = 'limpar'; break; default: this.livre(j);
    }
  }
}
// segundo pedreiro contratado por dia
export class Ajudante {
  constructor(cena, gltf) { this.b = new Boneco(gltf); this.b.o.visible = false; cena.add(this.b.o); this.t = 0; this.x = this.z = 0; this.r = 0; this.k = -1; }
  chegar(o) { const p = o.mundo(v.set(4, 0, -4)); this.x = p.x; this.z = p.z; this.y = p.y; }
  passo(dt, j) {
    const o = j.obra; this.b.o.visible = !!(j.ajudante && o); if (!this.b.o.visible) return; this.b.limpa(); const et = o.atual; let anda = 0;
    if (et && (this.k < 0 || et.feito[this.k] || this.et !== et)) { this.k = o.proxima(); this.et = et; this.t = 0; }
    const tem = et && this.k >= 0 && (!et.item || j.est[et.item] >= et.qi) && (!et.massa || j.serv.canteiro >= et.massa || j.serv.litros >= et.massa);
    if (tem) { const s = et.slots[this.k], n = s.p[2] < -8.5 || et.tipo === 'laje' ? .55 : .55, a = s.ry, p = o.mundo(v.set(s.p[0] + Math.sin(a) * n, 0, s.p[2] + Math.cos(a) * n)), dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz); const andar = Math.max(0, Math.floor((s.p[1] - .3) / 2.6)), ya = solo(p.x, p.z) + andar * 2.75; this.y += (ya - this.y) * Math.min(1, dt * 3); if (d > .5) { this.r += angDif(this.r, Math.atan2(dx, dz)) * Math.min(1, dt * 8); anda = Math.min(1.8, d * 3); this.x += dx / d * anda * dt; this.z += dz / d * anda * dt; } if (d < 1.4) { this.t += dt; const lim = et.tipo === 'alvenaria' ? 1.15 : .75 + et.tempo; if (this.t > lim) { j.gastar(et, true); if (et.tipo === 'alvenaria') { o.espalhar(this.k, 1); o.tijolo(this.k, 0); j.som.t('tijolo', this.x, this.z); o.qs += .88; o.qn++; } else { o.fazer(this.k); j.som.t(et.tipo === 'pintura' ? 'rolo' : 'raspa', this.x, this.z); } this.k = -1; j.conferir(); } } if (d <= .5) { this.r += angDif(this.r, Math.atan2(-Math.sin(a + o.lote.r), -Math.cos(a + o.lote.r))) * Math.min(1, dt * 6); const h = clamp(s.p[1] - andar * 2.75, .3, 1.75), k = Math.sin(this.t * 9) * .06; if (h < .8) { this.b.rx('hips', .35); this.b.rx('thighL', -1.1); this.b.rx('shinL', 1.3); this.b.rx('thighR', -.5); this.b.rx('shinR', 1.1); this.b.b.hips.position.y -= .22; } this.b.ik('R', -.15 + k, h, .5, -.6, -.3, -.6); this.b.ik('L', .14, h, .48, .6, -.3, -.6); } }
    if (anda) this.b.bracosSoltos(this.b.andar(dt, anda)); else if (!tem) this.b.parado(dt); const P = this.b.o; P.position.set(this.x, this.y, this.z); P.rotation.y = this.r;
  }
}
