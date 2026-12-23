// Caixas com rotação guardadas numa grade para busca rápida
const C = 16;
export class Colisoes {
  constructor() { this.g = new Map(); }
  add(x, z, hx, hz, r, y0, y1, dono) { const o = { x, z, hx, hz, c: Math.cos(r), s: Math.sin(r), y0, y1, dono, q: 0 }, R = Math.hypot(hx, hz); for (let i = Math.floor((x - R) / C); i <= Math.floor((x + R) / C); i++) for (let j = Math.floor((z - R) / C); j <= Math.floor((z + R) / C); j++) { const k = i * 4096 + j; let l = this.g.get(k); if (!l) this.g.set(k, l = []); l.push(o); } return o; }
  tira(o) { for (const l of this.g.values()) { const i = l.indexOf(o); if (i >= 0) l.splice(i, 1); } }
  perto(x, z, r, f) { const v = perto; v.length = 0; for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) { const l = this.g.get(i * 4096 + j); if (l) for (const o of l) if (!v.includes(o)) v.push(o); } for (const o of v) f(o); }
  // empurra um círculo para fora; devolve se bateu
  empurra(p, r, y0, y1) { let hit = false; this.perto(p.x, p.z, r, o => { if (o.y1 <= y0 || o.y0 >= y1) return; const dx = p.x - o.x, dz = p.z - o.z, a = dx * o.c - dz * o.s, b = dx * o.s + dz * o.c, qa = Math.max(-o.hx, Math.min(o.hx, a)), qb = Math.max(-o.hz, Math.min(o.hz, b)); let ex = a - qa, ez = b - qb, d = Math.hypot(ex, ez); if (d >= r) return; if (d > 1e-5) { const k = (r - d) / d; ex *= k; ez *= k; } else { const mx = o.hx - Math.abs(a), mz = o.hz - Math.abs(b); if (mx < mz) { ex = (mx + r) * (a < 0 ? -1 : 1); ez = 0; } else { ex = 0; ez = (mz + r) * (b < 0 ? -1 : 1); } } p.x += ex * o.c + ez * o.s; p.z += -ex * o.s + ez * o.c; hit = true; }); return hit; }
  // topo mais alto sob o ponto, até ymax
  topo(x, z, ymax, r = .12) { let y = -1e9; this.perto(x, z, r, o => { if (o.y1 > ymax || o.y1 < y) return; const dx = x - o.x, dz = z - o.z; if (Math.abs(dx * o.c - dz * o.s) <= o.hx + r && Math.abs(dx * o.s + dz * o.c) <= o.hz + r) y = o.y1; }); return y; }
}
const perto = [];
