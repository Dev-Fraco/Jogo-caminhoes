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
| Marte: relevo e cor | NASA MGS MOLA (463 m) e Viking (925 m), mosaicos USGS Astrogeology | domínio público |
| Marte: cratera Jezero | USGS Astrogeology, mosaicos de navegação do pouso da Mars 2020 (CTX 20 m e 5 m; HiRISE), `tools/build-jezero.py` | domínio público |
| Marte: grão do solo de perto | Poly Haven: dry_ground_rocks, aerial_ground_rock, rocks_ground_05 (`tools/build-ground.py`); são solos da Terra, usados só como textura | CC0 |
| Depósito Three Forks: tubos e conteúdo | NASA/JPL-Caltech, missão Mars 2020 | dado público |
| Modelos do robô Perseverance e da Estação Espacial | NASA 3D Resources, simplificados para o jogo | uso livre conforme as regras de mídia da NASA; não sugerir apoio da agência |
| Mercúrio: relevo e cor | NASA MESSENGER, DEM e MDIS (665 m), USGS Astrogeology | domínio público |
| Io, Europa, Ganimedes, Calisto, Caronte, Ceres, Vesta, Fobos | mosaicos USGS Astrogeology (Voyager, Galileo, New Horizons, Dawn, Mars Express) | domínio público |
| Mimas, Encélado, Tétis, Dione, Reia, Jápeto, Tritão, Plutão | NASA/JPL-Caltech/Space Science Institute/Lunar and Planetary Institute; Plutão: NASA/JHUAPL/SwRI; via `astraeus-data` 0.15.1 | uso livre com crédito |
| Deimos; luas de Urano (só o hemisfério sul) | USGS Astrogeology, P. Stooke (Viking); NASA/JPL/USGS, T. Becker (Voyager 2); via `wakusei-planets` 1.4.0 | domínio público |
| Júpiter: mapa | baseado em ["Jupiter"](https://sketchfab.com/3d-models/jupiter-6380860bdb4247b98b30643615c3afab), de Nestaeric; cores atenuadas | CC BY 4.0, crédito obrigatório |
| Saturno: mapa | Solar System Scope; polos de Nestaeric; cores atenuadas | CC BY 4.0, crédito obrigatório |
| Saturno: anéis | NASA/JPL/Space Science Institute, Cassini (PIA07874) | domínio público |
| Urano e Netuno: anéis | NASA NSSDC, Ring Fact Sheets | dado público |
| Órbitas das luas | ajuste próprio a vetores da NASA/JPL Horizons | dado público |
| Exoplanetas (`src/data/exoplanets.json`) | NASA Exoplanet Archive, tabela `pscomppars`, consultada em dezembro de 2026 (`tools/build-exoplanets.py`). This research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program | dado público, com crédito |
| Pares de estrelas | Alfa Centauri: Akeson et al. 2021; Sirius: Bond et al. 2017; Kepler-16: Doyle et al. 2011; Betelgeuse: Joyce et al. 2020 | valores publicados |
| Distância das estrelas do céu | paralaxe de Yale quando confiável; senão, estimativa própria pelo tipo espectral (`tools/spectral.mjs`) | ver ADR-29 |
| Estrelas fracas, até magnitude 9 (78 mil) | ESA, catálogo Hipparcos, nova redução (van Leeuwen 2007) | CC BY-NC 3.0 IGO: só uso não comercial |
| Via Láctea no céu | NASA/Goddard SVS 4851, Deep Star Maps 2020 (Gaia, Hipparcos, Tycho) | domínio público, com crédito |
| Fotos de nebulosas e galáxias | ESA/Hubble e ESA/Webb; crédito de cada uma em `src/data/deepsky.json` e no resumo dela | CC BY 4.0 |
| Buracos negros | GRAVITY 2019 e 2020; Miller-Jones et al. 2021; El-Badry et al. 2023; Event Horizon Telescope 2019 | valores publicados |
| Asteroides e transnetunianos (4.701) | NASA/JPL, elementos orbitais dos numerados (`ELEMENTS.NUMBR`) | dado público |
| Fichas da ORION e resumos (`src/data/facts.js`, `summaries.js`) | NASA Science, JPL, NSSDC, IAU; galáxias: NASA, ESA, GRAVITY 2019, Sawala et al. 2025 | redação própria |
| Atmosfera da Terra | Hillaire 2020; Bruneton & Neyret 2008 | coeficientes publicados |
| Centro galáctico | Reid & Brunthaler 2004; GRAVITY 2019; Bennett & Bovy 2019 | valores publicados |
| Fonte B612 | Airbus / PolarSys | SIL OFL 1.1 |

## Validação contra a NASA JPL Horizons
40 vetores (10 astros, 4 datas entre 2026 e 2030) em `tests/fixtures/horizons.json`, baixados por `tools/fetch-horizons.mjs`.
Maior erro angular visto do Sol: 17″ (Saturno). Em distância: Terra ~1.500 km, Marte ~3.200 km, Netuno ~334.000 km.
Basta para ver e navegar. 

Luas: `tests/moons.test.js` confere 22 órbitas com vetores da Horizons, tirados do mesmo conjunto usado no ajuste. É uma checagem do cálculo, não uma prova independente. O maior erro em todo o conjunto é de 0,48% do raio da órbita. Asteroides seguem elipses fixas a partir da época do catálogo: bom por alguns anos, sem perturbações.

## Validação do relevo
`tests/terrain.test.js` compara o relevo gravado com altitudes publicadas: Everest (8.849 m), Aconcágua (6.961 m), Mont Blanc (4.808 m), El Alto (4.061 m), Brasília e a profundidade de Tycho. Picos ficam de 30 a 150 m mais baixos porque os dados fazem a média de cada ponto.

A luz da Lua usa ~12% de refletância média: o mapa do CGI Moon Kit é realçado para visualização e foi reescalado.

## Categorias
`real-confirmado`, `real-incompleto`, `procedural` e `ficticio` (`src/data/categories.js`). No catálogo de estrelas, só 366 das 5.080 têm paralaxe com erro ≤ 20%; as demais ficam como incompletas, com direção e brilho confiáveis, mas a distância é estimada pelo tipo espectral. Os exoplanetas também são `real-incompleto`: ver ADR-28.

## O que é ficção
Os buracos de minhoca, as bocas estelares (`src/data/wormholes.js`), o túnel da travessia e a dobra a 5, 50 ou 500 vezes a luz. Também as estrelas chamadas “Farol”, pontos de observação perto das galáxias. Nenhum buraco de minhoca foi observado.

## O que é procedural ou ilustrativo
A missão de resgate, o drone e o cabo são ficção. As pedras de Marte, o lugar exato dos tubos no chão e a posição do robô ao lado deles são ilustrativos. A estação fica na órbita certa, mas não no ponto em que está no dia.

A Via Láctea vista de fora; o disco de gás dos buracos negros; as estrelas em volta de Sagitário A* e as galáxias de fundo fora da Via Láctea (posições sorteadas); as bordas das fotos de nebulosas, onde a imagem acaba. As fotos no céu estão ampliadas, e o resumo de cada uma diz quanto.

O relevo e a textura mais finos que os dados de cada região, inclusive as crateras pequenas da Lua; a forma e a posição exata das nuvens (o mapa usado é fixo e foi girado em longitude, não é a meteorologia do dia); o terreno aplainado em torno da plataforma; a arquitetura da plataforma e da torre; a nave, sua propulsão, a gravidade a bordo e os sons; as faixas de nuvens de Vênus, Urano, Netuno e Titã; o detalhe fino das nuvens de Júpiter e Saturno; as crateras pequenas das luas desenhadas como esfera; a névoa nos limbos; a cor e o desenho de todos os exoplanetas; a granulação e as manchas das estrelas vistas de perto; a orientação da órbita dos exoplanetas no céu.

## Aviso para uso comercial
Hipparcos e Tycho são distribuídos pela ESA sob CC BY-NC 3.0 IGO (não comercial). Confira também os termos do Gaia antes de incluí-lo num jogo com anúncios ou vendas. **O jogo usa o Hipparcos** nas estrelas fracas (`public/sky/stars.bin`): antes de vender o jogo ou pôr anúncios, apague esse arquivo ou troque a fonte. Sem ele, o céu volta às 5 mil estrelas de Yale.

## Regerar os arquivos
Jezero: `build-jezero.py` e `build-ground.py`. Céu profundo: `fetch-deepsky.py` e `build-sky.py`. `node tools/build-stars.mjs` e `python3 tools/build-textures.py` (instruções no cabeçalho). Blocos de terreno: `build-earth-height.py`, `build-earth-color.py`, `build-moon.py`, `build-rocky.py` e, por fim, `build-terrain-index.mjs`; recortes em `tools/regions.json`. Para hospedagens com limite de arquivos, `tools/pack-terrain.mjs <build>` junta os blocos em ~90 pacotes. Falas: `build-voice.py`. Mapas das luas: `build-maps.py`. Órbitas: `fetch-moons.py` e `fit-moons.py`. Asteroides: `build-asteroids.py`. Exoplanetas: `build-exoplanets.py`.
