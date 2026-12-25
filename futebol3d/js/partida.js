// Partida 11 x 11: posse por toques de verdade, domínio, passe, desarme, goleiro e laço principal.
// Regras em regras.js; posicionamento, visão de jogo e jogadas em tatica.js.
import { dados } from './atletas.js';
import { G, R, V3, dist, cl, rnd, ang, tempoRasteiro, vAlta } from './bola.js';
import { Regras } from './regras.js';
import { Tatica, FORM, PAPEL } from './tatica.js';
import { Controle, NIVEL } from './controle.js';
export { FORM, NIVEL };
const hyp = v => Math.hypot(v.x, v.z), GOLX = 52.5;
/** trajetos da bola durante os dribles: [tempo, lateral(+ = esquerda), frente] a partir da pose inicial */
export const DRIBLES = {
  corte: { vel: 1.25, rota: [[0, 0, .5], [.36, -.06, .62], [.62, .42, .8], [.95, .7, 1.35], [1.25, .85, 2.0]], sai: .5 },
  corteE: { vel: 1.25, rota: [[0, 0, .5], [.36, .06, .62], [.62, -.42, .8], [.95, -.7, 1.35], [1.25, -.85, 2.0]], sai: -.5 },
  puxada: { vel: 1.3, rota: [[0, 0, .6], [.4, .02, .32], [.62, .1, .26], [.95, .55, .55], [1.25, .95, .95]], sai: .8 },
  puxadaE: { vel: 1.3, rota: [[0, 0, .6], [.4, -.02, .32], [.62, -.1, .26], [.95, -.55, .55], [1.25, -.95, .95]], sai: -.8 },
  girobola: { vel: 1.2, rota: [[0, 0, .5], [.45, .08, .62], [.8, .5, .7], [1.25, 1.25, .7]], sai: 1.35, yaw: 1 },
  girobolaD: { vel: 1.2, rota: [[0, 0, .5], [.45, -.08, .62], [.8, -.5, .7], [1.25, -1.25, .7]], sai: -1.35, yaw: 1 },
  drible: { vel: 1.3, rota: [[0, 0, .6], [.6, 0, 1.05], [.85, .3, 1.35], [1.3, .6, 2.2]], sai: .25 }
};
export class Partida {
  constructor(bola, times, juiz, ui, auxiliares = []) {
    this.b = bola; this.T = times; this.juiz = juiz; this.aux = auxiliares; this.ui = ui; this.todos = [...times[0], ...times[1]]; times.forEach((T, t) => T.forEach((j, k) => { j.t = t; j.k = k; j.papel = PAPEL[k]; }));
    this.humano = false; this.ctrl = null; this.ent = { x: 0, z: 0, sprint: false }; this.zerar(); this.saida(0);
  }
  zerar() { this.placar = [0, 0]; this.tempo = 0; this.meio = 1; this.festa = 0; this.stats = [0, 1].map(() => ({ passes: 0, certos: 0, chutes: 0, alvo: 0, faltas: 0, impedimentos: 0, escanteios: 0, posse: 0, desarmes: 0 })); this.todos.forEach(j => { j.amarelos = 0; j.fora = false; j.faltas = 0; j.grupo.visible = true; }); this.instr = [{ pressao: 1 }, { pressao: 1 }]; this.cartoes = []; this.cartao = null; this.meio = 1; this.demo = this.demo || null; }
  /** sentido de ataque: troca no segundo tempo */
  lado(t) { if (this.disp) return t === this.disp.t ? 1 : -1; return (t === 0 ? 1 : -1) * (this.meio === 2 ? -1 : 1); }
  vivos(t) { return this.T[t].filter(j => !j.fora); }
  linha(t) { return this.T[t].filter(j => !j.fora && j.k); }
  limpar(j) { Object.assign(j, { acao: null, correr: null, base: null, corrida: null, marca: null, trava: 0, dec: rnd(.2, .6), comBola: false, marcando: false, an: 0, int: null, sai: null, emo: null, tq: 0, fest: 0, recl: 0, encT: null, virar: null, cartaoPend: null, solta: 0, primeira: null, visto: null, arr: 0, espera: 0 }); j.alc.w = 0; j.vel.set(0, 0, 0); j.lean = j.leanF = 0; }

  // ---------- movimento
  /** onde o corpo estará daqui a T segundos: freia, vira e só então acelera */
  ondeVai(j, dx, dz, v, T, hu) { const h = T / 8, q = hu ? 1.7 : 1; let x = j.pos.x, z = j.pos.z, vx = j.vel.x, vz = j.vel.z; for (let i = 0; i < 8; i++) { const ax = dx * v - vx, az = dz * v - vz, a = Math.hypot(ax, az) || 1e-5, fre = dx * v * vx + dz * v * vz < (vx * vx + vz * vz) * .6, k = Math.min(1, (fre ? 11 : 7.5) * q * h / a, h * 9 * q); vx += ax * k; vz += az * k; x += vx * h; z += vz * h; } return { x, z }; }
  mover(j, alvo, vmax, dt, olhar) {
    if (!j.livre()) return; vmax *= j.perna || 1; const dx = alvo.x - j.pos.x, dz = alvo.z - j.pos.z, d = Math.hypot(dx, dz), v = d < .2 ? 0 : Math.min(vmax, d * 2.2), tx = d > 1e-3 ? dx / d * v : 0, tz = d > 1e-3 ? dz / d * v : 0; this.acel(j, tx, tz, dt, vmax);
    let y = null; const s = hyp(j.vel); if (olhar && s < 3.4) y = Math.atan2(olhar.x - j.pos.x, olhar.z - j.pos.z); else if (s > .4) y = Math.atan2(j.vel.x, j.vel.z); if (y !== null) this.girar(j, y, dt, s > 3 ? 7 : 5);
  }
  // aceleração limitada (arrancar e frear leva tempo, como em gente)
  acel(j, tx, tz, dt, vm = 6) { const ax = tx - j.vel.x, az = tz - j.vel.z, a = Math.hypot(ax, az), fre = tx * j.vel.x + tz * j.vel.z < hyp(j.vel) ** 2 * .6, hu = this.humano && j === this.ctrl ? 1.7 : 1, lim = (fre ? 11 : 7.5) * hu * dt, k = Math.min(1, lim / Math.max(a, 1e-5), dt * 9 * hu); j.vel.x += ax * k; j.vel.z += az * k; }
  girar(j, y, dt, k = 6) { const hu = this.humano && j === this.ctrl ? 1.5 : 1, d = ang(y - j.yaw), al = cl(d * k * 1.15 * hu, -7 * hu, 7 * hu); j.vYaw = (j.vYaw || 0) + (al - (j.vYaw || 0)) * Math.min(1, dt * 13 * hu); j.yaw += j.vYaw * dt; }
  olharPara(j, p, dt, k = 4) { this.girar(j, Math.atan2(p.x - j.pos.x, p.z - j.pos.z), dt, k); }

