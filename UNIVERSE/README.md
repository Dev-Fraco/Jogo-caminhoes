# UNIVERSE

Simulador de exploração espacial em primeira pessoa. JavaScript, Three.js e WebGL 2. Etapa 2 de 7: Terra e Lua completas.

```
npm install
npm run dev        # abre na rede local; o celular pode acessar pelo IP mostrado
npm test           # coordenadas, efemérides, voo, streaming
npm run test:e2e   # navegador real; requer Playwright
```

**Primeiro voo:** `G` (ou *Iniciar contagem regressiva*) faz o lançamento completo; qualquer comando de voo assume os controles. Para decolar sem contagem, segure `R` (ou *Subir*). Depois, escolha *Orbital* (`2`), aponte para cima, acelere com `W`. Fora da atmosfera, `F` alinha à Lua e `4` libera o regime relativístico. A nave freia sozinha ao se aproximar.

`V` alterna a vista (no lançamento, câmeras externas ou cabine) e `M` liga e desliga o som. `5` liga a dobra a 5× a luz (ficção), `N` mostra ou esconde os nomes dos astros e buracos de minhoca.

**Onde o relevo é mais fino:** Alcântara, Cabo Canaveral, Andes (Aconcágua, Huascarán), Himalaia, Alpes, Rio, Kilimanjaro, Grand Canyon e Fuji; na Lua, Tycho, Copérnico, Apollo 11, 15 e 17, Orientale, Tsiolkovsky e Shackleton.

Parâmetros: `?q=economico|alto|ultra`, `?perf`, `?utc=2026-12-22T03:00:00Z`, `?local=kennedy`.

Documentação: [arquitetura](docs/ARQUITETURA.md) · [plano](docs/PLANO.md) · [decisões](docs/DECISOES.md) · [dados e licenças](docs/DADOS.md)
