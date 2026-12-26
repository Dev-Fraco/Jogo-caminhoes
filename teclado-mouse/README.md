# Teclado e Mouse

App Android para jogar jogos de toque com teclado e mouse ligados no celular (OTG ou Bluetooth). Os jogos são os instalados pela Play Store e rodam direto no aparelho. É um projeto separado do Vida Real FC.

## Como funciona
- `InputService` roda pelo [Shizuku](https://shizuku.rikka.app/) com a permissão do shell, sem root. Lê `/dev/input`, reserva o teclado e o mouse e envia toques com vários dedos.
- `Engine` transforma teclas e mouse em dedos: botão, analógico, mira e deslizar. Não depende do Android.
- `OverlayService` e `EditorView` mostram as teclas sobre o jogo e o editor.
- Os controles de cada jogo ficam guardados em posições de 0 a 1 da tela.

## Compilar e testar
`./gradlew assembleDebug testDebugUnitTest` (precisa do Android SDK 35). O APK sai em `app/build/outputs/apk/debug/`.

## Limites
- O Shizuku precisa ser iniciado de novo quando o celular reinicia.
- Jogos online podem proibir mapeadores nas regras e punir a conta. O app não tenta se esconder deles.
- Tocar na tela com o dedo ao mesmo tempo que se usa o teclado pode cancelar os toques.
