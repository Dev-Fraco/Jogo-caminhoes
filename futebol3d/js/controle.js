// Controle do jogador humano, no padrão dos jogos de futebol de console:
// quem vai receber fica preso à bola até dominar; o direcional escolhe a saída do domínio;
// comando apertado cedo fica guardado; segurar o botão carrega a força; sem a bola, pressão, bote e troca.
import { dados } from './atletas.js';
import { V3, dist, cl, rnd, ang } from './bola.js';
const hyp = v => Math.hypot(v.x, v.z), GOLX = 52.5;
export const NIVEL = [ // reação e precisão do computador; ajuda do goleiro do humano
  { nome: 'Fácil', reage: .42, erra: 1.7, bote: .4, corre: .9, gk: .16 }, { nome: 'Normal', reage: .22, erra: 1.25, bote: .7, corre: .96, gk: .08 }, { nome: 'Difícil', reage: 0, erra: 1, bote: 1.1, corre: 1, gk: 0 }];
export const Controle = {
  /** ajustes do computador quando há humano em campo */
  nv(t) { return this.humano && t === 1 && !this.demo ? NIVEL[this.nivel ?? 1] : NIVEL[2]; },
  dirEnt() { const e = this.ent, m = Math.hypot(e.x, e.z); return m > .2 ? Math.atan2(e.x, e.z) : null; },
  /** alguém do time de j mandou esta bola para ele, ou ele é o dono da jogada */
  vaiReceber(j) { const b = this.b; if (b.dono || b.presa) return false; const P = this.passe; return (P && P.para === j && P.de.t === j.t) || this.receb === j; },
  controlar(j, dt) {
    const e = this.ent, b = this.b, m = Math.hypot(e.x, e.z), v = (e.sprint ? 7.6 : 5.3) * cl(m * 1.15, 0, 1), d = this.dirEnt();
    if (b.dono === j) { if (m > .15) this.conduzir(j, e.x, e.z, v, dt); else this.conduzir(j, Math.sin(j.yaw), Math.cos(j.yaw), .3, dt); return; }
    const E = this.alvoBola[j.t], meu = E && E.j === j ? E : null;
    // passe a caminho: vai na bola, sempre. O direcional só prepara a saída.
    if (this.vaiReceber(j)) return this.receber(j, dt, this.encontroMeu(j, meu));
    // bola solta: o ímã age se ele é o mais perto e não está fugindo dela
    if (!b.dono && !b.presa) { const q = meu ? meu.p : b.prever(.4), a = Math.abs(ang(Math.atan2(q.x - j.pos.x, q.z - j.pos.z) - (d ?? 0))), dq = dist(j.pos, q); if (e.pressao || (meu && (d === null || dq < 3 || a < 1.25))) return this.receber(j, dt, this.encontroMeu(j, meu)); }
    const riv = this.comBolaRival(j.t); if (riv && e.pressao) return this.perseguir(j, riv, dt);
    this.acel(j, m > .1 ? e.x / m * v : 0, m > .1 ? e.z / m * v : 0, dt);
    const perto = riv && dist(riv.pos, j.pos) < 5; j.marcando = !!perto && !e.sprint; if (j.marcando) this.olharPara(j, b.pos, dt, 9); else if (m > .1) this.girar(j, d, dt, 9); else this.olharPara(j, b.pos, dt, 5);
  },
  encontroMeu(j, E) { if (E && this.receb !== j) return E; if (j.encQ && this.tempo - j.encQ.t0 < .07) return j.encQ.e; const e = this.encontro(j); j.encQ = { t0: this.tempo, e }; return e; },
  comBolaRival(t) { const b = this.b, d = b.dono || (b.presa && b.presa.tipo === 'rota' ? b.presa.j : null) || this.armando(); return d && d.t !== t ? d : null; },
  /** pressão: corta o caminho até o gol, encosta e dá o bote quando a bola descola do pé */
  perseguir(j, d, dt) {
    const b = this.b, s = this.lado(j.t), db = dist(j.pos, b.pos), t = cl(db / 9, .05, .55), gx = -s * GOLX - d.pos.x, gz = -d.pos.z, L = Math.hypot(gx, gz) || 1, k = cl(db * .28, .1, 1.5); const al = new V3(b.pos.x + d.vel.x * t + gx / L * k, 0, b.pos.z + d.vel.z * t + gz / L * k);
    j.marcando = db < 2.6; j.base = null; const dx = al.x - j.pos.x, dz = al.z - j.pos.z, D = Math.hypot(dx, dz) || 1, v = Math.min(this.ent.sprint ? 7.8 : 7, 1.6 + D * 3.2); this.acel(j, dx / D * v, dz / D * v, dt); if (db < 3) this.olharPara(j, b.pos, dt, 10); else this.girar(j, Math.atan2(j.vel.x, j.vel.z), dt, 9);
    if (d.k && db < 1.45 && j.trava <= 0 && j.livre() && !(b.presa && b.presa.tipo !== 'rota') && Math.abs(ang(Math.atan2(b.pos.x - j.pos.x, b.pos.z - j.pos.z) - j.yaw)) < 1.2 && (dist(d.pos, b.pos) > .55 || this.tempo - (j.colado || (j.colado = this.tempo)) > .35)) { j.colado = 0; this.bote(j, d); } else if (db > 2) j.colado = 0;
  },
  /** companheiro que o jogador quis: direção manda, depois distância pedida pela força e linha aberta */
  alvoDirecao(j, dir, f = 0, modo = 'pe') {
    const c = this.linha(j.t).filter(o => o !== j).map(o => { const a = Math.abs(ang(Math.atan2(o.pos.x - j.pos.x, o.pos.z - j.pos.z) - dir)), d = dist(o.pos, j.pos), quer = f > .22 ? 8 + f * 34 : 0; let n = a * 15 + (quer ? Math.abs(d - quer) * .5 : d * .32) + (d < 4 ? 8 : 0); if (a < 1.1) n -= this.chancePasse(j, o.pos, modo, o) * 5; return { o, a, n }; }).filter(x => x.a < 1.3).sort((a, q) => a.n - q.n); return c[0] ? c[0].o : null;
  },
  /** ponto da enfiada: experimenta profundidades à frente do corredor e fica com a mais segura */
  pontoEnfiada(j, o, dir, f = 0, alto = false) {
    const s = this.lado(j.t), cx = Math.sin(dir), cz = Math.cos(dir); let best = null, bn = -9; for (const L of [5, 7.5, 10, 13, 17]) for (const g of [0, .5]) { let x = s * (1 - g) + cx * g + o.vel.x * .06, z = cz * g + o.vel.z * .06; const h = Math.hypot(x, z) || 1; x /= h; z /= h; const q = new V3(cl(o.pos.x + x * L + o.vel.x * .3, -49, 49), 0, cl(o.pos.z + z * L + o.vel.z * .3, -32, 32)); if (Math.abs(q.x) > 44 && Math.abs(q.z) < 9 && q.x * s > 0) continue; const p = this.chancePasse(j, q, alto ? 'alto' : 'espaco', o), n = p + (q.x - o.pos.x) * s * .012 - Math.abs(L - (f > .22 ? 5 + f * 13 : 8)) * .02; if (n > bn) { bn = n; best = q; } } return best || this.pontoPasse(j, o, 'pe');
  },
  /** f: força de 0 a 1 (tempo com o botão apertado) */
  comando(c, f = 0) {
    const j = this.ctrl, b = this.b; if (!this.humano) return; if (this.fase === 'parada' && this.sp && this.sp.j === j) return this.comandoParada(c); if (!j || this.fase !== 'jogo') return; const riv = this.comBolaRival(j.t);
    if (b.dono === j && j.livre()) { if (this.agir(j, c, f, this.dirEnt())) return; }
    if (b.dono === j || (b.presa && b.presa.j === j) || this.vaiReceber(j) || (!riv && dist(j.pos, b.pos) < 6)) { // guarda e executa no primeiro instante possível
      this.fila = { j, c, f, dir: this.dirEnt(), ate: this.tempo + (this.vaiReceber(j) ? 2.6 : .8) }; if (this.vaiReceber(j)) j.primeira = this.deTabela(j, c, f); return;
    }
    if (!riv) { if (c === 'troca') this.trocar(); return; }
    if (c === 'troca') return this.trocar(); if (!j.livre() || j.trava > 1) return; const pr = b.presa && b.presa.tipo !== 'rota'; if (pr) return; if (c === 'chute' || c === 'carrinho') return this.carrinho(j, riv); if (c === 'drible' || c === 'bote') { if (dist(j.pos, b.pos) < 2.4) return this.bote(j, riv); }
  },
  /** o que fazer de primeira quando a bola chegar */
  deTabela(j, c, f) {
    if (c === 'chute') return { chute: 1, op: { f, z: this.miraGol() } }; const dir = () => this.dirEnt() ?? j.yaw; if (c === 'passe') { const o = this.alvoDirecao(j, dir(), f); return o ? { para: o, alvo: () => this.pontoPasse(j, o, 'pe') } : null; }
    if (c === 'enfiada') { const o = this.alvoDirecao(j, dir(), 0, 'espaco'); return o ? { para: o, modo: 'espaco', alvo: () => { const q = this.pontoEnfiada(j, o, dir(), f); this.corre(o, q); return q; } } : null; } return null;
  },
  corre(o, q) { o.corrida = { x: q.x, z: q.z, v: 7.8, ate: this.tempo + 3, livre: 1 }; },
  miraGol() { const e = this.ent; return Math.abs(e.z) > .18 ? cl(e.z * 3.9, -3.25, 3.25) : undefined; },
  /** executa com a bola no pé */
  agir(j, c, f, d) {
    const s = this.lado(j.t), dir = d ?? j.yaw;
    if (c === 'chute') { const dg = Math.hypot(j.pos.x - s * GOLX, j.pos.z), z = this.miraGol(), er = Math.max(0, f - .8) * 6, op = { z: z === undefined ? undefined : z + rnd(-1, 1) * (.25 + dg * .02), y: f < .12 ? rnd(.2, .7) : cl(.25 + f * 2.1 + er * rnd(.2, 1) + rnd(-.25, .25), .15, 5), v: f < .12 ? undefined : 19 + f * 12, colocado: f < .12 ? undefined : f < .5 && dg < 20 }; return this.tentar(j, { x: s * GOLX, z: 0 }, () => this.finalizar(j, op)); }
    if (c === 'drible') { const l = d !== null ? ang(d - j.yaw) : rnd(-1, 1); return this.driblar(j, Math.abs(l) > 1.9 ? (l > 0 ? 'girobola' : 'girobolaD') : hyp(j.vel) < 1.5 ? (l > 0 ? 'puxada' : 'puxadaE') : Math.abs(l) < .25 && Math.random() < .5 ? 'drible' : (l > 0 ? 'corte' : 'corteE')); }
    if (c === 'troca') return true; const o = this.alvoDirecao(j, dir, c === 'enfiada' ? 0 : f, c === 'enfiada' ? 'espaco' : c === 'cruza' ? 'alto' : 'pe');
    if (!o) { const L = 12 + f * 22, al = new V3(cl(j.pos.x + Math.sin(dir) * L, -51, 51), 0, cl(j.pos.z + Math.cos(dir) * L, -33, 33)); return this.tentar(j, al, () => this.passar(j, { alvo: al, modo: c === 'cruza' ? 'alto' : 'pe' })); }
    if (c === 'passe') { const ref = () => this.pontoPasse(j, o, 'pe'); return this.tentar(j, o.pos, () => this.passar(j, { para: o, alvo: ref(), refaz: ref, modo: 'pe', erro: .008, vf: 7 + dist(j.pos, o.pos) * .12 })); }
    if (c === 'enfiada') { const q = this.pontoEnfiada(j, o, dir, f); this.corre(o, q); return this.tentar(j, q, () => this.passar(j, { para: o, alvo: q, modo: 'espaco', erro: .008 })); }
    if (c === 'cruza') { const area = Math.abs(j.pos.z) > 13 && j.pos.x * s > 26; if (area) { const M = this.linha(j.t).filter(m => m !== j && m.pos.x * s > 34 && Math.abs(m.pos.z) < 17).sort((x, y) => Math.abs(x.pos.z) - Math.abs(y.pos.z)), lz = Math.sign(j.pos.z), m = M.length ? (f > .55 ? M.sort((x, y) => x.pos.z * lz - y.pos.z * lz)[0] : M[0]) : o, q = new V3(s * cl(Math.max(m.pos.x * s + 2, 41), 40, 45), 0, cl(m.pos.z + m.vel.z * .7, -8, 8)); this.corre(m, q); return this.tentar(j, q, () => this.passar(j, { para: m, alvo: q, modo: 'cruza', erro: .015 })); } const ref = () => this.pontoPasse(j, o, 'alto'); return this.tentar(j, o.pos, () => this.passar(j, { para: o, alvo: ref(), refaz: ref, modo: 'alto', erro: .012 })); }
    return false;
  },
  /** solta o comando guardado assim que a bola está no pé e o corpo livre */
  passoControle() {
    const F = this.fila, b = this.b; if (!F) return; if (this.tempo > F.ate || this.fase !== 'jogo' || this.comBolaRival(0) || (this.passe && this.passe.de === F.j) || (this.chute && this.chute.j === F.j)) { this.fila = null; return; }
    if (b.dono === F.j && F.j.livre() && !F.j.int) { this.fila = null; F.j.primeira = null; if (F.c === 'chute' || F.c === 'passe' || F.c === 'enfiada' || F.c === 'cruza') this.agir(F.j, F.c, F.f, this.dirEnt() ?? F.dir); }
  },
  /** troca pelo botão: o próximo mais bem colocado para cortar a jogada */
  trocar() { const b = this.b, s = this.lado(0), c = j => dist(j.pos, b.prever(.4)) + ((j.pos.x - b.pos.x) * s > 1 ? 4 : 0) + (j.livre() ? 0 : 5), L = this.linha(0).sort((x, y) => c(x) - c(y)); this.ctrl = L[0] === this.ctrl ? L[1] : L[0]; if (this.ctrl) { this.ctrl.troca = this.tempo; this.ctrl.int = null; this.ctrl.corrida = null; } },
  /** troca automática: quem recebe, quem tem a bola ou quem chega primeiro nela */
  escolher() {
    const b = this.b, E = this.alvoBola && this.alvoBola[0], P = this.passe; if (this.fase === 'parada' && this.sp && this.sp.j && this.sp.j.t === 0 && this.sp.j.k) { this.ctrl = this.sp.j; return; }
    const d = b.dono || (b.presa && b.presa.j); if (d && d.t === 0) { if (d.k) this.ctrl = d; return; } if (!d && this.receb && this.receb.t === 0 && this.receb.k && !this.receb.fora) { this.ctrl = this.receb; return; } if (!d && P && P.de.t === 0 && P.para && P.para.k && !P.para.fora) { this.ctrl = P.para; return; }
    const c = this.ctrl; if (c && !c.fora && !c.livre()) return; if (c && !c.fora && this.tempo - (c.troca || -9) < 1.6) return; if (c && !c.fora && this.tempo - (this.tr || 0) < .5) return; const s = this.lado(0), q = d ? d.pos : b.prever(.5), n = j => dist(j.pos, q) + ((j.pos.x - q.x) * s > 1.5 ? 3 : 0), p = !d && E && E.j.k ? E.j : this.linha(0).filter(j => j.livre()).sort((x, y) => n(x) - n(y))[0]; if (p && p !== c && (!c || c.fora || n(p) + (this.ent.pressao ? 4.5 : 2.5) < n(c))) { this.ctrl = p; this.tr = this.tempo; p.corrida = null; }
  }
};
