# Rap10 Delivery (versão 0.5 — protótipo)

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
**ADM (desenvolvedor)** — tudo do dono, mais:
- usuários: criar, bloquear, trocar senha/perfil, buscar; *Entrar como* qualquer usuário para dar suporte;
- registro de ações com filtro por usuário e exportação;
- **modo manutenção** (só o ADM entra, com mensagem personalizada);
- backup/restauração, limpar corridas antigas (mais de N dias), apagar corridas, resetar demonstração.

**Dono do Rap10**
- *Ao vivo*: corridas em andamento com filtros (sem entregador / com problema), alertas de ocorrência e de atraso,
  entregadores online com quantas corridas cada um tem, pausar/retomar chamadas com um toque.
- Chamar entregador por um restaurante; escolher/trocar o entregador; *Alterar valores*; cancelar; enviar a corrida pelo WhatsApp.
- *Corridas*: busca e filtros por status, restaurante e entregador; exportar planilha.
- *Restaurantes* e *Entregadores*: cadastro com usuário e senha criados pelo dono; entregadores ordenáveis por
  online, avaliação e entregas no mês.
- *Bairros e preços*: tabela por bairro do restaurante e valor mínimo.
- *Financeiro*: quanto cada restaurante deve e quanto pagar a cada entregador; lançar "Recebi"/"Paguei";
  cobrar/avisar pelo WhatsApp; histórico de lançamentos.
- *Relatórios* por período. *Avisos*: mensagem no topo do app de restaurantes e/ou entregadores.
- *Configurações*: forma de pagamento do entregador, destino do valor cobrado, **quem escolhe o entregador**
  (todos veem a chamada ou só o dono distribui), **limite de corridas ao mesmo tempo**, minutos para alerta de
  atraso, mensagem de "fechado", trocar a própria senha.

**Restaurante**
- Chamar entregador (endereços já usados aparecem como sugestão e completam bairro e cliente).
- Botão **Pedido pronto**; vê quando o entregador aceitou e **chegou**; aviso sonoro; ocorrências na hora.
- Histórico com busca e filtro, **Chamar de novo** (repete os endereços) e **avaliar o entregador** (1 a 5 estrelas).
- *Minha conta*: saldo com o Rap10 e acertos feitos. Não altera valores, dados nem senha.

**Entregador** (app próprio, tela cheia em tema escuro — `src/ui/courier/`)
- *Início*: ganhos de hoje e botão grande **Ficar online** (radar animado enquanto procura corridas); avisos do Rap10.
- **Nova corrida** sobe em tela cheia com contagem regressiva e alarme repetido: quanto vai ganhar, a distância,
  nº de entregas, quando fica pronto, quanto cobrar e a rota (restaurante → bairros). *Aceitar* ou *Recusar*.
  Segunda corrida combinada aparece como "Mais uma corrida — junta com a sua corrida #N".
- GPS ligado enquanto está online; sem GPS, ele escolhe o bairro onde está.
- **Corrida em andamento** passo a passo, com barra de progresso: destino em destaque, botões Maps, Waze,
  WhatsApp e Ligar; cartão amarelo com o valor a cobrar e o troco a levar; linha do tempo da rota.
  Confirmações por **deslizar** (evita toque sem querer): *cheguei no restaurante* → *peguei os pedidos* → *entregue*.
- **Problema na entrega** (cliente ausente, endereço errado, recusou, pagamento, pedido danificado, acidente…),
  avisar restaurante/Rap10 pelo WhatsApp, **Devolvi ao restaurante**, desistir antes de pegar.
- *Ganhos*: hoje / 7 dias / mês, gráfico dos últimos 7 dias, a receber do Rap10, dinheiro em mãos, pagamentos.
- *Corridas* (histórico) e *Perfil* (avaliação, entregas, falar com o Rap10, sair).

**No app Android**, "baixar backup/planilha" abre o *Compartilhar* do celular (WhatsApp, Drive, e-mail…).

## Retirada no restaurante (confirmação dos dois lados)

1. O entregador desliza **"Cheguei no restaurante"**.
2. Ao receber os pedidos, ele desliza **"Peguei os pedidos"**. A corrida **ainda não sai para entrega**: a tela dele mostra "Aguardando o restaurante liberar".
3. O restaurante recebe um alerta e confirma em **"✅ Confirmar: entreguei os pedidos"**, ou responde **"Ainda não entreguei"**, que devolve o botão ao entregador.
4. Só com as duas confirmações a corrida vira **"Saiu para entrega"** e aparece o botão "Pedido entregue".

O restaurante também pode liberar primeiro, com "Entreguei os pedidos ao entregador". Nesse caso a corrida sai assim que o entregador confirmar. O dono/ADM pode liberar em caso de problema, com "Liberar retirada (Rap10)".

