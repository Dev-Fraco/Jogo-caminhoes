# Rap10 Delivery (versão 0.1 — protótipo)

Sistema de delivery para o Rap10 sair do "100% WhatsApp". React + TypeScript + Vite (mesma base do Vida Real FC).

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
| botão "Quero fazer um pedido" | Cliente (sem login) |

Dica: cada aba do navegador pode estar logada com um perfil diferente: abra o restaurante numa aba e o entregador em outra para ver o pedido andar.

## O que cada perfil faz
**ADM (desenvolvedor)**
- Tudo que o dono faz, mais:
- Usuários: criar, editar, bloquear, trocar senha e perfil de qualquer pessoa.
- "Entrar como": abrir o app como qualquer restaurante/entregador/dono para dar suporte.
- Registro de ações: quem fez o quê e quando.
- Dados: backup (baixar/restaurar), apagar pedidos, resetar demonstração.

**Dono do Rap10**
- Ao vivo: pedidos em andamento de todos os restaurantes, escolher entregador, avançar ou cancelar, alertas de atraso.
- Registrar pedido que chegou pelo WhatsApp (para qualquer restaurante).
- Restaurantes: cadastrar, comissão por restaurante, criar login, abrir/fechar, editar cardápio.
- Entregadores: cadastrar, veículo/placa, login, ver quem está online.
- Bairros e taxas de entrega.
- Relatórios (hoje, ontem, 7 dias, 30 dias, mês): vendas, comissões a receber de cada restaurante, quanto pagar a cada entregador, lucro do Rap10, exportar planilha.
- Configurações: % da taxa de entrega que vai pro entregador, comissão padrão, WhatsApp do Rap10, pausar pedidos.

**Restaurante**
- Recebe pedidos com alerta sonoro, Aceitar → Em preparo → Pronto (ou recusar/cancelar com motivo).
- Registrar pedido do WhatsApp/telefone/balcão (com item avulso).
- Cardápio: categorias, preços, marcar item esgotado.
- Abrir/fechar loja, tempo de preparo, relatório de vendas e comissão.
- Enviar o resumo do pedido para o cliente no WhatsApp com um toque.

**Entregador**
- Online/Offline, lista de entregas disponíveis com quanto vai ganhar (alerta sonoro).
- Aceitar entrega, mapa do restaurante e do cliente, avisar cliente no WhatsApp, ligar.
- "Peguei o pedido" → "Entreguei"; aviso de troco quando é dinheiro.
- Ganhos por período e dinheiro em mãos.

**Cliente**
- Escolhe restaurante aberto, monta o pedido, bairro (taxa automática), pagamento e troco, acompanha o status.

## Como o dinheiro é calculado
- Comissão do Rap10 = % do restaurante × valor dos produtos.
- Entregador recebe = % configurada × taxa de entrega (padrão 80%).
- Lucro Rap10 = comissões + taxas de entrega − pagamento dos entregadores.
- Os percentuais ficam gravados no pedido: mudar a configuração depois não altera pedidos antigos.

## IMPORTANTE: limite desta versão
Os dados ficam salvos **no próprio aparelho** (localStorage). Serve para testar e mostrar o app, mas o
restaurante num celular **não** vê o pedido feito em outro celular. Para uso real o próximo passo é ligar
um servidor online (recomendado: Supabase — banco + login + tempo real, plano grátis). Só o arquivo
`src/store.ts` muda; as telas continuam as mesmas. As senhas também passam a ficar protegidas no servidor.

## Estrutura
- `src/types.ts` — formato dos dados (restaurantes, cardápio, pedidos, entregadores…)
- `src/logic.ts` — regras: status do pedido, valores, relatórios, links de WhatsApp/mapa
- `src/store.ts` — onde os dados são salvos (trocar aqui pelo servidor)
- `src/seed.ts` — dados de demonstração
- `src/ui/` — telas de cada perfil
- `tests/` — testes das regras e do fluxo completo de um pedido
