# Mestre de Obras

Jogo de pedreiro em primeira pessoa, em uma cidade brasileira aberta. Feito com Three.js e Rapier.

## Rodar

```
npm install --legacy-peer-deps
npm run dev      # desenvolvimento
npm run build    # gera a pasta dist
```

## O que tem

- Seis obras: muro, quartinho, casa popular, casa de varanda, sobrado e casa moderna.
- Etapas: fundação, paredes, cinta ou laje, telhado, água e luz, reboco, piso, portas e janelas, pintura.
- Assentamento: pegar massa, espalhar, colocar o tijolo e nivelar. A qualidade muda o pagamento.
- Zé, o servente: faz a massa, traz no carrinho, leva tijolo, molha e limpa. A massa endurece se demorar.
- Cidade com 14 por 16 quarteirões, relevo, trânsito com semáforos, pedestres, dia, noite e chuva.
- Concessionária, posto, oficina, depósito, lanchonetes, padarias, mercados, farmácias, banco e UPA.

## Pastas

- `src/obra.js`: peças e etapas da construção. `src/projetos.js`: plantas e preços.
- `src/cidade.js` e `src/terreno.js`: cidade e relevo. `src/trafego.js`: trânsito.
- `tools/`: scripts do Blender que geraram modelos e texturas. Têm caminhos da máquina de origem.

## Créditos

- Texturas e alguns modelos: Poly Haven (CC0).
- Corpos dos personagens: MakeHuman. Confira a licença dos arquivos base antes de uso comercial.
- Bibliotecas: three (MIT), Rapier (Apache 2.0), N8AO (veja a licença do pacote).