## Opções do entregador

- **Tela inicial:**
  - **Pausa** de 10 a 60 min: continua online, mas não recebe corridas novas. O dono vê "⏸️ pausa até…".
  - **Encerrar turno:** resumo do turno (corridas, entregas, ganhos, dinheiro em mãos), que pode ser enviado ao Rap10 pelo WhatsApp.
  - **Meta do dia** com barra de progresso.
  - **Botão de emergência.**
- **Durante a corrida:**
  - **Mensagens prontas** pelo WhatsApp ("estou a caminho", "cheguei", "não acho o endereço"…).
  - **Ligar** e **Copiar endereço.**
  - O **Navegar** abre no app preferido (Google Maps ou Waze).
  - **Emergência.**
- **Corridas:** filtro (entregues/canceladas), busca e detalhe de cada corrida (horários, paradas, cobranças, avaliação).
- **Ganhos:** botão **Pedir acerto ao Rap10**, que manda pelo WhatsApp o saldo e a chave Pix.
- **Perfil:**
  - **Meus dados:** telefone, veículo, placa, chave Pix e troca de senha.
  - **Preferências de corrida:** aceitar ou não 2 corridas juntas, distância máxima até a loja, meta do dia. A distribuição automática respeita essas escolhas.
  - **App e alertas:** app de navegação, som, vibração, tela sempre ligada e testar alerta.
  - **Avisos**, **Ajuda (perguntas frequentes)** e **Emergência:** 192/190/193 e enviar a localização ao Rap10.

## Distribuição das corridas (automática, pelo mais perto)
Padrão: **Configurações → Quem escolhe o entregador → Automático**.
1. A corrida é oferecida a **um entregador por vez: o mais perto do restaurante**. Ele vê a tela de *Nova corrida*
   com contagem regressiva (45 s, ajustável).
2. **Recusou ou o tempo acabou → vai para o próximo mais perto.** Quem recusou não recebe a mesma corrida de novo.
   Se todos recusarem, o dono vê o aviso no *Ao vivo* e escolhe alguém ou toca em *Oferecer de novo*.
3. **Até 2 corridas ao mesmo tempo, só se combinarem**: o entregador ainda não saiu do restaurante, a retirada é no
   mesmo restaurante (ou em outro a até 1 km / do mesmo bairro ou vizinho) e as entregas vão para os mesmos bairros
   ou bairros vizinhos. Na oferta aparece "Junta com a sua corrida #N".

Como o sistema sabe quem está perto:
- **GPS** do celular do entregador (enquanto o app está aberto e ele está online) + **localização da loja**
  (o dono cola o link do Google Maps no cadastro, ou o restaurante toca em *Usar a localização deste celular* em *Minha conta*).
- **Sem GPS**: usa o bairro — o último onde o entregador entregou, ou o que ele escolhe no app. Mesmo bairro do
  restaurante vem primeiro, depois bairro vizinho. Os **bairros vizinhos** o dono marca em *Bairros e preços*.
- Empate: vai para quem está há mais tempo sem corrida.

As regras ficam em `src/dispatch.ts` (funções puras, com testes) — com servidor, rodam lá do mesmo jeito.

## Mapa real

- O app do entregador usa um mapa de verdade (ruas e bairros de Quixadá) com o estilo escuro do **OpenFreeMap** (dados © OpenStreetMap). É gratuito, não precisa de chave e pode ser usado comercialmente.
- O endereço das entregas vira ponto no mapa pelo **Nominatim (OpenStreetMap)**. Isso é feito uma vez por parada, no aparelho do restaurante, na hora de pedir o entregador. Quando o número da casa não existe no mapa, o ponto fica na rua ou no centro do bairro.
- Para a loja aparecer no lugar exato, o dono (Cadastros → restaurante) ou o próprio restaurante (Minha conta) salva a localização pelo GPS ou colando um link do Google Maps.
- A posição do entregador vem do GPS do celular enquanto o app está aberto.
- Sem internet, o mapa mostra um fundo ilustrado. A navegação continua pelo Google Maps e pelo Waze.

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

## Computador (Windows)

- A pasta `desktop/` transforma o mesmo app num programa de Windows (Electron). Funciona para todos os perfis, mas é feito principalmente para o dono e os restaurantes usarem no computador.
- O GitHub Actions gera dois arquivos na mesma Release do APK:
  - `Rap10-Delivery-Windows-instalador.exe`: instala e cria um atalho na área de trabalho.
  - `Rap10-Delivery-Windows-portatil.exe`: abre direto, sem instalar.
- Links do Google Maps, Waze, WhatsApp e telefone abrem no navegador do computador. Os dados ficam salvos no computador (modo local, como no celular).
- Para gerar na sua máquina: `npm run build`, depois `cd desktop && npm install && npm run win`.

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
