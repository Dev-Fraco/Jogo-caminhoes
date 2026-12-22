# UNIVERSE

Simulador de exploração espacial em primeira pessoa. JavaScript, Three.js e WebGL 2. Etapa 5 de 7: Sistema Solar, 17 sistemas estelares, 4 buracos negros, nebulosas, galáxias, nave caminhável, mapa, ORION e modo VR.

```
npm install
npm run dev        # abre na rede local; o celular pode acessar pelo IP mostrado
npm test           # coordenadas, efemérides, voo, streaming
npm run test:e2e   # navegador real; requer Playwright
```

**Primeiro voo:** `G` (ou *Iniciar contagem regressiva*) faz o lançamento completo; qualquer comando de voo assume os controles. Para decolar sem contagem, segure `R` (ou *Subir*). Depois, escolha *Orbital* (`2`), aponte para cima, acelere com `W`. Fora da atmosfera, `F` alinha à Lua e `4` libera o regime relativístico. A nave freia sozinha ao se aproximar.

`V` alterna a vista (no lançamento, câmeras externas ou cabine) e `M` liga e desliga o som. `5`, `6` e `7` ligam a dobra a 5, 50 e 500 vezes a luz (ficção), `N` mostra ou esconde os nomes dos astros e buracos de minhoca.

`L` levanta da poltrona para andar pela nave (`W A S D`, `Shift` para correr) e senta de volta perto dela. `Tab` abre o mapa. `O` abre a ORION: peça “leve-me a Saturno”, “onde estou?” ou “quanto pesa 70 kg em Marte?”.

**Missão em Marte:** no mapa, escolha *Robô e amostras em Jezero*, viaje e paire a menos de 130 m. `J` (ou o botão dourado) manda o drone buscar cada tubo e, no fim, iça o robô. Depois acople na *Estação Espacial Internacional* e entregue tudo, também com `J`.

**Dentro da nave:** com `L`, ande até o filtro de ar (sala comum), o computador, o reator, o telescópio ou a estante de amostras (laboratório), e use `J`.

**Outras estrelas:** `B` abre a lista. A escolha define aonde leva a *boca estelar*, a 520 mil km da Terra. Voe para dentro dela: a travessia dura de 15 s a 1 min, conforme a distância. O diário anota os sistemas visitados.

**Resumos:** a aba no canto superior esquerdo (ou `I`) explica o lugar e a situação do momento: astro, estrela, galáxia, buraco de minhoca ou velocidade. Por dentro dá para consultar todos os assuntos.

**Jogar pela internet:** https://dev-fraco.github.io/Jogo-caminhoes/universe/ (montado por `.github/workflows/pages.yml`, disparado deste ramo).

**Imagem preta no visor?** Ao sair do VR, escolha “usar modo compatível” (ou abra com `?vr=compativel`).

**Meta Quest 3:** abra o endereço acima no Navegador do visor e toque em *Jogar em VR*. Manche direito guia, esquerdo dá potência (e inclina); aperto esquerdo sobe, direito desce; gatilho esquerdo freia. `X` abre o painel (destinos, estrelas, ORION), o gatilho direito escolhe e, com o painel fechado, faz a ação do momento; `A` alinha, `B` troca o destino, `Y` liga a dobra. Apertar o manche esquerdo levanta ou senta; apertar o direito recentraliza a vista. Em desenvolvimento, com o visor no cabo USB: `npm run dev`, `adb reverse tcp:5173 tcp:5173` e `http://localhost:5173` no visor.

**Onde o relevo é mais fino:** Alcântara, Cabo Canaveral, Andes (Aconcágua, Huascarán), Himalaia, Alpes, Rio, Kilimanjaro, Grand Canyon e Fuji; na Lua, Tycho, Copérnico, Apollo 11, 15 e 17, Orientale, Tsiolkovsky e Shackleton; em Marte e Mercúrio, os recortes de `tools/regions.json`.

Parâmetros: `?q=economico|alto|ultra`, `?perf`, `?utc=2026-12-22T03:00:00Z`, `?local=kennedy`.

Documentação: [arquitetura](docs/ARQUITETURA.md) · [plano](docs/PLANO.md) · [decisões](docs/DECISOES.md) · [dados e licenças](docs/DADOS.md)
