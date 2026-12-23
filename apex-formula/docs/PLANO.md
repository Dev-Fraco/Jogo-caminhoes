# Plano

Cada etapa só termina com testes passando e o jogo executando sem erros de console.

## Etapa 1 — Fundação ✅

Vite, Three.js, Rapier, arquitetura modular, relógio fixo, salvamento, qualidade adaptativa e campo de provas com ensaios.

## Etapa 2 — Interlagos

Traçado, relevo, zebras, áreas de escape, boxes, muros, arquibancadas e validação de escala.

**Fontes já localizadas e baixadas para verificação:**

| Dado | Fonte | O que foi conferido |
| --- | --- | --- |
| Eixo e larguras | TUMFTM `racetrack-database`, `SaoPaulo.csv` (origem: OpenStreetMap e imagens de satélite) | 862 pontos; extensão 4.304,6 m contra 4.309 m oficiais (0,1% menor); larguras de 8,9 a 17,9 m, contra 12 a 15 m oficiais |
| Contorno do autódromo | OpenStreetMap, relação 2560355 | polígono disponível |
| Relevo | Terrain Tiles (AWS), derivado de modelos públicos de elevação | cobre a área; tem valores espúrios |

**O que será aproximação, e será marcado como tal nos dados:**

- O relevo público tem resolução de dezenas de metros. Dá a forma geral das subidas e descidas, não a inclinação lateral nem ondulações. Será suavizado ao longo do eixo e comparado com o desnível oficial.
- As larguras vêm de processamento de imagem e fogem da faixa oficial em alguns pontos; serão corrigidas e registradas.
- Inclinação lateral, altura das zebras, muros e boxes: estimados a partir de referências visuais.

Cada trecho terá campo de origem (`medido`, `derivado`, `estimado`), e a geometria poderá ser trocada sem mexer na corrida.
Licenças a respeitar: ODbL (OpenStreetMap) e a da base TUMFTM, com créditos no jogo.

## Etapa 3 — Primeiro carro

Chassi, suspensão por roda, pneus (deriva, escorregamento, carga), aerodinâmica, motor, câmbio de 8 marchas, diferencial, freios. Modelo 3D próprio.
Validação: 0–100–200 km/h, frenagem, velocidade máxima, aceleração lateral por velocidade e volta completa em Interlagos.

## Etapa 4 — Controles e cockpit

Giroscópio, botões, barras de acelerador e freio, teclado e volante USB, cockpit com volante funcional, câmeras, HUD, áudio do motor.

## Etapa 5 — Corrida completa

21 adversários com IA que pilota pela mesma física, grid, largada, cronometragem, Q1/Q2/Q3, resultado.

## Etapa 6 — Simulação avançada

Setup, temperaturas, desgaste, bateria, DRS, vácuo, danos, clima, assistências, bandeiras e penalidades.

## Etapa 7 — Boxes e carreira

Paradas, engenheiro, estratégia, carreira, contratos, temporadas.

## Etapa 8 — Otimização e acabamento

Medição em aparelhos Android reais, LOD, memória, pacote Android, validação final.
Medições em Android serão feitas também ao fim das etapas 2, 3 e 5: descobrir um problema de desempenho só na 8 sairia caro.
