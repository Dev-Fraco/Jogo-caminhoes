// Leis do jogo: impedimento, faltas, vantagem, cartões, pênalti, mão, recuo, bola fora, reinícios, tempos e arbitragem.
import { dados } from './atletas.js';
import { R, V3, dist, cl, rnd, ang } from './bola.js';
import { FORM } from './tatica.js';
const GOLX = 52.5, hyp = v => Math.hypot(v.x, v.z);
export const REGRA = { meio: 180 }; // segundos reais de bola rolando por tempo (45 min no relógio)
const NOME = { lateral: 'Lateral', escanteio: 'Escanteio', meta: 'Tiro de meta', faltaD: 'Falta: tiro livre direto', faltaI: 'Tiro livre indireto', penalti: 'Pênalti!' };
export const Regras = {
  naArea(p, tDef) { const s = this.lado(tDef); return p.x * s < -36 && Math.abs(p.z) < 20.16; },

  // ---------- impedimento
  /** no instante do passe, anota quem está adiantado: além da bola, do penúltimo defensor e no campo de ataque */
  anotaImpedimento(j) {
    if (this.semImp || this.disp) { this.semImp = false; this.imp = null; return; } const s = this.lado(j.t), L = this.linhaImp(j.t), set = new Set(this.T[j.t].filter(m => m !== j && !m.fora && m.pos.x * s > L + .18)); this.imp = { t: j.t, set, linha: L * s, tempo: this.tempo };
  },
  /** linha do impedimento em metros de ataque para o time t */
  linhaImp(t) { const s = this.lado(t), X = this.vivos(1 - t).map(o => o.pos.x * s).sort((a, b) => b - a); return Math.max(X[1] ?? 0, this.b.pos.x * s, 0); },
  impedido(j) {
    const I = this.imp; if (this.fase !== 'jogo' || !I || I.t !== j.t || !I.set.has(j) || this.tocador === j) return false; this.stats[j.t].impedimentos++; this.imp = null; this.ui.linha && this.ui.linha(I.linha); const p = j.pos.clone(); const a = this.aux[p.x > 0 ? 0 : 1]; if (a) { a.parar(.1); a.tocar('arbcartao', { fade: .2, vel: .7 }); }
    this.marcar('faltaI', 1 - j.t, p, { aviso: 'Impedimento de ' + j.o.nome }); if (j.livre() && Math.random() < .5) j.tocar('reclamar', { fade: .3 }); return true;
  },

  // ---------- faltas
  falta(j, v, grave, sola) {
    if (this.fase !== 'jogo') return; const p = this.b.dono === v ? this.b.pos.clone() : v.pos.clone(), s = this.lado(v.t), dentro = this.naArea(p, j.t); p.y = R; j.faltas++; this.stats[j.t].faltas++;
    // chance clara: ninguém entre a vítima e o gol
    const claro = p.x * s > 18 && Math.abs(p.z) < 17 && !this.linha(j.t).some(o => o !== j && (o.pos.x - p.x) * s > 0 && Math.abs(o.pos.z) < 14 && dist(o.pos, p) > .8), cor = grave > .93 ? 'vermelho' : claro && !dentro ? 'vermelho' : claro || grave > .66 || j.faltas % 4 === 0 ? 'amarelo' : null;
    if (this.b.dono === v) this.soltar(); if (this.b.presa && this.b.presa.j === v) this.b.presa = null; if (v.acao) v.parar(.1); v.tocar(sola || grave > .4 ? 'queda' : 'tropeco', { fade: .16, vel: 1.1 }); v.trava = 1.2; j.trava = 1.2;
    const cart = cor && { j, cor }; this.disputar(); const A = this.alvoBola[v.t], O = this.alvoBola[j.t];
    if (this.vantForca || !dentro && cor !== 'vermelho' && A && A.j !== v && O && A.t < O.t - .25 && A.t < 1.3 && p.x * s > -10) { this.vantForca = 0; this.vant = { t: v.t, ate: this.tempo + 2.4, p, cart, j }; this.ui.lance('Vantagem'); this.sinal('vantagem'); return; }
    this.marcar(dentro ? 'penalti' : 'faltaD', v.t, p, { cart, aviso: (dentro ? 'Pênalti! Falta de ' : 'Falta de ') + j.o.nome });
  },
  maoNaBola(j) { const p = j.pos.clone(), dentro = this.naArea(p, j.t); this.stats[j.t].faltas++; this.b.vel.multiplyScalar(-.15); this.marcar(dentro ? 'penalti' : 'faltaD', 1 - j.t, p, { aviso: 'Mão na bola de ' + j.o.nome }); },
  oitoSegundos(g) { const s = this.lado(g.t); this.marcar('escanteio', 1 - g.t, new V3(-s * 52.2, 0, 33.7), { aviso: 'Goleiro segurou mais de 8 segundos: escanteio' }); },
  marcar(tipo, t, p, ex = {}) { this.sinal('apito'); this.parada(tipo, t, p, ex); },
  sinal(nome) { const r = this.juiz; r.parar(.1); r.tocar(nome, { fade: .18 }); if (nome === 'apito') this.ui.som && this.ui.som('apito'); },

  // ---------- bola fora e gol
  limites() {
    const b = this.b, p = b.pos; if (this.disp && this.fase === 'jogo') return this.passoDisputa();
    if (this.vant && this.fase === 'jogo') { const V = this.vant; if (this.tempo > V.ate || (this.posse && this.posse.t !== V.t && b.dono)) { this.vant = null; if (this.posse && this.posse.t !== V.t && this.tempo < V.ate + .1) return this.marcar('faltaD', V.t, V.p, { cart: V.cart, aviso: 'Sem vantagem: falta de ' + V.j.o.nome }); if (V.cart) (this.cartoes ||= []).push(V.cart); } }
    if (b.gol && this.fase === 'jogo') return this.marcarGol();
    if (this.fase !== 'jogo' || b.gol || (b.presa && b.presa.tipo !== 'rota')) return; const t = 1 - this.ultimo;
    if (Math.abs(p.z) > 34.11) this.marcarFora('lateral', t, new V3(cl(p.x, -51.5, 51.5), 0, Math.sign(p.z) * 34));
    else if (Math.abs(p.x) > 52.62) { const s = Math.sign(p.x), def = this.lado(0) === s ? 1 : 0; if (this.ultimo === def) { this.stats[1 - def].escanteios++; this.marcarFora('escanteio', 1 - def, new V3(s * 52.2, 0, Math.sign(p.z || 1) * 33.7)); } else this.marcarFora('meta', def, new V3(s * 47.4, 0, Math.sign(p.z || 1) * 5)); }
  },
  marcarFora(tipo, t, p) { const ch = this.chute; if (tipo === 'meta' && ch) { ch.j.emo = null; if (ch.j.livre()) ch.j.tocar('reclamar', { fade: .3 }); } this.parada(tipo, t, p, {}); },
  marcarGol() {
    const b = this.b, t = this.lado(0) === b.gol ? 0 : 1; if (this.semGol) { this.semGol = false; b.gol = 0; return this.parada('meta', 1 - t, new V3(this.lado(t) * 47.4, 0, 5), { aviso: 'Gol direto não vale nessa cobrança' }); }
    this.placar[t]++; this.fase = 'gol'; this.rel = 0; let a = this.chute ? this.chute.j : this.tocador; const contra = a && a.t !== t; if (!a || contra || !a.k || a.fora) a = this.linha(t).sort((x, y) => dist(x.pos, b.pos) - dist(y.pos, b.pos))[0]; this.autor = a; a.fest = 0; this.canto = new V3(b.gol * 47, 0, (a.pos.z >= 0 ? 1 : -1) * 28); this.chute = null; this.soltar(); this.passe = this.receb = null; this.plano = null; this.todos.forEach(j => { j.primeira = null; j.corrida = null; }); this.ui.gol(a, this.placar, contra);
  },

  // ---------- saída e reinícios
  saida(t) {
    const b = this.b; b.pos.set(0, R, 0); b.vel.set(0, 0, 0); b.dono = b.presa = null; b.gol = 0; b.ef = 0; this.fase = 'saida'; this.rel = 0; this.batedor = t; this.ultimo = t; this.receb = this.passe = this.chute = this.plano = this.vant = this.imp = this.sp = this.disp = this.posse = this.duplo = null; this.semImp = this.semGol = false; this.alvoBola = [null, null]; this.press = [null, null]; this.troca = this.tempo; this.festa = 0; this.linhaV = null; if (this.tm === undefined) this.novoTempo();
    this.T.forEach((T, i) => T.forEach((j, k) => { if (j.fora) return; this.limpar(j); const f = FORM[k], s = this.lado(i); j.pos.set(Math.min(f[0], -.03) * 52.5 * s * (k > 7 ? .55 : 1), 0, f[1] * 34 * s); if (i === t && k === 9) j.pos.set(-.75 * s, 0, 0); if (i !== t && k === 9) j.pos.set(-10.5 * s, 0, 1); j.yaw = j.yawAnt = Math.atan2(s, 0); j.mist = 1; }));
    this.juiz.pos.set(-7, 0, 9); this.juiz.yaw = .8; this.juiz.acao = null; this.aux.forEach((a, i) => { a.pos.set(i ? -12 : 12, 0, i ? -35.3 : 35.3); a.yaw = i ? 0 : Math.PI; a.acao = null; });
  },
  novoTempo() { this.tm = 0; this.acres = 0; this.parado = 0; },
  parada(tipo, t, p, ex) {
    const b = this.b, s = this.lado(t); this.fase = 'parada'; this.rel = 0; if (b.dono) this.soltar(); if (b.presa) b.presa = null; this.chute = this.receb = this.passe = this.plano = this.vant = this.imp = this.duplo = null; b.gol = 0; this.press = [null, null]; this.alvoBola = [null, null];
    if (tipo === 'penalti') p = new V3(s * 41.5, 0, 0); if (tipo === 'faltaI' && Math.abs(p.x) > 47) p.x = Math.sign(p.x) * 47; p.x = cl(p.x, -52.3, 52.3); p.z = cl(p.z, -34, 34); p.y = R; this.todos.forEach(j => { j.primeira = null; j.corrida = null; j.marca = null; j.base = null; j.marcando = false; j.sai = null; }); const D = dist(p, { x: s * GOLX, z: 0 });
    const L = this.linha(t).filter(j => !j.acao || j.acao.c.dur - j.acao.t < 2), perto = [...L].sort((x, y) => dist(x.pos, p) - dist(y.pos, p)), cob = [7, 10, 5].map(k => this.T[t][k]).find(j => !j.fora) || perto[0]; const j = tipo === 'meta' ? this.T[t][0] : tipo === 'penalti' ? (this.T[t][9].fora ? cob : this.T[t][9]) : tipo === 'escanteio' ? (dist(cob.pos, p) < 45 ? cob : perto[0]) : (tipo === 'faltaD' && D < 32) ? cob : perto[0] || this.linha(t)[0];
    this.sp = { tipo, t, p, j, D, s, et: 0, ex, var: ex.var || null, cart: ex.cart || (this.cartoes && this.cartoes.shift()) || null, x: 0 }; this.ui.lance(ex.aviso || NOME[tipo]); this.semImp = ['lateral', 'escanteio', 'meta'].includes(tipo); this.semGol = tipo === 'faltaI' || tipo === 'lateral'; this.formarParada();
  },
  /** lugar de cada um em cada cobrança */
  formarParada() {
    const { tipo, t, p, j, D, s } = this.sp, o = 1 - t, A = this.linha(t).filter(m => m !== j), De = this.linha(o), at = (x, z) => new V3(x * s, 0, z), lz = Math.sign(p.z || 1); this.posseAtaque = t; const base = m => { const q = this.posBase(m, m.t === t, p); return new V3(q.x, 0, q.z); };
    [...A, ...De].forEach(m => { m.marca = base(m); }); this.T[o][0].marca = this.T[t][0].marca = null; const pega = (L, pt) => { L.sort((a, b) => dist(a.pos, pt) - dist(b.pos, pt)); const m = L.shift(); if (m) m.marca = pt; return m; };
    if (tipo === 'escanteio' || (tipo === 'faltaD' && D < 34 && Math.abs(p.z) > 14 && p.x * s > 22) || (tipo === 'lateral' && p.x * s > 36)) {
      const atq = [...A].sort((a, b) => b.k - a.k), vagas = tipo === 'lateral' ? [at(46, lz * 5), at(43, lz * 1), at(42, -lz * 5), at(p.x * s - 6, lz * 27), at(p.x * s + 4 > 50 ? 48 : p.x * s + 4, lz * 24)] : [at(46.8, lz * 3.5), at(44, lz * .5), at(45.2, -lz * 3.5), at(41.5, -lz * 6), at(42.5, lz * 5)]; const na = []; for (const v of vagas) { const m = atq.shift(); if (m) { m.marca = v; na.push(m); } } if (atq[0]) atq[0].marca = at(33, lz * 3); if (atq[1] && tipo === 'escanteio') atq[1].marca = at(45, lz * 27); atq.slice(2).forEach((m, i) => { m.marca = at(4, (i - .5) * 16); });
      const def = [...De]; pega(def, at(51, lz * 3.2)); pega(def, at(47.8, lz * 1)); na.forEach(m => pega(def, new V3(m.marca.x + s * 1.1, 0, m.marca.z * .92))); if (def[0]) def[0].marca = at(36, 0); if (def[1]) def[1].marca = at(39, lz * 12); if (def[2]) def[2].marca = at(12, 0); if (tipo === 'faltaD') this.barreira([...De], 2);
    } else if (tipo === 'faltaD' && D < 32) { const n = D < 24 ? 5 : D < 28 ? 4 : 3; this.barreira([...De], n); let i = 0; for (const m of A.sort((a, b) => b.k - a.k).slice(0, 5)) m.marca = at(Math.min(p.x * s + 9.5, 43 + (i % 2)), [-9, 9, -5, 12, -13][i++]); }
    else if (tipo === 'penalti') { const g = [...A, ...De]; g.forEach((m, i) => { const a = (i / g.length - .5) * 2.1; m.marca = at(41.5 - Math.cos(a) * 11.5, Math.sin(a) * 14 + (m.t === t ? .5 : -.5)); if (m.marca.x * s > 35.6) m.marca.x = s * 35.4; }); }
    else if (tipo === 'lateral') { const L = [...A].sort((a, b) => dist(a.pos, p) - dist(b.pos, p)); if (L[0]) L[0].marca = new V3(p.x + s * 7, 0, p.z - lz * 5); if (L[1]) L[1].marca = new V3(p.x - s * 5, 0, p.z - lz * 7); if (L[2]) L[2].marca = new V3(p.x + s * 14, 0, p.z - lz * 11); const D2 = [...De]; for (const m of L.slice(0, 3)) pega(D2, new V3(m.marca.x + s * 1.6, 0, m.marca.z - lz * .6)); }
    // distância regulamentar
    const dmin = tipo === 'lateral' ? 2 : 9.15; for (const m of De) if (!m.barr) { const dx = m.marca.x - p.x, dz = m.marca.z - p.z, d = Math.hypot(dx, dz) || 1; if (d < dmin) { m.marca.x = p.x + dx / d * dmin; m.marca.z = p.z + dz / d * dmin; } if (tipo === 'meta') m.marca.x = s * Math.max(m.marca.x * s, -34.5); } [...A, ...De].forEach(m => { m.marca.x = cl(m.marca.x, -51, 51); m.marca.z = cl(m.marca.z, -33, 33); });
    // onde o cobrador espera
    const alvo = at(GOLX, 0), y = tipo === 'escanteio' ? Math.atan2(-s * 5, -lz * 30) : tipo === 'meta' ? Math.atan2(s, 0) : Math.atan2(alvo.x - p.x, alvo.z - p.z), rec = tipo === 'penalti' ? 3.2 : tipo === 'faltaD' && D < 32 ? 3.0 : tipo === 'lateral' ? -.35 : tipo === 'escanteio' ? 2.0 : tipo === 'meta' ? 2.2 : 1.6; this.sp.y = y; j.marca = tipo === 'lateral' ? new V3(p.x, 0, lz * 34.4) : new V3(p.x - Math.sin(y - .45) * rec, 0, p.z - Math.cos(y - .45) * rec);
  },
  barreira(De, n) { const { p, s } = this.sp, gz = Math.sign(p.z || 1) * 2.6, a = Math.atan2(s * GOLX - p.x, gz - p.z), c = new V3(p.x + Math.sin(a) * 9.2, 0, p.z + Math.cos(a) * 9.2); De.sort((x, y) => dist(x.pos, c) - dist(y.pos, c)).slice(0, n).forEach((m, i) => { const o = (i - (n - 1) / 2) * .56; m.marca = new V3(c.x + Math.cos(a) * o, 0, c.z - Math.sin(a) * o); m.barr = 1; }); },
  passoFase(dt) {
    const f = this.fase; if (f === 'gol') return this.comemorar(dt); if (f === 'intervalo' || f === 'fim') return this.passoFim(dt); if (f === 'saida') { this.todos.forEach(j => { j.olhar = this.b.pos; this.acel(j, 0, 0, dt); }); if (this.rel > 1.5) { const j = this.T[this.batedor][9].fora ? this.linha(this.batedor)[0] : this.T[this.batedor][9], ms = [6, 5, 7].map(k => this.T[this.batedor][k]).filter(m => !m.fora), m = ms[0]; if (!this.sai1) { this.sai1 = 1; this.sinal('apito'); } if (this.rel > 2) { this.sai1 = 0; this.fase = 'jogo'; this.semImp = true; this.ui.lance(''); this.duplo = j; this.passar(j, { para: m, alvo: m.pos.clone(), modo: 'pe', erro: 0, ao: () => { this.duplo = j; } }); } } return; }
    const S = this.sp, b = this.b, { j, tipo, t, p, s } = S; S.x += dt; const hum = this.humano && j.t === 0 && j.k;
    // todos aos seus lugares
    let faltam = 0; for (const m of this.todos) { if (m.fora) continue; m.olhar = b.pos; m.marcando = false; if (!m.k && m !== j) { if (m.livre()) { if (m.t !== t) { const gx = -this.lado(m.t) * 52.1, z = tipo === 'penalti' ? 0 : S.barr ? 0 : cl(p.z * .05 + (tipo === 'faltaD' && S.D < 32 ? -Math.sign(p.z || 1) * 1 : 0), -2.5, 2.5); this.mover(m, { x: tipo === 'penalti' ? gx : gx + this.lado(m.t) * 1, z }, 4, dt, b.pos); if (hyp(m.vel) < .4) this.olharPara(m, p, dt); } else this.goleiroLonge(m, dt); } continue; } if (m === j && S.et > 0) continue; if (!m.livre() || !m.marca) { if (m === j) faltam += 5; continue; } const d = dist(m.pos, m.marca); if (d > .35) { this.mover(m, m.marca, d > 12 ? 6.8 : d > 4 ? 4.6 : 2.2, dt, d < 5 ? b.pos : null); if (d > 1.4) faltam += m === j ? 5 : m.barr ? 2 : 1; } else { this.acel(m, 0, 0, dt); this.olharPara(m, m === j && tipo !== 'lateral' ? { x: p.x, z: p.z } : p, dt, 4); if (m.barr) m.base = 'barreira'; } }
    // bola no lugar
    if (S.et === 0 && this.rel > (tipo === 'lateral' ? .9 : 1)) { if (!S.pos) { S.pos = 1; b.vel.set(0, 0, 0); b.ef = 0; } if (tipo !== 'lateral' || dist(j.pos, j.marca) > 1) { b.pos.lerp(new V3(p.x, R, p.z), Math.min(1, dt * 7)); b.vel.set(0, 0, 0); } else if (!b.presa) b.presa = { j, tipo: 'mao' }; } b.q = (b.q || 0) + 1;
    if (S.cart && !S.cart.feito && this.rel > 1.5) { S.cart.feito = 1; this.mostrarCartao(S.cart); S.espera = this.rel + 2.6; }
    const lim = tipo === 'penalti' ? 9 : tipo === 'escanteio' ? 10 : 7, calma = { lateral: 1.4, meta: 2.4, escanteio: 3.2, penalti: 4.2, faltaD: S.D < 32 ? 3.6 : 1.8, faltaI: 2 }[tipo];
    if (S.et === 0 && this.rel > calma && this.rel > (S.espera || 0) && j.livre() && (faltam <= (tipo === 'penalti' ? 1 : 3) || this.rel > lim) && (dist(j.pos, j.marca) < .8 || this.rel > lim + 3)) { S.et = 1; S.x = 0; j.vel.set(0, 0, 0); if (dist(j.pos, j.marca) >= .8) j.pos.set(j.marca.x, 0, j.marca.z); b.pos.set(p.x, R, p.z); b.vel.set(0, 0, 0); if (tipo === 'penalti' || (tipo === 'faltaD' && S.D < 32)) this.sinal('apito'); S.atraso = hum ? 14 : ['penalti', 'faltaD'].includes(tipo) ? 1.3 : .35; if (hum) this.ui.lance((S.ex.aviso || NOME[tipo]) + ' · mire e toque em passe, chute ou cruzar'); }
    if (S.et === 1) { this.acel(j, 0, 0, dt); this.olharPara(j, tipo === 'lateral' ? { x: p.x + s * 5, z: 0 } : p, dt, 4); if (S.x > S.atraso || S.cmd) this.cobrar(); }
    if (S.et === 2) { // corrida para a bola
      const d = dist(j.pos, b.pos); if (d > 2.15 && S.x < 3) { const q = { x: b.pos.x, z: b.pos.z }; this.acel(j, (q.x - j.pos.x) / d * 4.6, (q.z - j.pos.z) / d * 4.6, dt); this.girar(j, S.yaw, dt, 5); } else if (j.livre()) { S.et = 3; S.bate(); } }
    if (S.et === 3 && S.x > 4.5) { this.fase = 'jogo'; }
  },
  goleiroLonge(g, dt) { const s = this.lado(g.t), al = { x: -s * (GOLX - cl((this.b.pos.x * s + 52) * .16, 2, 15)), z: 0 }; this.mover(g, al, 3, dt, this.b.pos); },
  comandoParada(c) { const S = this.sp; if (S.et !== 1 || S.cmd) return; const e = this.ent; S.cmd = c; S.mira = Math.hypot(e.x, e.z) > .15 ? { x: e.x, z: e.z } : null; },
  jogar(j) { this.b.gol = 0; this.fase = 'jogo'; this.duplo = j; this.todos.forEach(m => { m.barr = 0; if (m.base === 'barreira') m.base = null; m.marca = null; m.dec = rnd(.2, .6); }); this.ui.lance(''); this.alvoBola = [null, null]; this.qd = 1; },
  cobrar() {
    const S = this.sp, b = this.b, { j, tipo, t, p, s } = S, lz = Math.sign(p.z || 1), M = this.linha(t).filter(m => m !== j && m.livre()), at = (x, z, y = 0) => new V3(x * s, y, z), prox = q => [...M].sort((a, c) => dist(a.pos, q) - dist(c.pos, q))[0]; const vai = (yaw, bate) => { S.et = 2; S.x = 0; S.yaw = yaw; S.bate = bate; }, y = q => Math.atan2(q.x - p.x, q.z - p.z), mira = S.mira, cmd = S.cmd;
    if (tipo === 'lateral') {
      const longo = S.var === 'longo' || cmd === 'cruza' || (!cmd && !S.var && p.x * s > 38 && Math.random() < .5), C = M.map(m => ({ m, d: dist(m.pos, p), l: this.T[1 - t].reduce((q, o) => o.fora ? q : Math.min(q, dist(o.pos, m.pos)), 9) })).filter(x => x.d > 3 && x.d < 19), a0 = mira ? Math.atan2(mira.x, mira.z) : null, m = longo ? prox(at(44, lz * 2)) : (C.sort((a, c) => a0 !== null ? Math.abs(ang(y(a.m.pos) - a0)) - Math.abs(ang(y(c.m.pos) - a0)) : c.l * .6 - c.d * .12 - a.l * .6 + a.d * .12)[0] || { m: prox(p) }).m; S.et = 3; S.x = 0; b.presa = { j, tipo: 'mao' }; j.yaw = Math.atan2(m.pos.x - j.pos.x, m.pos.z - j.pos.z);
      j.tocar('lateral', { fade: .2, vel: 1.1, aoEvento: () => { b.presa = null; b.pos.copy(j.local(dados().clips.lateral.ball)); const al = m.pos.clone().addScaledVector(m.vel, .5), d = dist(al, j.pos), T = b.alta(al, longo ? 15 : cl(d * .75, 6, 12), longo ? 1.9 : .7); this.jogar(j); this.ultimoToque(j, 'mao'); this.semImp = true; this.anotaImpedimento(j); this.passe = { de: j, para: m, modo: longo ? 'cruza' : 'pe', alvo: al, t0: this.tempo, t: T }; this.receb = m; j.trava = .6; if (longo) this.ui.lance('Lateral longo na área'); } }); return;
    }
    if (tipo === 'penalti') {
      const tipoP = S.var || (cmd === 'cruza' ? 'cavadinha' : cmd ? 'canto' : Math.random() < .08 ? 'cavadinha' : 'canto'), lado = mira ? Math.sign(mira.z || 1) * (Math.abs(mira.z) > .3 ? 1 : 0) : Math.random() < .1 ? 0 : Math.random() < .5 ? 1 : -1, erra = Math.random() < .07, op = tipoP === 'cavadinha' ? { z: 0, y: 1.5, v: 12, clipe: 'chapacurta', nome: 'Cavadinha!' } : { z: lado * rnd(2.3, 3.2) * (erra ? 1.35 : 1), y: rnd(.2, 1.7) * (erra ? 1.7 : 1), v: rnd(21, 26), colocado: Math.random() < .4, nome: 'Bateu o pênalti!' }; op.ef = 0; op.forca = true; op.lead = .5; op.er = 0;
      vai(y(at(GOLX, op.z)), () => { const g = this.T[1 - t][0]; this.fase = 'jogo'; b.vel.set(0, 0, 0); this.jogar(j); this.ui.lance('Pênalti'); const escolhe = Math.random() < .2 ? 0 : Math.random() < .5 ? 1 : -1; this.penal = { g, escolhe, t0: this.tempo }; this.finalizar(j, op); const pulo = () => { if (!this.chute || this.chute.time !== t) return; const certo = Math.sign(op.z) === escolhe || (op.z === 0 && escolhe === 0); if (!certo) { this.chute.def = 1; g.parar(.05); if (escolhe) { const lat = (escolhe * 3) * Math.cos(g.yaw), nome = 'voo' + (lat > 0 ? 'E' : ''); g.tocar(nome, { vel: 1.5, fade: .1, escLat: .7 }); } } }; const ac = j.acao, ev = ac && ac.aoEvento; if (ac) ac.aoEvento = a => { ev(a); pulo(); }; }); return;
    }
    if (tipo === 'faltaD' && S.D < 32 && !(Math.abs(p.z) > 14 && p.x * s > 22) && S.var !== 'ensaiada' && cmd !== 'passe' && cmd !== 'cruza') { const g = this.T[1 - t][0], lado = mira && Math.abs(mira.z) > .3 ? Math.sign(mira.z) : Math.random() < .65 ? lz : -lz, v = rnd(20, 24.5), er = rnd(-1, 1) * .7; vai(y(at(GOLX, lado * 2.8)), () => { this.jogar(j); this.finalizar(j, { z: lado * 3.0 + er, y: rnd(1.2, 2.25), v, ef: -lado * s * rnd(.16, .3) * (lado === lz ? 1 : -1) * -1, colocado: true, clipe: 'colocado', lead: .42, forca: true, nome: 'Falta direta por cima da barreira' }); this.linha(1 - t).forEach(m => { if (dist(m.pos, p) < 10.5 && dist(m.pos, p) > 8 && m.livre()) m.tocar('salto', { inicio: .7, vel: 1.3 }); }); }); return; }
    if (tipo === 'escanteio' || (tipo === 'faltaD' && p.x * s > 20 && Math.abs(p.z) > 12 && cmd !== 'passe')) {
      const v = S.var || (cmd === 'passe' ? 'curto' : cmd === 'chute' ? 'primeiro' : Math.random() < .16 ? 'curto' : Math.random() < .45 ? 'primeiro' : Math.random() < .6 ? 'segundo' : 'marca'); if (v === 'curto' && tipo === 'escanteio') { const m = prox(p); vai(y(m.pos), () => { this.jogar(j); this.semImp = true; this.ui.lance('Escanteio curto'); this.passar(j, { para: m, alvo: m.pos.clone(), modo: 'pe', erro: 0, ao: () => { this.duplo = j; } }); }); return; }
      const al = v === 'primeiro' ? at(47.6, lz * 3.2) : v === 'segundo' ? at(46.4, -lz * 4) : at(42.5, 0); vai(y(al), () => { const m = prox(al), X = M.filter(o => o.pos.x * s > 38); this.jogar(j); this.semImp = tipo === 'escanteio'; this.ui.lance({ primeiro: 'Cruzamento no primeiro pau', segundo: 'Cruzamento no segundo pau', marca: 'Bola na marca do pênalti' }[v]); X.forEach((o, i) => { const q = o === m ? al : at(cl(o.pos.x * s + rnd(1, 4), 42, 49), o.pos.z * .75 + rnd(-1.5, 1.5)); o.corrida = { x: q.x, z: q.z, v: 6.5, ate: this.tempo + 2.6 }; }); this.passar(j, { para: m, alvo: al, modo: 'cruza', vh: 17, y: 1.95, erro: .015, ao: () => { this.duplo = j; b.ef = 0; } }); }); return;
    }
    // reposição curta ou longa
    const g0 = M.map(m => { const d = dist(m.pos, p), liv = this.T[1 - t].reduce((q, o) => o.fora ? q : Math.min(q, dist(o.pos, m.pos)), 12); return { m, d, n: Math.min(liv, 9) * .5 - Math.abs(d - 15) * .05 + (m.pos.x - p.x) * s * .02 + (mira ? -Math.abs(ang(y(m.pos) - Math.atan2(mira.x, mira.z))) * 6 : 0) }; }).filter(x => x.d > 4 && x.d < 60).sort((a, c) => c.n - a.n), longa = cmd === 'cruza' || cmd === 'chute' || S.var === 'longa' || (!cmd && !S.var && tipo === 'meta' && Math.random() < .3), e = longa ? { m: M.sort((a, c) => (c.pos.x - a.pos.x) * s)[0], d: 50 } : g0[0] || { m: M[0], d: 20 }, m = e.m, alto = longa || e.d > 32; if (!m) return this.jogar(j);
    vai(y(m.pos), () => { this.jogar(j); this.semImp = tipo === 'meta'; this.passar(j, { para: m, alvo: m.pos.clone().addScaledVector(m.vel, .5), modo: alto ? 'alto' : 'pe', erro: .01, ao: () => { this.duplo = j; } }); });
  },

  // ---------- cartões
  mostrarCartao(C) {
    const j = C.j, r = this.juiz; if (C.cor === 'amarelo') { j.amarelos++; if (j.amarelos >= 2) C.cor2 = 'vermelho'; } const verm = C.cor === 'vermelho' || C.cor2; this.cartao = { cor: C.cor2 || C.cor, ate: this.tempo + 1.6 }; r.parar(.1); r.yaw = Math.atan2(j.pos.x - r.pos.x, j.pos.z - r.pos.z); r.tocar('arbcartao', { fade: .2 }); this.ui.lance((C.cor2 ? 'Segundo amarelo: ' : '') + (verm ? 'Cartão vermelho para ' : 'Cartão amarelo para ') + j.o.nome); if (j.livre()) j.tocar('reclamar', { fade: .3 });
    if (verm && j.k) { this.expulsos = (this.expulsos || 0) + 1; j.fora = true; j.sairT = 0; if (this.ctrl === j) this.ctrl = null; if (this.sp && this.sp.j === j) this.sp.j = this.linha(j.t)[0]; }
  },
  expulso(j, dt) { if (!j.grupo.visible) return; j.sairT = (j.sairT || 0) + dt; j.olhar = null; j.comBola = j.marcando = false; if (j.livre()) this.mover(j, { x: j.pos.x * .98, z: -39 }, 2.4, dt); j.atualizar(dt); if (j.pos.z < -37) { j.grupo.visible = false; j.pos.set(0, 0, -60); j.vel.set(0, 0, 0); } },

  // ---------- árbitros e relógio
  arbitragem(dt) {
    const j = this.juiz, b = this.b, S = this.sp; j.olhar = b.pos; let al = { x: b.pos.x * .84 - (b.pos.x > 0 ? 6 : -6), z: b.pos.z * .55 + 9 }; if (this.fase === 'parada' && S) al = S.tipo === 'penalti' ? { x: S.s * 43, z: 8 } : { x: S.p.x - S.s * 5, z: S.p.z - Math.sign(S.p.z || 1) * 5 }; if (j.livre()) { if (dist(al, j.pos) > (j.an ? 1.2 : 4)) { j.an = 1; this.mover(j, al, dist(al, j.pos) > 14 ? 6.6 : 4.4, dt, b.pos); } else { j.an = 0; this.acel(j, 0, 0, dt); this.olharPara(j, b.pos, dt, 3); } } j.atualizar(dt);
    this.aux.forEach((a, i) => { const L = this.lado(0) === (i ? -1 : 1) ? this.linhaImp(0) : this.linhaImp(1), x = i ? -L : L, d = x - a.pos.x; a.olhar = b.pos; if (a.livre()) { if (Math.abs(d) > .5) this.mover(a, { x: cl(x, i ? -52 : 1, i ? -1 : 52), z: i ? -35.3 : 35.3 }, 6.5, dt, b.pos); else { this.acel(a, 0, 0, dt); this.olharPara(a, { x: a.pos.x, z: 0 }, dt); } } a.atualizar(dt); });
    if (this.demo) return; const jogo = this.fase === 'jogo'; if (!this.disp && !['intervalo', 'fim'].includes(this.fase)) { this.tm += jogo ? dt : dt * .35; if (!jogo) this.parado += dt; } if (this.tm > REGRA.meio && !this.acres) this.acres = 4 + cl(this.parado * .06, 2, 14); if (jogo && this.acres && !this.disp && this.tm > REGRA.meio + this.acres && Math.abs(b.pos.x) < 30 && !this.chute) this.fimDoTempo();
    this.ui.tempo(this, this.placar);
  },
  minuto() { const m = (this.meio - 1) * 45; return this.tm > REGRA.meio ? [m + 45, 0, Math.ceil(this.acres / 4)] : [m + Math.floor(this.tm / REGRA.meio * 45), Math.floor(this.tm / REGRA.meio * 2700) % 60, 0]; },
  fimDoTempo() { this.sinal('apito'); this.soltar(); this.fase = this.meio === 1 ? 'intervalo' : 'fim'; this.rel = 0; this.ui.lance(this.meio === 1 ? 'Intervalo' : 'Fim de jogo'); this.ui.resumo && this.ui.resumo(this, this.fase); this.todos.forEach(j => { j.corrida = j.marca = null; j.comBola = false; }); },
  passoFim(dt) { this.todos.forEach((j, i) => { if (j.fora || !j.livre()) return; j.olhar = null; const g = this.placar[j.t] > this.placar[1 - j.t]; if (this.fase === 'fim' && this.rel > 1 && g && !j.fest) { j.fest = 1; j.tocar(i % 2 ? 'palmas' : 'soco', { fade: .3 }); } else this.mover(j, { x: j.pos.x * .9, z: -30 }, 1.3, dt); }); if (this.rel > 7) { this.rel = -99; this.ui.corte(() => { this.ui.resumo && this.ui.resumo(null); if (this.fase === 'intervalo') { this.meio = 2; this.novoTempo(); this.saida(1); } else { this.zerar(); this.novoTempo(); this.saida(0); } }); } },
  comemorar(dt) {
    const a = this.autor, b = this.b; if (this.rel > .5 && !a.fest) { a.fest = 1; a.parar(.25); a.comBola = false; a.correr = Math.random() < .5 ? 'aviaozinho' : 'bracoalto'; } if (a.fest === 1) { this.mover(a, this.canto, 5.6, dt); if (dist(a.pos, this.canto) < 3.4 || this.rel > 5) { a.fest = 2; a.tocar(['joelhos', 'soco', 'giro'][Math.floor(rnd(3))], { fade: .2, aoFim: () => { a.correr = null; a.vel.set(0, 0, 0); a.tocar('festa', { fade: .3 }); } }); } }
    this.T[a.t].forEach((j, k) => { if (j.fora) return; j.comBola = j.marcando = false; if (j === a || !k) { if (!k && j.livre() && this.rel > .8 && !j.fest) { j.fest = 1; j.tocar('soco'); } return; } if (j.livre()) { j.olhar = a.pos; const an = k * .7, p = { x: a.pos.x + Math.cos(an) * 1.9, z: a.pos.z + Math.sin(an) * 1.9 }; j.correr = k % 3 ? null : 'bracoalto'; this.mover(j, p, 5.4, dt, a.pos); if (dist(j.pos, p) < .8 && a.fest === 2) j.tocar(k % 2 ? 'palmas' : 'soco', { fade: .25 }); } });
    this.T[1 - a.t].forEach((j, k) => { if (j.fora || !j.livre()) return; j.comBola = j.marcando = false; j.olhar = b.pos; j.base = 'maoscintura'; this.acel(j, 0, 0, dt); if (k % 4 === 1 && !j.recl && this.rel > 1) { j.recl = 1; j.tocar('reclamar', { fade: .3 }); } });
    if (this.rel > 9.5 && this.rel < 99) { this.rel = -99; const t = 1 - a.t; this.ui.corte(() => { this.todos.forEach(j => { j.fest = j.recl = 0; }); if (this.demo) this.ensaiar(this.demo); else this.saida(t); }); }
  },

  // ---------- disputa de pênaltis
  disputa() { this.saida(0); this.disp = { t: 0, p: [[], []], k: [9, 10, 8, 7, 5, 6, 4, 3, 2, 1] }; this.meioD = this.meio; this.proximoPenalti(); },
  proximoPenalti() { const d = this.disp, n = d.p[d.t].length, b = this.b; b.gol = 0; b.vel.set(0, 0, 0); this.todos.forEach((j, i) => { if (j.fora) return; this.limpar(j); const c = j.t === d.t; if (j.k) { j.pos.set(-2 + (j.t ? -3 : 3), 0, (j.k - 5.5) * 1.1); j.yaw = Math.PI / 2; } else j.pos.set(c ? 40 : 52, 0, c ? 24 : 0); j.mist = 1; }); const L = d.k.filter(k => !this.T[d.t][k].fora), j = this.T[d.t][L[n % L.length]]; this.parada('penalti', d.t, new V3(41.5, 0, 0), { disp: 1, aviso: `Disputa de pênaltis: ${this.contaD()} · bate ${j.o.nome}` }); this.sp.j = j; this.todos.forEach(m => { if (m.k) m.marca = m.pos.clone(); }); const y = Math.PI / 2; j.marca = new V3(41.5 - 3.2 * Math.sin(y - .45), 0, -3.2 * Math.cos(y - .45)); j.pos.copy(j.marca).x -= 4; d.fim = 0; },
  contaD() { return this.disp.p.map(l => l.filter(x => x).length).join(' x '); },
  passoDisputa() { const d = this.disp, b = this.b, t0 = this.penal ? this.penal.t0 : this.tempo; if (d.fim) { if (this.tempo > d.fim) { d.t = 1 - d.t; d.fim = 1e9; this.ui.corte(() => { if (!this.disp) return; const [A, B] = d.p, g = l => l.filter(x => x).length, r = l => Math.max(0, 5 - l.length), acabou = (A.length >= 5 && A.length === B.length && g(A) !== g(B)) || (A.length <= 5 && B.length <= 5 && (g(A) > g(B) + r(B) || g(B) > g(A) + r(A))); if (acabou) { this.ui.lance(`Vitória nos pênaltis: ${this.contaD()}`); this.disp = null; this.demo ? (this.demoT = 5) : this.saida(0); } else this.proximoPenalti(); }); } return; } const pegou = b.dono && this.tempo - t0 > .8; if (b.dono) this.soltar(); const dentro = !!b.gol; if (dentro || pegou || b.presa || Math.abs(b.pos.x) > 52.7 || this.tempo - t0 > 4) { d.p[d.t].push(dentro); this.ui.lance(`${dentro ? 'Gol!' : 'Perdeu!'} ${this.contaD()}`); d.fim = this.tempo + 2.2; } }
};
