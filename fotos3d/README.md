# Fotos para 3D

App separado que transforma várias fotos (ou um vídeo) do mesmo objeto em um modelo 3D com textura, em `.glb`. Tudo roda no aparelho: nenhuma foto é enviada.

```
(cd ../motor && npm install)   # o cálculo e o visualizador vêm de ../motor/src/scan e ../motor/src/engine
npm install
npm run dev
npm run build                  # gera dist/index.html, um arquivo só
```

- `src/App.tsx`: as três telas (início, fotos, modelo).
- `src/viewer.ts`: visualizador 3D.
- `src/library.ts`: modelos guardados neste navegador e download.

Os testes do cálculo ficam em `../motor/tests/scan.test.ts`.
