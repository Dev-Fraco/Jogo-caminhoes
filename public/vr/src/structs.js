// Estruturas de madeira que dá para pisar: deck, mirante, ponte, píer. Cada uma registra seu chão e seus corrimãos.
import { THREE, world, V } from './core.js';
import { heightAt, WATER_Y } from './terrain.js';
import { structures } from './player.js';
import { deckTex, logTex } from './textures.js';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';

let MAT = null;
function mats() {
  if (!MAT) {
    const d = deckTex(), l = logTex();
    MAT = {
      deck: new THREE.MeshPhongMaterial({ map: d, bumpMap: d, bumpScale: 2, shininess: 6 }),
      log: new THREE.MeshPhongMaterial({ map: l, bumpMap: l, bumpScale: 2, shininess: 4, color: 0xb8a890 }),
    };
  }
  return MAT;
}
const UPV = new THREE.Vector3(0, 1, 0);
/** Tora/viga entre dois pontos (cilindro com textura que não estica). */
export function logBetween(list, a, b, r) {
  const dir = V().subVectors(b, a), len = dir.length();
  const g = new THREE.CylinderGeometry(r, r * 1.05, len, 7, 1);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len * 0.6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  list.push(g);
}
export function segX(ax, az, bx, bz, cx, cz, dx, dz) {
  const d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (Math.abs(d) < 1e-9) return false;
  const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

/**
 * Deck retangular de madeira.
 * x,z: centro · y: altura do piso · w: largura (eixo x local) · l: comprimento (eixo z local) · rot: giro (rad)
 * rails: lados com corrimão ('n' = -z, 's' = +z, 'e' = +x, 'w' = -x), cada um true ou [de, até] (abertura no meio)
 */
export function deck({ x, z, y, w, l, rot = 0, rails = {}, posts = true, slope = 0 }) {
  const M = mats(), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; world.add(g);
  const c = Math.cos(rot), s = Math.sin(rot);
  const toWorld = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const toLocal = (wx, wz) => { const dx = wx - x, dz = wz - z; return [dx * c - dz * s, dx * s + dz * c]; };
  // piso (com leve rampa opcional ao longo do comprimento)
  const floor = new THREE.BoxGeometry(w, 0.08, l, 1, 1, Math.max(1, Math.round(l)));
  const uv = floor.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 1.6, uv.getY(i) * l / 1.6);
  if (slope) { const p = floor.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + p.getZ(i) * slope); }
  floor.translate(0, -0.04, 0);
  g.add(new THREE.Mesh(floor, M.deck));
  // vigas e pilares até o chão (ou o fundo do lago)
  const parts = [];
  for (const sx of [-1, 1]) logBetween(parts, V().set(sx * (w / 2 - 0.1), -0.14, -l / 2), V().set(sx * (w / 2 - 0.1), -0.14 + l * slope, l / 2), 0.09);
  if (posts) {
    const n = Math.max(1, Math.round(l / 2.5));
    for (let i = 0; i <= n; i++) for (const sx of [-1, 1]) {
      const lz = -l / 2 + (i / n) * l, lx = sx * (w / 2 - 0.1), [wx, wz] = toWorld(lx, lz);
      const top = -0.1 + lz * slope, bottom = Math.min(heightAt(wx, wz), WATER_Y - 0.2) - y - 0.6;
      if (bottom < top - 0.1) logBetween(parts, V().set(lx, bottom, lz), V().set(lx, top, lz), 0.11);
    }
  }
  // corrimãos
  const walls = [];
  const side = (key, ax, az, bx, bz) => {
    const r = rails[key]; if (!r) return;
    const runs = Array.isArray(r) ? [[0, r[0]], [r[1], 1]] : [[0, 1]];
    for (const [t0, t1] of runs) {
      if (t1 - t0 < 0.01) continue;
      const a = V().set(ax + (bx - ax) * t0, 0, az + (bz - az) * t0), b = V().set(ax + (bx - ax) * t1, 0, az + (bz - az) * t1);
      a.y = a.z * slope; b.y = b.z * slope;
      const len = a.distanceTo(b), n = Math.max(1, Math.round(len / 1.5));
      for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); logBetween(parts, p, p.clone().setY(p.y + 1.05), 0.05); }
      logBetween(parts, a.clone().setY(a.y + 1.0), b.clone().setY(b.y + 1.0), 0.04);
      logBetween(parts, a.clone().setY(a.y + 0.5), b.clone().setY(b.y + 0.5), 0.03);
      const [wax, waz] = toWorld(a.x, a.z), [wbx, wbz] = toWorld(b.x, b.z);
      walls.push({ ax: wax, az: waz, bx: wbx, bz: wbz });
    }
  };
  side('n', -w / 2, -l / 2, w / 2, -l / 2); side('s', -w / 2, l / 2, w / 2, l / 2);
  side('w', -w / 2, -l / 2, -w / 2, l / 2); side('e', w / 2, -l / 2, w / 2, l / 2);
  if (parts.length) g.add(new THREE.Mesh(mergeGeometries(parts), M.log));
  const res = { y: 0, mat: 'madeira' };
  const st = {
    ground(wx, wz) {
      const [lx, lz] = toLocal(wx, wz);
      if (Math.abs(lx) > w / 2 + 0.05 || Math.abs(lz) > l / 2 + 0.05) return null;
      res.y = y + lz * slope; return res;
    },
    blocks(x0, z0, x1, z1, feet) {
      if (Math.abs(feet - y) > 2.5 + Math.abs(slope * l)) return false;
      const dx = x1 - x0, dz = z1 - z0, ln = Math.hypot(dx, dz) || 1, ex = x1 + dx / ln * 0.2, ez = z1 + dz / ln * 0.2;
      for (const wl of walls) if (segX(x0, z0, ex, ez, wl.ax, wl.az, wl.bx, wl.bz)) return true;
      return false;
    },
  };
  structures.push(st);
  return { group: g, toWorld, toLocal, st };
}
