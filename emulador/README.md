# Cartucho

Emulador de NES, Game Boy e Game Boy Color para jogar no navegador do celular. É separado do Vida Real FC e não entra no app dele.

- `index.html`, `app.js`: estante, controles de toque, jogos salvos (IndexedDB), som.
- `gb.js`: núcleo de Game Boy / Color próprio (MBC1, 2, 3 com relógio, 5).
- `vendor/jsnes.min.js`: núcleo de NES, [JSNES](https://github.com/bfirsh/jsnes) 3.1.0, licença Apache 2.0.
- `jogos-src/`: código dos três jogos originais (C, compilados com cc65). `node build.mjs` gera `jogos.js`.

Testar no computador: `npx vite emulador` na raiz do repositório.

Testes: `node tests/jogos.mjs` (depois do build), `node tests/gb.mjs <pasta com ROMs de teste>` e `node tests/app.cjs` (precisa do Playwright).

Não coloque ROMs comerciais neste repositório.
