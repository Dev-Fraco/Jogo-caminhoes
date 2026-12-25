# Vida Real FC 3D

Campo oficial (105 x 68 m), 22 atletas, árbitro e 55 animações em JavaScript com three.js. Sem etapa de build.

    python3 -m http.server 8123   # dentro desta pasta; abra http://localhost:8123

## Arquivos

- `js/campo.js`: gramado (shader), linhas, gols, redes e bola
- `js/estadio.js`: arquibancada, torcida, placas e céu
- `js/atletas.js`: corpo, shaders de pele e tecido, animação (inércia, molas, pés travados, rosto)
- `js/cabelo.js`: cabelo, barba e sobrancelha em fios; penteados em `ESTILOS`; física por mechas-guia
- `js/tecido.js`: física da camisa e do calção
- `js/partida.js`: bola, IA e regras
- `js/main.js`: times, luzes, câmeras, galeria e controles
- `assets/*.bin`: dados compactados com gzip
- `tools/`: scripts Python que geraram os dados. Precisam dos arquivos de origem (pacote npm `ara3d-data` e capturas de movimento), que não estão no repositório.

## Créditos e licenças

- Movimentos: 100STYLE, Ian Mason et al., CC BY 4.0 (adaptados). A atribuição é obrigatória.
- Movimentos: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217." Os dados de captura não podem ser revendidos diretamente.
- Corpos, pele, olhos e chuteiras: MakeHuman, CC0. Céu: Poly Haven, CC0. three.js: MIT (`vendor/LICENSE`).
