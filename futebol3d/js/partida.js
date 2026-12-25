// Física da bola e partida de demonstração 11 x 11 (IA simples) usando todas as animações.
import * as THREE from 'three';
import { CAMPO, REDE } from './campo.js';
import { dados } from './atletas.js';
const G = 9.81, R = .11, V3 = THREE.Vector3, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), cl = THREE.MathUtils.clamp, rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export class Bola {
  constructor(malha) { this.m = malha; this.pos = new V3(0, R, 0); this.vel = new V3(); this.ef = 0; this.dono = null; this.presa = null; this.gol = 0; }
  passo(dt) {
    const p = this.pos, v = this.vel, ant = p.clone();
    if (!this.dono && !this.presa) {
      const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n;
      for (let i = 0; i < n; i++) {
        const s = v.length(), noAr = p.y > R + .01; if (noAr) { v.y -= G * h; v.multiplyScalar(1 - .013 * s * h); v.x += v.z * this.ef * h; v.z -= v.x * this.ef * h; } else { const r = Math.max(0, 1 - 2.1 * h / Math.max(s, .01)); v.x *= r; v.z *= r; }
        const x0 = p.x; p.addScaledVector(v, h); if (p.y < R) { p.y = R; if (v.y < -.6) { v.y *= -.56; v.x *= .82; v.z *= .82; this.ef *= .4; } else v.y = 0; }
        this._trave(x0);
      }
    }
    const dx = p.x - ant.x, dz = p.z - ant.z, d = Math.hypot(dx, dz); if (d > 1e-5) this.m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new V3(dz / d, 0, -dx / d), d / R)); this.m.position.copy(p);
    REDE.uImp.value.w *= Math.exp(-dt * 3.2);
  }
  _trave(x0) {
    const p = this.pos, v = this.vel, L = CAMPO.comp / 2, w = CAMPO.golL / 2 + .06, s = Math.sign(p.x), ax = Math.abs(p.x);
    if (Math.abs(ax - L) < .2) for (const z of [-w, w]) { const dx = p.x - s * L, dz = p.z - z, d = Math.hypot(dx, dz); if (d < R + .06 && p.y < CAMPO.golA + .1) { const nx = dx / d, nz = dz / d, vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= 1.6 * vn * nx; v.z -= 1.6 * vn * nz; } } }
    if (Math.abs(p.z) < w && Math.abs(ax - L) < .2) { const dy = p.y - (CAMPO.golA + .06), dx = p.x - s * L, d = Math.hypot(dx, dy); if (d < R + .06) { const nx = dx / d, ny = dy / d, vn = v.x * nx + v.y * ny; if (vn < 0) { v.x -= 1.6 * vn * nx; v.y -= 1.6 * vn * ny; } } }
    const dentro = Math.abs(p.z) < w && p.y < CAMPO.golA + .05 && ax > L + R;
    if (dentro && !this.gol && Math.abs(x0) <= L + R + .4) { this.gol = s; }
    if (this.gol) { const f = L + 1.85; if (ax > f) { REDE.uImp.value.set(p.x, p.y, p.z, Math.min(.5, Math.abs(v.x) * .025 + .05)); p.x = s * f; v.x *= -.12; v.z *= .3; v.y *= .4; } if (Math.abs(p.z) > w - R) { p.z = Math.sign(p.z) * (w - R); v.z *= -.2; } if (p.y > CAMPO.golA - R) { p.y = CAMPO.golA - R; v.y = Math.min(v.y, 0); } if (ax < L + .3 && v.x * s < 0) v.x = 0; }
  }
  rasteira(alvo, vf = 5) { const d = dist(this.pos, alvo), s = Math.min(27, Math.sqrt(vf * vf + 2 * 2.1 * d)); this.vel.set((alvo.x - this.pos.x) / d * s, .1, (alvo.z - this.pos.z) / d * s); this.ef = 0; return d / ((s + vf) / 2); }
  alta(alvo, vh = 16, y = .2) { const d = dist(this.pos, alvo), t = d / vh; this.vel.set((alvo.x - this.pos.x) / t * (1 + .006 * d), (y - this.pos.y) / t + G * t / 2 * 1.04, (alvo.z - this.pos.z) / t * (1 + .006 * d)); this.ef = 0; return t; }
  prever(t) { const p = this.pos.clone(), v = this.vel.clone(); for (let i = 0; i < t / .03; i++) { if (p.y > R + .01 || v.y > .5) { v.y -= G * .03; } else { const s = Math.hypot(v.x, v.z), r = Math.max(0, 1 - 2.1 * .03 / Math.max(s, .01)); v.x *= r; v.z *= r; } p.addScaledVector(v, .03); if (p.y < R) { p.y = R; v.y = v.y < -.6 ? -v.y * .56 : 0; if (v.y > 0) { v.x *= .82; v.z *= .82; } } } return p; }
}
// 4-3-3: x de -1 (gol próprio) a 1, z de -1 a 1
export const FORM = [[-.96, 0], [-.62, -.68], [-.70, -.24], [-.70, .24], [-.62, .68], [-.30, -.36], [-.40, 0], [-.26, .38], [.06, -.62], [.14, 0], [.06, .62]];
export class Partida {
  constructor(bola, times, juiz, ui) { this.b = bola; this.T = times; this.juiz = juiz; this.ui = ui; this.todos = [...times[0], ...times[1]]; this.placar = [0, 0]; this.tempo = 0; this.festa = 0; this.humano = false; this.ctrl = null; this.ent = { x: 0, z: 0, sprint: false }; this.saida(0); }
  lado(t) { return t === 0 ? 1 : -1; } // time 0 ataca para +x
  saida(t) {
    const b = this.b; b.pos.set(0, R, 0); b.vel.set(0, 0, 0); b.dono = b.presa = null; b.gol = 0; this.fase = 'saida'; this.rel = 0; this.batedor = t; this.ultimo = t; this.recebe = null; this.festa = 0;
    this.T.forEach((time, i) => time.forEach((j, k) => { const f = FORM[k], s = this.lado(i); j.pos.set(Math.min(f[0], -.03) * 52.5 * s * (k > 7 ? .55 : 1), 0, f[1] * 34 * s); if (i === t && k === 9) j.pos.set(-.45 * s, 0, 0); if (i === t && k === 10) j.pos.set(-1.5 * s, 0, 6 * s); if (i !== t && k === 9) j.pos.set(-10.5 * s, 0, 0); j.vel.set(0, 0, 0); j.yaw = Math.atan2(s, 0); j.yawAnt = j.yaw; j.acao = null; j.correr = null; j.base = null; j.caido = 0; j.dec = 0; j.mist = 1; j.lean = 0; }));
    this.juiz.pos.set(-6, 0, 9); this.juiz.yaw = .6;
  }
  mover(j, alvo, vmax, dt, olhar) {
    if (!j.livre()) return; const dx = alvo.x - j.pos.x, dz = alvo.z - j.pos.z, d = Math.hypot(dx, dz); let v = d < .25 ? 0 : Math.min(vmax, d * 1.9); const tx = d > 1e-3 ? dx / d * v : 0, tz = d > 1e-3 ? dz / d * v : 0, a = Math.min(1, dt * 4.2 * (6 / Math.max(6, vmax))); j.vel.x += (tx - j.vel.x) * a; j.vel.z += (tz - j.vel.z) * a;
    let y = null; const s = Math.hypot(j.vel.x, j.vel.z); if (olhar && s < 3.2) y = Math.atan2(olhar.x - j.pos.x, olhar.z - j.pos.z); else if (s > .4) y = Math.atan2(j.vel.x, j.vel.z); if (y !== null) this.girar(j, y, dt, s > 3 ? 7 : 5);
  }
  girar(j, y, dt, k = 6) { let d = y - j.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const al = cl(d * k * 1.15, -7, 7); j.vYaw = (j.vYaw || 0) + (al - (j.vYaw || 0)) * Math.min(1, dt * 13); j.yaw += j.vYaw * dt; }
  // ação de chute: ajusta o corpo, leva a bola até o ponto de contato do clipe e solta no quadro exato
  chutar(j, nome, alvo, solta, ini = .42) {
    const c = dados().clips[nome], b = this.b; j.yaw = Math.atan2(alvo.x - b.pos.x, alvo.z - b.pos.z); b.dono = null; b.presa = { j, tipo: 'pe', c, de: b.pos.clone() }; j.vel.set(0, 0, 0);
    j.tocar(nome, { inicio: Math.max(0, c.ev - ini), fade: .16, vel: 1.12, aoEvento: () => { if (b.presa && b.presa.j === j) { b.pos.copy(j.local(c.ball)); b.presa = null; solta(); this.ultimo = j.o.time; j.trava = .7; } } });
  }
  passar(j, m, alta) {
    const b = this.b, d = dist(j.pos, m.pos), t = d / (alta ? 15 : 13), alvo = m.pos.clone().addScaledVector(m.vel, t * .75); const s = this.lado(j.o.time); if (!alta) alvo.x += s * 1.2; alvo.x = cl(alvo.x, -51, 51); alvo.z = cl(alvo.z, -32.5, 32.5);
    this.chutar(j, alta ? 'cruzamento' : (Math.random() < .5 ? 'passe' : 'chapa'), alvo, () => { alta ? b.alta(alvo, 16, .5) : b.rasteira(alvo, 6.5); this.recebe = m; this.cab = alta && (alvo.x * s > 36 || Math.random() < .25); });
  }
  finalizar(j) {
    const s = this.lado(j.o.time), b = this.b, e = Math.min(1, dist(j.pos, { x: s * 52.5, z: 0 }) / 30), al = new V3(s * 52.5, rnd(.25, 2.1 + e * .9), rnd(-1, 1) * (3.1 + e * 1.6)); this.recebe = null;
    this.chutar(j, 'chute', al, () => { const d = dist(b.pos, al), v = rnd(23, 29); b.alta(al, v, al.y); b.ef = rnd(-.25, .25); this.chute = { t: d / v, alvo: al, time: j.o.time, j }; }, .5);
  }
  dominar(j) { const b = this.b, h = b.pos.y, s = b.vel.length(); b.dono = j; b.presa = null; b.vel.set(0, 0, 0); this.ultimo = j.o.time; j.dec = rnd(.5, 1.5); this.recebe = null; this.chute = null; if (s > 7 && j.livre() && Math.hypot(j.vel.x, j.vel.z) < 3.4) j.tocar(h > .9 ? 'dominiopeito' : 'dominio', { inicio: .16, vel: 1.35, fade: .1 }); }
  desarmar(j, dono) {
    const b = this.b, d = dist(j.pos, dono.pos), carr = Math.hypot(j.vel.x, j.vel.z) > 4 && Math.random() < .6; j.trava = 2;
    if (carr) { j.yaw = Math.atan2(b.pos.x - j.pos.x, b.pos.z - j.pos.z); j.tocar('carrinho', { escFr: .9, aoEvento: () => { if (b.dono && dist(j.pos, b.pos) < 1.9) { const v = b.dono; if (Math.random() < .55) { b.dono = null; const a = j.yaw + rnd(-.7, .7); b.vel.set(Math.sin(a) * 9, 1.2, Math.cos(a) * 9); this.ultimo = j.o.time; v.trava = .8; if (Math.random() < .5 && v.livre()) { v.yaw = Math.atan2(v.vel.x, v.vel.z) || v.yaw; v.tocar('queda', { fade: .18, vel: 1.1 }); } } } } }); }
    else if (Math.random() < .4 && d < 1.4) { b.dono = null; const a = rnd(6.28); b.vel.set(Math.sin(a) * 4, 0, Math.cos(a) * 4); this.ultimo = j.o.time; dono.trava = .7; j.trava = .15; } else if (Math.random() < .5 && dono.livre()) dono.tocar('drible', { fade: .15, vel: 1.25 });
  }
  goleiro(g, dt) {
    const t = g.o.time, s = this.lado(t), b = this.b, gx = -s * 52.5; if (b.presa && b.presa.j === g) return; if (!g.livre()) return;
    if (this.chute && this.chute.time !== t && !b.dono) {
      const falta = (gx + s * .9 - b.pos.x) / (b.vel.x || 1e-3); if (falta > 0 && falta < 1.4) {
        const pt = b.prever(falta), cy = Math.cos(g.yaw), sy = Math.sin(g.yaw), lat = (pt.x - g.pos.x) * cy - (pt.z - g.pos.z) * sy, al = Math.abs(lat), nome = al < .75 ? (pt.y > 1.55 ? 'defesaalta' : 'encaixe') : (pt.y < .75 && al < 2.0 ? 'defesabaixa' : 'voo') + (lat > 0 ? 'E' : ''), c = dados().clips[nome];
        if (falta < c.ev / 1.15 + .02 && Math.abs(pt.z) < 4.6 && pt.y < 2.9) { const alc = Math.abs(c.ball[0] + 0) + Math.abs(c.r[Math.round(c.ev * 30) * 6 + 3]), esc = al < .75 ? 1 : cl((al - Math.abs(c.ball[0])) / Math.max(alc - Math.abs(c.ball[0]), .4), .35, 1.45), pega = al < 3.3 && Math.random() < .74, ch = this.chute;
          g.tocar(nome, { escLat: esc, vel: cl(c.ev / Math.max(falta, .2), .9, 1.7), fade: .1, aoEvento: () => { if (pega && this.fase === 'jogo' && !b.gol && dist(b.pos, g.pos) < 3.4) { this.chute = null; if (al < 1.6 || Math.random() < .4) { b.vel.set(0, 0, 0); b.presa = { j: g, tipo: 'mao' }; this.ultimo = t; g.solta = 2.6; } else { b.vel.set(s * rnd(3, 8), rnd(2, 5), Math.sign(pt.z || 1) * rnd(5, 9)); this.ultimo = t; } } } }); if (!pega) ch.j.quase = 1; }
      }
    }
    const k = cl(1 - Math.abs(b.pos.x - gx) / 60, 0, 1), pr = 1.2 + (1 - k) * 7, dx = b.pos.x - gx, dz = b.pos.z, d = Math.hypot(dx, dz) || 1, al = new V3(gx + dx / d * pr, 0, cl(dz / d * pr, -3.2, 3.2)); if (Math.abs(b.pos.x) > 52) al.x = gx + s; this.mover(g, al, 4, dt, b.pos); if (dist(g.pos, al) < .4) this.girar(g, Math.atan2(b.pos.x - g.pos.x, b.pos.z - g.pos.z), dt);
    if (!b.dono && !b.presa && dist(g.pos, b.pos) < 1.1 && b.pos.y < 1.8 && b.vel.length() < 9 && !b.gol && Math.abs(b.pos.x) < 52.4) { b.presa = { j: g, tipo: 'mao' }; g.tocar('encaixe', { inicio: .3 }); this.ultimo = t; this.chute = null; g.solta = 2; }
  }
  goleiroRepoe(g) { const t = g.o.time, m = this.T[t].slice(1).sort((a, b) => Math.abs(dist(a.pos, g.pos) - 26) - Math.abs(dist(b.pos, g.pos) - 26))[Math.floor(rnd(3))], b = this.b, c = dados().clips.lancamao; g.yaw = Math.atan2(m.pos.x - g.pos.x, m.pos.z - g.pos.z); g.tocar('lancamao', { fade: .2 }); g.solta = 9; g.tSolta = 1.05; g.alvo = m; }
  jogador(j, k, dt, perseg) {
    const b = this.b, t = j.o.time, s = this.lado(t), c = j === this.ctrl && this.humano; j.trava = Math.max(0, (j.trava || 0) - dt); j.dec -= dt; j.olhar = b.pos;
    if (!j.livre()) return; if (c) return this.controlar(j, dt);
    if (b.dono === j) {
      const gx = s * 52.5, dg = dist(j.pos, { x: gx, z: 0 }), adv = this.T[1 - t].slice(1).reduce((m, o) => Math.min(m, dist(o.pos, j.pos)), 99);
      if (dg < 21 && Math.abs(j.pos.z) < 13 && j.dec < .7) j.dec = -1; if (j.dec < 0 || (adv < 2.2 && j.dec < .6 && Math.random() < dt * 3)) {
        j.dec = rnd(.5, 1.1); if (dg < 28 && Math.abs(j.pos.z) < 18 && Math.random() < (dg < 18 ? .9 : .5)) return this.finalizar(j);
        const ops = this.T[t].filter(m => m !== j && !m.o.gk && m.livre()).map(m => { const d = dist(m.pos, j.pos); if (d < 6 || d > 38) return null; const ab = this.T[1 - t].reduce((x, o) => { const px = m.pos.x - j.pos.x, pz = m.pos.z - j.pos.z, u = cl(((o.pos.x - j.pos.x) * px + (o.pos.z - j.pos.z) * pz) / (d * d), .1, 1), q = Math.hypot(j.pos.x + px * u - o.pos.x, j.pos.z + pz * u - o.pos.z); return Math.min(x, q); }, 9); return { m, d, n: (m.pos.x - j.pos.x) * s * .055 + Math.min(ab, 4) * .5 - Math.abs(d - 17) * .03 + rnd(.8) }; }).filter(Boolean).sort((a, b2) => b2.n - a.n);
        if (ops[0] && (adv < 3.5 || ops[0].n > 1.7 || Math.random() < .4)) return this.passar(j, ops[0].m, ops[0].d > 30 || (Math.abs(j.pos.z) > 20 && j.pos.x * s > 32));
      }
      const al = new V3(gx, 0, j.pos.z * (dg < 34 ? .35 : .85)); if (adv < 4) { const o = this.T[1 - t].reduce((m, q) => dist(q.pos, j.pos) < dist(m.pos, j.pos) ? q : m); al.z += (Math.sign(j.pos.z - o.pos.z) || 1) * 16; } return this.mover(j, al, adv < 6 ? 6.4 : 5, dt);
    }
    if (perseg) {
      if (b.dono && b.dono.o.time !== t) { const gd = new V3(-s * 52.5, 0, 0).sub(b.dono.pos).normalize(), al = b.dono.pos.clone().addScaledVector(b.dono.vel, .35).addScaledVector(gd, 1.3), d = dist(j.pos, b.dono.pos); this.mover(j, al, 6.3, dt, b.pos); if (d < 1.7 && j.trava <= 0 && b.dono.livre() && Math.random() < dt * 1.1) this.desarmar(j, b.dono); return; }
      if (!b.dono && !b.presa) { let al = b.prever(.15); for (let q = .1; q < 2.6; q += .15) { const p = b.prever(q); if (p.y < 2 && dist(p, j.pos) < 6.6 * q + .5) { al = p; break; } al = p; } return this.mover(j, al, 7.2, dt, dist(al, j.pos) < 1.2 ? b.pos : null); }
    }
    const pos = b.dono ? b.dono.o.time === t : this.ultimo === t, f = FORM[k], al = new V3((f[0] * 52.5 * .82 + (pos ? 13 : -3)) * s + b.pos.x * .42, 0, f[1] * 34 * s * (pos ? .98 : .72) + b.pos.z * .24); al.x = cl(al.x, -49, 49); al.z = cl(al.z, -32, 32); if (pos && k > 7) al.x = s * Math.min(al.x * s + 6, 45); al.x += Math.sin(this.tempo * .5 + k * 2) * 1.6; al.z += Math.cos(this.tempo * .43 + k) * 1.6;
    const d = dist(al, j.pos); if (j.an === undefined) j.an = 0; if (d > 3) j.an = 1; if (d < .8) j.an = 0; if (j.an) this.mover(j, al, d > 14 ? 6.4 : d > 6 ? 4.2 : 2.2, dt, b.pos); else { this.mover(j, j.pos, 0, dt); this.girar(j, Math.atan2(b.pos.x - j.pos.x, b.pos.z - j.pos.z), dt, 3); }
  }
  controlar(j, dt) { const e = this.ent, m = Math.hypot(e.x, e.z), v = (e.sprint ? 7.6 : 5) * Math.min(1, m); const al = new V3(j.pos.x + e.x / (m || 1) * v, 0, j.pos.z + e.z / (m || 1) * v), a = Math.min(1, dt * 5.5); j.vel.x += ((m > .1 ? e.x / m * v : 0) - j.vel.x) * a; j.vel.z += ((m > .1 ? e.z / m * v : 0) - j.vel.z) * a; if (m > .1) this.girar(j, Math.atan2(e.x, e.z), dt, 9); }
  comando(c) {
    const j = this.ctrl, b = this.b; if (!this.humano || !j || !j.livre() || this.fase !== 'jogo') return; const e = this.ent, m = Math.hypot(e.x, e.z), dir = m > .1 ? Math.atan2(e.x, e.z) : j.yaw;
    if (b.dono === j) { if (c === 'chute') return this.finalizar(j); if (c === 'drible') return j.tocar('drible', { fade: .12, vel: 1.3 }); const ms = this.T[j.o.time].filter(o => o !== j && !o.o.gk).map(o => { const a = Math.atan2(o.pos.x - j.pos.x, o.pos.z - j.pos.z) - dir; return { o, n: Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 14 + dist(o.pos, j.pos) * .5 }; }).sort((a, q) => a.n - q.n); if (c === 'passe' || c === 'cruza') this.passar(j, ms[0].o, c === 'cruza'); }
    else if (c === 'chute' || c === 'drible') { j.yaw = dir; const v = b.dono; j.tocar('carrinho', { aoEvento: () => { if (b.dono && b.dono !== j && b.dono.o.time !== j.o.time && dist(j.pos, b.pos) < 2) { const w = b.dono; b.dono = null; b.vel.set(Math.sin(j.yaw) * 7, 1, Math.cos(j.yaw) * 7); this.ultimo = j.o.time; w.trava = .8; if (Math.random() < .5) w.tocar('queda', { fade: .18 }); } } }); }
    else if (c === 'passe') this.trocar();
  }
  trocar() { const L = this.T[0].slice(1).sort((a, b) => dist(a.pos, this.b.pos) - dist(b.pos, this.b.pos)); this.ctrl = L[0] === this.ctrl ? L[1] : L[0]; this.ctrl.troca = this.tempo; }
  bolaParada(tipo, t, p) {
    this.fase = 'parada'; this.rel = 0; const b = this.b, s = this.lado(t); b.dono = b.presa = null; b.vel.set(0, 0, 0); b.pos.set(p.x, R, p.z); b.gol = 0; this.chute = null; this.recebe = null; this.ui.lance({ lateral: 'Lateral', escanteio: 'Escanteio', meta: 'Tiro de meta' }[tipo]);
    const j = tipo === 'meta' ? this.T[t][0] : this.T[t].slice(1).sort((x, y) => dist(x.pos, p) - dist(y.pos, p))[0]; this.sp = { tipo, j, t, p }; j.parar(.1);
  }
  passo(dt) {
    const b = this.b; this.rel += dt; if (this.fase !== 'gol') this.tempo += dt; const quieto = this.fase === 'saida' || this.fase === 'parada';
    if (this.fase === 'saida' && this.rel > 1.3) { const t = this.batedor, j = this.T[t][9], m = this.T[t][6]; this.fase = 'jogo'; this.ui.lance(''); b.dono = j; this.passar(j, m, false); }
    if (this.fase === 'parada') {
      const { tipo, j, t, p } = this.sp, s = this.lado(t), centro = { x: p.x * .8, z: 0 };
      if (tipo === 'lateral') { const lg = new V3(p.x, 0, Math.sign(p.z) * 34.35); if (!this.sp.ok) { this.mover(j, lg, 6, dt); if (dist(j.pos, lg) < .5 || this.rel > 4) { this.sp.ok = 1; j.pos.copy(lg); j.vel.set(0, 0, 0); j.yaw = Math.atan2(s * .5, -Math.sign(p.z)); const m = this.T[t].slice(1).filter(o => o !== j).sort((a, c) => dist(a.pos, j.pos) - dist(c.pos, j.pos))[Math.floor(rnd(2))]; b.presa = { j, tipo: 'mao' }; j.yaw = Math.atan2(m.pos.x - j.pos.x, m.pos.z - j.pos.z); j.tocar('lateral', { aoEvento: () => { b.presa = null; b.pos.copy(j.local(dados().clips.lateral.ball)); b.alta(m.pos.clone().addScaledVector(m.vel, .4), 11, .8); this.fase = 'jogo'; this.graca = .8; this.ultimo = t; this.recebe = m; j.trava = 1; this.ui.lance(''); } }); } } }
      else { const al = tipo === 'escanteio' ? new V3(s * rnd(42, 46), 0, rnd(-4, 4)) : new V3(p.x + s * 45, 0, rnd(-18, 18)), a = Math.atan2(al.x - p.x, al.z - p.z), lg = this.sp.lg || (this.sp.al = al, this.sp.lg = new V3(p.x - Math.sin(a) * .9, 0, p.z - Math.cos(a) * .9)); if (!this.sp.ok) { this.mover(j, lg, 6, dt, b.pos); if ((dist(j.pos, lg) < .45 && this.rel > 2) || this.rel > 5) { this.sp.ok = 1; j.pos.copy(lg); b.presa = null; const A = this.sp.al; this.fase = 'jogo'; this.graca = 1.2; this.chutar(j, 'cruzamento', A, () => { b.alta(A, tipo === 'meta' ? 19 : 15, 1.7); this.cab = true; this.ui.lance(''); }, .75); } } }
    }
    if (this.fase === 'gol') {
      const a = this.autor; if (this.rel > .5 && !a.fest) { a.fest = 1; a.parar(.25); a.correr = Math.random() < .5 ? 'aviaozinho' : 'bracoalto'; } if (a.fest === 1) { this.mover(a, this.canto, 5.6, dt); if (dist(a.pos, this.canto) < 3.4 || this.rel > 5) { a.fest = 2; a.tocar(['joelhos', 'soco', 'giro'][Math.floor(rnd(3))], { fade: .2, aoFim: () => { a.correr = null; a.vel.set(0, 0, 0); a.tocar('festa', { fade: .3 }); } }); } }
      this.T[a.o.time].forEach((j, k) => { if (j === a || j.o.gk) { if (j.o.gk && j.livre() && this.rel > .8) j.tocar('soco'); return; } if (j.livre()) { j.olhar = a.pos; const ang = k * .7, p = { x: a.pos.x + Math.cos(ang) * 1.9, z: a.pos.z + Math.sin(ang) * 1.9 }; j.correr = k % 3 ? null : 'bracoalto'; this.mover(j, p, 5.4, dt, a.pos); if (dist(j.pos, p) < .8 && a.fest === 2) j.tocar(k % 2 ? 'palmas' : 'soco', { fade: .25 }); } });
      this.T[1 - a.o.time].forEach((j, k) => { if (!j.livre()) return; j.olhar = b.pos; j.base = 'maoscintura'; j.vel.multiplyScalar(1 - Math.min(1, dt * 3)); if (k % 4 === 1 && !j.recl && this.rel > 1) { j.recl = 1; j.tocar('reclamar', { fade: .3 }); } });
      this.festa = Math.min(1, this.festa + dt * 2.5); if (this.rel > 9.5) { this.ui.corte(() => { this.todos.forEach(j => { j.fest = j.recl = 0; }); this.saida(1 - a.o.time); }); this.rel = -99; }
    } else {
      this.festa = Math.max(this.chute ? .35 : 0, this.festa - dt * .4);
      const pers = [0, 1].map(t => { let m = null, md = 1e9; this.T[t].forEach((j, k) => { if (!k || !j.livre() || j.trava > 0) return; let d = dist(j.pos, b.dono ? b.dono.pos : b.prever(.5)); if (this.recebe === j) d -= 12; if (d < md) { md = d; m = j; } }); return m; });
      this.T.forEach((time, t) => { if (quieto) time.forEach((j, k) => { if (this.fase === 'parada' && j !== this.sp.j) k ? this.jogador(j, k, dt, false) : this.goleiro(j, dt); else if (this.fase === 'saida') j.olhar = b.pos; }); else { this.goleiro(time[0], dt); time.forEach((j, k) => k && this.jogador(j, k, dt, j === pers[t])); } });
    }
    this.separar(); this.todos.forEach(j => j.atualizar(dt)); this.arbitro(dt); this.bola(dt); if (this.humano) this.escolher(dt);
  }
  escolher() { const b = this.b; if (b.dono && b.dono.o.time === 0 && !b.dono.o.gk) this.ctrl = b.dono; else if (this.recebe && this.recebe.o.time === 0) this.ctrl = this.recebe; else if (!this.ctrl || (this.ctrl.livre() && this.tempo - (this.tr || 0) > .8 && this.tempo - (this.ctrl.troca || -9) > 3)) { this.tr = this.tempo; const p = this.T[0].slice(1).filter(j => j.livre()).sort((x, y) => dist(x.pos, b.pos) - dist(y.pos, b.pos))[0]; if (p && (!this.ctrl || dist(p.pos, b.pos) + 3 < dist(this.ctrl.pos, b.pos))) this.ctrl = p; } }
  separar() { const L = this.todos; for (let i = 0; i < 22; i++) for (let k = i + 1; k < 22; k++) { const a = L[i], c = L[k], dx = c.pos.x - a.pos.x, dz = c.pos.z - a.pos.z, d = dx * dx + dz * dz; if (d < .42 && d > 1e-6) { const q = Math.sqrt(d), m = (.65 - q) * .25 / q; a.pos.x -= dx * m; a.pos.z -= dz * m; c.pos.x += dx * m; c.pos.z += dz * m; } } }
  arbitro(dt) { const j = this.juiz, b = this.b; j.olhar = b.pos; const al = { x: b.pos.x * .86 - 5, z: b.pos.z * .6 + 9 }; if (dist(al, j.pos) > (j.an ? 1.5 : 5)) { j.an = 1; this.mover(j, al, 5, dt, b.pos); } else { j.an = 0; this.mover(j, j.pos, 0, dt); this.girar(j, Math.atan2(b.pos.x - j.pos.x, b.pos.z - j.pos.z), dt, 3); } j.atualizar(dt); }
  bola(dt) {
    const b = this.b;
    if (b.dono) { const j = b.dono, v = Math.hypot(j.vel.x, j.vel.z); if (j.acao && j.acao.c.nome === 'queda') { b.dono = null; b.vel.copy(j.vel); } else { const f = Math.abs(Math.sin(j.passo * Math.PI * 2)), p = j.frente(.46 + Math.min(v, 7.5) * (.035 + .075 * f)); const k = Math.min(1, dt * 13); b.pos.x += (p.x - b.pos.x) * k; b.pos.z += (p.z - b.pos.z) * k; b.pos.y += (R - b.pos.y) * k; b.vel.copy(j.vel); } }
    else if (b.presa) { const { j, tipo, c } = b.presa; if (tipo === 'mao') { const a = j.osso('fingBL'), q = j.osso('fingBR').add(a).multiplyScalar(.5); b.pos.lerp(q, Math.min(1, dt * 22)); if (b.pos.y < R) b.pos.y = R; if (j.o.gk && j.livre()) { j.solta -= dt; if (j.solta < 0) this.goleiroRepoe(j); } if (j.tSolta > 0) { j.tSolta -= dt; if (j.tSolta <= 0) { const m = j.alvo; b.presa = null; b.alta(m.pos.clone().addScaledVector(m.vel, .8), 15, .6); this.recebe = m; this.ultimo = j.o.time; j.trava = 1; } } } else { if (!j.acao) b.presa = null; else { const r = cl(dt / Math.max(c.ev - j.acao.t, dt), 0, 1); const p = j.local(c.ball); b.pos.lerp(p, r); b.pos.y = Math.max(R, b.pos.y); } } }
    else if (this.fase === 'jogo' && !b.gol) {
      const bv = b.vel.length();
      for (const j of this.todos) { if (j.o.gk || j.trava > 0) continue; const d = dist(j.pos, b.pos);
        if (this.cab && d < 1.3 && b.pos.y > 1.45 && b.pos.y < 2.6 && j.livre() && bv > 5) { const s = this.lado(j.o.time), perto = dist(j.pos, { x: s * 52.5, z: 0 }) < 17; j.yaw = perto ? Math.atan2(s * 52.5 - j.pos.x, -j.pos.z) : Math.atan2(s, rnd(-.5, .5)); j.tocar('cabeceio', { inicio: .55, vel: 1.5, fade: .1 }); if (perto) { const al = new V3(s * 52.5, rnd(.3, 2), rnd(-3.3, 3.3)); b.alta(al, 15, al.y); this.chute = { t: 1, alvo: al, time: j.o.time, j }; } else { const m = this.T[j.o.time].filter(o => o !== j && !o.o.gk).sort((x, y) => Math.abs(dist(x.pos, j.pos) - 11) - Math.abs(dist(y.pos, j.pos) - 11))[0]; j.yaw = Math.atan2(m.pos.x - j.pos.x, m.pos.z - j.pos.z); b.alta(m.pos, 10, R); this.recebe = m; } this.cab = false; this.ultimo = j.o.time; j.trava = 1; break; }
        if (d < .85 && b.pos.y < 1.5 && j.livre() && (this.recebe === j || bv < 8 || (this.recebe && this.recebe.o.time === j.o.time && bv < 14) || Math.random() < dt * 5)) { this.dominar(j); break; } }
    }
    b.passo(dt);
    if (b.gol && this.fase !== 'gol') { const t = b.gol > 0 ? 0 : 1; this.placar[t]++; this.fase = 'gol'; this.rel = 0; let a = this.chute ? this.chute.j : null; if (!a || a.o.time !== t) a = this.T[t][9]; this.autor = a; a.fest = 0; this.canto = new V3(b.gol * 47, 0, (a.pos.z >= 0 ? 1 : -1) * 28); this.chute = null; this.ui.gol(a, this.placar); }
    else if (this.fase === 'jogo' && !b.gol && !b.presa && (this.graca = (this.graca || 0) - dt) < 0) { const p = b.pos, t = 1 - this.ultimo; if (Math.abs(p.z) > 34.12) { b.dono = null; this.bolaParada('lateral', t, new V3(cl(p.x, -51, 51), 0, Math.sign(p.z) * 34)); } else if (Math.abs(p.x) > 52.62) { const s = Math.sign(p.x), def = s > 0 ? 1 : 0; b.dono = null; if (this.ultimo === def) this.bolaParada('escanteio', 1 - def, new V3(s * 52.1, 0, Math.sign(p.z || 1) * 33.6)); else this.bolaParada('meta', def, new V3(s * 47.4, 0, Math.sign(p.z || 1) * 5)); } }
    this.ui.tempo(this.tempo, this.placar);
  }
}
