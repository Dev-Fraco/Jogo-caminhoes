# Plano

Cada etapa só termina com testes passando e o jogo executando sem erros de console.

## Etapa 1 — Fundação ✅

Vite, Three.js, Rapier, arquitetura modular, relógio fixo, salvamento, qualidade adaptativa e campo de provas com ensaios.

## Etapa 2 — Interlagos (concluída)

Traçado, larguras, relevo, inclinação lateral, linhas, grid, zebras, tipos de solo, árvores; faixa de boxes com entrada, vagas e saída; muros, grades e barreiras de pneus com colisão; prédio dos boxes, arquibancadas, passarela, pórtico, prédios do entorno e publicidade fictícia; volta de inspeção pela pista e pelos boxes.

**Pendências conhecidas:** desempenho não medido em celular real; muros só junto da pista (faltam cercas internas do terreno); garagens sem equipamentos (Etapa 7); o semáforo sobre a pista fica apagado, a sequência aparece na tela.

Detalhes, precisão e licenças: [INTERLAGOS.md](INTERLAGOS.md).

## Etapa 3 — Primeiro carro (concluída)

Chassi, suspensão por roda, pneus (deriva, escorregamento, carga), aerodinâmica, motor, câmbio de 8 marchas, diferencial, freios. Modelo 3D próprio.
Pilotagem por teclado e toque básico, piloto automático que usa os mesmos comandos e cronômetro. Resultados medidos: [PARAMETROS.md](PARAMETROS.md#desempenho-medido).

**Simplificações conhecidas:** sem temperatura, pressão, desgaste e compostos (Etapa 6); combustível não é consumido e não há motor elétrico (Etapa 6); sem torque de autoalinhamento no volante; centro de rolagem fixo no chão e massa das rodas somada ao chassi; carro não deforma; sem fumaça e marcas de pneu. O setup já altera a física, mas a tela para editá-lo chega na Etapa 6. Desempenho em celular real continua sem medição.

## Etapa 4 — Controles e cockpit (concluída)

Giroscópio com calibração, sensibilidades, tamanho dos controles, volante e controle USB com assistente, cockpit com volante funcional e braços articulados, nove câmeras, replay dos últimos 90 s, setores e diferença para a melhor volta, som sintetizado (motor, vento, rolagem, pneus, zebra, batida).

**O que falta ou é aproximado:** giroscópio e volante USB foram testados com sensores simulados, não com aparelhos reais; o aplicativo do Claude não entrega o sensor de movimento às páginas (no navegador entrega, com permissão), e nesse caso o jogo avisa e mantém os botões; sem resposta de força no volante USB (o navegador não oferece); a posição dos botões na tela não é editável, só o tamanho; os retrovisores não refletem (exigem desenhar a pista outra vez; decisão na Etapa 8, medindo no celular); DRS, bateria, rádio e box existem no volante mas avisam que chegam nas Etapas 6 e 7, e a tela não inventa números para eles; os setores são terços da pista, não as linhas oficiais; o som é sintético e só foi conferido por medição, não por ouvido; o replay não é salvo em disco.

## Etapa 5 — Corrida completa ✔

Até 21 adversários com IA que pilota pela mesma física do jogador, grid, cinco luzes, cronometragem, Q1/Q2/Q3, resultado com pontos. Onze equipes e 22 pilotos fictícios, com pequenas diferenças de motor, aerodinâmica e habilidade. O jogador escolhe carro, voltas, nível, quantidade e posição de largada.

Junto vieram três correções pedidas pelo jogador: placas de 150, 100 e 50 m com setas nas curvas (e aviso na tela), controle de estabilidade e direção por deslize do dedo.

**Medido:** física de 22 carros em cerca de 3 ms por passo no contêiner (antes, 7 a 9); corridas de 2 voltas com 22 carros terminadas por todos, sem abandono; volta de corrida do líder em 1:15,6 no nível Elite e 1:28,9 no Iniciante.

**O que falta ou é aproximado:** sem vácuo, DRS, danos, bandeiras, desgaste e combustível (Etapa 6), nem paradas (Etapa 7); a única punição é queimar a largada (5 s); quem fica parado é recolocado na pista duas vezes e na terceira abandona; encerrar uma parte da classificação antes da hora dá tempo estimado aos adversários que ainda não marcaram, e a tela avisa; depois da bandeirada os adversários somem quando estão longe do jogador; de longe os carros usam malha simples; só os dois adversários mais próximos têm som; desempenho com 22 carros não medido em celular real.

## Etapa 6 — Simulação avançada ✔

Pneus com cinco compostos, temperatura de banda e carcaça, pressão, desgaste e furo; combustível; bateria com três modos; temperatura de motor, câmbio, bateria e freios; DRS e vácuo; danos por peça; sol, nuvens, chuva fraca, forte e variável, com poças e trilho que seca primeiro; bandeiras amarela, azul, xadrez e safety car virtual; limites de pista, corte, batida e punições em tempo; quebras. Na tela: garagem com explicação de cada ajuste e acertos guardados com nome, telemetria, alertas, traçado ideal e ajudas de freada, curva e direção, cada uma ligada separadamente.

**Medido (simulação sem tela):** volta sozinho no nível Elite perto de 74,6 s com médios no seco, 79,2 s com intermediários em chuva fraca, 84,5 s com pneus de chuva em chuva forte e 90,5 s com pneus lisos em chuva fraca. Desgaste de 2,6% por volta no médio e 1,65 kg de combustível. Corridas com 10 a 22 carros, no seco, na chuva e com tempo variável, terminaram.

**O que falta ou é aproximado:** safety car na pista, bandeira vermelha, drive-through, stop-and-go, troca de pneus e conserto dependem dos boxes (Etapa 7); até lá, quem começa com pneu errado para o tempo variável fica com ele até o fim. A chuva molha e seca cerca de cinco vezes mais rápido que na vida real. Peça danificada muda o comportamento, mas ainda não muda o desenho do carro. Desempenho em celular real com chuva não medido.

## Etapa 7 — Boxes e carreira (em andamento)

**Pronto:** menu inicial com o carro em 3D; escolha de voltas; classificação que começa com todos nos boxes, sai pela faixa com limite de 80 km/h, aquece, faz a volta e recolhe; salto de 1 minuto; pilotos que usam vácuo e DRS, mergulham na freada, defendem uma vez por reta, cedem em bandeira azul e respeitam os limites de pista.

**Medido (sem tela):** com 3% a mais de aderência o perseguidor passou em cerca de 100 s, e com 5% em 33 a 79 s; 8 pares em 8, com um toque. Seis corridas de 14 carros com o grid invertido, de cerca de 3 minutos cada: de 0 a 24 ultrapassagens e um raspão no total. No nível Profissional passam pouco (0 a 2).

**O que falta ou é aproximado:** as três partes da classificação saem estimadas quando o jogador é eliminado antes; os carros dos boxes não têm mecânicos.

**A fazer:** parada na corrida com troca de pneus e conserto, safety car na pista, bandeira vermelha, drive-through, engenheiro, estratégia, carreira, contratos, temporadas.

## Etapa 8 — Otimização e acabamento

Medição em aparelhos Android reais, LOD, memória, pacote Android (com os botões de volume trocando marcha), validação final.
Medições em Android serão feitas também ao fim das etapas 2, 3 e 5: descobrir um problema de desempenho só na 8 sairia caro.
