// Malha de ruas em coordenadas (u,v), levemente entortada para o mundo (x,z), com relevo.
import { suave, ruido, clamp } from './util.js';
export const NU = 14, NV = 16, BU = 100, BV = 50, AVU = 7, AVV = 8;
export const meia = av => av ? 9.6 : 4.6;      // meia largura do asfalto
export const corr = av => av ? 12.8 : 6.9;     // meia largura até o alinhamento dos lotes
export const U = [], V = [];
{ let u = 0; for (let i = 0; i <= NU; i++) { u += i ? corr(i - 1 === AVU) + BU + corr(i === AVU) : 0; U.push(u); } let v = 0; for (let j = 0; j <= NV; j++) { v += j ? corr(j - 1 === AVV) + BV + corr(j === AVV) : 0; V.push(v); } const cu = U[AVU], cv = V[AVV]; for (let i = 0; i <= NU; i++) U[i] -= cu; for (let j = 0; j <= NV; j++) V[j] -= cv; }
export const blocoU = i => [U[i] + corr(i === AVU), U[i + 1] - corr(i + 1 === AVU)];
export const blocoV = j => [V[j] + corr(j === AVV), V[j + 1] - corr(j + 1 === AVV)];
export const px = (u, v) => u + 16 * Math.sin(v * .0055 + .6);
export const pz = (u, v) => v + 14 * Math.sin(u * .005 + 2);
export function inv(x, z) { let u = x, v = z; for (let k = 0; k < 5; k++) { const a = x - 16 * Math.sin(v * .0055 + .6), b = z - 14 * Math.sin(u * .005 + 2); u = a; v = b; } return [u, v]; }
const LIM = Math.max(U[NU], V[NV]);
function bruto(x, z) {
  const d = Math.hypot(x, z), fora = suave(LIM * .95, LIM * 2.2, d);
  return 34 * ruido(x / 390 + 7.3, z / 390 + 2.1) + 11 * ruido(x / 165 + 1.7, z / 165 + 9.2) + 12 * suave(150, 700, d) * ruido(x / 260 + 4, z / 260) + fora * (60 + 95 * ruido(x / 620, z / 620 + 5) + 25 * ruido(x / 210, z / 210));
}
// áreas que precisam de chão plano (obra, posto, concessionária...)
const planos = [];
export function aplainar(x, z, r0, r1) { planos.push({ x, z, y: bruto(x, z), r0, r1 }); }
export function H(x, z) {
  let y = bruto(x, z), s = 0, sy = 0, livre = 1;
  for (const p of planos) { const dx = x - p.x, dz = z - p.z; if (Math.abs(dx) > p.r1 || Math.abs(dz) > p.r1) continue; const w = 1 - suave(p.r0, p.r1, Math.hypot(dx, dz)); if (w <= 0) continue; s += w; sy += w * p.y; livre *= 1 - w; }
  return s > 0 ? (y * livre + sy) / (livre + s) : y;
}
// retângulos exatamente nivelados dentro dos lotes
const plat = new Map(), CP = 64;
export function plataforma(p) { const r = Math.hypot(p.hx, p.hz) + p.b; for (let i = Math.floor((p.x - r) / CP); i <= Math.floor((p.x + r) / CP); i++) for (let j = Math.floor((p.z - r) / CP); j <= Math.floor((p.z + r) / CP); j++) { const k = i + ',' + j; plat.has(k) ? plat.get(k).push(p) : plat.set(k, [p]); } }
export const CALC = .14;
export function naRua(u, v) {
  for (let i = 0; i <= NU; i++) { const d = Math.abs(u - U[i]); if (d < meia(i === AVU)) return !(i === AVU && d < 1.3 && !perto(V, v, AVV)); }
  for (let j = 0; j <= NV; j++) { const d = Math.abs(v - V[j]); if (d < meia(j === AVV)) return !(j === AVV && d < 1.3 && !perto(U, u, AVU)); }
  return false;
}
function perto(L, q, av) { for (let i = 0; i < L.length; i++) if (Math.abs(q - L[i]) < corr(i === av) + 3) return true; return false; }
export const dentro = (u, v) => u > U[0] - 6 && u < U[NU] + 6 && v > V[0] - 6 && v < V[NV] + 6;
// altura final do chão em qualquer ponto
export function solo(x, z, semCalcada) {
  let y = H(x, z); const L = plat.get(Math.floor(x / CP) + ',' + Math.floor(z / CP));
  if (L) for (const p of L) { const c = Math.cos(p.r), s = Math.sin(p.r), dx = x - p.x, dz = z - p.z, a = Math.abs(dx * c - dz * s) - p.hx, b = Math.abs(dx * s + dz * c) - p.hz, d = Math.max(a, b, 0); if (d < p.b) y = y + (p.y - y) * (1 - suave(0, p.b, d)); }
  if (semCalcada) return y;
  const [u, v] = inv(x, z); return dentro(u, v) && !naRua(u, v) ? y + CALC : y;
}
export function normalSolo(x, z, o) { const e = .7, a = solo(x - e, z, 1) - solo(x + e, z, 1), b = solo(x, z - e, 1) - solo(x, z + e, 1), l = Math.hypot(a, 2 * e, b); o[0] = a / l; o[1] = 2 * e / l; o[2] = b / l; return o; }
// quadro local de um ponto da rua: ângulo em que +z aponta para "lado" (+1 = v crescente, -1 = v decrescente)
export function frente(u, v, lado) { const e = .5, dx = px(u + e, v) - px(u - e, v), dz = pz(u + e, v) - pz(u - e, v), l = Math.hypot(dx, dz), tx = dx / l, tz = dz / l; const nx = -tz * lado, nz = tx * lado; return { x: px(u, v), z: pz(u, v), r: Math.atan2(nx, nz) }; }
