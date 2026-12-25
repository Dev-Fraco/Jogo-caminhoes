// Física da bola: rolagem, quique, arrasto do ar, efeito (Magnus), traves e rede.
import * as THREE from 'three';
import { CAMPO, REDE } from './campo.js';
export const G = 9.81, R = .11, ATRITO = 2.1, V3 = THREE.Vector3;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), cl = THREE.MathUtils.clamp, rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), ang = a => Math.atan2(Math.sin(a), Math.cos(a));
/** tempo para a bola rasteira percorrer d saindo a u m/s */
export const tempoRasteiro = (d, u) => { const q = u * u - 2 * ATRITO * d; return q <= 0 ? 9 : (u - Math.sqrt(q)) / ATRITO; };
/** velocidade horizontal de um passe alto de d metros */
export const vAlta = d => cl(d * .4 + 4.5, 9, 18.5);
export class Bola {
  constructor(malha) { this.m = malha; this.pos = new V3(0, R, 0); this.vel = new V3(); this.ef = 0; this.q = 0; this.dono = null; this.presa = null; this.gol = 0; }
  passo(dt) {
    this.q = (this.q || 0) + 1;
    const p = this.pos, v = this.vel, ant = p.clone();
    if (!this.presa && !this.guia) {
      const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n;
      for (let i = 0; i < n; i++) {
        const s = v.length(), noAr = p.y > R + .01; if (noAr) { v.y -= G * h; v.multiplyScalar(1 - .013 * s * h); v.x += v.z * this.ef * h; v.z -= v.x * this.ef * h; } else { const r = Math.max(0, 1 - ATRITO * h / Math.max(s, .01)); v.x *= r; v.z *= r; }
        const x0 = p.x; p.addScaledVector(v, h); if (p.y < R) { p.y = R; if (v.y < -.6) { const a = this.freio ? .5 : .82; this.freio = 0; v.y *= -.56; v.x *= a; v.z *= a; this.ef *= .4; } else v.y = 0; }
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
  /** passe rasteiro que chega ao alvo com velocidade vf; devolve o tempo de viagem */
  rasteira(alvo, vf = 5.5) { this.freio = 0; const d = Math.max(.3, dist(this.pos, alvo)), s = Math.min(27, Math.sqrt(vf * vf + 2 * ATRITO * d)); this.vel.set((alvo.x - this.pos.x) / d * s, .1, (alvo.z - this.pos.z) / d * s); this.ef = 0; this.q++; return tempoRasteiro(d, s); }
  /** bola alta: velocidade horizontal vh, chegando à altura y; corrige o arrasto por tentativa */
  alta(alvo, vh = 16, y = .2) { this.freio = 0;
    const o = this.pos.clone(), d = Math.max(.5, dist(o, alvo)); let t = d / vh, ex = alvo.x, ez = alvo.z, ey = y;
    for (let k = 0; k < 4; k++) { this.vel.set((ex - o.x) / t, (ey - o.y) / t + G * t / 2, (ez - o.z) / t); const p = this._voo(t); ex += alvo.x - p.x; ez += alvo.z - p.z; ey += y - p.y; }
    this.vel.set((ex - o.x) / t, (ey - o.y) / t + G * t / 2, (ez - o.z) / t); this.q++; return t;
  }
  _voo(t) { const p = this.pos.clone(), v = this.vel.clone(), n = Math.ceil(t / .02), h = t / n; for (let i = 0; i < n; i++) { v.y -= G * h; v.multiplyScalar(1 - .013 * v.length() * h); v.x += v.z * this.ef * h; v.z -= v.x * this.ef * h; p.addScaledVector(v, h); } return p; }
  /** posição prevista daqui a t segundos (até 5 s), com quique, atrito e efeito */
  prever(t, sai = new V3()) {
    if (this.qT !== this.q) { this.qT = this.q; const N = 101, T = this.traj ||= new Float32Array(N * 3), h = .025, v = this.vel.clone(), p = this.pos.clone(); let fr = this.freio; for (let i = 0; i < N; i++) { T[i * 3] = p.x; T[i * 3 + 1] = p.y; T[i * 3 + 2] = p.z; for (let k = 0; k < 2; k++) { const s = v.length(); if (p.y > R + .01 || v.y > .5) { v.y -= G * h; v.multiplyScalar(1 - .013 * s * h); v.x += v.z * this.ef * h; v.z -= v.x * this.ef * h; } else { const r = Math.max(0, 1 - ATRITO * h / Math.max(s, .01)); v.x *= r; v.z *= r; } p.addScaledVector(v, h); if (p.y < R) { p.y = R; if (v.y < -.6) { const a = fr ? .5 : .82; fr = 0; v.y *= -.56; v.x *= a; v.z *= a; } else v.y = 0; } } } }
    const f = cl(t / .05, 0, 99.99), i = Math.floor(f) * 3, u = f - Math.floor(f), T = this.traj; return sai.set(T[i] + (T[i + 3] - T[i]) * u, T[i + 1] + (T[i + 4] - T[i + 1]) * u, T[i + 2] + (T[i + 5] - T[i + 2]) * u);
  }
}
