# Fotos para 3D

App separado que transforma várias fotos (ou um vídeo) do mesmo objeto em um modelo 3D com textura, em `.glb`. No navegador tudo roda no aparelho; no app Android há também um modo com IA na internet.

```
(cd ../motor && npm install)   # o cálculo e o visualizador vêm de ../motor/src/scan e ../motor/src/engine
npm install
npm run dev
npm run build                  # gera dist/: a página, recorte.js e a pasta ia/ (57 MB)
```

- `src/cutout.ts`, `public/recorte.js`: IA que tira o fundo (ISNet, 44 MB), em trabalhadores separados.
- `scripts/ia.mjs`: baixa a IA para `public/ia` (fora do git) e confere o arquivo. Roda sozinho em `dev` e `build`.
- `../motor/src/scan/round.ts`: latas, garrafas e potes, com rótulo desenrolado. O resto usa `reconstruct.ts`.
- `src/App.tsx`: as três telas (início, fotos, modelo).
- `src/viewer.ts`: visualizador 3D.
- `src/library.ts`: modelos guardados neste navegador e download.

Os testes do cálculo ficam em `../motor/tests/scan.test.ts` e `round.test.ts`.

A página precisa ser aberta por um servidor (`npm run dev`): direto do arquivo a IA não carrega e o recorte volta a ser por cor.

## Aplicativo Android

O mesmo código dentro de um app (Capacitor), em `android/`, com o modo **Criar com IA**: uma foto (ou até 4) vira um objeto inteiro. A IA roda no Hugging Face (`src/cloud.ts`): TRELLIS.2 com a conta gratuita da pessoa, TRELLIS sem conta. A chave é digitada no app e fica só no aparelho; nunca coloque uma no código.

```
npm run apk    # precisa de Java 21 e do Android SDK (ANDROID_HOME); sai em android/app/build/outputs/apk/debug
```

- `android/…/Isnet.java`, `RecortePlugin.java`: recorte nativo com vários núcleos (no teste em computador, 4 núcleos levaram 1,1 s por passada e 1 núcleo, 4,4 s).
- `src/native.ts`: salvar em Documentos, compartilhar, botão voltar.
- `scripts/icone.cjs`: redesenha o ícone e a tela de abertura.

## A equipe dentro do app

Ao receber as fotos o app trabalha sozinho até o 3D. As regras ficam em `src/team.ts` e a ordem do trabalho em `add` e `make` (`src/App.tsx`):

- 6 estuda nitidez e luz; 1 recorta; 4 dá nota ao recorte, troca o método ruim e tira do 3D foto de outro objeto.
- 2 monta; 5 confere e refaz sem a foto que destoa, se melhorar; 7 aponta vãos na volta; 3 aplica as cores; 8 guarda o que costuma ganhar.
- Capturas de tela têm recorte próprio (`motor/src/scan/screen.ts`): com 4 ou mais da mesma tela, compara uma com a outra para achar o fundo.

## Forma da IA com as cores das fotos

Na ordem "Criar com a IA da internet", a IA cria a forma e, com 6 fotos ou mais em volta, o app a encaixa nos contornos (`motor/src/scan/fit.ts`) e pinta com as fotos de verdade (`paint.ts`; quem junta tudo é `dress.ts`). Se a forma não combinar com as fotos, fica o modelo como a IA criou.

## Pessoa para jogo

Na ordem "Automático", se as fotos mostram alguém de pé, de corpo inteiro, o app faz um personagem com esqueleto e animações (parado, andar, acenar). Roda no aparelho, sem internet.

- `src/people.ts` fala com o trabalhador `src/gente/worker.ts`; `src/gente/modelar.ts` tem a ordem das contas e roda também em Node, para testes.
- `olhar.ts`, `rosto.ts`: juntas, pele, roupa e rosto em cada foto (MediaPipe). `corpo.ts`, `contorno.ts`: pose por foto, proporções e contorno. `cabeca.ts`: rosto, barba e cabelo com poucas fotos. `retrato.ts`: com fotos em toda a volta, refaz cabeça, cabelo em camadas e pele usando todas elas. `roupa.ts`, `calcado.ts`: roupa e calçado. `pintura.ts`: cores das fotos sem a luz delas. `animar.ts`, `montar.ts`: animações e `.glb`.
- `aberto/`: código de terceiros (MIT), modificado; licenças em `aberto/LICENSES.md`. `scripts/gente.mjs` baixa as IAs para `public/gente` (fora do git, cerca de 45 MB).
- `src/anima.ts` toca as animações no visualizador.

Regras: o personagem sai sempre vestido, e marca pequena no pano (logotipo) não entra.
Fotos: 8 a 12 em volta, da cabeça aos pés, braços um pouco abertos e uma de frente com o rosto claro. Limites: precisa do rosto de frente; saia, vestido, casaco aberto, boné e cabelo comprido solto saem simplificados ou errados; sem a altura, usa uma média.

## Moto para jogo

Na ordem "Automático", se uma foto mostra duas rodas de lado, o app não copia a superfície das fotos: molda uma moto pronta, de peças separadas, no contorno e nas cores da foto. Roda no aparelho, sem internet.

- `../motor/src/scan/moto.ts`: acha as rodas, descobre para que lado está a frente e deforma a moto-base até o contorno bater.
- `../motor/src/scan/moto-cor.ts`: mede a cor de cada peça e pinta. Se os desenhos da foto são os da moto-base, usa os dela; senão, copia os da foto em tintas lisas.
- `src/bike.ts`: escolhe as fotos (lado, outro lado, largura) e grava o `.glb`.
- `public/moto/`: a moto-base (`moto.glb` em "Mais detalhe", `moto-leve.glb` no normal), a sombra dos cantos e `molde.json`, com o que a foto de referência mostrava em cada peça. Os `.glb` saem de `modelos/moto/fonte`, com o número da peça em cada ponto (`_PECA`).

Limite: toda moto sai com as peças da moto-base (motor à mostra, tanque alto, guidão reto). Esportiva carenada, custom, trail e scooter ficam só parecidas.
Testes em `../motor/tests/moto.test.ts`.
