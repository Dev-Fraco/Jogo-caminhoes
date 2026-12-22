# Dados, fontes e licenças

| Dado | Fonte | Situação e licença |
|---|---|---|
| Posições de Sol, planetas e Lua | `astronomy-engine` 2.1.19 (VSOP87, ELP; precisão declarada ~1′) | MIT |
| GM | JPL DE440 (Park et al. 2021) | dado público |
| Raios, albedos | IAU WGCCRE; NASA NSSDC | dado público |
| Rotação | IAU WGCCRE via `astronomy-engine`; Terra por tempo sideral | — |
| Estrelas (5.080, até magnitude 6) | Yale Bright Star Catalogue, 5ª ed. (V/50), via `@johnmorrisdotca/hoshi-stars` 1.3.0; paralaxes do catálogo de Yale (I/238A). This work made use of the VizieR catalogue access tool, CDS, Strasbourg | pacote MIT; catálogo público, com crédito |
| Terra: dia, noite, água, relevo | NASA Blue Marble / Black Marble, via `three-globe` 2.45.7 | imagens públicas; pacote MIT |
| Terra: nuvens | `three-globe` 2.45.7, que credita `turban/webgl-earth` | **confirmar a origem antes de publicar em loja** |
| Lua | NASA SVS CGI Moon Kit (LROC), via `wakusei-planets` 1.4.0 | domínio público |
| Atmosfera da Terra | Hillaire 2020; Bruneton & Neyret 2008 | coeficientes publicados |
| Centro galáctico | Reid & Brunthaler 2004; GRAVITY 2019; Bennett & Bovy 2019 | valores publicados |
| Fonte B612 | Airbus / PolarSys | SIL OFL 1.1 |

## Validação contra a NASA JPL Horizons
40 vetores (10 astros, 4 datas entre 2026 e 2030) em `tests/fixtures/horizons.json`, baixados por `tools/fetch-horizons.mjs`.
Maior erro angular visto do Sol: 17″ (Saturno). Em distância: Terra ~1.500 km, Marte ~3.200 km, Netuno ~334.000 km.
Basta para ver e navegar. Para luas e asteroides (etapa 3), as posições virão da própria Horizons.

## Categorias
`real-confirmado`, `real-incompleto`, `procedural` e `ficticio` (`src/data/categories.js`). No catálogo de estrelas, só 366 das 5.080 têm paralaxe com erro ≤ 20%; as demais ficam como incompletas, com direção e brilho confiáveis, mas distância não.

## O que é procedural ou ilustrativo
Textura e microrrelevo do solo abaixo de ~10 km; crateras pequenas da Lua; a arquitetura da plataforma; a nave e sua propulsão.

## Aviso para uso comercial
Hipparcos e Tycho são distribuídos pela ESA sob CC BY-NC 3.0 IGO (não comercial). Confira também os termos do Gaia antes de incluí-lo num jogo com anúncios ou vendas. Nada dessas missões está no jogo hoje.

## Regerar os arquivos
`node tools/build-stars.mjs` e `python3 tools/build-textures.py` (instruções no cabeçalho).