  /** Toca um clipe de contato com a bola. O corpo se ajusta para que o pé (ou peito, cabeça) do clipe encontre a bola onde ela VAI estar. */
  contato(j, nome, { yaw = j.yaw, lead = .4, vel = 1.1, fade = .12, tol = .75, forca = false, ao, falha, corta = 0, segue = 0 }) {
    const c = dados().clips[nome], b = this.b, ini = Math.max(0, c.ev - lead * vel), T = (c.ev - ini) / vel, p = b.prever(T, new V3()), rr = (t, o) => { const f = cl(t * 30, 0, c.f - 1.001), i = Math.floor(f) * 6 + o; return c.r[i] + (c.r[i + 6] - c.r[i]) * (f % 1); };
    const s = Math.sin(yaw), co = Math.cos(yaw), dx = rr(c.ev, 3) - rr(ini, 3), dz = rr(c.ev, 4) - rr(ini, 4), lx = dx + c.ball[0], lz = dz + c.ball[2], ex = p.x - (lx * co + lz * s) - j.pos.x, ez = p.z - (-lx * s + lz * co) - j.pos.z, e = Math.hypot(ex, ez);
    if (!forca && e > tol + (hyp(j.vel) + 1.4) * T) return false;
    j.comBola = false; const y0 = j.yaw; j.tocar(nome, { inicio: ini, vel, fade, bola: b, corta, segue: segue ? { x: j.vel.x * segue, z: j.vel.z * segue } : null, ajuste: { x: ex, z: ez, yaw: ang(yaw - y0), T, u: 0 }, aoEvento: () => { const q = j.local(c.ball); if (dist(q, b.pos) < (forca ? 1.6 : .75) && Math.abs(q.y - b.pos.y) < .9 && (!b.presa || b.presa.j === j)) { b.presa = null; ao(q); } else if (falha) falha(); } }); j.acao.y0 = yaw; return true;
  }
  ultimoToque(j, tipo = 'pe') { if (this.duplo && this.duplo !== j) this.duplo = null; if (this.semGol && this.tocador && this.tocador !== j && this.fase === 'jogo') this.semGol = false; this.ultimo = j.t; this.tocador = j; this.tipoToque = tipo; }

  // ---------- posse
  assumir(j) {
    const b = this.b, arm = this.armando(); if (arm && arm !== j && arm.t !== j.t) return false; const novo = !this.posse || this.posse.t !== j.t; if (this.impedido(j)) return false; if (this.passe) { const P = this.passe; j.veioDe = P.de; if (P.de.t === j.t && P.de !== j) { this.stats[j.t].certos++; } this.passe = null; } b.dono = j; b.presa = null; this.chute = null; this.semImp = false; this.ultimoToque(j); this.posse = j; if (novo) { this.troca = this.tempo; this.plano = null; this.perdeu = 1 - j.t; } j.dec = j.primeira ? 0 : rnd(.05, .32); j.tq = Math.max(j.tq || 0, .12); j.inicioPosse = this.tempo; j.marcando = false; this.receb = null; return true;
  }
  soltar() { const j = this.b.dono; if (j) j.comBola = false; this.b.dono = null; }
  /** condução: a bola corre solta e é empurrada pelo pé que está passando; quanto mais rápido, mais longe ela vai */
  conduzir(j, dx, dz, v, dt, semToque = false) {
    const b = this.b, hu = this.humano && j === this.ctrl; if (!j.livre()) return; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; j.comBola = true; j.tq -= dt; const vj = hyp(j.vel), vira = vj > 1 ? Math.acos(cl((j.vel.x * dx + j.vel.z * dz) / vj, -1, 1)) : 0; const solta = hu && Math.hypot(b.pos.x - j.pos.x, b.pos.z - j.pos.z) > 1.05; if (vira > .9 && !solta) v = Math.min(v, 2.6 + (3.14 - vira) * .7); if (solta) v = Math.max(v, Math.min(7.6, hyp(b.vel) + 1));
    const ex = b.pos.x - j.pos.x, ez = b.pos.z - j.pos.z, d = Math.hypot(ex, ez), fr = ex * dx + ez * dz, bv = hyp(b.vel);
    if (d > 3.6 || b.pos.y > 1.2) { this.soltar(); return; }
    // o corpo persegue um ponto logo atrás da bola
    const lat = (j.ladoPe || 1) * .10, ax = b.pos.x + b.vel.x * .12 - dx * .40 + dz * lat, az = b.pos.z + b.vel.z * .12 - dz * .40 - dx * lat; let tx = b.vel.x * .75 + (ax - j.pos.x) * 3.4, tz = b.vel.z * .75 + (az - j.pos.z) * 3.4; if (hu && !semToque) { const lt = ex * dz - ez * dx, puxa = cl(1 + (fr - .62) * .28, .72, 1.16); const w = cl((d - .85) / .5, 0, 1); tx = tx * w + (dx * v * puxa + dz * lt * 2.6) * (1 - w); tz = tz * w + (dz * v * puxa - dx * lt * 2.6) * (1 - w); if (v < .6) { tx = ex * 1.5 - dx * .6; tz = ez * 1.5 - dz * .6; } } const m = Math.hypot(tx, tz), vm = Math.min(8, Math.max(v * 1.2, 1.8) + (d > 1.1 ? 1.2 : 0)); if (m > vm) { tx *= vm / m; tz *= vm / m; } this.acel(j, tx, tz, dt);
    const yb = Math.atan2(ex, ez), yd = Math.atan2(dx, dz), y = d > 1.1 ? yb : yd; this.girar(j, y, dt, vj > 3 ? 7 : 6);
    // qual pé alcança: o que está no ar e mais perto da bola
    if (semToque) return; const bvv = hyp(b.vel), torto = hu && bvv > .8 && (b.vel.x * dx + b.vel.z * dz) / bvv < .93; if (j.tq > .1 && !(vira > .7 && j.tq < .25) && !torto) return; const pes = ['footL', 'footR'].map(n => j.osso(n)), di = pes.map((p, i) => dist(p, b.pos) + (j.pe[i].trava ? .22 : 0)), i = di[0] < di[1] ? 0 : 1; const A = j.alc; if (d < .95 && b.pos.y < .45) { A.i = i; A.p.copy(b.pos); A.w = Math.min(1, A.w + dt * 14); }
    if ((j.tq <= 0 || (vira > .7 && j.tq < .2) || torto) && (di[i] < .45 || d < .7 + vj * .03 || (hu && torto && d < 1.12)) && b.pos.y < .4) {
      const vn = Math.min(v, vj + 1.5), rap = cl((vn - 2) / 5, 0, 1), T = (vn < 1 ? .5 : .42 + rap * .42) * (hu ? .72 : 1), fol = hu ? .42 + rap * .42 : .4 + rap * .75, press = this.pressao(j), er = rnd(-1, 1) * (.03 + .05 * rap + (press < 1.6 ? .05 : 0)); j.ladoPe = i ? -1 : 1; const F = this.ondeVai(j, dx, dz, v, T, hu), gx = cl(F.x + (dx + dz * er) * fol, -51.7, 51.7), gz = cl(F.z + (dz - dx * er) * fol, -33.4, 33.4), ux = gx - b.pos.x, uz = gz - b.pos.z, D = Math.hypot(ux, uz), borda = Math.min(ux ? (Math.sign(ux) * 52.1 - b.pos.x) * D / ux : 99, uz ? (Math.sign(uz) * 33.7 - b.pos.z) * D / uz : 99), u = Math.min(D / T + ATR * T, Math.sqrt(4.2 * Math.max(.25, borda))); b.vel.set(ux / D * u, vn > 5 ? .35 : 0, uz / D * u); b.q++; b.ef = 0; j.tq = T * .72; j.pesado = 0; this.ultimoToque(j); if (rap > .7 && Math.random() < (hu ? .012 : .025)) { b.vel.multiplyScalar(hu ? 1.2 : 1.35); j.pesado = 1; }
    }
  }
  /** tenta a ação já; se a bola ainda está longe do pé, guarda a intenção e se aproxima antes de tocar */
  tentar(j, alvo, f) { if (f()) { j.int = null; return true; } if (this.b.dono === j) j.int = { f, alvo, ate: this.tempo + 1.3 }; return this.b.dono === j; }
  intencao(j, dt) { const I = j.int; if (!I) return false; if (this.b.dono !== j || this.tempo > I.ate) { j.int = null; return false; } if (I.f()) { j.int = null; return true; } if (this.b.dono !== j) { j.int = null; return true; } const v = hyp(this.b.vel); this.conduzir(j, I.alvo.x - j.pos.x, I.alvo.z - j.pos.z, Math.max(2.6, v), dt, true); return true; }
  pressao(j) { let m = 99; for (const o of this.T[1 - j.t]) if (!o.fora && o.livre()) m = Math.min(m, dist(o.pos, j.pos)); return m; }
  driblar(j, nome) {
    const b = this.b, D = DRIBLES[nome], c = dados().clips[nome]; if (!D || !j.livre() || dist(j.pos, b.pos) > 1.25) return false; const o = j.pos.clone(), y = j.yaw, s = Math.sin(y), co = Math.cos(y), v0 = Math.min(3.5, hyp(j.vel)); b.dono = null; j.comBola = false; const T = D.rota.at(-1)[0] / D.vel;
    b.presa = { j, tipo: 'rota', t: 0, D, P: D.rota.map(([t, x, z]) => { const f = z + v0 * t * .32; return [t / D.vel, o.x + x * co + f * s, o.z - x * s + f * co]; }), de: b.pos.clone() }; j.tocar(nome, { vel: D.vel, fade: .14, corta: D.rota.at(-1)[0] - .02, ajuste: { x: s * v0 * T * .32, z: co * v0 * T * .32, T, u: 0 } }); j.arr = 1.1; j.sai = y + D.sai; this.ultimoToque(j);
    // quem marca pode ser enganado
    for (const d of this.linha(1 - j.t)) if (d.livre() && dist(d.pos, j.pos) < 2.8 && Math.random() < .55) { d.trava = rnd(.6, 1.0); d.vendido = .5; if (Math.random() < .3) d.tocar('tropeco', { fade: .2, vel: 1.2, corta: .8 }); } return true;
  }

