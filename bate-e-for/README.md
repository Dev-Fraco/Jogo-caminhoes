# Bate e For (Meta Quest 3)

Assistente em realidade mista para o jogo de cartas Bate e For, aberto direto no navegador do Quest 3 (WebXR + Three.js). Não precisa de PC.

Projeto separado do jogo de futebol deste repositório: tudo fica nesta pasta e não entra no build do app.

## Como funciona hoje
- Tela inicial com **Entrar** (realidade mista no Quest) e **Prévia na tela** (no PC ou celular, para ver como fica).
- Na realidade mista você vê 100% o passthrough. Os objetos 3D flutuam na sua frente: jogada recomendada, cartas que já saíram, possíveis cartas de um amigo, chance na próxima compra, lixo com as cartas subindo, indicador de luz e menu.
- Aponte e aperte o gatilho (ou faça a pinça) para agarrar, mover e girar. Com as duas mãos no mesmo objeto, muda o tamanho. A alavanca do controle afasta ou aproxima o objeto agarrado. "Arrumar" no menu traz tudo de volta para a sua frente.
- O indicador de luz usa a câmera de verdade (`light.js`). Os dados do jogo ainda são de **exemplo**, até o reconhecimento das cartas ficar pronto.

## Arquivos
- `index.html`: tela inicial.
- `app.js`: cena, realidade mista (WebXR), apontar e agarrar, prévia.
- `widgets.js`: os objetos 3D e as cartas.
- `light.js`: câmera em segundo plano e medidor de iluminação.
- `rules.js`: regras do jogo (sequência, trinca, cartas de for) e cálculo da chance do for (hipergeométrica sobre as cartas que você não viu).
- `lib/three.module.min.js` e `lib/RoomEnvironment.js`: Three.js 0.170.0, copiados do npm.
- `lib/fonts/`: fonte Plus Jakarta Sans (licença OFL), do pacote @fontsource no npm.

## Rodar localmente
```
cd bate-e-for && python3 -m http.server 8000
```
