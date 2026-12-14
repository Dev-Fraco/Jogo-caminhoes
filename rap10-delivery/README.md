# Rap10 Delivery (versão 0.4 — protótipo)

Central de entregadores do Rap10. Os restaurantes continuam recebendo os pedidos nas plataformas (iFood, 99Food,
aiqfome, WhatsApp…) e usam o app só para **chamar um entregador**: informam o endereço de entrega (uma ou várias
paradas na mesma rota) e o valor. React + TypeScript + Vite.

## Rodar
```
cd rap10-delivery
npm install
npm run dev     # http://localhost:5173
npm test
```

## Acessos de demonstração (senha 1234)
| Login | Perfil |
|---|---|
| `adm` | ADM (desenvolvedor) — vê e controla tudo |
| `dono` | Dono do Rap10 |
| `lanchonete`, `pizzaria`, `acai` | Restaurantes |
| `carlos`, `joao` | Entregadores |

Dica: cada aba do navegador pode estar logada com um perfil diferente: abra o restaurante numa aba e o entregador em outra para ver a corrida andar.

## Como funciona uma corrida
1. **Restaurante** toca em *Chamar entregador*: endereço e bairro (o valor vem da tabela do Rap10) e se o
   entregador precisa cobrar do cliente (dinheiro com troco, maquininha ou Pix). Pode pôr várias entregas na mesma rota
   e dizer quando o pedido fica pronto. Cliente, nº do pedido e referência são opcionais.
2. **Entregadores online** recebem a chamada com alerta sonoro e veem quanto vão ganhar. O primeiro que aceita fica com ela.
3. Entregador vai ao restaurante → *Peguei os pedidos* → entrega cada parada (*Entreguei*). Tem mapa de cada endereço,
   rota completa no Google Maps, botão de WhatsApp e ligar para o cliente. Pode *desistir* antes de coletar.
   Cada endereço tem botões **Maps** e **Waze**, que abrem o app já navegando até lá (rua + bairro + cidade).
4. **Dono** acompanha tudo ao vivo, pode escolher/trocar o entregador, cancelar e mandar a corrida pelo WhatsApp.

## O que cada perfil faz
**ADM (desenvolvedor)** — tudo do dono, mais: usuários (criar, bloquear, trocar senha/perfil), *Entrar como* qualquer
usuário para dar suporte, registro de ações, backup/restauração, apagar corridas, resetar demonstração.

**Dono do Rap10** — painel ao vivo; chamar entregador por um restaurante; lista de corridas com filtros e planilha;
cadastro de restaurantes e entregadores com **usuário e senha criados pelo dono** (senha gerada na hora e enviada
pelo WhatsApp), tabela de preços por bairro e valor mínimo;
relatórios por período; alterar valores de qualquer corrida; configurações (forma de pagamento do entregador,
para onde vai o valor cobrado dos clientes, pausar chamadas, cidade do mapa).

**Restaurante** — chamar entregador, acompanhar corridas em andamento (com nome e WhatsApp do entregador),
cancelar antes da coleta, histórico das corridas. Não altera valores, dados nem senha.

**Entregador** — online/offline, chamadas disponíveis, minhas corridas, ganhos e dinheiro em mãos.

## Valores (só o dono do Rap10 e o ADM mexem)
- **Preço da entrega por bairro** (aba *Bairros e preços*): já vem com os bairros e distritos de Quixadá.
  O dono escolhe "Saindo de" (o bairro onde está o restaurante) e coloca o preço para entregar em cada bairro.
  Ordem usada: preço específico daquela origem → valor padrão do bairro de destino → **valor mínimo**.
- **Valor mínimo por entrega:** ajustável na mesma aba. Nenhuma entrega sai por menos.
- O restaurante só escolhe o bairro de entrega; o valor aparece travado. Dono/ADM podem mudar o valor de qualquer
  corrida em *Alterar valores*.
- **Pagamento do entregador:** em *Configurações* o dono escolhe a forma, e pode mudar quando quiser:
  - definir em cada corrida (padrão, enquanto o Rap10 não decide);
  - porcentagem do valor da corrida;
  - valor fixo por entrega;
  - valor fixo por corrida;
  - valor da entrega menos uma taxa fixa do Rap10 por entrega.
  A regra é aplicada quando a corrida é chamada. Mudar a regra depois não altera corridas antigas, e o dono/ADM
  pode ajustar o valor de qualquer corrida. Enquanto não houver valor, o entregador vê "a definir pelo Rap10".
- **Valores cobrados dos clientes** (dinheiro, maquininha, Pix): o dono escolhe se o entregador devolve ao
  restaurante ou repassa ao Rap10. No segundo caso, o relatório mostra o saldo de cada restaurante
  (quanto deve ao Rap10 ou quanto tem a receber).
- Lucro do Rap10 = valor das corridas − pagamento dos entregadores.

## IMPORTANTE: limite desta versão
Os dados ficam salvos **no próprio aparelho** (localStorage). Serve para testar e mostrar o app, mas o
entregador num celular **não** vê a chamada feita no celular do restaurante. Para uso real o próximo passo é ligar
um servidor online (recomendado: Supabase — banco + login + tempo real, plano grátis). Só o arquivo
`src/store.ts` muda; as telas continuam as mesmas. As senhas também passam a ficar protegidas no servidor.

## Estrutura
- `src/types.ts` — formato dos dados (restaurantes, entregadores, bairros, corridas…)
- `src/logic.ts` — regras: status da corrida, valores, relatórios, links de WhatsApp/mapa/rota
- `src/store.ts` — onde os dados são salvos (trocar aqui pelo servidor)
- `src/seed.ts` — dados de demonstração
- `src/ui/` — telas de cada perfil
- `tests/` — testes das regras e do fluxo completo de uma corrida

## Gerar APK
- **Pelo GitHub (sem instalar nada):** todo envio para o GitHub que mexe em `rap10-delivery/` gera o APK sozinho
  (aba *Actions* → *Rap10 Delivery (APK)*). O arquivo `Rap10-Delivery.apk` aparece em *Releases*.
- **No PC:** `npm run sync:android` e abra a pasta `android/` no Android Studio.
- O APK é de teste (debug). Para a Play Store é preciso gerar um AAB assinado com a sua chave.
