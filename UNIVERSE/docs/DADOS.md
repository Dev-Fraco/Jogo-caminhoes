# Dados, fontes e licenças

| Dado | Fonte | Situação e licença |
|---|---|---|
| Posições de Sol, planetas e Lua | `astronomy-engine` 2.1.19 (VSOP87, ELP; precisão declarada ~1′) | MIT |
| GM | JPL DE440 (Park et al. 2021) | dado público |
| Raios, albedos | IAU WGCCRE; NASA NSSDC | dado público |
| Rotação | IAU WGCCRE via `astronomy-engine`; Terra por tempo sideral | — |
| Estrelas (5.080, até magnitude 6) | Yale Bright Star Catalogue, 5ª ed. (V/50), via `@johnmorrisdotca/hoshi-stars` 1.3.0; paralaxes do catálogo de Yale (I/238A). This work made use of the VizieR catalogue access tool, CDS, Strasbourg | pacote MIT; catálogo público, com crédito |
| Terra: relevo | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen/AWS): SRTM e GMTED2010 (USGS/NASA), ETOPO1 (NOAA), 3DEP e fontes nacionais | dados abertos, com crédito às fontes |
| Terra: cor nos recortes | ESA WorldCover, mosaico Sentinel-2 de 2021. Contém dados Copernicus Sentinel modificados | CC BY 4.0, crédito obrigatório |
| Terra: forma | WGS 84 | público |
| Ar: densidade e som | U.S. Standard Atmosphere 1976 | público |
| Lua: relevo | NASA LRO LOLA, LDEM 118 m | domínio público |
| Lua: detalhe de tom | NASA/GSFC/ASU, LROC WAC, mosaico 100 m | domínio público, com crédito |
| Falas | Piper, voz `pt_BR-faber-medium` | conjunto de dados CC0; voz sintética |
| Motores, vento, cabine | sintetizados no jogo | próprios |
| Terra: cor global e água | NASA Blue Marble Next Generation e máscara de água MODIS, via NASA GIBS (`tools/fetch-blue-marble.py`) | domínio público, com crédito à NASA EOSDIS GIBS |
| Terra: noite | NASA Black Marble, via `three-globe` 2.45.7 | imagens públicas; pacote MIT |
| Terra: nuvens | `three-globe` 2.45.7, que credita `turban/webgl-earth` | **confirmar a origem antes de publicar em loja** |
| Lua | NASA SVS CGI Moon Kit (LROC), via `wakusei-planets` 1.4.0 | domínio público |
| Atmosfera da Terra | Hillaire 2020; Bruneton & Neyret 2008 | coeficientes publicados |
| Centro galáctico | Reid & Brunthaler 2004; GRAVITY 2019; Bennett & Bovy 2019 | valores publicados |
| Fonte B612 | Airbus / PolarSys | SIL OFL 1.1 |

## Validação contra a NASA JPL Horizons
40 vetores (10 astros, 4 datas entre 2026 e 2030) em `tests/fixtures/horizons.json`, baixados por `tools/fetch-horizons.mjs`.
Maior erro angular visto do Sol: 17″ (Saturno). Em distância: Terra ~1.500 km, Marte ~3.200 km, Netuno ~334.000 km.
Basta para ver e navegar. Para luas e asteroides (etapa 3), as posições virão da própria Horizons.

## Validação do relevo
`tests/terrain.test.js` compara o relevo gravado com altitudes publicadas: Everest (8.849 m), Aconcágua (6.961 m), Mont Blanc (4.808 m), El Alto (4.061 m), Brasília e a profundidade de Tycho. Picos ficam de 30 a 150 m mais baixos porque os dados fazem a média de cada ponto.

A luz da Lua usa ~12% de refletância média: o mapa do CGI Moon Kit é realçado para visualização e foi reescalado.

## Categorias
`real-confirmado`, `real-incompleto`, `procedural` e `ficticio` (`src/data/categories.js`). No catálogo de estrelas, só 366 das 5.080 têm paralaxe com erro ≤ 20%; as demais ficam como incompletas, com direção e brilho confiáveis, mas distância não.

## O que é ficção
Os buracos de minhoca (`src/data/wormholes.js`) e a dobra a 5× a luz. Nenhum buraco de minhoca foi observado.

## O que é procedural ou ilustrativo
O relevo e a textura mais finos que os dados de cada região, inclusive as crateras pequenas da Lua; a forma e a posição exata das nuvens (o mapa usado é fixo e foi girado em longitude, não é a meteorologia do dia); o terreno aplainado em torno da plataforma; a arquitetura da plataforma e da torre; a nave, sua propulsão e os sons.

## Aviso para uso comercial
Hipparcos e Tycho são distribuídos pela ESA sob CC BY-NC 3.0 IGO (não comercial). Confira também os termos do Gaia antes de incluí-lo num jogo com anúncios ou vendas. Nada dessas missões está no jogo hoje.

## Regerar os arquivos
`node tools/build-stars.mjs` e `python3 tools/build-textures.py` (instruções no cabeçalho). Blocos de terreno: `build-earth-height.py`, `build-earth-color.py`, `build-moon.py` e, por fim, `build-terrain-index.mjs`; recortes em `tools/regions.json`. Para hospedagens com limite de arquivos, `tools/pack-terrain.mjs <build>` junta os blocos em ~90 pacotes. Falas: `build-voice.py`.
