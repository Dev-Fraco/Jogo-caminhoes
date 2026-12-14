/**
 * Fundo decorativo "de mapa" (ruas, avenidas, açude e praças) gerado uma vez em SVG.
 * Não é um mapa real — dá o clima de app de entrega sem depender de internet nem de serviço pago.
 * A navegação de verdade abre no Google Maps / Waze.
 */

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function build(): string {
  const W = 600;
  const H = 1100;
  const r = rng(10);
  const parts: string[] = [];
  parts.push(`<rect width="${W}" height="${H}" fill="#0c0d10"/>`);

  // água (açude) e áreas verdes
  parts.push(`<path d="M-40 760 C 60 700 170 720 230 790 S 330 930 250 990 S 40 1060 -40 1000 Z" fill="#0d1620"/>`);
  parts.push(`<path d="M430 60 C 500 40 640 70 640 150 S 560 260 470 230 S 380 90 430 60 Z" fill="#0d1620"/>`);
  for (const [x, y, w, h] of [[300, 330, 90, 70], [80, 180, 70, 90], [420, 610, 110, 80], [330, 900, 80, 60]]) {
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#0e1512"/>`);
  }

  // ruas pequenas: grade levemente torta, com falhas
  const minor: string[] = [];
  const step = 46;
  for (let x = -200; x < W + 200; x += step) {
    if (r() < 0.18) continue;
    const j = (r() - 0.5) * 10;
    minor.push(`M${x + j} -50 L${x + 160 + j} ${H + 50}`);
  }
  for (let y = -100; y < H + 100; y += step) {
    if (r() < 0.18) continue;
    const j = (r() - 0.5) * 10;
    minor.push(`M-50 ${y + j} L${W + 50} ${y - 90 + j}`);
  }
  parts.push(`<path d="${minor.join(' ')}" stroke="#17191e" stroke-width="7" fill="none"/>`);

  // avenidas principais
  const majors = [
    `M-40 420 C 120 380 260 470 380 430 S 560 360 660 400`,
    `M170 -40 C 200 200 140 380 210 560 S 320 860 290 1140`,
    `M-40 980 C 160 900 420 960 660 820`,
    `M520 -40 C 470 200 560 420 480 640 S 420 900 470 1140`,
  ];
  for (const d of majors) {
    parts.push(`<path d="${d}" stroke="#202329" stroke-width="16" fill="none" stroke-linecap="round"/>`);
    parts.push(`<path d="${d}" stroke="#2a2e35" stroke-width="2" fill="none" stroke-dasharray="14 14"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${parts.join('')}</svg>`;
}

export const MAP_BG = `url("data:image/svg+xml,${encodeURIComponent(build())}")`;
