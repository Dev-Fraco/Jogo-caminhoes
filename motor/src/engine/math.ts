/** Matemática do motor. Mão direita, Y para cima, "frente" = -Z. Ângulos de Euler em graus (ordem YXZ). */
export const DEG = Math.PI / 180;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Vec3 {
  constructor(public x = 0, public y = 0, public z = 0) {}
  static from(a: ArrayLike<number>) { return new Vec3(a[0], a[1], a[2]); }
  set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
  clone() { return new Vec3(this.x, this.y, this.z); }
  toArray(): [number, number, number] { return [this.x, this.y, this.z]; }
  // As operações devolvem um vetor novo.
  add(b: Vec3) { return new Vec3(this.x + b.x, this.y + b.y, this.z + b.z); }
  sub(b: Vec3) { return new Vec3(this.x - b.x, this.y - b.y, this.z - b.z); }
  mul(b: Vec3) { return new Vec3(this.x * b.x, this.y * b.y, this.z * b.z); }
  scale(s: number) { return new Vec3(this.x * s, this.y * s, this.z * s); }
  dot(b: Vec3) { return this.x * b.x + this.y * b.y + this.z * b.z; }
  cross(b: Vec3) { return new Vec3(this.y * b.z - this.z * b.y, this.z * b.x - this.x * b.z, this.x * b.y - this.y * b.x); }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() { const l = this.length(); return l > 1e-9 ? this.scale(1 / l) : new Vec3(); }
  distance(b: Vec3) { return this.sub(b).length(); }
  lerp(b: Vec3, t: number) { return new Vec3(lerp(this.x, b.x, t), lerp(this.y, b.y, t), lerp(this.z, b.z, t)); }
}

export class Quat {
  constructor(public x = 0, public y = 0, public z = 0, public w = 1) {}
  static axisAngle(axis: Vec3, rad: number) {
    const a = axis.normalize(), s = Math.sin(rad / 2);
    return new Quat(a.x * s, a.y * s, a.z * s, Math.cos(rad / 2));
  }
  static euler(x: number, y: number, z: number) {
    const X = Quat.axisAngle(new Vec3(1, 0, 0), x * DEG), Y = Quat.axisAngle(new Vec3(0, 1, 0), y * DEG), Z = Quat.axisAngle(new Vec3(0, 0, 1), z * DEG);
    return Y.mul(X).mul(Z);
  }
  /** Rotação cuja frente (-Z) aponta para `dir`. */
  static look(dir: Vec3, up = new Vec3(0, 1, 0)) {
    const z = dir.normalize().scale(-1);
    let x = up.cross(z);
    if (x.length() < 1e-5) x = new Vec3(1, 0, 0).cross(z).length() > 1e-3 ? new Vec3(1, 0, 0) : new Vec3(0, 0, 1);
    x = x.normalize();
    return Quat.basis(x, z.cross(x), z);
  }
  static basis(x: Vec3, y: Vec3, z: Vec3) {
    const t = x.x + y.y + z.z;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; return new Quat((y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, s / 4); }
    if (x.x > y.y && x.x > z.z) { const s = Math.sqrt(1 + x.x - y.y - z.z) * 2; return new Quat(s / 4, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s); }
    if (y.y > z.z) { const s = Math.sqrt(1 + y.y - x.x - z.z) * 2; return new Quat((y.x + x.y) / s, s / 4, (z.y + y.z) / s, (z.x - x.z) / s); }
    const s = Math.sqrt(1 + z.z - x.x - y.y) * 2;
    return new Quat((z.x + x.z) / s, (z.y + y.z) / s, s / 4, (x.y - y.x) / s);
  }
  clone() { return new Quat(this.x, this.y, this.z, this.w); }
  toArray(): [number, number, number, number] { return [this.x, this.y, this.z, this.w]; }
  mul(b: Quat) {
    return new Quat(
      this.w * b.x + this.x * b.w + this.y * b.z - this.z * b.y,
      this.w * b.y - this.x * b.z + this.y * b.w + this.z * b.x,
      this.w * b.z + this.x * b.y - this.y * b.x + this.z * b.w,
      this.w * b.w - this.x * b.x - this.y * b.y - this.z * b.z);
  }
  inverse() { return new Quat(-this.x, -this.y, -this.z, this.w); }
  normalize() { const l = Math.hypot(this.x, this.y, this.z, this.w) || 1; return new Quat(this.x / l, this.y / l, this.z / l, this.w / l); }
  rotate(v: Vec3) {
    const q = new Vec3(this.x, this.y, this.z), t = q.cross(v).scale(2);
    return v.add(t.scale(this.w)).add(q.cross(t));
  }
  slerp(b: Quat, t: number) {
    let d = this.x * b.x + this.y * b.y + this.z * b.z + this.w * b.w, s = 1;
    if (d < 0) { d = -d; s = -1; }
    let p = 1 - t, q = t;
    if (d < 0.9995) { const a = Math.acos(d), n = Math.sin(a); p = Math.sin(p * a) / n; q = Math.sin(q * a) / n; }
    q *= s;
    return new Quat(this.x * p + b.x * q, this.y * p + b.y * q, this.z * p + b.z * q, this.w * p + b.w * q).normalize();
  }
  toEuler() {
    const { x, y, z, w } = this;
    const sx = clamp(2 * (w * x - y * z), -1, 1);
    if (Math.abs(sx) > 0.99999) return new Vec3(Math.asin(sx) / DEG, Math.atan2(-2 * (x * z - w * y), 1 - 2 * (y * y + z * z)) / DEG, 0);
    return new Vec3(Math.asin(sx) / DEG, Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) / DEG, Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) / DEG);
  }
}

