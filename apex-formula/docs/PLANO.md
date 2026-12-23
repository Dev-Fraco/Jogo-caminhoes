# Plano

Cada etapa só termina com testes passando e o jogo executando sem erros de console.

## Etapa 1 — Fundação ✅

Vite, Three.js, Rapier, arquitetura modular, relógio fixo, salvamento, qualidade adaptativa e campo de provas com ensaios.

## Etapa 2 — Interlagos (concluída)

Traçado, larguras, relevo, inclinação lateral, linhas, grid, zebras, tipos de solo, árvores; faixa de boxes com entrada, vagas e saída; muros, grades e barreiras de pneus com colisão; prédio dos boxes, arquibancadas, passarela, pórtico, prédios do entorno e publicidade fictícia; volta de inspeção pela pista e pelos boxes.

**Pendências conhecidas:** desempenho não medido em celular real; muros só junto da pista (faltam cercas internas do terreno); garagens sem equipamentos (Etapa 7); luzes de largada apagadas (Etapa 5).

Detalhes, precisão e licenças: [INTERLAGOS.md](INTERLAGOS.md).

## Etapa 3 — Primeiro carro (concluída)

Chassi, suspensão por roda, pneus (deriva, escorregamento, carga), aerodinâmica, motor, câmbio de 8 marchas, diferencial, freios. Modelo 3D próprio.
Pilotagem por teclado e toque básico, piloto automático que usa os mesmos comandos e cronômetro. Resultados medidos: [PARAMETROS.md](PARAMETROS.md#desempenho-medido).

**Simplificações conhecidas:** sem temperatura, pressão, desgaste e compostos (Etapa 6); combustível não é consumido e não há motor elétrico (Etapa 6); sem torque de autoalinhamento no volante (Etapa 4, com o volante USB); centro de rolagem fixo no chão e massa das rodas somada ao chassi; carro não deforma; sem som, fumaça e marcas de pneu. O setup já altera a física, mas a tela para editá-lo chega na Etapa 6. Desempenho em celular real continua sem medição.

## Etapa 4 — Controles e cockpit

Giroscópio, tamanho e posição dos botões, sensibilidade, volante USB, cockpit com volante funcional, câmeras, HUD, áudio do motor.

## Etapa 5 — Corrida completa

21 adversários com IA que pilota pela mesma física, grid, largada, cronometragem, Q1/Q2/Q3, resultado.

## Etapa 6 — Simulação avançada

Setup, temperaturas, desgaste, bateria, DRS, vácuo, danos, clima, assistências, bandeiras e penalidades.

## Etapa 7 — Boxes e carreira

Paradas, engenheiro, estratégia, carreira, contratos, temporadas.

## Etapa 8 — Otimização e acabamento

Medição em aparelhos Android reais, LOD, memória, pacote Android, validação final.
Medições em Android serão feitas também ao fim das etapas 2, 3 e 5: descobrir um problema de desempenho só na 8 sairia caro.
