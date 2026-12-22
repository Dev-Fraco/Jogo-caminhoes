/**
 * Anéis. Saturno: perfil de cor e opacidade de imagem (assets/planets/saturn-ring.webp).
 * Urano e Netuno: raio, largura e opacidade de cada anel — NASA NSSDC, Uranian/Neptunian Rings Fact Sheet.
 * Os anéis de Júpiter existem, mas têm opacidade de ~1e-6: a olho nu não se veem, e por isso não são desenhados.
 */
const km = 1e3;
export const RINGS = Object.freeze({
  saturn: { inner: 74_500 * km, outer: 140_220 * km, tone: [1.0, 0.95, 0.86], texture: 'saturn-ring' },
  // [raio, largura, opacidade]
  uranus: { inner: 41_000 * km, outer: 51_600 * km, tone: [0.055, 0.052, 0.050], bands: [[41_837, 2, 0.3], [42_234, 3, 0.4], [42_571, 3, 0.4], [44_718, 8, 0.4], [45_661, 8, 0.35], [47_176, 2, 0.4],
    [47_627, 3, 0.7], [48_300, 6, 0.5], [51_149, 58, 0.75]] },
  neptune: { inner: 40_900 * km, outer: 63_200 * km, tone: [0.06, 0.055, 0.05], bands: [[41_900, 2000, 1e-4], [53_200, 110, 0.003], [55_200, 4000, 1e-4], [62_933, 50, 0.0045]] },
});
/** Perfil radial RGBA8 de anéis dados em faixas; faixas finas guardam a opacidade média da amostra. */
export function ringProfile({ inner, outer, bands }, width = 4096) {
  const data = new Uint8Array(width * 4).fill(255), step = (outer - inner) / width / km;
  for (let i = 0; i < width; i++) {
    const r0 = inner / km + i * step, r1 = r0 + step;
    let a = 0;
    for (const [r, w, op] of bands) a += (op * Math.max(0, Math.min(r1, r + w / 2) - Math.max(r0, r - w / 2))) / step;
    data[i * 4 + 3] = Math.round(255 * Math.min(1, a));
  }
  return { data, width };
}
