const SAMPLES = 9;

/**
 * Faixa de boxes, com coordenada própria: `a` em metros desde o ponto em que ela deixa a pista. Lateral positiva para a esquerda.
 * `left` e `right` são as linhas brancas; `paved` é o fim do piso, que diante das garagens vai até a fachada.
 */
export class PitLane {
  constructor(json, track) {
    this.track = track;
    this.step = json.step;
    this.count = json.x.length;
    this.length = (this.count - 1) * this.step;
    for (const key of ['x', 'z']) this[key] = Float64Array.from(json[key]);
    for (const key of ['left', 'right', 'paved', 'heights']) this[key] = Float32Array.from(json[key]);
    const n = this.count;
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      const [dx, dz] = [this.x[b] - this.x[a], this.z[b] - this.z[a]];
      const inv = 1 / Math.hypot(dx, dz);
      this.tx[i] = dx * inv;
      this.tz[i] = dz * inv;
    }
    /** Trecho com garagens. */
    [this.boxesFrom, this.boxesTo] = json.boxes;
    /** Linhas do limite de velocidade, lidas na imagem aérea. */
    this.limitFrom = 262;
    this.limitTo = 655;
    /** Fim do trecho separado: daí em diante a faixa corre dentro da pista. */
    this.end = 1200;
    this.entryS = this.#joinAt(0);
    this.exitS = this.#joinAt(this.end);
    // Onze vagas, uma por equipe, no piso de concreto.
    const teams = 11;
    const pitch = (this.boxesTo - this.boxesFrom - 24) / teams;
    this.stalls = Array.from({ length: teams }, (_, i) => {
      const at = this.boxesFrom + 12 + pitch * (i + 0.5);
      return { at, lateral: this.at(at).left + 2.3, length: 6.2, width: 2.8 };
    });
  }

  #joinAt(a) {
    const f = this.at(a);
    const p = this.point(a, f.mid);
    return this.track.project(p.px, p.pz).s;
  }

  /** Metro da pista ao lado do ponto `a` da faixa. Perto das garagens as duas correm juntas; nas pontas, é proporcional. */
  trackS(a) {
    const { track } = this;
    const knots = [[0, this.entryS], [240, track.length - 117], [660, track.length + 303], [this.end, track.length + this.exitS]];
    const i = a < 240 ? 0 : a < 660 ? 1 : 2;
    const [[a0, s0], [a1, s1]] = [knots[i], knots[i + 1]];
    return track.wrap(s0 + ((a - a0) / (a1 - a0)) * (s1 - s0));
  }

  /** Posição, direção, larguras e altura no meio da faixa. */
  at(a, out = {}) {
    const f = Math.min(this.count - 1.0001, Math.max(0, a / this.step));
    const i = Math.floor(f);
    const t = f - i;
    const mix = (v) => v[i] + (v[i + 1] - v[i]) * t;
    out.x = mix(this.x);
    out.z = mix(this.z);
    const [tx, tz] = [mix(this.tx), mix(this.tz)];
    const inv = 1 / Math.hypot(tx, tz);
    out.tx = tx * inv;
    out.tz = tz * inv;
    out.left = mix(this.left);
    out.right = mix(this.right);
    out.paved = mix(this.paved);
    out.mid = (out.left + out.right) / 2;
    out.width = out.left - out.right;
    out.y = this.height(a, out.mid);
    out.camber = Math.atan2(this.height(a, out.right) - this.height(a, out.left), out.width);
    out.slope = (this.height(a + 5, out.mid) - this.height(a - 5, out.mid)) / 10;
    return out;
  }

  /** Altura do piso; fora dele repete a da borda. */
  height(a, lateral) {
    const f = Math.min(this.count - 1.0001, Math.max(0, a / this.step));
    const i = Math.floor(f);
    const h = [0, 1].map((k) => {
      const j = i + k;
      const u = Math.min(1, Math.max(0, (this.paved[j] - lateral) / (this.paved[j] - this.right[j]))) * (SAMPLES - 1);
      const c = Math.min(SAMPLES - 2, Math.floor(u));
      const o = j * SAMPLES + c;
      return this.heights[o] + (this.heights[o + 1] - this.heights[o]) * (u - c);
    });
    return h[0] + (h[1] - h[0]) * (f - i);
  }

  point(a, lateral, out = {}) {
    const f = Math.min(this.count - 1.0001, Math.max(0, a / this.step));
    const i = Math.floor(f);
    const t = f - i;
    const mix = (v) => v[i] + (v[i + 1] - v[i]) * t;
    const [tx, tz] = [mix(this.tx), mix(this.tz)];
    const inv = lateral / Math.hypot(tx, tz);
    out.px = mix(this.x) + tz * inv;
    out.pz = mix(this.z) - tx * inv;
    return out;
  }

  /** Ponto da faixa mais próximo de (x, z). `outside` = metros além do piso (0 dentro). Devolve null a mais de `reach` do eixo. */
  project(x, z, reach = 26) {
    let best = -1;
    let bestD = reach * reach;
    for (let i = 0; i < this.count; i += 1) {
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < bestD) [bestD, best] = [d, i];
    }
    if (best < 0) return null;
    const [vx, vz] = [x - this.x[best], z - this.z[best]];
    const along = vx * this.tx[best] + vz * this.tz[best];
    if (Math.abs(along) > this.step * 1.5) return null; // além das pontas
    const lateral = vx * this.tz[best] - vz * this.tx[best];
    return { a: best * this.step + along, lateral, outside: Math.max(0, lateral - this.paved[best], this.right[best] - lateral) };
  }
}
