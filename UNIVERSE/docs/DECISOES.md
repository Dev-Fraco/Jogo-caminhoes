# Decisões técnicas

**ADR-01 · Pasta própria.** O repositório já contém o Vida Real FC. O UNIVERSE vive em `UNIVERSE/`, com `package.json` próprio, sem alterar nada do outro jogo.

**ADR-02 · WebGL 2 agora, WebGPU depois.** O `WebGPURenderer` do Three.js não aceita os shaders GLSL próprios (atmosfera, superfície); exigiria reescrevê-los em TSL. O jogo detecta WebGPU, mas **não o usa ainda**. Reavaliar na etapa 7, com medidas.

**ADR-03 · Ponto fixo em vez de vários `float64` por nível.** Um formato único cobre todos os níveis, evita saltos entre escalas e é testável com aritmética exata.

**ADR-04 · Partição de profundidade em vez de profundidade logarítmica.** A logarítmica escreve profundidade no fragment shader e desliga o early-Z, caro em celular.

**ADR-05 · Efemérides calculadas no jogo.** `astronomy-engine` (MIT) dá as posições sem rede e sem tabelas. A JPL Horizons entra como referência de validação e para luas e asteroides (etapa 3).

**ADR-06 · Rotação da Terra própria.** A função da biblioteca erra 0,48° (54 km) em 2026. Usamos tempo sideral, precessão e nutação.

**ADR-07 · Terra e Lua esféricas nesta etapa.** Raio médio. O achatamento (21 km nos polos) entra com o relevo, na etapa 2.

**ADR-08 · Three.js 0.186.1.** A 0.188 havia saído um dia antes; versões fixas evitam regressões de terceiros.

**ADR-09 · Partida em Alcântara (MA), às 10h locais da data atual.** Local real de lançamento e céu real do dia. `?local=kennedy` e `?utc=2026-12-22T03:00:00Z` mudam isso.

**ADR-10 · Regimes de propulsão ficcionais.** Acelerações de até 3·10⁷ m/s² exigem um "compensador inercial". É ficção assumida; a cinemática continua relativística.

**ADR-11 · Altitude mínima de voo.** Implementa "sem pousos": 25 m na Terra, 2 km na Lua (até haver relevo), 100 km nos demais planetas, 350.000 km no Sol.

## Ponto em aberto: precisa da sua decisão antes da etapa 4

O documento pede três coisas que, juntas, entram em conflito: visitar estrelas reais, nunca passar da luz e não ter aceleração temporal. Em tempo real, a nave chega a Marte em minutos e a Netuno em cerca de 4 horas, mas **a Proxima Centauri em 4,2 anos**.

- **A. Só buracos de minhoca** levam a outras estrelas. É o que as regras atuais dizem ao pé da letra, e é como está o código.
- **B. Tempo de bordo.** Perto da luz, a relatividade faz o tempo da tripulação passar mais devagar: a γ = 1.000.000, a viagem a Proxima dura uns 2 minutos *para quem está na nave*, enquanto 4,2 anos passam no universo. É física real, não um pulo, mas o calendário do universo avança e isso pode soar como aceleração temporal.

Recomendo **B para estrelas próximas e buracos de minhoca para o resto**. Não implementei B, porque mudaria uma regra do projeto.
