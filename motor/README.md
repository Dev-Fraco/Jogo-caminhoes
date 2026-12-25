# Boleia Engine

Motor gráfico 3D com editor, no estilo da Unity, que roda no navegador (computador e celular). Fica separado do Vida Real FC: nada aqui entra no app do jogo.

```
cd motor
npm install
npm run dev     # abre o editor
npm test        # testes do motor
npm run build   # gera dist/index.html, um arquivo só
```

## O que tem
- **Desenho** (WebGL 2, próprio): PBR, sombras em 2 cascatas, céu com nuvens e estrelas, neblina, bloom, luzes de ponto e holofote (as 8 mais próximas), partículas, transparência, desenho por instância.
- **Editor**: Hierarquia, Inspetor, Cena com alças de mover/girar/escalar, Projeto, Script, Console, desfazer/refazer, prefabs, salvamento automático no navegador.
- **Física**: cannon-es. Corpo rígido, colisores, gatilhos, engate e veículo com suspensão.
- **Scripts** em JavaScript, com campos no Inspetor por `param('nome', valor)`.
- **Importação**: `.glb` estático sem compressão e imagens.

## Pastas
- `src/engine/`: o motor, sem dependência da interface. `components.ts` lista os componentes; `renderer.ts` e `shaders.ts` desenham; `physics.ts` liga a cena ao cannon-es; `engine.ts` junta tudo.
- `src/editor/`: a interface (React).
- `src/samples/`: cenas de exemplo.

## Convenções
Metros, quilos e segundos. Y para cima, frente = -Z, ângulos em graus.

## Ainda não tem
Animação de personagens (esqueletos), som, interface de jogo além de textos na tela, sombras de luzes de ponto e exportação de jogo pronto.
