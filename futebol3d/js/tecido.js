// Física da roupa: camisa e calção são redes de partículas (Verlet) presas ao corpo por folga máxima,
// com arestas, dobras, gravidade, arrasto do ar e vento. O resultado vai para o shader numa textura.
import * as THREE from 'three';
export const VENTO_ROUPA = new THREE.Vector3(1.1, 0, .5);
function normais(X, F, N) {
  N.fill(0);
  for (let i = 0; i < F.length; i += 3) { const a = F[i] * 3, b = F[i + 1] * 3, c = F[i + 2] * 3, ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z; }
  for (let i = 0; i < N.length; i += 3) { const l = 1 / (Math.hypot(N[i], N[i + 1], N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; }
}
function preparar(S) { // uma vez por variante de corpo
  if (S.L) return S; const P = S.p, comp = (A, folga) => { const L = new Float32Array(A.length / 2); for (let i = 0; i < L.length; i++) { const a = A[i * 2], b = A[i * 2 + 1], f = Math.min(1, (S.folga[a] + S.folga[b]) * 9); L[i] = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) * (1 + folga * f); } return L; };
  S.L = comp(S.e, .035); S.LB = comp(S.b, .02); S.gr = new Uint8Array(S.n); for (const x of S.e) S.gr[x]++; return S;
}
export class Tecido {
  constructor(a) {
    this.a = a; const S = this.S = preparar(a.v.pano), n = S.n; this.x = new Float32Array(n * 3); this.xa = new Float32Array(n * 3); this.t = new Float32Array(n * 3); this.t0 = new Float32Array(n * 3); this.t1 = new Float32Array(n * 3); this.nx = new Float32Array(n * 3); this.nt = new Float32Array(n * 3); this.B = new Float32Array(26 * 12); this.comp = new Float32Array(n);
    this.data = new Float32Array(n * 8); this.tex = new THREE.DataTexture(this.data, n, 2, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; this.novo = true; this.T = Math.random() * 50;
  }
  _alvo() { // pele de referência em espaço do mundo
    const { S, B, a, t1 } = this, J = a.v.joints, P = S.p, w = S.w, ji = S.j;
    for (let i = 0; i < 26; i++) { const m = a.ossos[i].matrixWorld.elements, j = J[i], o = i * 12; for (let r = 0; r < 3; r++) { B[o + r * 4] = m[r]; B[o + r * 4 + 1] = m[4 + r]; B[o + r * 4 + 2] = m[8 + r]; B[o + r * 4 + 3] = m[12 + r] - m[r] * j[0] - m[4 + r] * j[1] - m[8 + r] * j[2]; } }
    for (let i = 0, k = 0, q = 0; i < S.n; i++, k += 3, q += 4) { const x = P[k], y = P[k + 1], z = P[k + 2]; let X = 0, Y = 0, Z = 0; for (let c = 0; c < 4; c++) { const W = w[q + c]; if (W < .004) continue; const o = ji[q + c] * 12; X += W * (B[o] * x + B[o + 1] * y + B[o + 2] * z + B[o + 3]); Y += W * (B[o + 4] * x + B[o + 5] * y + B[o + 6] * z + B[o + 7]); Z += W * (B[o + 8] * x + B[o + 9] * y + B[o + 10] * z + B[o + 11]); } t1[k] = X; t1[k + 1] = Y; t1[k + 2] = Z; }
  }
  passo(dt, qual = 2) { // chamar com as matrizes do atleta já atualizadas
    const { S, x, xa, t, t0, t1, nx, nt } = this, n = S.n * 3; this._alvo(); this.T += dt;
    const d0 = Math.hypot(t1[0] - t0[0], t1[1] - t0[1], t1[2] - t0[2]); if (this.novo || d0 > .9) { x.set(t1); xa.set(t1); t0.set(t1); this.novo = false; normais(t1, S.f, nt); nx.set(nt); }
    if (dt > 1e-4) {
      const ns = Math.min(4, Math.max(1, Math.ceil(dt / (qual > 1 ? .012 : .021)))), h = dt / ns, am = Math.exp(-h * 3.2), W = VENTO_ROUPA, g = -9.8 * h * h, T = this.T; normais(t1, S.f, nt);
      const raj = 1 + .8 * Math.sin(T * 1.7) + .5 * Math.sin(T * 4.3 + 1), fo = S.folga;
      for (let s = 1; s <= ns; s++) {
        const u = s / ns; for (let i = 0; i < n; i++) t[i] = t0[i] + (t1[i] - t0[i]) * u;
        for (let i = 0, k = 0; i < S.n; i++, k += 3) { if (fo[i] < .001) { x[k] = xa[k] = t[k]; x[k + 1] = xa[k + 1] = t[k + 1]; x[k + 2] = xa[k + 2] = t[k + 2]; continue; }
          let vx = (x[k] - xa[k]), vy = (x[k + 1] - xa[k + 1]), vz = (x[k + 2] - xa[k + 2]); xa[k] = x[k]; xa[k + 1] = x[k + 1]; xa[k + 2] = x[k + 2];
          const tu = Math.sin(T * 9 + x[k + 1] * 21 + x[k] * 13) * .7, rx = (W.x * raj + tu) - vx / h, ry = tu * .4 - vy / h, rz = (W.z * raj - tu) - vz / h, nn = rx * nx[k] + ry * nx[k + 1] + rz * nx[k + 2], f = nn * Math.min(9, 1.6 + Math.abs(nn) * .9) * h * h, d = .5 * h * h;
          x[k] += vx * am + nx[k] * f + rx * d; x[k + 1] += vy * am + g + nx[k + 1] * f + ry * d; x[k + 2] += vz * am + nx[k + 2] * f + rz * d; }
        for (let it = 0; it < 3; it++) { this._arestas(S.e, S.L, .5, fo); if (it === 1) this._arestas(S.b, S.LB, .09, fo); this._limites(fo); }
      }
      normais(x, S.f, nx);
    }
    t0.set(t1); this._textura();
  }
  _arestas(E, L, k, fo) { const x = this.x; for (let i = 0, e = 0; i < L.length; i++, e += 2) { const a = E[e], b = E[e + 1], fa = fo[a] > .001 ? 1 : 0, fb = fo[b] > .001 ? 1 : 0; if (!(fa + fb)) continue; const p = a * 3, q = b * 3, dx = x[q] - x[p], dy = x[q + 1] - x[p + 1], dz = x[q + 2] - x[p + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, r = (l - L[i]) / l * (l > L[i] ? k * 1.9 : k) / (fa + fb), A = r * fa, B = r * fb; x[p] += dx * A; x[p + 1] += dy * A; x[p + 2] += dz * A; x[q] -= dx * B; x[q + 1] -= dy * B; x[q + 2] -= dz * B; } }
  _limites(fo) { const { x, t, nt } = this; for (let i = 0, k = 0; i < fo.length; i++, k += 3) { const m = fo[i]; if (m < .001) continue; let dx = x[k] - t[k], dy = x[k + 1] - t[k + 1], dz = x[k + 2] - t[k + 2]; const dn = dx * nt[k] + dy * nt[k + 1] + dz * nt[k + 2], b = -Math.min(.009, m * .35); if (dn < b) { const q = b - dn; dx += nt[k] * q; dy += nt[k + 1] * q; dz += nt[k + 2] * q; } const l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l > m) { const q = m / l; dx *= q; dy *= q; dz *= q; } x[k] = t[k] + dx; x[k + 1] = t[k + 1] + dy; x[k + 2] = t[k + 2] + dz; } }
  _textura() {
    const { S, x, t1, nx, nt, data, comp } = this, m = this.a.grupo.matrixWorld.elements, n = S.n, E = S.e, L = S.L; comp.fill(0);
    for (let i = 0, e = 0; i < L.length; i++, e += 2) { const a = E[e], b = E[e + 1], p = a * 3, q = b * 3, c = 1 - Math.hypot(x[q] - x[p], x[q + 1] - x[p + 1], x[q + 2] - x[p + 2]) / L[i]; if (c > 0) { comp[a] += c; comp[b] += c; } }
    const rot = (o, a, b, c) => { data[o] = m[0] * a + m[1] * b + m[2] * c; data[o + 1] = m[4] * a + m[5] * b + m[6] * c; data[o + 2] = m[8] * a + m[9] * b + m[10] * c; };
    for (let i = 0, k = 0, o = 0, o2 = n * 4; i < n; i++, k += 3, o += 4, o2 += 4) { rot(o, x[k] - t1[k], x[k + 1] - t1[k + 1], x[k + 2] - t1[k + 2]); data[o + 3] = comp[i] / S.gr[i]; rot(o2, nx[k] - nt[k], nx[k + 1] - nt[k + 1], nx[k + 2] - nt[k + 2]); }
    this.tex.needsUpdate = true;
  }
}
