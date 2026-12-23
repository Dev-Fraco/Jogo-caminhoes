import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { makeDrawing } from '../../render/textures.js';
import { BOARD_DISTANCES } from '../../track/brakeBoards.js';

const ROWS = [...BOARD_DISTANCES, 0];

/** Todas as placas numa malha só: colunas da textura = lado da curva, linhas = distância. */
export function buildBoards(boards) {
  const map = makeDrawing(1024, 1024, (g, w, h) => {
    ROWS.forEach((distance, row) => [1, -1].forEach((side, column) => {
      const [x, y, cw, ch] = [(column * w) / 2, (row * h) / 4, w / 2, h / 4];
      g.fillStyle = distance ? '#ffffff' : '#c4161c';
      g.fillRect(x, y, cw, ch);
      g.strokeStyle = distance ? '#111111' : '#ffffff';
      g.lineWidth = 14;
      if (distance) {
        g.strokeRect(x + 10, y + 10, cw - 20, ch - 20);
        g.fillStyle = '#111111';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `900 ${ch * 0.8}px "Arial Narrow", Arial, sans-serif`;
        g.fillText(String(distance), x + cw / 2, y + ch * 0.54, cw * 0.84);
        return;
      }
      // Três divisas apontando para o lado da curva (esquerda = side 1).
      g.lineWidth = 44;
      for (let i = 0; i < 3; i += 1) {
        const c = x + cw * (0.24 + 0.26 * i);
        g.beginPath();
        g.moveTo(c + side * 38, y + ch * 0.16);
        g.lineTo(c - side * 38, y + ch * 0.5);
        g.lineTo(c + side * 38, y + ch * 0.84);
        g.stroke();
      }
    }));
  }, { anisotropy: 8 });
  const positions = [];
  const uvs = [];
  const indices = [];
  for (const b of boards) {
    const row = ROWS.indexOf(b.distance);
    const column = b.side > 0 ? 0 : 1;
    const height = b.width * (b.distance ? 0.62 : 0.4);
    const foot = b.lift + (b.distance ? 0.75 : 1.3);
    // Esquerda de quem corre: (tz, -tx).
    const base = positions.length / 3;
    for (const [side, v] of [[1, 1], [-1, 1], [1, 0], [-1, 0]]) {
      positions.push(b.x + b.tz * side * (b.width / 2), b.y + foot + v * height, b.z - b.tx * side * (b.width / 2));
      uvs.push((column + (side > 0 ? 0.004 : 0.996)) / 2, 1 - (row + (v ? 0.004 : 0.996)) / 4);
    }
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Brilho próprio leve: precisa ser lida na sombra e de longe.
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.7, side: 2 }));
  mesh.name = 'placas';
  return mesh;
}
