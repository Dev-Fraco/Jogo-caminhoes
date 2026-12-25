import { raycastMesh, roadCurve } from '../engine/geometry';
import { DEG, M4, Quat, Vec3, type Ray } from '../engine/math';
import { viewMatrices, type View } from '../engine/renderer';
import type { GameObject } from '../engine/scene';
import type { Editor } from './store';

type P2 = [number, number];
export type Handle = 'x' | 'y' | 'z' | 'xy' | 'yz' | 'xz' | 'all';
const AXES = { x: new Vec3(1, 0, 0), y: new Vec3(0, 1, 0), z: new Vec3(0, 0, 1) };
const COLORS: Record<string, string> = { x: '#ff4d4d', y: '#7ddb4b', z: '#4d8dff', all: '#ffffff' };
const PLANES: ['xy' | 'yz' | 'xz', 'x' | 'y' | 'z', 'x' | 'y' | 'z', 'x' | 'y' | 'z'][] = [['xy', 'x', 'y', 'z'], ['yz', 'y', 'z', 'x'], ['xz', 'x', 'z', 'y']];

/** Converte entre mundo e pixels da área de cena. */
export class Projector {
  private vp; readonly k: number;
  constructor(readonly view: View, readonly w: number, readonly h: number) { this.vp = viewMatrices(view, w / h).vp; this.k = Math.tan((view.fov * DEG) / 2); }
  point(p: Vec3): P2 | null {
    const m = this.vp, w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
    if (w < this.view.near) return null;
    return [((m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12]) / w * 0.5 + 0.5) * this.w, (0.5 - (m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]) / w * 0.5) * this.h];
  }
  ray(x: number, y: number): Ray {
    const d = new Vec3((x / this.w * 2 - 1) * this.k * (this.w / this.h), (1 - y / this.h * 2) * this.k, -1).normalize();
    return { origin: this.view.position, dir: this.view.rotation.rotate(d) };
  }
  /** Tamanho em mundo de um pixel na profundidade do ponto. */
  pixel(p: Vec3) { return Math.max(0.01, p.sub(this.view.position).dot(this.view.rotation.rotate(new Vec3(0, 0, -1)))) * 2 * this.k / this.h; }
}
const segDist = (p: P2, a: P2, b: P2) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
};
const inPoly = (p: P2, q: P2[]) => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])); } return Math.abs(s) === q.length; };
/** Parâmetro, ao longo do eixo, do ponto mais próximo do raio. */
const axisParam = (r: Ray, o: Vec3, a: Vec3) => { const w = o.sub(r.origin), b = a.dot(r.dir), den = 1 - b * b; return den < 1e-4 ? 0 : (b * r.dir.dot(w) - a.dot(w)) / den; };
const planeHit = (r: Ray, o: Vec3, n: Vec3) => { const d = r.dir.dot(n); return Math.abs(d) < 1e-4 ? null : r.origin.add(r.dir.scale(o.sub(r.origin).dot(n) / d)); };

export function pick(ed: Editor, pr: Projector, x: number, y: number): GameObject | null {
  const sc = ed.engine.scene;
  for (const t of ['Light', 'Camera', 'Particles']) for (const c of sc.components(t)) {
    const p = pr.point(M4.position(c.gameObject.world));
    if (p && Math.hypot(p[0] - x, p[1] - y) < 14) return c.gameObject;
  }
  const ray = pr.ray(x, y);
  let best = Infinity, hit: GameObject | null = null;
  for (const [type, get] of [['MeshRenderer', (c: any) => ed.engine.assets.mesh(c.props.mesh)], ['Road', (c: any) => ed.engine.assets.road(c)]] as const) for (const c of sc.components(type)) {
    const m = get(c), d = m && raycastMesh(ray, m, c.gameObject.world);
    if (d != null && d < best) { best = d; hit = c.gameObject; }
  }
  if (!hit) return null;
  // Primeiro toque pega o grupo inteiro; os seguintes descem até a peça tocada.
  const path: GameObject[] = [];
  for (let g: GameObject | null = hit; g; g = g.parent) path.unshift(g);
  const i = path.findIndex((g) => g.id === ed.selection);
  return path[Math.min(i + 1, path.length - 1)];
}

interface Drag { handle: Handle; start: P2; pos: Vec3; rot: Quat; scl: Vec3; t0: number; hit0: Vec3 | null; tangent: P2; lever: number }

