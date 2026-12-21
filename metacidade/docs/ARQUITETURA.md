# MetaCidade — do protótipo ao produto real

## 1. Partes do sistema
1. **App VR** (este protótipo; versão final provavelmente em Unity ou Unreal para visual realista).
2. **Servidor do jogo**: contas, dono de cada terreno, construções, catálogo, pedidos, multiplayer.
   A interface `MarketApi` (`src/market/api.ts`) já separa o jogo do "servidor": hoje grava no navegador;
   na versão real cada método vira uma chamada HTTPS.
3. **Pagamentos**: Pix e cartão por um provedor (ex.: Mercado Pago, Pagar.me, Stripe). O servidor confirma
   o pagamento antes de entregar o terreno ou criar o pedido — o app nunca decide isso sozinho.
4. **Integração das lojas**: cada empresa cadastra um endpoint (webhook). Quando alguém compra, o servidor
   envia o pedido (produto/SKU, quantidade, valor, endereço) assinado; a loja responde com o status
   (recebido, despachado, entregue). Conectores prontos para plataformas (Shopify, VTEX, Nuvemshop…) ajudam
   lojas menores. Grandes empresas (Amazon etc.) só entram por parceria comercial — não há como "ligar" ao
   sistema delas sem acordo.

## 2. Pontos que precisam de atenção antes de cobrar dinheiro real
- **Regras da loja da Meta**: itens digitais (como o terreno) vendidos dentro de app da Meta Horizon Store
  em geral precisam usar o sistema de compra da Meta, que cobra comissão; bens físicos podem usar pagamento
  próprio. Uma versão web (WebXR, como este protótipo) não passa pela loja. Confirme as políticas atuais.
- **Jurídico (Brasil)**: termos de uso deixando claro que o terreno é um direito de uso digital; não prometer
  valorização (pode virar oferta de investimento regulada pela CVM); Código de Defesa do Consumidor e
  responsabilidade de marketplace; nota fiscal; LGPD para CPF e endereço. Fale com um advogado.
- **Segurança**: verificação das empresas vendedoras (CNPJ, KYC), moderação de construções, antifraude,
  reembolso e chargeback.

### Arquivos enviados pelos lojistas
- Hoje os modelos e imagens são validados e guardados só no navegador. Na versão real: upload para um armazenamento (S3/R2) com CDN, validação de novo no servidor (formato, tamanho, triângulos), conversão automática para GLB comprimido (Draco/meshopt + texturas KTX2) e versões leves para distância.
- Moderação de conteúdo (imagens e modelos) antes de aparecerem para todos.
- Logos e marcas: verificar que quem envia é dono da marca (documento/CNPJ ou contato oficial) para evitar lojas falsas de marcas famosas.
- O plano (Básico/Premium) precisa ser verificado no servidor; o cliente só mostra.

### Anúncios do Shopping
- Na versão real, o servidor guarda os anúncios, confere que quem anuncia é dono do terreno, cobra o espaço e envia a lista para todos os jogadores (hoje fica só no navegador de quem anunciou).
- Moderação de texto e logo antes de publicar, regras do CONAR/CDC para publicidade (nada enganoso, sem marca de terceiros) e nota fiscal do serviço de anúncio.

## 3. Próximos passos sugeridos
1. Visual realista (modelos 3D e texturas PBR profissionais; provavelmente Unity + Quest).
2. Servidor com contas e banco de dados; multiplayer para ver outros jogadores.
3. Pagamento real em ambiente de testes (sandbox) do provedor escolhido.
4. Webhook de pedidos + painel web para lojistas cadastrarem catálogo em massa (planilha/API),
   em vez de colocar produto por produto no VR.
