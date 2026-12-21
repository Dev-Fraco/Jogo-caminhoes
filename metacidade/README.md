# MetaCidade (protótipo WebXR para Meta Quest)

Cidade grande só de terrenos. O jogador compra um terreno, recebe um painel de construção
e monta casa, loja ou galpão. Lojas colocam produtos 3D com preço; outros jogadores compram
e informam o endereço real de entrega; o pedido cai no sistema da loja.

## O que já existe
- Cidade 12 x 12 quadras (≈ 950 m de lado), 560 terrenos + **Lote Central** de 134 x 134 m.
- Ruas asfaltadas com faixa dupla amarela, faixas tracejadas, linha de retenção e **faixas de pedestres** em todos os cruzamentos.
- **Semáforos** em todos os cruzamentos (verde/amarelo/vermelho + semáforo de pedestres) com ondas verdes.
- 80 carros que respeitam o semáforo, param atrás do carro da frente e param para o jogador.
- **Física** (cannon-es): gravidade, pulo, subir meio-fio, colisão com postes e árvores, cones, bolas e caixas que podem ser empurrados.
- Compra de terreno, modo construção (piso, parede, vitrine, laje, prateleira, balcão, luminária, produto), produtos com preço e estoque, compra com endereço, painel de pedidos da loja.
- Funciona no Quest (controles) e no PC (teclado e mouse).

**Pagamentos e pedidos são SIMULADOS** e ficam salvos só no navegador. Ver `docs/ARQUITETURA.md` para a versão real.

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
| Construção: girar / apagar / sair | B / grip direito / Y | R / X / B, teclas 1-9 escolhem peça |