export class Gizmo {
  drag: Drag | null = null;
  hover: Handle | null = null;
  constructor(private ed: Editor) {}
  private basis(g: GameObject) {
    const q = this.ed.local || this.ed.tool === 'scale' ? g.worldRotation : new Quat();
    return { x: q.rotate(AXES.x), y: q.rotate(AXES.y), z: q.rotate(AXES.z) };
  }
  private ring(pr: Projector, o: Vec3, n: Vec3, r: number) {
    const u = (Math.abs(n.y) > 0.9 ? AXES.x : AXES.y).cross(n).normalize(), v = n.cross(u);
    return Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * Math.PI * 2, d = u.scale(Math.cos(a)).add(v.scale(Math.sin(a))); return { d, p: pr.point(o.add(d.scale(r))) }; });
  }

  hit(pr: Projector, g: GameObject, p: P2, slop: number): Handle | null {
    const o = g.worldPosition, c = pr.point(o); if (!c) return null;
    const L = pr.pixel(o) * 92, B = this.basis(g), { tool } = this.ed;
    if (tool === 'rotate') {
      let best = slop, h: Handle | null = null;
      for (const k of ['x', 'y', 'z'] as const) { const r = this.ring(pr, o, B[k], L); for (let i = 1; i < r.length; i++) { const a = r[i - 1].p, b = r[i].p; if (a && b) { const d = segDist(p, a, b); if (d < best) { best = d; h = k; } } } }
      return h;
    }
    if (Math.hypot(p[0] - c[0], p[1] - c[1]) < slop * 0.8) return 'all';
    if (tool === 'move') for (const [id, a, b] of PLANES) { const q = this.quad(pr, o, B[a], B[b], L); if (q && inPoly(p, q)) return id; }
    let best = slop, h: Handle | null = null;
    for (const k of ['x', 'y', 'z'] as const) { const e = pr.point(o.add(B[k].scale(L))); if (e) { const d = segDist(p, c, e); if (d < best) { best = d; h = k; } } }
    return h;
  }
  private quad(pr: Projector, o: Vec3, a: Vec3, b: Vec3, L: number): P2[] | null {
    const q = [[0.2, 0.2], [0.42, 0.2], [0.42, 0.42], [0.2, 0.42]].map(([i, j]) => pr.point(o.add(a.scale(L * i)).add(b.scale(L * j))));
    return q.every(Boolean) ? (q as P2[]) : null;
  }

  begin(pr: Projector, g: GameObject, handle: Handle, p: P2) {
    const o = g.worldPosition, B = this.basis(g), ray = pr.ray(...p), L = pr.pixel(o) * 92, d: Drag = { handle, start: p, pos: o, rot: g.worldRotation, scl: g.scale.clone(), t0: 0, hit0: null, tangent: [1, 0], lever: 92 };
    if (handle in AXES) {
      const a = B[handle as 'x'];
      if (this.ed.tool === 'rotate') {
        const ring = this.ring(pr, o, a, L).filter((r) => r.p).sort((m, n) => Math.hypot(m.p![0] - p[0], m.p![1] - p[1]) - Math.hypot(n.p![0] - p[0], n.p![1] - p[1]))[0];
        const at = o.add(ring.d.scale(L)), e = pr.point(at.add(a.cross(ring.d).scale(L * 0.05)))!, s = pr.point(at)!, l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1;
        d.tangent = [(e[0] - s[0]) / l, (e[1] - s[1]) / l]; d.lever = Math.max(30, l * 20);
      } else {
        d.t0 = axisParam(ray, o, a);
        const c = pr.point(o)!, e = pr.point(o.add(a.scale(L)))!, l = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1;
        d.tangent = [(e[0] - c[0]) / l, (e[1] - c[1]) / l]; d.lever = Math.max(30, l);
      }
    } else d.hit0 = planeHit(ray, o, this.normal(pr, B, handle));
    this.drag = d;
  }
  private normal(pr: Projector, B: Record<'x' | 'y' | 'z', Vec3>, h: Handle) { const p = PLANES.find((q) => q[0] === h); return p ? B[p[3]] : pr.view.rotation.rotate(AXES.z); }

  move(pr: Projector, g: GameObject, p: P2) {
    const d = this.drag!, { tool, snap } = this.ed, dx = p[0] - d.start[0], dy = p[1] - d.start[1], along = dx * d.tangent[0] + dy * d.tangent[1], S = (v: number, s: number) => (snap ? Math.round(v / s) * s : v);
    if (tool === 'move') {
      const ray = pr.ray(...p);
      let to = d.pos;
      const local = this.ed.local ? { x: d.rot.rotate(AXES.x), y: d.rot.rotate(AXES.y), z: d.rot.rotate(AXES.z) } : AXES;
      if (d.handle in AXES) { const a = local[d.handle as 'x']; to = d.pos.add(a.scale(axisParam(ray, d.pos, a) - d.t0)); }
      else { const h = planeHit(ray, d.pos, this.normal(pr, local, d.handle)); if (h && d.hit0) to = d.pos.add(h.sub(d.hit0)); }
      if (snap) { const q = to.sub(d.pos); if (this.ed.local) to = d.pos.add(q.normalize().scale(S(q.length(), 0.5))); else { const m = (k: 'x' | 'y' | 'z') => (Math.abs(q[k]) > 1e-6 ? S(to[k], 0.5) : to[k]); to = new Vec3(m('x'), m('y'), m('z')); } }
      g.worldPosition = to;
    } else if (tool === 'rotate') {
      const a = this.ed.local ? d.rot.rotate(AXES[d.handle as 'x']) : AXES[d.handle as 'x'];
      g.worldRotation = Quat.axisAngle(a, S(along / d.lever / DEG, 15) * DEG).mul(d.rot);
    } else {
      const f = d.handle === 'all' ? Math.exp((dx - dy) / 150) : 1 + along / d.lever, n = (v: number, on: boolean) => { const r = on ? v * f : v; return snap && on ? S(r, 0.25) || 0.25 : r; }, all = d.handle === 'all';
      g.scale = new Vec3(n(d.scl.x, all || d.handle === 'x'), n(d.scl.y, all || d.handle === 'y'), n(d.scl.z, all || d.handle === 'z'));
    }
  }

  draw(ctx: CanvasRenderingContext2D, pr: Projector) {
    const { engine: en, tool } = this.ed, sc = en.scene, g = this.ed.selected;
    const line = (pts: (P2 | null)[], color: string, w = 1.5) => {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath();
      let pen = false; for (const p of pts) { if (!p) { pen = false; continue; } if (pen) ctx.lineTo(...p); else ctx.moveTo(...p); pen = true; } ctx.stroke();
    };
    const icon = (o: GameObject, color: string, draw: (x: number, y: number) => void) => {
      const w = M4.position(o.world), p = pr.point(w); if (!p) return;
      ctx.globalAlpha = o === g ? 1 : Math.max(0.25, 1 - w.distance(pr.view.position) / 120);
      ctx.fillStyle = 'rgba(20,21,23,.72)'; ctx.beginPath(); ctx.arc(p[0], p[1], 11, 0, 7); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = 1.6; draw(p[0], p[1]); ctx.globalAlpha = 1;
    };
    for (const c of sc.components('Light')) icon(c.gameObject, c.props.color, (x, y) => { ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill(); for (let i = 0; i < 8; i++) { const a = i * 0.785; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); ctx.lineTo(x + Math.cos(a) * 7.5, y + Math.sin(a) * 7.5); ctx.stroke(); } });
    for (const c of sc.components('Camera')) icon(c.gameObject, '#ffffff', (x, y) => { ctx.fillRect(x - 6, y - 3.5, 8, 7); ctx.beginPath(); ctx.moveTo(x + 2.5, y); ctx.lineTo(x + 7, y - 3.5); ctx.lineTo(x + 7, y + 3.5); ctx.fill(); });
    for (const c of sc.components('Particles')) icon(c.gameObject, '#cfd3d8', (x, y) => { for (const [a, b, r] of [[-3, 3, 1.6], [1, 0, 2.2], [3, -4, 2.8]]) { ctx.beginPath(); ctx.arc(x + a, y + b, r, 0, 7); ctx.fill(); } });
    if (!g) return;

    // Auxílios visuais do objeto selecionado
    const w = g.world, L3 = (pts: Vec3[], color: string, width?: number) => line(pts.map((p) => pr.point(M4.point(w, p))), color, width);
    const circle = (c: Vec3, u: Vec3, v: Vec3, r: number) => Array.from({ length: 37 }, (_, i) => { const a = (i / 36) * Math.PI * 2; return c.add(u.scale(Math.cos(a) * r)).add(v.scale(Math.sin(a) * r)); });
    for (const c of g.components) {
      const p = c.props;
      if (c.type === 'Collider') {
        const s = Vec3.from(p.size).scale(0.5), o = Vec3.from(p.center), G = '#7dffa0', at = (x: number, y: number, z: number) => o.add(new Vec3(x * s.x, y * s.y, z * s.z));
        if (p.shape === 'Esfera') { const r = Math.max(s.x, s.y, s.z); for (const [u, v] of [['x', 'y'], ['y', 'z'], ['x', 'z']] as const) L3(circle(o, AXES[u], AXES[v], r), G); }
        else if (p.shape === 'Cilindro') { for (const k of [1, -1]) L3(circle(at(0, k, 0), AXES.x, AXES.z, s.x), G); for (const [x, z] of [[1, 0], [-1, 0]]) L3([at(x, 1, z), at(x, -1, z)], G); }
        else if (p.shape === 'Rampa') { L3([at(-1, -1, 1), at(1, -1, 1), at(1, -1, -1), at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, -1), at(1, 1, -1), at(1, -1, 1)], G); for (const x of [1, -1]) L3([at(x, 1, -1), at(x, -1, -1)], G); }
        else if (p.shape === 'Plano') L3([[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]].map(([x, z]) => o.add(new Vec3(x * p.size[0], 0, z * p.size[2]))), G);
        else { for (const y of [1, -1]) L3([at(-1, y, -1), at(1, y, -1), at(1, y, 1), at(-1, y, 1), at(-1, y, -1)], G); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) L3([at(x, 1, z), at(x, -1, z)], G); }
      } else if (c.type === 'Wheel') L3(circle(new Vec3(), AXES.y, AXES.z, p.radius), '#7dffa0');
      else if (c.type === 'Joint') { const q = pr.point(M4.point(w, Vec3.from(p.anchor))); if (q) { ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, 7); ctx.moveTo(q[0] - 11, q[1]); ctx.lineTo(q[0] + 11, q[1]); ctx.moveTo(q[0], q[1] - 11); ctx.lineTo(q[0], q[1] + 11); ctx.stroke(); } }
      else if (c.type === 'Camera') { const h = Math.tan((p.fov * DEG) / 2) * 3, a = h * (pr.w / pr.h), q = [[-a, h], [a, h], [a, -h], [-a, -h]].map(([x, y]) => new Vec3(x, y, -3)); L3([...q, q[0]], '#ffffff'); q.forEach((k) => L3([new Vec3(), k], '#ffffff')); }
      else if (c.type === 'Light') {
        const Y = '#ffe08a';
        if (p.kind === 'Direcional') for (const [x, y] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) L3([new Vec3(x, y, 0), new Vec3(x, y, -2.5)], Y);
        else if (p.kind === 'Ponto') for (const [u, v] of [['x', 'y'], ['x', 'z']] as const) L3(circle(new Vec3(), AXES[u], AXES[v], p.range), Y, 1);
        else { const d = Math.min(p.range, 12), r = Math.tan((p.angle * DEG) / 2) * d, o = new Vec3(0, 0, -d); L3(circle(o, AXES.x, AXES.y, r), Y); for (const [x, y] of [[r, 0], [-r, 0], [0, r], [0, -r]]) L3([new Vec3(), new Vec3(x, y, -d)], Y); }
      }
    }
    const road = g.getComponent('Road') ?? g.parent?.getComponent('Road');
    if (road) {
      const rg = road.gameObject;
      line(roadCurve(rg, road.props.closed, 10).map((p) => pr.point(M4.point(rg.world, p))), '#ffd23e', 2);
      for (const c of rg.children) { const p = pr.point(M4.position(c.world)); if (p) { ctx.fillStyle = c === g ? '#ff5c33' : '#ffd23e'; ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, 7); ctx.fill(); } }
    }

    // Alças
    const o = g.worldPosition, c = pr.point(o); if (!c) return;
    const L = pr.pixel(o) * 92, B = this.basis(g), on = this.drag?.handle ?? this.hover, col = (h: string) => (on === h ? '#ffd23e' : COLORS[h] ?? '#fff');
    if (tool === 'rotate') { for (const k of ['x', 'y', 'z'] as const) line(this.ring(pr, o, B[k], L).map((r) => (r.d.dot(o.sub(pr.view.position).normalize()) > 0.1 && on !== k ? null : r.p)), col(k), on === k ? 4 : 2.6); return; }
    if (tool === 'move') for (const [id, a, b, n] of PLANES) { const q = this.quad(pr, o, B[a], B[b], L); if (!q) continue; ctx.beginPath(); q.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.globalAlpha = on === id ? 0.85 : 0.4; ctx.fillStyle = on === id ? '#ffd23e' : COLORS[n]; ctx.fill(); ctx.globalAlpha = 1; }
    for (const k of ['x', 'y', 'z'] as const) {
      const e = pr.point(o.add(B[k].scale(L))); if (!e) continue;
      const len = Math.hypot(e[0] - c[0], e[1] - c[1]); if (len < 8) continue;
      line([c, e], col(k), on === k ? 4 : 2.6); ctx.fillStyle = col(k);
      if (tool === 'scale') { ctx.fillRect(e[0] - 6, e[1] - 6, 12, 12); continue; }
      const ux = (e[0] - c[0]) / len, uy = (e[1] - c[1]) / len;
      ctx.beginPath(); ctx.moveTo(e[0] + ux * 14, e[1] + uy * 14); ctx.lineTo(e[0] - uy * 6, e[1] + ux * 6); ctx.lineTo(e[0] + uy * 6, e[1] - ux * 6); ctx.fill();
    }
    ctx.fillStyle = col('all'); ctx.fillRect(c[0] - 5, c[1] - 5, 10, 10);
  }
}
