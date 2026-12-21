# MetaCidade (protótipo WebXR para Meta Quest)

Cidade grande só de terrenos. O jogador compra um terreno, recebe um painel de construção
e monta casa, loja ou galpão. Lojas colocam produtos 3D com preço; outros jogadores compram
e informam o endereço real de entrega; o pedido cai no sistema da loja.

## O que já existe
- **Visual realista**: texturas fotográficas PBR (asfalto, calçada de concreto, grama), céu real com iluminação HDRI, sombras do sol, árvores feitas a partir de um modelo 3D real, postes de LED, hidrantes, lixeiras, bancos, carros 3D e semáforos de metal. Objetos longe usam versões mais leves para manter 72 fps no Quest.
- Cidade 12 x 12 quadras (≈ 950 m de lado), 560 terrenos à venda + **Lote Central** de 134 x 134 m com o Shopping.
- **Shopping MetaCidade** no Lote Central (não está à venda): prédio futurista de 3 andares com pele de vidro, brises com LED que mudam de cor, faixas de LED correndo nas lajes, cúpula de vidro com nervuras de LED, letreiros neon e praça com caminhos iluminados.
- **Painéis de publicidade**: 10 painéis (4 totens na praça, 2 telões na fachada e as 4 faces do cubo de LED do átrio), cada um com **10 anúncios** que se revezam a cada 8 segundos.
  - Só quem tem terreno comprado pode anunciar, e o anúncio divulga uma loja da própria pessoa (nome, frase, logo enviada e cor).
  - Clicar no anúncio leva até a loja. Espaço livre mostra "Anuncie aqui".
  - Regras em `src/market/ads.ts`: R$ 49,90 por 30 dias (use 0 para grátis), 1 espaço por pessoa em cada painel, espaço vencido fica livre.
- Ruas asfaltadas com faixa dupla amarela, faixas tracejadas, linha de retenção e **faixas de pedestres** em todos os cruzamentos.
- **Semáforos** em todos os cruzamentos (verde/amarelo/vermelho + semáforo de pedestres) com ondas verdes.
- 80 carros que respeitam o semáforo, param atrás do carro da frente e param para o jogador.
- **Física** (cannon-es): gravidade, pulo, subir meio-fio, colisão com postes e árvores, cones, bolas e caixas que podem ser empurrados.
- Compra de terreno, modo construção (piso, parede, vitrine, laje, prateleira, balcão, produto, modelo 3D, logo, lâmpada, LED, neon), produtos com preço e estoque, compra com endereço, painel de pedidos da loja.
- **Planos por preço do terreno** (`src/market/plans.ts`, limite em `PREMIUM_FROM_PRICE`):

  | | Básico (terreno < R$ 20.000) | Premium (terreno ≥ R$ 20.000) |
  |---|---|---|
  | Construir loja, textura própria nas paredes, logo, modelos 3D | sim | sim |
  | Lâmpadas, fitas de LED, letreiro neon | não | sim |
  | Modelos 3D | 30 (até 15 MB / 60 mil triângulos) | 300 (até 60 MB / 300 mil triângulos) |
  | Imagens (texturas e logo) | 20 (até 4 MB) | 100 (até 10 MB) |
  | Peças na construção | 1.500 | 6.000 |
- **Envio de arquivos** (PC: botão "Meus arquivos" no painel do terreno): modelos GLB/GLTF, FBX, OBJ e 3DS (medidas em cm/mm são convertidas para metros), texturas e logo em PNG/JPG/WEBP. Cada modelo enviado vira um produto à venda que pode ser colocado na loja. Por enquanto os arquivos ficam só no navegador (IndexedDB).
- Funciona no Quest (controles) e no PC (teclado e mouse).

**Pagamentos e pedidos são SIMULADOS** e ficam salvos só no navegador. Ver `docs/ARQUITETURA.md` para a versão real.

## Assets
Os arquivos em `public/assets` já estão no repositório. Para baixar de novo/ajustar: `node scripts/fetch-assets.mjs`
(Poly Haven e three.js; licenças em `public/assets/CREDITOS.md`). As árvores são "fotos" do modelo real geradas por `scripts/bake-tree.html`.

## Rodar
```
cd metacidade
npm install
npm run dev     # https://IP-DO-PC:5173  (aceite o certificado)
npm test
```
No Meta Quest: mesmo Wi-Fi do PC, abra `https://IP-DO-PC:5173` no navegador do óculos → **ENTRAR NO VR**.
Depois do merge na `main`, fica publicado em `https://<usuario>.github.io/<repo>/cidade/`.

## Controles
| | Quest | PC |
|---|---|---|
| Andar / correr | analógico esquerdo / grip esquerdo | WASD / Shift |
| Girar | analógico direito (passos de 30°) | mouse |
| Pular | A | Espaço |
| Selecionar | gatilho | clique |
| Mapa | X | M |
| Anunciar no Shopping | clique num painel de LED | clique num painel de LED ("Escrever textos" só no PC) |
| Construção: girar / apagar / sair | B / grip direito / Y | R / X / B |
| Construção: peça, item/cor, textura, pintar, tamanho | botões do painel | 1-9/0 ou Q/E, T, F, P, [ ] |
