/**
 * UniversalPosition — posição absoluta em ponto fixo hierárquico ("setor + local").
 *
 *   posição(eixo) = setor(eixo) · 2⁴⁰ m + local(eixo),   |local| ≤ 2³⁹ m
 *
 * Origem: baricentro do Sistema Solar. Eixos: ICRF.
 *  - `setor` é um inteiro guardado em double (exato até 2⁵³) → alcance ±2⁹³ m ≈ ±1 trilhão
 *    de anos-luz, maior que o universo observável (≈ 9,3·10¹⁰ al de diâmetro).
 *  - `local` é um double limitado a 2³⁹ m → resolução de 2⁻¹⁴ m = 0,061 mm em QUALQUER lugar.
 *
 * Um double puro teria resolução de 33 km no centro da galáxia e de 4.194 km em Andrômeda.
 * O setor ser potência de 2 faz a normalização ser exata, sem erro de arredondamento.
 */
export const SECTOR_SIZE = 2 ** 40;
const HALF = SECTOR_SIZE / 2;

export class UniversalPosition {
  constructor(sx = 0, sy = 0, sz = 0, x = 0, y = 0, z = 0) {
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.x = x; this.y = y; this.z = z;
    this.#normalize();
  }

  /** A partir de metros desde a origem. A precisão de entrada é a do double recebido. */
  static fromMeters([x, y, z]) { return new UniversalPosition(0, 0, 0, x, y, z); }

  #normalize() {
    if (Math.abs(this.x) > HALF) { const k = Math.round(this.x / SECTOR_SIZE); this.sx += k; this.x -= k * SECTOR_SIZE; }
    if (Math.abs(this.y) > HALF) { const k = Math.round(this.y / SECTOR_SIZE); this.sy += k; this.y -= k * SECTOR_SIZE; }
    if (Math.abs(this.z) > HALF) { const k = Math.round(this.z / SECTOR_SIZE); this.sz += k; this.z -= k * SECTOR_SIZE; }
    if (!Number.isFinite(this.x + this.y + this.z)) throw new RangeError('UniversalPosition: coordenada não finita');
  }

  clone() { return new UniversalPosition(this.sx, this.sy, this.sz, this.x, this.y, this.z); }

  /** Nova posição deslocada por um vetor em metros. */
  plus(v) { return new UniversalPosition(this.sx, this.sy, this.sz, this.x + v[0], this.y + v[1], this.z + v[2]); }

  /** Soma de posições: usada para compor origem do referencial + deslocamento. */
  plusPosition(p) {
    return new UniversalPosition(this.sx + p.sx, this.sy + p.sy, this.sz + p.sz, this.x + p.x, this.y + p.y, this.z + p.z);
  }

  /** this − other como posição de alta precisão. */
  minusPosition(p) {
    return new UniversalPosition(this.sx - p.sx, this.sy - p.sy, this.sz - p.sz, this.x - p.x, this.y - p.y, this.z - p.z);
  }

  /**
   * this − other em metros (vetor double). Os setores são subtraídos como inteiros antes da
   * conversão: o erro é proporcional à DISTÂNCIA entre os pontos, não à distância à origem.
   */
  minus(o) {
    return [
      (this.sx - o.sx) * SECTOR_SIZE + (this.x - o.x),
      (this.sy - o.sy) * SECTOR_SIZE + (this.y - o.y),
      (this.sz - o.sz) * SECTOR_SIZE + (this.z - o.z)];
  }

  distanceTo(o) { const d = this.minus(o); return Math.hypot(d[0], d[1], d[2]); }

  /** Metros desde a origem, com a perda inerente a um double único. Para exibição. */
  toMeters() {
    return [this.sx * SECTOR_SIZE + this.x, this.sy * SECTOR_SIZE + this.y, this.sz * SECTOR_SIZE + this.z];
  }

  toJSON() { return [this.sx, this.sy, this.sz, this.x, this.y, this.z]; }
  static fromJSON(a) { return new UniversalPosition(...a); }
}