/** Matriz 4x4 em colunas, no formato que o WebGL espera. */
export type Mat4 = Float32Array;
export const M4 = {
  identity(): Mat4 { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
  compose(p: Vec3, q: Quat, s: Vec3): Mat4 {
    const { x, y, z, w } = q;
    return new Float32Array([
      (1 - 2 * (y * y + z * z)) * s.x, 2 * (x * y + w * z) * s.x, 2 * (x * z - w * y) * s.x, 0,
      2 * (x * y - w * z) * s.y, (1 - 2 * (x * x + z * z)) * s.y, 2 * (y * z + w * x) * s.y, 0,
      2 * (x * z + w * y) * s.z, 2 * (y * z - w * x) * s.z, (1 - 2 * (x * x + y * y)) * s.z, 0,
      p.x, p.y, p.z, 1]);
  },
  mul(a: Mat4, b: Mat4): Mat4 {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  invert(m: Mat4): Mat4 {
    const b00 = m[0] * m[5] - m[1] * m[4], b01 = m[0] * m[6] - m[2] * m[4], b02 = m[0] * m[7] - m[3] * m[4], b03 = m[1] * m[6] - m[2] * m[5],
      b04 = m[1] * m[7] - m[3] * m[5], b05 = m[2] * m[7] - m[3] * m[6], b06 = m[8] * m[13] - m[9] * m[12], b07 = m[8] * m[14] - m[10] * m[12],
      b08 = m[8] * m[15] - m[11] * m[12], b09 = m[9] * m[14] - m[10] * m[13], b10 = m[9] * m[15] - m[11] * m[13], b11 = m[10] * m[15] - m[11] * m[14];
    const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06, d = det ? 1 / det : 0;
    return new Float32Array([
      (m[5] * b11 - m[6] * b10 + m[7] * b09) * d, (m[2] * b10 - m[1] * b11 - m[3] * b09) * d, (m[13] * b05 - m[14] * b04 + m[15] * b03) * d, (m[10] * b04 - m[9] * b05 - m[11] * b03) * d,
      (m[6] * b08 - m[4] * b11 - m[7] * b07) * d, (m[0] * b11 - m[2] * b08 + m[3] * b07) * d, (m[14] * b02 - m[12] * b05 - m[15] * b01) * d, (m[8] * b05 - m[10] * b02 + m[11] * b01) * d,
      (m[4] * b10 - m[5] * b08 + m[7] * b06) * d, (m[1] * b08 - m[0] * b10 - m[3] * b06) * d, (m[12] * b04 - m[13] * b02 + m[15] * b00) * d, (m[9] * b02 - m[8] * b04 - m[11] * b00) * d,
      (m[5] * b07 - m[4] * b09 - m[6] * b06) * d, (m[0] * b09 - m[1] * b07 + m[2] * b06) * d, (m[13] * b01 - m[12] * b03 - m[14] * b00) * d, (m[8] * b03 - m[9] * b01 + m[10] * b00) * d]);
  },
  perspective(fovDeg: number, aspect: number, near: number, far: number): Mat4 {
    const f = 1 / Math.tan((fovDeg * DEG) / 2), n = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * n, -1, 0, 0, 2 * far * near * n, 0]);
  },
  ortho(r: number, t: number, near: number, far: number): Mat4 {
    const n = 1 / (near - far);
    return new Float32Array([1 / r, 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, 2 * n, 0, 0, 0, (far + near) * n, 1]);
  },
  point(m: Mat4, v: Vec3) {
    return new Vec3(m[0] * v.x + m[4] * v.y + m[8] * v.z + m[12], m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13], m[2] * v.x + m[6] * v.y + m[10] * v.z + m[14]);
  },
  dir(m: Mat4, v: Vec3) {
    return new Vec3(m[0] * v.x + m[4] * v.y + m[8] * v.z, m[1] * v.x + m[5] * v.y + m[9] * v.z, m[2] * v.x + m[6] * v.y + m[10] * v.z);
  },
  position(m: Mat4) { return new Vec3(m[12], m[13], m[14]); },
  scaleOf(m: Mat4) { return new Vec3(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])); },
  rotationOf(m: Mat4) {
    const s = M4.scaleOf(m), x = new Vec3(m[0], m[1], m[2]).scale(1 / (s.x || 1)), y = new Vec3(m[4], m[5], m[6]).scale(1 / (s.y || 1));
    let z = new Vec3(m[8], m[9], m[10]).scale(1 / (s.z || 1));
    if (x.cross(y).dot(z) < 0) z = z.scale(-1); // escala negativa: descarta o espelhamento
    return Quat.basis(x, y, z).normalize();
  },
};

export interface Ray { origin: Vec3; dir: Vec3 }

/** '#rrggbb' (sRGB) para RGB linear. */
export function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt((hex || '#ffffff').slice(1), 16);
  const f = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
}
