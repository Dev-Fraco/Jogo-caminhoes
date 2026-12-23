/**
 * Malha de uma zebra dentada, com base em y = 0 e comprimento em +Z a partir da origem.
 * A mesma malha serve para o desenho e para a colisão, então o que se vê é o que a roda sente.
 *
 * @param {{ width: number, length: number, height: number, ridge: number, ridgeDepth: number }} spec
 *   ridge: comprimento de cada dente; ridgeDepth: diferença de altura entre dentes vizinhos
 * @returns {{ positions: Float32Array, indices: Uint32Array, rows: number, columns: number }}
 */
export function buildKerb({ width, length, height, ridge, ridgeDepth }) {
  // Perfil transversal: sobe suave do lado da pista e termina num degrau baixo do lado de fora.
  const profile = [
    [0, 0],
    [0.3, 0.55],
    [0.65, 0.9],
    [0.95, 1],
    [1, 0],
  ];
  const teeth = Math.round(length / ridge);
  const positions = [];
  for (let t = 0; t < teeth; t += 1) {
    const h = t % 2 === 0 ? height : height - ridgeDepth;
    // Duas fileiras por dente deixam a face entre dentes vertical.
    for (const z of [t * ridge, (t + 1) * ridge]) {
      for (const [u, v] of profile) positions.push(u * width, v * h, z);
    }
  }
  const columns = profile.length;
  const rows = teeth * 2;
  const indices = [];
  for (let r = 0; r < rows - 1; r += 1) {
    for (let c = 0; c < columns - 1; c += 1) {
      const a = r * columns + c;
      const b = a + 1;
      const d = a + columns;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), rows, columns };
}
