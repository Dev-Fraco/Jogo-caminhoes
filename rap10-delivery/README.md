# Rap10 Delivery (versão 0.2 — protótipo)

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
1. **Restaurante** toca em *Chamar entregador*: endereço, bairro (sugere o valor), valor da entrega e se o
   entregador precisa cobrar do cliente (dinheiro com troco, maquininha ou Pix). Pode pôr várias entregas na mesma rota
   e dizer quando o pedido fica pronto. Cliente, nº do pedido e referência são opcionais.
2. **Entregadores online** recebem a chamada com alerta sonoro e veem quanto vão ganhar. O primeiro que aceita fica com ela.
3. Entregador vai ao restaurante → *Peguei os pedidos* → entrega cada parada (*Entreguei*). Tem mapa de cada endereço,
   rota completa no Google Maps, botão de WhatsApp e ligar para o cliente. Pode *desistir* antes de coletar.
4. **Dono** acompanha tudo ao vivo, pode escolher/trocar o entregador, cancelar e mandar a corrida pelo WhatsApp.

## O que cada perfil faz
**ADM (desenvolvedor)** — tudo do dono, mais: usuários (criar, bloquear, trocar senha/perfil), *Entrar como* qualquer
usuário para dar suporte, registro de ações, backup/restauração, apagar corridas, resetar demonstração.

**Dono do Rap10** — painel ao vivo; chamar entregador por um restaurante; lista de corridas com filtros e planilha;
cadastro de restaurantes (com login), entregadores (veículo, placa, login), bairros e valores sugeridos;
relatórios por período; configurações (% do entregador, pausar chamadas, cidade do mapa).

**Restaurante** — chamar entregador, acompanhar corridas em andamento (com nome e WhatsApp do entregador),
cancelar antes da coleta, histórico e quanto deve ao Rap10.

**Entregador** — online/offline, chamadas disponíveis, minhas corridas, ganhos e dinheiro em mãos.

## Como o dinheiro é calculado
- O restaurante paga ao Rap10 o **valor da corrida** (soma das entregas).
- O entregador recebe a % configurada desse valor (padrão 80%). O resto é o lucro do Rap10.
- O que o entregador cobra dos clientes aparece separado ("dinheiro em mãos") para ele repassar ao restaurante.
- A % fica gravada na corrida: mudar a configuração depois não altera corridas antigas.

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
