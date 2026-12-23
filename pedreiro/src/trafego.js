// Trânsito: mão direita, semáforos nas avenidas, preferência nos cruzamentos e distância do carro da frente
import * as T from 'three';
import { U, V, NU, NV, AVU, AVV, corr, px, pz, solo, normalSolo, meia } from './terreno.js';
import { angDif, clamp } from './util.js';
const D = [[1, 0], [0, 1], [-1, 0], [0, -1]], X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), N = [0, 1, 0];
export function matrizChao(x, z, r, m, y) { normalSolo(x, z, N); Y.set(N[0], N[1], N[2]); Z.set(Math.sin(r), 0, Math.cos(r)); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); m.makeBasis(X, Y, Z); m.setPosition(x, y ?? solo(x, z, 1), z); return m; }
const INC = new T.Matrix4();
export const MIX = ['hatch', 'hatch', 'sedan', 'sedan', 'suv', 'pickup', 'furgao', 'onix', 'onix', 'onix', 'gol_bolinha', 'gol_bolinha', 'gol_quadrado', 'uno', 'uno', 'saveiro', 'ranger', 'amarok', 'kombi', 'fan160', 'fan160', 'fan160', 'cg150', 'cg150', 'bros160', 'bros160'];
export const usoSorte = (r = Math.random) => { const v = r(), a = r(); return { s: [.08 + v * v * .6, a > .6 ? (a - .6) * 1.7 : .05, r() < .12 ? r() * .6 : 0, r() < .18 ? r() * .8 : 0], k: r() + (r() < .06 ? 1 : 0) }; };
const ehAv = (i, j, d) => d % 2 ? i === AVU : j === AVV;
export const temSemaforo = (i, j) => i === AVU || j === AVV;
export class Trafego {
  constructor(frota, n) { this.f = frota; this.n = n; this.c = []; this.nos = new Map(); this.t = 0; this.m = new T.Matrix4(); }
  no(i, j) { const k = i * 100 + j; let n = this.nos.get(k); if (!n) this.nos.set(k, n = new Set()); return n; }
  // 0 verde para ruas ao longo de u, 1 amarelo u, 2 verde v, 3 amarelo v
  fase(i, j) { const t = (this.t + (i * 7 + j * 5) % 11) % 26; return t < 11 ? 0 : t < 13 ? 1 : t < 24 ? 2 : 3; }
  verde(i, j, d) { return this.fase(i, j) === (d % 2 ? 2 : 0); }
  existe(i, j, d) { const a = i + D[d][0], b = j + D[d][1]; return a >= 0 && a <= NU && b >= 0 && b <= NV; }
  faixa(i, j, d) { return ehAv(i, j, d) ? (Math.random() < .5 ? 3.7 : 7.3) : 1.5; }
  medir(c) { const [du, dv] = D[c.d], a = c.i + du, b = c.j + dv; c.L = Math.abs(du ? U[a] - U[c.i] : V[b] - V[c.j]); c.ini = du ? corr(c.i === AVU) : corr(c.j === AVV); c.fim = c.L - (du ? corr(a === AVU) : corr(b === AVV)) - .8; }
  uv(c, s) { const [du, dv] = D[c.d]; return [U[c.i] + du * s - dv * c.off, V[c.j] + dv * s + du * c.off]; }
  sorteia(p, min, max) {
    for (let k = 0; k < 14; k++) { const i = Math.floor(Math.random() * (NU + 1)), j = Math.floor(Math.random() * (NV + 1)), d = Math.floor(Math.random() * 4); if (!this.existe(i, j, d)) continue; const c = { i, j, d, off: this.faixa(i, j, d), curva: null, v: 5, giro: 0, est: 0, t: 0 }; this.medir(c); c.s = c.ini + Math.random() * (c.fim - c.ini - 6); const [u, v] = this.uv(c, c.s); c.x = px(u, v); c.z = pz(u, v); const q = Math.hypot(c.x - p.x, c.z - p.z); if (q < min || q > max) continue; if (this.c.some(o => (o.x - c.x) ** 2 + (o.z - c.z) ** 2 < 150)) continue;
      const av = ehAv(i, j, d), r = Math.random(); c.tipo = av && r < .1 ? 'onibus' : r < .13 ? 'caminhao' : MIX[Math.floor(Math.random() * MIX.length)]; c.pil = Math.floor(Math.random() * 40); c.uso = usoSorte(); if (c.tipo === 'onibus') c.off = 7.3; c.cor = c.tipo === 'onibus' ? 9 : (this.f.t[c.tipo].moto ? [2, 3, 5, 1, 4][c.pil % 5] : Math.floor(Math.random() * 12)); c.comp = this.f.t[c.tipo].comp; c.pressa = .85 + Math.random() * .3; c.y = solo(c.x, c.z, 1); c.r = this.ang(c); return c; }
    return null;
  }
  ang(c) { const a = this.uv(c, c.s), b = this.uv(c, c.s + .6); return Math.atan2(px(...b) - px(...a), pz(...b) - pz(...a)); }
  passo(dt, jog, obst, cam) {
    this.t += dt; const p = jog; while (this.c.length < this.n) { const c = this.sorteia(p, this.cheio ? 120 : 14, 270); if (!c) break; this.c.push(c); } this.cheio = true;
    const F = new Map(), ch = c => c.i * 4000 + c.j * 40 + c.d * 4 + (c.off > 5 ? 1 : 0); for (const c of this.c) if (!c.curva) { const k = ch(c); F.has(k) ? F.get(k).push(c) : F.set(k, [c]); } for (const l of F.values()) l.sort((a, b) => a.s - b.s);
    for (let n = this.c.length - 1; n >= 0; n--) {
      const c = this.c[n]; if (Math.hypot(c.x - p.x, c.z - p.z) > 300) { if (c.curva) this.no(...c.curva.no).delete(c); this.c.splice(n, 1); continue; }
      const av = ehAv(c.i, c.j, c.d); let alvo = (av ? 13.5 : 8.5) * c.pressa, gap = 1e9, vl = 0;
      if (!c.curva) {
        const l = F.get(ch(c)), k = l.indexOf(c), o = l[k + 1]; if (o) { gap = o.s - c.s - o.comp - c.comp; vl = o.v; }
        const dist = c.fim - c.s - c.comp; if (dist < 45) {
          const a = c.i + D[c.d][0], b = c.j + D[c.d][1]; if (c.prox === undefined) { const op = [0, 1, 3].map(q => (c.d + q) % 4).filter(q => this.existe(a, b, q)); const pesos = op.map(q => q === c.d ? (av ? 6 : 2.5) : ehAv(a, b, q) ? 2 : 1); let r = Math.random() * pesos.reduce((x, y) => x + y, 0); c.prox = op.at(-1); for (let q = 0; q < op.length; q++) if ((r -= pesos[q]) < 0) { c.prox = op[q]; break; } if (c.tipo === 'onibus' && op.includes(c.d)) c.prox = c.d; c.poff = c.prox === c.d ? c.off : this.faixa(a, b, c.prox); if ((c.prox - c.d + 4) % 4 === 1 && c.poff > 5 === false && ehAv(a, b, c.prox)) c.poff = 7.3; if (!ehAv(a, b, c.prox)) c.poff = 1.5; }
          const nó = this.no(a, b); let pode = !temSemaforo(a, b) || this.verde(a, b, c.d); if (pode) for (const o of nó) if (!(o.curva.de === c.d || ((o.curva.de + 2) % 4 === c.d && o.curva.para === o.curva.de && c.prox === c.d))) { pode = false; break; }
          if (pode && dist < 14) { const s = { i: a, j: b, d: c.prox, off: c.poff }, li = F.get(ch(s)); if (li && li[0]) { const ini = c.prox % 2 ? corr(b === AVV) : corr(a === AVU); if (li[0].s - li[0].comp < ini + c.comp * 2 + 1.5) pode = false; } }
          if (!pode) { if (dist < gap) { gap = Math.max(dist, 0); vl = 0; } } else if (c.prox !== c.d && dist < 16) alvo = Math.min(alvo, 5);
          if (pode && dist <= .15) { nó.add(c); const s = { i: a, j: b, d: c.prox, off: c.poff }; this.medir(s); const P0 = this.uv(c, c.s), P2 = this.uv(s, s.ini + c.comp), [du] = D[c.d], P1 = c.prox === c.d ? [(P0[0] + P2[0]) / 2, (P0[1] + P2[1]) / 2] : du ? [P2[0], P0[1]] : [P0[0], P2[1]]; c.curva = { no: [a, b], de: c.d, para: c.prox, P0, P1, P2, s, q: 0, L: Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) * .85 + Math.hypot(P2[0] - P1[0], P2[1] - P1[1]) * .85 }; if (c.prox === c.d) c.curva.L /= .85; }
        }
      } else if (c.curva.para !== c.curva.de) alvo = 5; else alvo = Math.min(alvo, 10);
      // gente ou carro do jogador na frente
      const fx = Math.sin(c.r), fz = Math.cos(c.r); c.buz = Math.max(0, (c.buz || 0) - dt); for (const o of obst) { const dx = o.x - c.x, dz = o.z - c.z, f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); if (f > 0 && f < 6 + c.v * 1.6 + c.comp && l < 1.0 + o.raio) { const g = f - c.comp - o.raio - .8; if (g < gap) { gap = Math.max(g, 0); vl = 0; if (c.v < 1 && !c.buz && o.jog) { c.buz = 6 + Math.random() * 6; this.buzina?.(c); } } } }
      const s0 = 2, T0 = 1.2, a = 2.2, b = 3.2, sq = s0 + Math.max(0, c.v * T0 + c.v * (c.v - vl) / (2 * Math.sqrt(a * b))); let ac = a * (1 - (c.v / alvo) ** 4 - (gap < 200 ? (sq / Math.max(gap + s0 * .9, .5)) ** 2 : 0)); ac = clamp(ac, -8, a); c.v = Math.max(0, c.v + ac * dt); if (gap < .3 && vl === 0) c.v = 0; c.parado = c.v < .1 ? (c.parado || 0) + dt : 0; if (c.parado > 40 && Math.hypot(c.x - p.x, c.z - p.z) > 60) { if (c.curva) this.no(...c.curva.no).delete(c); this.c.splice(n, 1); continue; }
      const an = c.r; let u, v; if (c.curva) { const k = c.curva; k.q += c.v * dt / k.L; if (k.q >= 1) { this.no(...k.no).delete(c); Object.assign(c, { i: k.s.i, j: k.s.j, d: k.s.d, off: k.s.off, L: k.s.L, ini: k.s.ini, fim: k.s.fim, curva: null, prox: undefined }); c.s = c.ini + c.comp; [u, v] = this.uv(c, c.s); c.r = this.ang(c); } else { const t = k.q, w = 1 - t; u = w * w * k.P0[0] + 2 * w * t * k.P1[0] + t * t * k.P2[0]; v = w * w * k.P0[1] + 2 * w * t * k.P1[1] + t * t * k.P2[1]; const tu = 2 * w * (k.P1[0] - k.P0[0]) + 2 * t * (k.P2[0] - k.P1[0]), tv = 2 * w * (k.P1[1] - k.P0[1]) + 2 * t * (k.P2[1] - k.P1[1]), l = Math.hypot(tu, tv) || 1, e = .3; c.r = Math.atan2(px(u + tu / l * e, v + tv / l * e) - px(u, v), pz(u + tu / l * e, v + tv / l * e) - pz(u, v)); } } else { c.s += c.v * dt; [u, v] = this.uv(c, c.s); c.r = this.ang(c); }
      c.x = px(u, v); c.z = pz(u, v); c.giro += c.v * dt / .33; const w = angDif(an, c.r) / Math.max(c.v * dt, .02) * 2.6; c.est += (clamp(w, -.6, .6) - c.est) * Math.min(1, dt * 8); matrizChao(c.x, c.z, c.r, this.m); const mo = this.f.t[c.tipo].moto; if (mo) { const al = c.v > .5 ? clamp(-Math.atan(angDif(an, c.r) / Math.max(dt, .001) * c.v / 9.8), -.5, .5) : .05; c.inc = (c.inc || 0) + (al - (c.inc || 0)) * Math.min(1, dt * 5); this.m.multiply(INC.makeRotationZ(c.inc)); } this.f.desenha(c.tipo, c.cor, this.m, c.giro, c.v > .3 ? c.est : 0, false, c.uso, mo ? c.pil : -1);
    }
  }
}
// luzes dos semáforos
export class Semaforos {
  constructor(cena, tr, Pincel, geo, col) {
    this.tr = tr; this.l = []; const P = []; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { if (!temSemaforo(i, j)) continue; for (let d = 0; d < 4; d++) { const a = i - D[d][0], b = j - D[d][1]; if (a < 0 || a > NU || b < 0 || b > NV) continue; const [du, dv] = D[d], h = d % 2 ? meia(i === AVU) : meia(j === AVV), c = d % 2 ? corr(j === AVV) : corr(i === AVU), u = U[i] - du * (c + .4) - dv * (h + .5), v = V[j] - dv * (c + .4) + du * (h + .5), x = px(u, v), z = pz(u, v), y = solo(x, z), r = Math.atan2(-du, -dv), p = new Pincel(geo, x, y, z, r, col); p.cil('metal', 0, 0, 0, .08, .07, 5.4, 8, '#3c4044', false); p.barra('metal', [0, 5.3, 0], [-3.4 * 1, 5.5, 0], .05, '#3c4044'); p.bloq(-.1, -.1, .1, .1, 0, 5);
      for (const [qx, qy] of [[-3.3, 4.75], [.22, 2.4]]) { p.cx('fosco', qx - .17, qy, -.12, qx + .17, qy + .98, .12, '#16181a', 'ftdecb'); for (let k = 0; k < 3; k++) { P.push([p.w(qx, qy + .17 + k * .32, .13), r]); this.l.push([i, j, d, k]); } } } }
    const m = new T.InstancedMesh(new T.CircleGeometry(.115, 14), new T.MeshBasicMaterial({ toneMapped: false }), P.length), e = new T.Matrix4(); P.forEach(([w, r], n) => { e.makeRotationY(r).setPosition(...w); m.setMatrixAt(n, e); m.setColorAt(n, COR[3]); }); m.frustumCulled = false; this.m = m; cena.add(m); this.q = 0;
  }
  passo(dt) { if ((this.q -= dt) > 0) return; this.q = .25; this.l.forEach(([i, j, d, k], n) => { const f = this.tr.fase(i, j), g = d % 2 ? 2 : 0, on = f === g ? 0 : f === g + 1 ? 1 : 2; this.m.setColorAt(n, k === on ? COR[k] : COR[3]); }); this.m.instanceColor.needsUpdate = true; }
}
const COR = [new T.Color(.05, 1.2, .3), new T.Color(1.4, .8, .05), new T.Color(1.5, .08, .05), new T.Color(.03, .03, .03)];