  // ---------- passe e chute
  /** pas: { alvo, para, modo: 'pe' | 'espaco' | 'alto' | 'cruza' } */
  passar(j, pas) {
    const b = this.b, al = pas.alvo, y = Math.atan2(al.x - b.pos.x, al.z - b.pos.z), d = dist(b.pos, al), alto = pas.modo === 'alto' || pas.modo === 'cruza', L = j.local([.2, 0, 0]), esq = dist(L, b.pos) < dist(j.pos, b.pos) - .02 && Math.random() < .8 ? 'E' : ''; const vj = hyp(j.vel);
    const nome = (alto ? 'cruzamento' : d > 21 ? 'passeforte' : d < 13 || vj < 1.2 ? 'chapacurta' : 'passe') + esq, curto = nome.startsWith('chapacurta'); const era = b.dono === j; if (era) this.soltar();
    const bate = () => { if (pas.refaz) { const q = pas.refaz(); if (Math.abs(ang(Math.atan2(q.x - b.pos.x, q.z - b.pos.z) - y)) < .5) al.copy(q); }
      this.ultimoToque(j); this.anotaImpedimento(j); const er = (pas.erro ?? .02 + (this.pressao(j) < 1.8 ? .035 : 0) + (alto ? .02 : 0)), t0 = rnd(-1, 1) * er, a = al.clone(); if (pas.modo !== 'pe' || d > 8) { const dx = a.x - b.pos.x, dz = a.z - b.pos.z; a.x += -dz * t0; a.z += dx * t0; }
      const t = alto ? b.alta(a, pas.vh || vAlta(d), pas.y ?? (pas.modo === 'cruza' ? 1.9 : .5)) : b.rasteira(a, pas.vf ? pas.vf : pas.modo === 'espaco' ? 5.5 : cl(5.5 + d * .13, 6, 9)); if (alto) { b.ef = 0; b.freio = pas.modo === 'alto' ? 1 : 0; }
      this.passe = { de: j, para: pas.para, modo: pas.modo, alvo: a, t0: this.tempo, t }; this.receb = pas.para || null; this.stats[j.t].passes++; j.trava = .35; if (pas.para) { pas.para.primeira = pas.depois || null; pas.para.encT = null; } this.ui.passe && this.ui.passe(this.passe); if (pas.ao) pas.ao();
    };
    const meu = this.humano && j === this.ctrl, ok = this.contato(j, nome, { yaw: y, lead: (curto ? .30 : alto ? .5 : .38) * (meu ? .74 : 1), vel: meu ? 1.4 : 1.15, corta: (curto ? .32 : .5) * (meu ? .7 : 1), segue: alto ? .3 : .55, ao: bate, falha: () => { if (!b.dono && !b.presa) this.receb = j; }, tol: 1.25 }); if (ok) this.prep = j; if (!ok && era) { b.dono = j; } return ok;
  }
  finalizar(j, op = {}) {
    const s = this.lado(j.t), b = this.b, gol = { x: s * GOLX, z: 0 }, d = dist(b.pos, gol), g = this.T[1 - j.t][0], canto = op.canto ?? (g.pos.z > .25 ? -1 : g.pos.z < -.25 ? 1 : Math.random() < .5 ? 1 : -1), er = cl(d / 32, .15, 1) * (this.pressao(j) < 1.6 ? 1.5 : 1) * this.nv(j.t).erra, al = new V3(s * GOLX, op.y ?? cl(rnd(.2, 1.7) + rnd(-1, 1) * er * .9, R, 4), op.z ?? (canto * rnd(2.2, 3.4) + rnd(-1, 1) * er * 2)), col = op.colocado ?? (d < 17 && Math.random() < .5), y = Math.atan2(al.x - b.pos.x, al.z - b.pos.z), era = b.dono === j; if (era) this.soltar(); const L = j.local([.2, 0, 0]), esq = dist(L, b.pos) < dist(j.pos, b.pos) - .02 ? 'E' : '';
    const ok = this.contato(j, op.clipe || (b.pos.y > .7 ? 'voleio' : (col ? 'colocado' : 'chute') + esq), { yaw: y, lead: op.lead || (col ? .36 : .46) * (this.humano && j === this.ctrl ? .76 : 1), vel: this.humano && j === this.ctrl ? 1.4 : 1.12, tol: 1.3, corta: this.humano && j === this.ctrl ? .5 : .7, segue: .3, forca: op.forca, ao: () => { this.ultimoToque(j); this.anotaImpedimento(j); const v = op.v || (col ? rnd(18, 22) : rnd(24, 30)), D = dist(b.pos, al); b.ef = 0; b.alta(al, v, al.y); if (op.ef || (col && D > 12)) this.curva(al, v, op.ef || canto * -s * rnd(.12, .3)); this.chute = { t: D / v, alvo: al, time: j.t, j, t0: this.tempo, def: 0 }; const S = this.stats[j.t]; S.chutes++; if (Math.abs(al.z) < 3.6 && al.y < 2.4) S.alvo++; this.receb = null; this.passe = null; j.trava = .5; this.ui.lance(op.nome || (col ? 'Chute colocado' : d > 22 ? 'Chute de fora da área' : 'Finalização')); }, falha: () => { this.receb = j; } }); if (ok) this.prep = j; if (!ok && era) b.dono = j; return ok;
  }
  /** aplica efeito e corrige a saída para a curva terminar no alvo */
  curva(al, v, ef) { const b = this.b; b.ef = ef; let ex = al.x, ez = al.z, ey = al.y; const t = dist(b.pos, al) / v; for (let k = 0; k < 7; k++) { b.vel.set((ex - b.pos.x) / t, (ey - b.pos.y) / t + G * t / 2, (ez - b.pos.z) / t); const p = b._voo(t); ex += (al.x - p.x) * .8; ez += (al.z - p.z) * .8; ey += (al.y - p.y) * .9; } b.q++; }
  cabecear(j) {
    const b = this.b, s = this.lado(j.t), dg = dist(j.pos, { x: s * GOLX, z: 0 }), fin = dg < 16 && Math.abs(j.pos.z) < 12, defe = (j.pos.x * s) < -20, T = this.linha(j.t).filter(m => m !== j && m.livre()), m = T.sort((x, y) => Math.abs(dist(x.pos, j.pos) - 11) - Math.abs(dist(y.pos, j.pos) - 11))[0]; let al = fin ? new V3(s * GOLX, rnd(.2, 2), rnd(-3.4, 3.4)) : defe && j.pos.x * s < -40 && Math.random() < .35 ? new V3(-s * 54, .1, (Math.sign(j.pos.z || 1)) * Math.max(9, Math.abs(j.pos.z) + 4)) : defe || !m ? new V3(j.pos.x + s * 20, .1, j.pos.z + Math.sign(j.pos.z || 1) * 9) : m.pos.clone(); const p = b.prever(.36), baixa = p.y < 1.35;
    return this.contato(j, baixa ? 'peixinho' : hyp(j.vel) > 2.5 ? 'cabeceiocorrida' : 'cabeceio', { yaw: Math.atan2(al.x - p.x, al.z - p.z), lead: .36, vel: 1.25, tol: .7, ao: () => { if (this.impedido(j)) return; this.ultimoToque(j, 'cabeca'); this.anotaImpedimento(j); if (fin) { b.alta(al, rnd(13, 17), al.y); this.chute = { t: 1, alvo: al, time: j.t, j, t0: this.tempo, def: 0 }; this.stats[j.t].chutes++; this.ui.lance('Cabeceio'); } else { b.alta(al, 11, .3); this.receb = m || null; this.passe = m ? { de: j, para: m, modo: 'pe', alvo: al, t0: this.tempo, t: 1 } : null; } j.trava = .8; } });
  }

