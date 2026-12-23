/**
 * Muro de arrimo entre a reta e os boxes. A faixa de boxes é plana e a reta sobe, então os dois pisos chegam a ficar
 * 2,4 m um acima do outro com só 1,5 m de distância. O terreno, medido de 2 em 2 metros, transformaria esse degrau num
 * barranco irregular; aqui ele vira o que é: piso plano dos dois lados e parede vertical na linha do primeiro muro.
 */
const FROM = 4165;
const TO = 292;
const HALF = 0.15; // meia espessura do muro

export class PitDivide {
  /** @param {import('./TrackData.js').TrackData} track com `scene` e `pit` */
  constructor(track) {
    this.track = track;
    this.lateral = new Map();
    const { points } = track.scene.walls[0];
    const known = [];
    for (let i = 0; i < points.length; i += 2) known.push([points[i], points[i + 1]]);
    for (let i = 0; i + 1 < known.length; i += 1) {
      const [[ax, az], [bx, bz]] = [known[i], known[i + 1]];
      const n = Math.ceil(Math.hypot(bx - ax, bz - az));
      for (let k = 0; k <= n; k += 1) {
        const p = track.project(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
        if (p && this.contains(p.s)) this.lateral.set(p.station, p.lateral);
      }
    }
  }

  contains(s) {
    return s > FROM || s < TO;
  }

  /** Distância do eixo da pista até a face do muro voltada para ela; null fora do trecho. */
  face(s) {
    if (!this.contains(s)) return null;
    const i = Math.floor(s / this.track.step);
    for (const k of [0, 1, -1, 2, -2]) {
      const v = this.lateral.get((i + k + this.track.count) % this.track.count);
      if (v !== undefined) return v - HALF;
    }
    return null;
  }

  /** Alturas dos dois pisos em `s`: beira da pista e boxes. */
  levels(s) {
    const { track } = this;
    const f = track.at(s);
    const p = track.point(s, (this.face(s) ?? f.left) + 1);
    const q = track.pit.project(p.px, p.pz);
    const road = track.roadHeight(s, f.left);
    return { road, pit: q ? track.pit.height(q.a, q.lateral) : road };
  }

  /** Se (x, z) está entre a beira da pista e o piso dos boxes, devolve de que lado do muro; senão null. */
  locate(x, z) {
    const p = this.track.project(x, z);
    if (!p || p.lateral <= 0 || !this.contains(p.s)) return null;
    const face = this.face(p.s);
    if (face === null) return null;
    if (p.lateral <= face) return { side: 'road', s: p.s, face };
    const q = this.track.pit.project(x, z);
    return q && q.outside < 6.5 && p.lateral < face + 8 ? { side: 'pit', s: p.s, face } : null;
  }
}
