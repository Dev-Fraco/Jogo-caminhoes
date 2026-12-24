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
- Modo fácil (padrão): um objetivo por vez, marca laranja na tela e na obra, um botão faz o serviço. Modo realista: mirar, espalhar massa, assentar e nivelar. Troca no menu Pausa.
- Imagem: suavização de bordas (MSAA e SMAA), sombra em dois níveis, oclusão, brilho, névoa com luz do sol, raios, capim em 3D e desgaste nas paredes e no asfalto. Tudo em `src/imagem.js`, `src/materiais.js` e `src/gramado.js`.
- Assentamento: pegar massa, espalhar, colocar o tijolo e nivelar. A qualidade muda o pagamento.
- Zé, o servente: faz a massa, traz no carrinho, leva tijolo, molha e limpa. A massa endurece se demorar.
- Cidade com 14 por 16 quarteirões, relevo, trânsito com semáforos, pedestres, dia, noite e chuva.
- Todas as lojas abrem: lanchonetes, padarias, mercados, farmácias, bancos, barbearias, açougues, academias, óticas, pet shops, supermercados, hotel, escola, UPA e igrejas, com móveis, produtos e atendente.
- Concessionária e oficina com 37 veículos usados: Amarok, Ranger, Saveiro, Onix, Gol quadrado, Gol bolinha, Uno, Kombi, Fan 160, Bros 160, CG 150 e outros. Cada um tem ano, km, defeitos e desgaste visível.
- Vistoria, test drive e negociação com o vendedor: oferta, desconto por defeito, troca e financiamento.
- As marcas aparecem só pelo nome e com emblema genérico. Verifique o uso das marcas antes de vender o jogo.

## Pastas

- `src/obra.js`: peças e etapas da construção. `src/projetos.js`: plantas e preços.
- `src/guia.js`: objetivos, marca e peças acesas.
- `src/cidade.js` e `src/terreno.js`: cidade e relevo. `src/trafego.js`: trânsito.
- `tools/`: scripts do Blender que geraram modelos e texturas. Têm caminhos da máquina de origem.

## Créditos

- Texturas e alguns modelos: Poly Haven (CC0).
- Corpos dos personagens: MakeHuman. Confira a licença dos arquivos base antes de uso comercial.
- Bibliotecas: three (MIT), Rapier (Apache 2.0).