  // ---------- receber a bola
  /** instante mais cedo em que j alcança a trajetória; tMin permite "esperar" a bola chegar */
  encontro(j, tMin = 0) {
    const b = this.b, p = this._pe ||= new V3(), alt = j.k ? 2.25 : 2.6; for (let t = Math.max(.05, tMin); t < 4.6; t += t < 1.5 ? .08 : .16) { b.prever(t, p); if (p.y > alt) continue; if (Math.abs(p.x) > 52.6 || Math.abs(p.z) > 34.2) break; if (this.tempoAte(j, p) <= t) return { t, p: p.clone() }; } b.prever(4.8, p); return { t: 4.8 + this.tempoAte(j, p), p: p.clone() };
  }
  tempoAte(j, p) { const dx = p.x - j.pos.x, dz = p.z - j.pos.z, d = Math.hypot(dx, dz); if (d < .7) return 0; const v0 = cl((j.vel.x * dx + j.vel.z * dz) / d, -3, 7); return (j.trava > 0 ? j.trava : 0) + (j.acao ? .4 : 0) + Math.max(0, d - .55) / 6.7 + .32 * (1 - v0 / 6.7); }
  // a cada instante, quem de cada time vai na bola solta
  disputar() {
    const b = this.b; this.alvoBola = [null, null]; if (b.presa && b.presa.tipo === 'mao') return; if (b.dono || this.armando()) return;
    for (const t of [0, 1]) { let m = null; if (this.treino === 1 - t && !this.chute) continue; for (const j of this.T[t]) { if (j.fora || this.duplo === j) continue; const D = this.plano && this.plano.passos[this.plano.i - 1]; if (D && D.deixa === j && this.passe) continue; if (this.passe && this.passe.de === j && this.tempo - this.passe.t0 < .7) continue; if (!j.k && !this.goleiroSai(j)) continue; const e = this.encontro(j); e.j = j; if (this.receb === j) { e.t -= .55; e.cred = .55; } else if (this.passe && this.passe.de.t !== t && this.tempo - this.passe.t0 < .6) e.t += .4; if (this.ctrl === j && this.humano) e.t -= .15; if (t === 1) e.t += this.nv(1).reage; if (!m || e.t < m.t) m = e; } this.alvoBola[t] = m; }
  }
  /** quem está armando o toque ainda é dono da bola: só um bote a tira dali */
  armando() { const j = this.prep; if (!j) return null; if (j.fora || !j.acao || !j.acao.bola || j.acao.ev) return (this.prep = null); return j; }
  receber(j, dt, e) {
    const b = this.b, t = j.t, s = this.lado(t), adv = this.alvoBola[1 - t], P = this.passe, meu = P && P.para === j; if (meu && P.modo !== 'espaco') e = this.noPe(j, e); let pt = e.p, tm = e.t + (e.cred || 0), modo = 'ataca a bola'; const tAdv = adv ? adv.t : 9;
    if (meu && P.modo === 'espaco') { modo = 'corre no espaço'; const n = this.noEspaco(j, P, e, tAdv); pt = n.p; tm = n.t; }
    else if (tAdv > tm + (this.humano && j.t === 0 ? .95 : .55) && meu) { // sem perigo: espera a bola vir ao pé, só ajustando o corpo
      let bd = 9, bt = tm, q = new V3(), bp = null; for (let k = tm; k < Math.min(tAdv - .35, 3.4); k += .1) { b.prever(k, q); if (q.y > 1.6 || Math.abs(q.z) > 33.2) continue; const d = dist(q, j.pos); if (d < bd) { bd = d; bt = k; bp = q.clone(); } } if (bp && bd < 3.2) { tm = bt; pt = bp; modo = 'espera para dominar'; } }
    j.modoRec = modo; j.tRec = tm; j.olhar = b.pos; const bvx = b.vel.x, bvz = b.vel.z, bv = Math.hypot(bvx, bvz), d = dist(j.pos, b.pos);
    if (!j.livre()) return;
    // bola perto: escolhe como dominar
    const lead = .36, p = b.prever(lead, new V3()), pd = dist(p, j.pos), corre = hyp(j.vel) > 3 && (j.vel.x * bvx + j.vel.z * bvz) > .55 * hyp(j.vel) * bv;
    if (d < 1.0 && b.pos.y < .45 && (bv < 4.5 || (corre && bv - hyp(j.vel) < 4))) { if (j.primeira) { if (this.dePrimeira(j)) return; } this.assumir(j); return; }
    if (pd < 1.7 + hyp(j.vel) * .2) {
      if (p.y > 1.7 && p.y < 2.75) { if (this.cabecear(j)) return; }
      else if (p.y < 1.7 && (!corre || p.y > .5)) {
        if (j.primeira && this.dePrimeira(j)) return; const chao = p.y < .55, sx = Math.sin(j.yaw), cx = Math.cos(j.yaw), lat = (p.x - j.pos.x) * cx - (p.z - j.pos.z) * sx, E = lat > .05 ? 'E' : '', nome = chao ? 'dominio' + E : p.y < 1.2 ? 'dominiocoxa' + E : 'dominiopeito'; const yb = Math.atan2(-bvx, -bvz), al = this.saidaDominio(j), abre = cl(ang(al - yb), -.75, .75);
        const forte = bv > 15 ? 1.5 : 1, ok = this.contato(j, nome, { yaw: yb + abre, lead: this.humano && j === this.ctrl ? .29 : lead, vel: this.humano && j === this.ctrl ? 1.3 : 1.1, tol: .55, corta: this.humano && j === this.ctrl ? .05 : chao ? .14 : .2, segue: .5, ao: () => { if (this.ctrl === j && this.humano && this.dirEnt() !== null) j.sai = this.dirEnt(); const sa = j.sai ?? al, v = (this.humano && j === this.ctrl && this.dirEnt() !== null ? (this.ent.sprint ? 4.2 : 3) : this.pressao(j) < 2.2 ? 2.5 : 1.7) * forte * rnd(.85, 1.15); if (!this.assumir(j)) return; b.vel.set(Math.sin(sa) * v, chao ? 0 : .3, Math.cos(sa) * v); b.q++; j.tq = .2; j.sai = null; } }); if (ok) { if (!this.linha(1 - t).some(o => dist(o.pos, p) < .9)) this.prep = j; return; }
      }
    }
    // caminho até o ponto de encontro
    const alvo = new V3(pt.x - bvx / (bv || 1) * -.0, 0, pt.z), falta = dist(j.pos, alvo), v = modo === 'espera para dominar' ? Math.min(3.2, falta / Math.max(tm - .35, .25)) : cl(falta / Math.max(tm - .1, .12) * 1.1, 1.5, 7.6); if (falta < .35) { this.acel(j, 0, 0, dt); const yb = Math.atan2(b.pos.x - j.pos.x, b.pos.z - j.pos.z); this.girar(j, yb + cl(ang(this.saidaDominio(j) - yb), -.6, .6), dt, 5); } else this.mover(j, alvo, v, dt, falta < 3 || modo === 'espera para dominar' ? b.pos : null);
  }
  /** primeiro toque sai para o espaço livre, de preferência para o ataque */
  saidaDominio(j) {
    if (this.humano && j === this.ctrl) { const d = this.dirEnt(); if (d !== null) return d; }
    if (j.saiQ && this.tempo - j.saiQ.t < .3) return j.saiQ.a; const s = this.lado(j.t); let ba = Math.atan2(s, 0), bn = -9; for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283, x = Math.sin(a), z = Math.cos(a), px = j.pos.x + x * 4, pz = j.pos.z + z * 4; let n = x * s * .9; if (Math.abs(pz) > 32 || Math.abs(px) > 50) n -= 3; for (const o of this.T[1 - j.t]) if (!o.fora) { const d = Math.hypot(o.pos.x - px, o.pos.z - pz); if (d < 4) n -= (4 - d) * .7; } if (n > bn) { bn = n; ba = a; } } j.saiQ = { t: this.tempo, a: ba }; return ba;
  }
  /** enfiada: acompanha a corrida da bola e a alcança o mais perto possível do espaço, sem deixar o rival chegar antes */
  noEspaco(j, P, e, tAdv) {
    if (j.espQ && j.espQ.P === P && this.tempo - j.espQ.t0 < .09) return { p: j.espQ.p, t: Math.max(.05, j.espQ.t - (this.tempo - j.espQ.t0)) }; const b = this.b, q = new V3(), ux = P.alvo.x - P.de.pos.x, uz = P.alvo.z - P.de.pos.z, L = Math.hypot(ux, uz) || 1; let r = { p: e.p, t: e.t };
    for (let t = Math.max(.1, e.t); t < Math.min(tAdv - .3, 4); t += .1) { b.prever(t, q); if (Math.abs(q.x) > 51 || Math.abs(q.z) > 33 || q.y > 1.6 || ((q.x - P.alvo.x) * ux + (q.z - P.alvo.z) * uz) / L > 1.5) break; if (this.tempoAte(j, q) <= t + .1) r = { p: q.clone(), t }; if (hyp(b.vel) - 2.1 * t < 4.8) break; } j.espQ = { P, t0: this.tempo, ...r }; return r;
  }
  /** passe na direção dele: primeiro ponto do caminho da bola que ele cobre com um ajuste de passos */
  noPe(j, e) {
    const b = this.b, q = this._np ||= new V3(), alt = j.k ? 2.2 : 2.6; for (let t = .06; t < e.t + (e.cred || 0); t += .06) { b.prever(t, q); if (q.y > alt || Math.abs(q.z) > 33.8 || Math.abs(q.x) > 52.2) continue; const f = Math.min(t, .3) * .55, D = Math.hypot(q.x - j.pos.x - j.vel.x * f, q.z - j.pos.z - j.vel.z * f); if (D <= .45 + Math.max(0, t - .1) * 5) return { j: e.j, t, p: q.clone() }; } return e;
  }
  dePrimeira(j) { // toque de primeira combinado na jogada
    const o = j.primeira; if (!o) return false; j.primeira = null; if (this.impedido(j)) return true; if (o.chute) return this.finalizar(j, o.op); const al = o.alvo(); if (!al || Math.abs(ang(Math.atan2(al.x - j.pos.x, al.z - j.pos.z) - j.yaw)) > 2.4) return false; return this.passar(j, { para: o.para, alvo: al, modo: o.modo || 'pe', depois: o.depois, ao: o.ao });
  }

  // ---------- marcação e desarme
  pressionar(j, dono, dt) {
    const b = this.b, s = this.lado(j.t), gd = new V3(-s * GOLX, 0, 0).sub(dono.pos).setY(0).normalize(), d = dist(j.pos, dono.pos), db = dist(j.pos, b.pos), exp = dist(dono.pos, b.pos), dir = b.vel; j.trava = Math.max(0, j.trava);
    const treino = this.treino === dono.t; const atras = (j.pos.x - dono.pos.x) * gd.x + (j.pos.z - dono.pos.z) * gd.z < -.3, dist0 = treino ? 2.1 : this.instr[j.t].pressao > 1 ? 1.25 : dono.pos.x * -s > 12 ? 2.05 : 1.7, al = new V3(dono.pos.x + dono.vel.x * .32 + gd.x * dist0, 0, dono.pos.z + dono.vel.z * .32 + gd.z * dist0);
    // fecha rápido, freia e cerca de lado
    j.marcando = d < 4 && !atras; j.base = j.marcando && hyp(j.vel) < 1 ? 'goleiro' : null; this.mover(j, al, d > 5 ? 6.7 : atras ? 6.9 : d > 2.6 ? 4.6 : 3.2, dt, d < 5 ? b.pos : null);
    if (j.trava > 0 || !j.livre() || this.treino === dono.t || (b.presa && b.presa.tipo !== 'rota')) return; j.cercando = d < 3 ? (j.cercando || 0) + dt : 0; if (this.tempo - (dono.inicioPosse || 0) < .8 || j.cercando < .6) return; const chance = exp > .85 ? 2.4 : .55, raiva = (this.instr[j.t].bote || 1) * this.nv(j.t).bote;
    if (db < 1.75 && Math.random() < dt * chance * raiva) this.bote(j, dono); else if (atras && d < 2.6 && db < 3 && hyp(j.vel) > 4.5 && !this.naArea(j.pos, j.t) && Math.random() < dt * .35 * raiva) this.carrinho(j, dono); else if (d < .95 && hyp(j.vel) > 3 && Math.random() < dt * .8) this.ombro(j, dono);
  }
  ganhou(j, dono, forca) { // tirou a bola limpo
    const b = this.b; this.soltar(); b.presa = null; this.ultimoToque(j); this.stats[j.t].desarmes++; this.anotaImpedimento(j); this.plano = null; const a = j.yaw + rnd(-.5, .5), v = forca || rnd(2.5, 5); b.vel.set(Math.sin(a) * v, forca ? .8 : 0, Math.cos(a) * v); b.q++; if (dono) { dono.trava = .55; if (dono.livre() && Math.random() < .35) dono.tocar('tropeco', { fade: .18, vel: 1.2, corta: .8 }); } j.trava = .1; this.ui.lance(forca ? 'Carrinho limpo' : 'Desarme');
  }
  bote(j, dono, auto) {
    const b = this.b, lat = (b.pos.x - j.pos.x) * Math.cos(j.yaw) - (b.pos.z - j.pos.z) * Math.sin(j.yaw), y = Math.atan2(b.pos.x - j.pos.x, b.pos.z - j.pos.z); const jog = b.presa; if (jog) b.presa = null; j.trava = 1.1;
    const ok = this.contato(j, 'bote' + (lat > 0 ? 'E' : ''), { yaw: y, lead: .2, vel: .95, fade: .1, tol: 1.0, corta: this.humano && j === this.ctrl ? .2 : .4, segue: .3, ao: () => { const ds = dist(dono.pos, b.pos), hab = (ds > .75 ? .85 : .5) * (auto ? .62 - (this.nivel ?? 1) * .12 : 1), leve = auto ? .35 : 1; if (Math.random() < hab) this.ganhou(j, dono); else this.contatoCorpo(j, dono, .32 * leve); }, falha: () => this.contatoCorpo(j, dono, auto ? .15 : .45) }); if (jog && !b.presa) b.presa = jog; return ok;
  }
  carrinho(j, dono) {
    const b = this.b, p = b.prever(.5), y = Math.atan2(p.x - j.pos.x, p.z - j.pos.z); j.trava = 2.4; const jog = b.presa; if (jog) b.presa = null;
    this.contato(j, 'carrinho', { yaw: y, lead: .5, vel: 1.1, tol: .9, forca: true, ao: () => { if (dono && dist(dono.pos, j.pos) < 2.2 && Math.random() < .42) this.contatoCorpo(j, dono, 1, true); else this.ganhou(j, dono, rnd(6, 10)); }, falha: () => dono && this.contatoCorpo(j, dono, .85, true) }); if (jog && !b.presa) b.presa = jog;
  }
  ombro(j, dono) { j.trava = 1.4; if (Math.random() < .3) { dono.trava = .4; if (dono.livre()) dono.tocar('tropeco', { fade: .16, vel: 1.2, corta: .8 }); if (this.b.dono === dono) this.soltar(); if (Math.random() < .3) this.falta(j, dono, .15); else this.ui.lance('Ombro a ombro'); } }
  contatoCorpo(j, v, chance, sola) { if (!v || v.fora || dist(j.pos, v.pos) > 1.9 || this.fase !== 'jogo') return; if (Math.random() < chance) this.falta(j, v, sola ? rnd(.35, 1) : rnd(0, .5), sola); }

  // ---------- goleiro
  goleiroSai(g) { const b = this.b, s = this.lado(g.t); if (this.chute && this.chute.time !== g.t) return false; const p = b.prever(.8), P = this.passe; if (P && P.de.t !== g.t && (P.modo === 'cruza' || P.modo === 'alto') && b.pos.y > .5) return P.alvo.x * s < -46 && Math.abs(P.alvo.z) < 7; return (p.x * s < -36 && Math.abs(p.z) < 20) || (b.pos.x * s < -30 && b.vel.x * s < -3 && Math.abs(p.z) < 16); }
  goleiro(g, dt) {
    if (g.fora) return; const t = g.t, s = this.lado(t), b = this.b, gx = -s * GOLX; g.olhar = b.pos; g.trava = Math.max(0, g.trava - dt);
    if (b.presa && b.presa.j === g) { if (g.livre()) { this.acel(g, 0, 0, dt); this.girar(g, Math.atan2(s, 0), dt, 3); } return; } if (!g.livre()) return;
    if (b.dono === g) return this.intencao(g, dt) || this.decidir(g, dt); const E = this.alvoBola && this.alvoBola[t];
    if (this.chute && this.chute.time !== t && !b.dono) {
      const falta = (gx + s * .9 - b.pos.x) / (b.vel.x || 1e-3); if (falta > 0 && falta < 1.4) {
        const pt = b.prever(falta), cy = Math.cos(g.yaw), sy = Math.sin(g.yaw), lat = (pt.x - g.pos.x) * cy - (pt.z - g.pos.z) * sy, al = Math.abs(lat), nome = al < .75 ? (pt.y > 1.55 ? 'defesaalta' : 'encaixe') : (pt.y < .75 && al < 2.0 ? 'defesabaixa' : 'voo') + (lat > 0 ? 'E' : ''), c = dados().clips[nome];
        if (falta < c.ev / 1.15 + .02 && Math.abs(pt.z) < 4.6 && pt.y < 2.9 && !this.chute.def) { this.chute.def = 1; const alc = Math.abs(c.ball[0]) + Math.abs(c.r[Math.round(c.ev * 30) * 6 + 3]), esc = al < .75 ? 1 : cl((al - Math.abs(c.ball[0])) / Math.max(alc - Math.abs(c.ball[0]), .4), .35, 1.45), pega = al < 3.3 && Math.random() < cl(1.12 - al * .13 - Math.max(0, b.vel.length() - 20) * .03 + (t === 0 ? this.nv(1).gk : this.humano && !this.demo ? this.nv(1).gkr : 0), .25, .95), ch = this.chute;
          g.tocar(nome, { escLat: esc, vel: cl(c.ev / Math.max(falta, .2), .9, 1.7), fade: .1, aoEvento: () => { if (pega && (this.fase === 'jogo') && !b.gol && dist(b.pos, g.pos) < 3.6) { this.chute = null; this.ultimoToque(g, 'mao'); if (al < 1.5 || Math.random() < .35) { this.segurar(g); this.ui.lance('Defesa do goleiro'); } else { const fora = Math.abs(pt.z) > 1.7 && Math.random() < .6; b.vel.set(fora ? -s * rnd(1.2, 2.2) : s * rnd(3, 7), rnd(1.5, 4), Math.sign(pt.z || 1) * (fora ? rnd(8, 11) : rnd(3, 8))); b.q++; this.ui.lance('Espalmou'); } } } }); if (!pega) ch.j.quase = 1; return; }
      }
    }
    // recuo de propósito com o pé: só pode usar os pés
    const recuo = this.recuado(g), area = Math.abs(b.pos.x - gx) < 16.3 && Math.abs(b.pos.z) < 20;
    if (E && E.j === g) { const o = this.alvoBola[1 - t]; if (recuo || !area) { if (!o || E.t < o.t + .1 || (this.passe && this.passe.para === g)) return this.receber(g, dt, E); } else if (!o || E.t < o.t + .25) { const p = b.prever(.35), d = dist(p, g.pos); if (d < 1.6 && p.y < 2.6 && !b.dono) { const nome = p.y > 1.6 ? 'defesaalta' : 'encaixe'; if (this.contato(g, nome, { yaw: Math.atan2(b.pos.x - g.pos.x, b.pos.z - g.pos.z), lead: .34, vel: 1.15, tol: 1, forca: true, ao: () => { this.ultimoToque(g, 'mao'); if (Math.abs(b.pos.x - gx) < 16.5) this.segurar(g); } })) return; } return this.mover(g, E.p, 7, dt); } }
    // fecha o ângulo: mais adiantado quando a bola está longe; abafa no mano a mano
    const dx = b.pos.x - gx, dz = b.pos.z, d = Math.hypot(dx, dz) || 1, mano = b.dono && b.dono.t !== t && d < 19 && this.linha(t).filter(o => (o.pos.x - b.pos.x) * s < -.5 && Math.abs(o.pos.z - b.pos.z) < 6).length === 0, pr = mano ? Math.min(d * .5, 7.5) : d > 55 ? 13 : d > 35 ? 7 : cl(d * .13, 1, 4), al = new V3(gx + dx / d * pr, 0, cl(dz / d * pr, -3.4, 3.4)); if (Math.abs(b.pos.x) > 51.5) al.set(gx + s * .8, 0, Math.sign(dz) * 2.6 * (Math.abs(dz) < 15 ? 1 : .6)); this.mover(g, al, mano ? 6 : d < 30 ? 3.4 : 2.4, dt, b.pos); if (dist(g.pos, al) < .5) this.olharPara(g, b.pos, dt, 5);
    if (mano && b.dono && dist(g.pos, b.pos) < 1.6 && dist(b.pos, b.dono.pos) > .6 && !recuo) { const v = b.dono; this.soltar(); this.segurar(g); g.tocar('defesabaixa', { inicio: .2 }); this.ultimoToque(g, 'mao'); v.trava = .5; this.ui.lance('Saída do goleiro'); }
  }
  segurar(g) { const b = this.b; b.vel.set(0, 0, 0); b.dono = null; b.presa = { j: g, tipo: 'mao' }; this.chute = null; this.passe = null; this.receb = null; g.solta = rnd(1.8, 4.2); g.segurou = this.tempo; this.posse = g; this.semImp = false; this.plano = null; }
  recuado(g) { return this.tocador && this.tocador !== g && this.tocador.t === g.t && this.tipoToque === 'pe' && this.passe && this.passe.de.t === g.t; }
  goleiroRepoe(g) { const ops = this.opcoes(g).filter(o => o.modo !== 'alto' || o.d > 25), o = ops[0], b = this.b, m = o ? o.m : this.T[g.t][9], perto = dist(m.pos, g.pos) < 38; g.yaw = Math.atan2(m.pos.x - g.pos.x, m.pos.z - g.pos.z); g.tocar('lancamao', { fade: .2 }); g.solta = 9; g.tSolta = 1.05; g.alvo = m; g.longe = !perto; }

  // ---------- jogador de linha
  jogador(j, dt) {
    const b = this.b, t = j.t; j.trava = Math.max(0, j.trava - dt); j.dec -= dt; j.arr = Math.max(0, j.arr - dt); j.vendido = Math.max(0, (j.vendido || 0) - dt); j.olhar = b.pos; j.modoRec = null; if (b.dono !== j) j.comBola = false; j.marcando = false; if (j.base === 'goleiro' || j.base === 'alerta') j.base = null; if (!j.livre()) return; if (this.fase === 'jogo' && (this.receb === j || dist(j.pos, b.pos) < 22)) j.base = 'alerta';
    if (this.intencao(j, dt)) return; if (j === this.ctrl && this.humano) return this.controlar(j, dt); if (b.dono === j) return this.decidir(j, dt);
    const E = this.alvoBola[t], susto = this.passe && this.passe.de.t !== t && this.tempo - this.passe.t0 < .28; if (!susto && E && E.j === j && !(b.presa && b.presa.tipo === 'pe')) return this.receber(j, dt, E); if (this.passe && this.passe.para === j && !b.dono && !b.presa) return this.receber(j, dt, this.encontro(j));
    const arm = this.armando(); if (arm && arm.t !== t && this.press[t] === j) return this.pressionar(j, arm, dt); if (b.dono && b.dono.t !== t && this.press[t] === j) return this.pressionar(j, b.dono, dt); if (b.presa && b.presa.tipo === 'rota' && b.presa.j.t !== t && this.press[t] === j) return this.pressionar(j, b.presa.j, dt);
    this.semBola(j, dt);
  }
  escolherPressao() { const b = this.b, d = b.dono || (b.presa && b.presa.tipo === 'rota' ? b.presa.j : null) || this.armando(); this.press = [null, null]; if (!d) return; const t = 1 - d.t; if (!d.k) { if (this.instr[t].pressao < 2) return; } let m = null, mn = 1e9; const s = this.lado(t); for (const j of this.linha(t)) { if (!j.livre() || j.trava > .5 || (this.humano && j === this.ctrl)) continue; const gs = (d.pos.x - j.pos.x) * s > 0 ? 0 : 3.2, n = dist(j.pos, d.pos) + gs - (this.pAnt === j ? 1.6 : 0); if (n < mn) { mn = n; m = j; } } const zona = d.pos.x * s; if (this.humano && t === 0 && !this.ent.dobra && this.ctrl && dist(this.ctrl.pos, d.pos) < 11 && (d.pos.x * s) > -34) m = null; if (m && (zona < 16 + this.instr[t].pressao * 14 || this.tempo - this.troca < 5 || mn < 5)) { this.press[t] = m; this.pAnt = m; } }

  // ---------- controle do usuário

  // ---------- laço
  passo(dt) {
    const b = this.b; this.rel += dt; this.cansaco(dt); if (this.demo && !this.instr[0].bote && this.fase === 'jogo' && (this.plano || this.vant)) { this.trT = (this.plano || this.vant).t; this.trA = this.tempo + .9; } this.treino = this.demo && this.tempo < this.trA ? this.trT : -1; if (this.fase === 'jogo') { this.tempo += dt; if (this.posse) this.stats[this.posse.t].posse += dt; } else this.tempo += dt * .35;
    this.qd = (this.qd || 0) + dt;
    if (this.fase === 'jogo') { if (this.qd > .08) { this.qd = 0; this.disputar(); this.escolherPressao(); this.dirigir(); } const A = this.alvoBola; if (b.dono) A[0] = A[1] = null; this.T.forEach(T => { this.goleiro(T[0], dt); T.forEach(j => j.k && !j.fora && this.jogador(j, dt)); }); }
    else this.passoFase(dt);
    this.passoDemo(dt); this.separar(); this.todos.forEach(j => { if (j.fora) return this.expulso(j, dt); j.atualizar(dt); }); this.arbitragem(dt); this.moverBola(dt); if (this.humano) { this.escolher(); this.passoControle(); this.apoioHumano(); } this.festa = this.fase === 'gol' ? Math.min(1, this.festa + dt * 2.5) : Math.max(this.chute ? .4 : 0, this.festa - dt * .4);
  }
  separar() { const L = this.todos; for (let i = 0; i < 22; i++) { const a = L[i]; if (a.fora) continue; for (let k = i + 1; k < 22; k++) { const c = L[k]; if (c.fora) continue; const dx = c.pos.x - a.pos.x, dz = c.pos.z - a.pos.z, d = dx * dx + dz * dz; if (d < .36 && d > 1e-6) { const q = Math.sqrt(d), m = (.6 - q) * .22 / q; a.pos.x -= dx * m; a.pos.z -= dz * m; c.pos.x += dx * m; c.pos.z += dz * m; } } } }
  moverBola(dt) {
    const b = this.b;
    if (b.dono) { const j = b.dono; if (dist(j.pos, b.pos) > 3.8 || (j.acao && !j.acao.bola && !DRIBLES[j.acao.c.nome])) { this.soltar(); this.receb = j; } }
    else if (b.presa) {
      const { j, tipo } = b.presa;
      if (tipo === 'mao') { const a = j.osso('fingBL'), q = j.osso('fingBR').add(a).multiplyScalar(.5); b.pos.lerp(q, Math.min(1, dt * 22)); if (b.pos.y < R) b.pos.y = R; if (!j.k && this.fase === 'jogo') { if (j.livre()) { j.solta -= dt; if (this.tempo - j.segurou > 8) return this.oitoSegundos(j); if (j.solta < 0) this.goleiroRepoe(j); } if (j.tSolta > 0) { j.tSolta -= dt; if (j.tSolta <= 0) { const m = j.alvo, al = m.pos.clone().addScaledVector(m.vel, .9); b.presa = null; const t = b.alta(al, j.longe ? 20 : 14, .4); this.passe = { de: j, para: m, modo: 'alto', alvo: al, t0: this.tempo, t }; this.receb = m; this.ultimoToque(j, 'mao'); this.anotaImpedimento(j); j.trava = 1; } } } }
      else if (tipo === 'rota') { const P = b.presa.P, pr = b.presa; pr.t += dt; let i = 0; while (i < P.length - 2 && pr.t > P[i + 1][0]) i++; const A = P[i], B = P[i + 1], u = cl((pr.t - A[0]) / (B[0] - A[0]), 0, 1), e = 1 - (1 - u) ** 1.6, x = A[1] + (B[1] - A[1]) * e, z = A[2] + (B[2] - A[2]) * e, k = Math.min(1, dt * 16), ox = b.pos.x, oz = b.pos.z; b.pos.x += (x - b.pos.x) * k; b.pos.z += (z - b.pos.z) * k; b.pos.y = R; if (dt > 0) b.vel.set((b.pos.x - ox) / dt, 0, (b.pos.z - oz) / dt).clampLength(0, 7); const d0 = dist(j.osso('footL'), b.pos), d1 = dist(j.osso('footR'), b.pos), A2 = j.alc; if (Math.min(d0, d1) < .5) { A2.i = d0 < d1 ? 0 : 1; A2.p.copy(b.pos); A2.w = .55; } if (pr.t > P.at(-1)[0] || !j.acao) { b.presa = null; if (dist(j.pos, b.pos) < 2.6 && this.fase === 'jogo') { b.dono = j; j.tq = 0; j.dec = rnd(.3, .7); } } }
    }
    if (this.fase === 'jogo') this.colisoes(dt); b.passo(dt); this.limites();
  }
  // bola veloz que bate em quem está no caminho: bloqueio, desvio ou mão
  colisoes(dt) {
    const b = this.b, v = hyp(b.vel); if (b.dono || b.presa || this.forca || v < 9 || b.pos.y > 1.85) return; for (const j of this.todos) { if (j.fora || !j.k || j === this.tocador || (j.acao && j.acao.bola) || (this.receb === j)) continue; if (dist(j.pos, b.pos) < .36) {
      const E = this.alvoBola[j.t]; if (E && E.j === j && v < 13) continue; const braco = b.pos.y > .8 && b.pos.y < 1.5 && Math.random() < .10; if (braco && j.t !== this.ultimo) { this.maoNaBola(j); return; } const nx = (b.pos.x - j.pos.x), nz = (b.pos.z - j.pos.z), n = Math.hypot(nx, nz) || 1, vn = (b.vel.x * nx + b.vel.z * nz) / n; if (vn < 0) { b.vel.x -= 1.45 * vn * nx / n; b.vel.z -= 1.45 * vn * nz / n; b.vel.multiplyScalar(.5); b.vel.y = rnd(.5, 2.5); b.q++; const t = this.ultimo; this.ultimoToque(j, 'corpo'); if (t !== j.t) { this.chute = null; this.passe = null; this.receb = null; this.ui.lance('Bloqueio'); } } return; } }
  }
}
const ATR = 1.05; // metade do atrito: compensa a desaceleração da bola entre toques
Object.assign(Partida.prototype, Regras, Tatica, Controle);
