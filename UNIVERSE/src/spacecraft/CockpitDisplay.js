/** Mostrador do painel. Desenha somente dados reais do voo; atualizado a ~8 Hz. */
import { formatDistance, formatSpeed, formatDuration } from '../ui/format.js';

const INK = '#dfe7ea', DIM = '#7f8d94', LINE = '#33424a', WARM = '#e5b567';

export class CockpitDisplay {
  constructor(ship) {
    this.canvas = ship.displayCanvas; this.texture = ship.displayTexture;
    this.g = this.canvas.getContext('2d'); this.last = -1;
  }
  update(now, s) {
    if (now - this.last < 0.125) return;
    this.last = now;
    const { g } = this, W = this.canvas.width, H = this.canvas.height;
    g.fillStyle = '#05090b'; g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    this.#attitude(210, H / 2, 150, s);
    this.#block(430, 'VELOCIDADE', formatSpeed(s.speed), s.assist ? `limite ${formatSpeed(s.speedLimit)}` : 'voo inercial');
    this.#block(810, 'ALTITUDE', formatDistance(s.altitude), s.bodyName);
    this.#block(1180, s.target ? s.target.name.toUpperCase() : 'DESTINO', s.target ? formatDistance(s.target.surfaceDistance) : '—',
      s.target ? (Number.isFinite(s.target.eta) ? `chegada em ${formatDuration(s.target.eta)}` : 'sem aproximação') : 'nenhum definido');
    // Barra da alavanca.
    g.fillStyle = LINE; g.fillRect(430, 316, 1040, 10);
    g.fillStyle = WARM; g.fillRect(430, 316, 1040 * s.throttle, 10);
    g.font = '24px B612, sans-serif'; g.fillStyle = DIM;
    g.fillText(`${s.regime} · potência ${Math.round(s.throttle * 100)}%`, 430, 362);
    this.texture.needsUpdate = true;
  }
  #block(x, label, value, note) {
    const { g } = this;
    g.fillStyle = DIM; g.font = '26px B612, sans-serif'; g.fillText(label, x, 74);
    g.fillStyle = INK; g.font = '54px B612, sans-serif';
    let size = 54;
    while (g.measureText(value).width > 345 && size > 26) { size -= 2; g.font = `${size}px B612, sans-serif`; }
    g.fillText(value, x, 150);
    g.fillStyle = DIM; g.font = '26px B612, sans-serif'; g.fillText(note, x, 200);
    g.fillStyle = LINE; g.fillRect(x - 30, 50, 2, 160);
  }
  /** Horizonte artificial em relação ao zênite do astro de referência. */
  #attitude(x, y, r, { pitch, roll }) {
    const { g } = this;
    g.save();
    g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
    g.translate(x, y); g.rotate(-roll);
    const off = (pitch / (Math.PI / 2)) * r * 1.6;
    g.fillStyle = '#23343f'; g.fillRect(-2 * r, -4 * r + off, 4 * r, 4 * r);
    g.fillStyle = '#2b2620'; g.fillRect(-2 * r, off, 4 * r, 4 * r);
    g.fillStyle = INK; g.fillRect(-2 * r, off - 1.5, 4 * r, 3);
    g.font = '18px B612, sans-serif'; g.textAlign = 'center';
    for (let d = -60; d <= 60; d += 30) if (d) { const yy = off - (d / 90) * r * 1.6; g.fillRect(-32, yy - 1, 64, 2); g.fillText(Math.abs(d), 52, yy + 6); }
    g.restore();
    g.textAlign = 'left';
    g.strokeStyle = LINE; g.lineWidth = 4; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    g.strokeStyle = WARM; g.lineWidth = 5; g.beginPath();
    g.moveTo(x - 70, y); g.lineTo(x - 26, y); g.lineTo(x, y + 18); g.lineTo(x + 26, y); g.lineTo(x + 70, y); g.stroke();
  }
}
