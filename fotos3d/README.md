# Fotos para 3D

App separado que transforma várias fotos (ou um vídeo) do mesmo objeto em um modelo 3D com textura, em `.glb`. Tudo roda no aparelho: nenhuma foto é enviada.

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
