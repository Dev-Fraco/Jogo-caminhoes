# UNIVERSE

Simulador de exploração espacial em primeira pessoa. JavaScript, Three.js e WebGL 2. Etapa 1 de 7: fundação.

```
npm install
npm run dev        # abre na rede local; o celular pode acessar pelo IP mostrado
npm test           # coordenadas, efemérides, voo, streaming
npm run test:e2e   # navegador real; requer Playwright
```

**Primeiro voo:** segure `R` (ou *Subir*), escolha *Orbital* (`2`), aponte para cima, acelere com `W`. Fora da atmosfera, `F` alinha à Lua e `4` libera o regime relativístico. A nave freia sozinha ao se aproximar.

Parâmetros: `?q=economico|alto|ultra`, `?perf`, `?utc=2026-12-22T03:00:00Z`, `?local=kennedy`.

Documentação: [arquitetura](docs/ARQUITETURA.md) · [plano](docs/PLANO.md) · [decisões](docs/DECISOES.md) · [dados e licenças](docs/DADOS.md)
