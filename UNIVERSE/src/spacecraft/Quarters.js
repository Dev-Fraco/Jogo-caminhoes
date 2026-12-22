/** Cômodos da nave atrás da cabine: sala comum, dormitório, laboratório e reator. Medidas em interior.js. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DOORS, DOOR_HALF, DOOR_TOP, FLOOR, FURNITURE, PROFILE, ROOMS, SEAT, WINDOWS } from './interior.js';

const TOP = 2;                                             // trecho do contorno onde ficam as janelas: PROFILE[1]→[2]

export class Quarters {
  constructor(materials, screenTexture) {
    this.M = materials; this.group = new THREE.Group(); this.seat = new THREE.Group();
    this.glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.strips = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1da).multiplyScalar(1.7) });
    this.screen = new THREE.MeshBasicMaterial({ map: screenTexture, color: new THREE.Color(1.3, 1.3, 1.3) });
    this.#walls(); this.#bulkheads(); this.#furniture(); this.#pilotSeat();
  }
  #box(x0, x1, y0, y1, z0, z1, material, r = 0.02, parent = this.group) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, k = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
    const m = new THREE.Mesh(k > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, k) : new THREE.BoxGeometry(w, h, d), material);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); parent.add(m);
    return m;
  }

  #walls() {
    const { M, group } = this, pos = [], uv = [];
    const quad = (a, b, z0, z1) => {
      const l = Math.hypot(a[0] - b[0], a[1] - b[1]);
      for (const [p, z, u] of [[a, z0, 0], [a, z1, 0], [b, z1, l], [a, z0, 0], [b, z1, l], [b, z0, l]]) { pos.push(p[0], p[1], z); uv.push(z, u); }
    };
    for (const { z } of ROOMS.slice(1)) for (const s of [-1, 1]) {
      const P = PROFILE.map(([x, y]) => [x * s, y]), holes = WINDOWS.filter((w) => w[0] === s && w[1] > z[0] && w[2] < z[1]);
      for (let i = 0; i + 1 < P.length; i++) {
        if (i !== TOP - 1 || !holes.length) { quad(P[i], P[i + 1], z[0], z[1]); continue; }
        const [, w0, w1] = holes[0], mid = (t) => P[i].map((c, k) => c + (P[i + 1][k] - c) * t);
        quad(P[i], P[i + 1], z[0], w0); quad(P[i], P[i + 1], w1, z[1]);
        const lo = mid(0.10), hi = mid(0.92);
        quad(P[i], lo, w0, w1); quad(hi, P[i + 1], w0, w1);
        this.#window(lo, hi, w0, w1, s);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    group.add(new THREE.Mesh(g, M.lining));
    for (const { x, z } of ROOMS.slice(1)) {
      this.#box(-1.95, 1.95, FLOOR - 0.06, FLOOR, z[0] - 0.1, z[1] + 0.1, M.rubber, 0);
      this.#box(-0.42, 0.42, FLOOR, FLOOR + 0.012, z[0], z[1], M.shell, 0);                       // passadeira
      for (const s of [-1, 1]) this.#box(s * 0.72 - 0.03, s * 0.72 + 0.03, 1.765, 1.785, z[0] + 0.25, z[1] - 0.25, this.strips, 0);
      for (let k = z[0] + 0.02; k < z[1]; k += (z[1] - z[0] - 0.04) / 2) this.#rib(k);
      void x;
    }
  }
  /** Caverna: nervura que acompanha o contorno. */
  #rib(z) {
    const P = [...PROFILE.map(([x, y]) => [-x, y]), ...PROFILE.slice(0, -1).reverse()];
    if (WINDOWS.some(([, a, b]) => z > a && z < b)) return;
    for (let i = 0; i + 1 < P.length; i++) this.#bar([...P[i], z], [...P[i + 1], z], 0.05, 0.05);
  }
  #bar(a, b, w, h) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = new THREE.Mesh(new THREE.BoxGeometry(w, h, A.distanceTo(B) + w * 0.5), this.M.frame);
    m.position.copy(A).add(B).multiplyScalar(0.5); m.lookAt(B); this.group.add(m);
  }
  #window(lo, hi, z0, z1) {
    const g = new THREE.BufferGeometry(), p = (q, z) => [q[0], q[1], z];
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p(lo, z0), ...p(lo, z1), ...p(hi, z1), ...p(lo, z0), ...p(hi, z1), ...p(hi, z0)], 3)); g.computeVertexNormals();
    this.group.add(new THREE.Mesh(g, this.M.glass));
    for (const q of [lo, hi]) this.#bar(p(q, z0), p(q, z1), 0.07, 0.07);
    for (const z of [z0, z1]) this.#bar(p(lo, z), p(hi, z), 0.07, 0.07);
  }

  #bulkheads() {
    const outline = [...PROFILE.map(([x, y]) => new THREE.Vector2(x, y)), ...PROFILE.slice(0, -1).reverse().map(([x, y]) => new THREE.Vector2(-x, y))];
    const door = () => new THREE.Path([[-DOOR_HALF, FLOOR + 0.001], [DOOR_HALF, FLOOR + 0.001], [DOOR_HALF, DOOR_TOP], [-DOOR_HALF, DOOR_TOP]].map(([x, y]) => new THREE.Vector2(x, y)));
    // O da cabine é retangular e maior: fecha até o contorno dela.
    const front = [[1.75, FLOOR - 0.05], [1.75, 2.1], [-1.75, 2.1], [-1.75, FLOOR - 0.05]].map(([x, y]) => new THREE.Vector2(x, y));
    this.leaves = DOORS.map(({ z }, i) => {
      const shape = new THREE.Shape(i ? outline : front); shape.holes.push(door());
      const wall = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }), this.M.lining);
      wall.position.z = z - 0.06; this.group.add(wall);
      for (const s of [-1, 1]) this.#box(s * (DOOR_HALF + 0.035) - 0.035, s * (DOOR_HALF + 0.035) + 0.035, FLOOR, DOOR_TOP, z - 0.09, z + 0.09, this.M.frame, 0.015);
      this.#box(-DOOR_HALF - 0.07, DOOR_HALF + 0.07, DOOR_TOP, DOOR_TOP + 0.07, z - 0.09, z + 0.09, this.M.frame, 0.015);
      this.#box(-0.16, 0.16, DOOR_TOP + 0.015, DOOR_TOP + 0.05, z - 0.095, z + 0.095, this.strips, 0);
      return [-1, 1].map((s) => {
        const leaf = new THREE.Group(), w = DOOR_HALF;
        this.#box(-w / 2, w / 2, FLOOR, DOOR_TOP, -0.025, 0.025, this.M.shell, 0.008, leaf);
        this.#box(-s * w / 2 - 0.012, -s * w / 2 + 0.012, FLOOR + 0.5, FLOOR + 1.3, -0.03, 0.03, this.M.accent, 0, leaf);
        leaf.position.set((s * w) / 2, 0, z); leaf.userData = { side: s, closed: (s * w) / 2 }; this.group.add(leaf);
        return leaf;
      });
    });
    // Anteparo de ré, fechado.
    const end = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 0.1, bevelEnabled: false }), this.M.lining);
    end.position.z = ROOMS.at(-1).z[1]; this.group.add(end);
  }

  #furniture() {
    const { M } = this;
    const wood = this.wood = new THREE.MeshStandardMaterial({ color: 0x6d5743, roughness: 0.75, metalness: 0 });
    const cloth = new THREE.MeshStandardMaterial({ color: 0x3f5560, roughness: 1, metalness: 0 }), linen = new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 1, metalness: 0 });
    for (const [kind, x0, x1, y0, y1, z0, z1] of FURNITURE) {
      const box = (a, b, c, d, e, f, m, r) => this.#box(a, b, c, d, e, f, m, r), s = Math.sign(x0 + x1), front = s > 0 ? x0 : x1;
      if (kind === 'mesa') { box(x0, x1, y0, y1, z0, z1, wood, 0.02); box((x0 + x1) / 2 - 0.05, (x0 + x1) / 2 + 0.05, FLOOR, y0, -2.0, -1.9, M.frame); }
      if (kind === 'banco') { box(x0, x1, y0, y1 - 0.09, z0 + 0.03, z1 - 0.03, M.shell); box(x0, x1, y1 - 0.09, y1, z0, z1, cloth, 0.04); }
      if (kind === 'bancada') {
        box(x0, x1, y0, y1 - 0.04, z0, z1, M.shell); box(x0, x1 + 0.03, y1 - 0.04, y1, z0 - 0.02, z1 + 0.02, wood, 0.012);
        for (let z = z0 + 0.06; z < z1 - 0.3; z += 0.63) { box(x1 - 0.01, x1 + 0.012, y0 + 0.08, y1 - 0.1, z, z + 0.57, M.dark, 0.008); box(x1 + 0.01, x1 + 0.03, y1 - 0.17, y1 - 0.15, z + 0.18, z + 0.4, M.frame, 0); }
        box(-1.75, -1.42, 1.02, 1.42, z0, z1, M.shell); box(-1.62, -1.44, 1.0, 1.012, z0 + 0.1, z1 - 0.1, this.strips, 0);      // armários altos e luz da bancada
        box(-1.8, -1.42, y1, y1 + 0.32, -1.35, -0.85, M.dark, 0.03); box(-1.422, -1.41, y1 + 0.05, y1 + 0.27, -1.28, -1.0, M.frame, 0);   // forno
        for (const z of [-2.7, -2.55]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.034, 0.1, 20), linen); c.position.set(-1.5, y1 + 0.05, z); this.group.add(c); }
      }
      if (kind === 'beliche' || kind === 'cama') {
        const bed = (y) => {
          box(x0, x1, y - 0.16, y - 0.05, z0, z1, M.shell, 0.02); box(x0 + 0.02, x1 - 0.02, y - 0.06, y + 0.07, z0 + 0.03, z1 - 0.03, linen, 0.05);
          box(x0 + 0.01, x1 - 0.01, y - 0.02, y + 0.09, z0 + 0.7, z1 - 0.02, cloth, 0.04); box(x0 + 0.16, x1 - 0.14, y + 0.05, y + 0.16, z0 + 0.08, z0 + 0.45, linen, 0.05);
          box(front - 0.015, front + 0.015, y - 0.14, y + 0.02, z0, z1, M.frame, 0.01);
        };
        bed(kind === 'cama' ? y1 : FLOOR + 0.42);
        if (kind === 'cama') box(x0 + 0.02, x1, FLOOR, y1 - 0.16, z0 + 0.02, z1 - 0.02, M.shell);
        else {
          bed(0.82); box(x0, x1, FLOOR, FLOOR + 0.26, z0 + 0.02, z1 - 0.02, M.shell);
          for (const z of [z0, z1]) box(front - 0.03, front + 0.03, FLOOR, 1.05, z - 0.025, z + 0.025, M.frame, 0.01);
          for (const y of [0.15, 0.45, 0.75]) box(front - 0.012, front + 0.012, y, y + 0.03, z1 - 0.42, z1, M.frame, 0);           // escada
          box(-1.78, -1.75, 0.55, 0.57, z0 + 0.2, z0 + 0.6, this.strips, 0);
        }
      }
      if (kind === 'armario') { box(x0, x1, y0, y1, z0, z1, M.shell); for (const z of [z0 + 0.03, (z0 + z1) / 2 + 0.01]) { box(front - 0.012, front + 0.012, y0 + 0.06, y1 - 0.06, z, z + 0.39, M.lining, 0.01); box(front - 0.03, front + 0.03, 0.45, 0.6, z + 0.31, z + 0.33, M.frame, 0); } }
      if (kind === 'estacao') {
        box(x0, x1, y1 - 0.05, y1, z0, z1, wood, 0.012); box(x0, x1 - 0.25, y0, y1 - 0.05, z0 + 0.05, z0 + 0.4, M.shell); box(x0, x1 - 0.25, y0, y1 - 0.05, z1 - 0.4, z1 - 0.05, M.shell);
        // O mesmo mostrador do painel, com os dados reais do voo.
        const s2 = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.375), this.screen); s2.rotation.set(0, Math.PI / 2, 0); s2.position.set(-1.62, 0.72, (z0 + z1) / 2); this.group.add(s2);
        box(-1.68, -1.63, 0.5, 0.94, (z0 + z1) / 2 - 0.8, (z0 + z1) / 2 + 0.8, M.dark, 0.02);
        for (const z of [4.5, 4.68, 4.86]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 16), M.frame); c.position.set(-1.38, y1 + 0.08, z); this.group.add(c); }
      }
      if (kind === 'racks') { box(x0, x1, y0, y1, z0, z1, M.dark); for (let y = FLOOR + 0.1; y < y1 - 0.2; y += 0.28) for (const z of [z0 + 0.05, z0 + 0.7]) { box(x0 - 0.02, x0 + 0.01, y, y + 0.23, z, z + 0.6, M.shell, 0.01); box(x0 - 0.035, x0 - 0.02, y + 0.09, y + 0.12, z + 0.12, z + 0.48, M.frame, 0); } }
      if (kind === 'reator') {
        const c = (r, y, h, m) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40), m); q.position.set(0, y, 6.25); this.group.add(q); };
        c(0.34, -0.1, 0.5, M.frame); c(0.34, 1.52, 0.4, M.frame); c(0.17, 0.73, 1.2, this.glow);
        for (const y of [0.35, 0.73, 1.11]) { const q = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 12, 40), M.accent); q.rotation.x = Math.PI / 2; q.position.set(0, y, 6.25); this.group.add(q); }
        for (const x of [-0.45, 0.45]) box(x - 0.02, x + 0.02, FLOOR, 1.6, 5.94, 5.98, M.frame, 0.01);
        for (const y of [0.05, 0.62]) box(-0.45, 0.45, y, y + 0.04, 5.94, 5.98, M.frame, 0.01);
      }
    }
  }
  /** Poltrona do piloto: só aparece para quem está de pé, porque sentado ela taparia a visão lateral. */
  #pilotSeat() {
    const { M, seat } = this, z = SEAT[1], b = (...a) => this.#box(...a, seat);
    const cloth = new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.95, metalness: 0 });
    b(-0.3, 0.3, 0.0, 0.14, z - 0.4, z + 0.15, cloth, 0.06); b(-0.28, 0.28, 0.1, 0.84, z + 0.12, z + 0.26, cloth, 0.06); b(-0.17, 0.17, 0.86, 1.08, z + 0.13, z + 0.24, cloth, 0.05);
    b(-0.07, 0.07, FLOOR, 0.0, z - 0.2, z - 0.05, M.frame, 0.02);
  }

  update({ doors, power, time }) {
    doors.forEach((open, i) => { for (const l of this.leaves[i]) l.position.x = l.userData.closed + l.userData.side * open * open * (3 - 2 * open) * DOOR_HALF * 0.98; });
    const p = (0.5 + 1.8 * power) * (1 + 0.06 * Math.sin(time * 2.1));
    this.glow.color.setRGB(0.5 * p, 1.1 * p, 1.7 * p);
  }
}
