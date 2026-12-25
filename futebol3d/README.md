# Vida Real FC 3D

Campo oficial (105 x 68 m), 22 atletas, trio de arbitragem, 84 animações, 40 jogadas e cenas de regra em JavaScript com three.js. Sem etapa de build.

    python3 -m http.server 8123   # dentro desta pasta; abra http://localhost:8123

## Arquivos

- `js/campo.js`: gramado (shader), linhas, gols, redes e bola
- `js/estadio.js`: arquibancada, torcida, placas e céu
- `js/atletas.js`: corpo, shaders de pele e tecido, animação (inércia, molas, pés travados, rosto)
- `js/cabelo.js`: cabelo, barba e sobrancelha em fios; penteados em `ESTILOS`; física por mechas-guia
- `js/tecido.js`: física da camisa e do calção
- `js/bola.js`: física e previsão da trajetória da bola
- `js/partida.js`: condução por toques, domínio, passe, desarme, goleiro e laço da partida
- `js/controle.js`: jogador humano: recepção presa à bola, comando guardado, força, pressão, troca, apoio dos companheiros, fôlego e dificuldade
- `js/som.js`: torcida, chute, apito e gol gerados na hora, sem arquivos de áudio
- `js/tatica.js`: 4-3-3, campo de visão, escolha do passe e catálogo de jogadas (`JOGADAS`)
- `js/regras.js`: impedimento, faltas, vantagem, cartões, pênalti, mão, recuo, reinícios, tempos e disputa de pênaltis
- `js/visao.js`: cone de visão, linha do passe, ponto de encontro, cartões e bandeiras
- `js/main.js`: times, luzes, câmeras, galeria e controles
- `assets/*.bin`: dados compactados com gzip
- `tools/`: scripts Python que geraram os dados. Precisam dos arquivos de origem (pacote npm `ara3d-data` e capturas de movimento e esqueletos do FineVideo), que não estão no repositório.

## APK Android

    ANDROID_SDK=/caminho/do/sdk android/montar.sh saida.apk

Precisa de `platforms;android-35`, `build-tools;35.0.0` e JDK 11 ou mais novo. O aplicativo (`com.vidareal.fc3d`) leva todos os arquivos dentro dele e funciona sem internet. A chave padrão é a de teste do repositório; use `CHAVE` e `SENHA` para outra e aumente `VERSAO` a cada entrega.

## Créditos e licenças

- Movimentos: 100STYLE, Ian Mason et al., CC BY 4.0 (adaptados). A atribuição é obrigatória.
- Movimentos: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217." Os dados de captura não podem ser revendidos diretamente.
- Condução, dribles, domínio, toques, bote e chute colocado: poses 3D de `EmpathicRobotics/FineVideo-Phase2-3DPose` (Apache 2.0), extraídas de vídeos de treino em Creative Commons no YouTube (5fv2NnzFmKA, 6m3cQucR2i4, cVfX8dPOpKs, VzPCZhY0uk8, roOlhQHvi1M, u9SAJNqbtSU), adaptadas. `tools/obs.py` acha os gestos com o pé e `tools/video.py` leva o movimento para o esqueleto do jogo.
- Corpos, pele, olhos e chuteiras: MakeHuman, CC0. Céu: Poly Haven, CC0. three.js: MIT (`vendor/LICENSE`).
- Fontes Barlow e Barlow Condensed: SIL Open Font License (`assets/fontes/LICENSE.txt`).
