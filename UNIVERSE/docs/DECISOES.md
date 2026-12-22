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

**ADR-12 · Relevo em pirâmide de blocos próprios.** 512×512 pontos por bloco, na mesma divisão da malha, com recortes finos onde vale a pena. Um serviço externo de mapas exigiria rede em voo, chave e termos de uso. Compressão sem perda sobre passo adaptado à rugosidade.

**ADR-13 · Elipsoide WGS 84.** Substitui o ADR-07. A altitude é medida sobre o elipsoide e o HUD mostra também a altura sobre o solo.

**ADR-14 · Atmosfera no espaço esticado.** O cálculo do ar estica o eixo polar por a/b, e ali o elipsoide é uma esfera. A mesma função pinta céu, solo e nuvens.

**ADR-15 · "Sem pousos" com relevo.** Substitui a parte do ADR-11 sobre Terra e Lua: a nave segue o terreno com uma margem suave e desvia de montanhas; nunca toca o solo. A única superfície de apoio é a plataforma de partida, onde "Voltar à plataforma" (na Ajuda) recoloca a nave.

**ADR-16 · Lançamento interrompível.** A sequência só sugere comandos; qualquer comando de voo do jogador a encerra. A câmera externa existe só nesses planos e na vista externa; a primeira pessoa continua principal, e `V` mantém a cabine durante todo o lançamento.

**ADR-17 · Som físico.** Fora da nave, o volume segue a densidade do ar e chega a zero no vácuo. Dentro, os motores são ouvidos pela estrutura.

**ADR-18 · Dobra a 5× a luz (pedido do autor do projeto).** É ficção assumida e rotulada. A nave fica em repouso local e o espaço em volta a leva: a velocidade própria segue < c, a dilatação do tempo é 1 e os regimes comuns continuam limitados a 0,9999c. A dobra freia sozinha, para a 2,5 raios do astro à frente, usa a mesma varredura de colisão e não liga no chão nem no ar.

**ADR-19 · Buracos de minhoca.** Nenhum foi observado; os do jogo levam o rótulo "Fenômeno fictício". São dois pares: Terra–Saturno e Marte–Netuno. Cada boca acompanha seu astro; entrar por uma é sair pela gêmea, no mesmo quadro, com o mesmo rumo e a mesma velocidade local. O interior da esfera é ilustração, não simulação de lente; a lente fica para a etapa 6. Os que levam a outras estrelas chegam com as estrelas, na etapa 4.

## Ponto em aberto: precisa da sua decisão antes da etapa 4

O documento pede três coisas que, juntas, entram em conflito: visitar estrelas reais, nunca passar da luz e não ter aceleração temporal. Em tempo real, a nave chega a Marte em minutos e a Netuno em cerca de 4 horas, mas **a Proxima Centauri em 4,2 anos**. Com a dobra a 5c, Netuno cai para uns 50 minutos, mas Proxima ainda levaria uns 10 meses.

- **A. Só buracos de minhoca** levam a outras estrelas. É o que as regras atuais dizem ao pé da letra, e é como está o código.
- **B. Tempo de bordo.** Perto da luz, a relatividade faz o tempo da tripulação passar mais devagar: a γ = 1.000.000, a viagem a Proxima dura uns 2 minutos *para quem está na nave*, enquanto 4,2 anos passam no universo. É física real, não um pulo, mas o calendário do universo avança e isso pode soar como aceleração temporal.

Recomendo **B para estrelas próximas e buracos de minhoca para o resto**. Não implementei B, porque mudaria uma regra do projeto.
