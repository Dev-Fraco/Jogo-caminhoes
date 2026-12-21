import { CITY, HALF } from '../config';
import type { CityLayout } from '../city/layout';
import type { LotState } from '../market/types';

export const MAP_EXTENT = HALF + 20;

/** Desenha o mapa da cidade dentro do retângulo (x, y, w, h) do canvas. */
export function drawMap(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  layout: CityLayout, lots: Map<string, LotState>, meId: string, player: { x: number; z: number; yaw: number }) {
  const size = Math.min(w, h), ox = x + (w - size) / 2, oy = y;
  const sc = size / (2 * MAP_EXTENT);
  const X = (wx: number) => ox + (wx + MAP_EXTENT) * sc, Y = (wz: number) => oy + (wz + MAP_EXTENT) * sc;
  g.fillStyle = '#7da86a'; g.fillRect(ox, oy, size, size);
  const e = HALF + CITY.ROAD / 2;
  g.fillStyle = '#3c4048'; g.fillRect(X(-e), Y(-e), 2 * e * sc, 2 * e * sc);
  g.fillStyle = '#b5b0a8';
  for (const b of layout.blocks) g.fillRect(X(b.x0), Y(b.z0), (b.x1 - b.x0) * sc, (b.z1 - b.z0) * sc);
  for (const l of layout.lots) {
    const st = lots.get(l.id);
    g.fillStyle = l.mega ? '#ab47bc' : !st ? '#8bc34a' : st.ownerId === meId ? '#29b6f6' : '#ff8a65';
    g.fillRect(X(l.x0), Y(l.z0), Math.max(1, l.w * sc), Math.max(1, l.d * sc));
  }
  // Shopping: o prédio.
  const m = layout.mega;
  g.fillStyle = '#4a148c'; g.beginPath(); g.roundRect(X(m.cx - 42), Y(m.cz - 30), 84 * sc, 60 * sc, 14 * sc); g.fill();
  // Jogador: triângulo apontando para onde olha.
  const px = X(player.x), py = Y(player.z), a = player.yaw;
  const fx = -Math.sin(a), fz = -Math.cos(a);
  g.fillStyle = '#e53935'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.beginPath();
  g.moveTo(px + fx * 18, py + fz * 18);
  g.lineTo(px - fz * 10 - fx * 8, py + fx * 10 - fz * 8);
  g.lineTo(px + fz * 10 - fx * 8, py - fx * 10 - fz * 8);
  g.closePath(); g.fill(); g.stroke();
  // Legenda ao lado do mapa.
  const items: [string, string][] = [['#8bc34a', 'À venda'], ['#29b6f6', 'Seu'], ['#ff8a65', 'Vendido'], ['#ab47bc', 'Shopping'], ['#e53935', 'Você']];
  g.font = '26px sans-serif';
  items.forEach(([c, t], i) => {
    const ly = oy + 20 + i * 44;
    g.fillStyle = c; g.fillRect(x + 4, ly, 26, 26);
    g.fillStyle = '#fff'; g.fillText(t, x + 38, ly + 22);
  });
}

/** Converte um clique (u, v de 0 a 1 dentro do retângulo do mapa) em coordenadas do mundo. */
export function mapToWorld(u: number, v: number, w: number, h: number) {
  const size = Math.min(w, h), offX = (w - size) / 2;
  const px = u * w - offX, py = v * h;
  if (px < 0 || px > size || py < 0 || py > size) return null;
  return { x: (px / size) * 2 * MAP_EXTENT - MAP_EXTENT, z: (py / size) * 2 * MAP_EXTENT - MAP_EXTENT };
}
