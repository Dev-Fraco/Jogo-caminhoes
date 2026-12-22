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

**ADR-20 · Órbitas próprias para as luas.** 22 luas usam uma elipse que precessa, mais termos periódicos, ajustada aos vetores da JPL Horizons entre 2020 e 2045 (`tools/fit-moons.py`). Funciona sem rede e cabe em poucos KB. O maior erro é de 0,48% do raio da órbita. Fora desse intervalo a precisão cai.

**ADR-21 · Dois modos de desenhar um astro.** Com relevo medido (Terra, Lua, Marte, Mercúrio), malha em blocos. Nos demais, um elipsoide calculado por pixel, com anéis, sombras e eclipses. É mais leve e não inventa montanhas.

**ADR-22 · Brilho do Sol adaptado.** Em Netuno a luz é 900 vezes mais fraca que na Terra. O jogo comprime essa diferença, como faz o olho, e não mostra o valor físico.

**ADR-23 · Andar na nave.** A gravidade a bordo é ficção. Ao levantar, a nave mantém o rumo e os comandos ficam parados. Geometria e colisão saem da mesma planta (`interior.js`).

**ADR-24 · ORION por regras.** Roda no aparelho, sem rede, sem chave e sem modelo de linguagem, e diz isso ao jogador. Os fatos ficam em `data/facts.js`; os números vêm do voo. Um modelo de linguagem exigiria servidor próprio, para não expor a chave.

**ADR-25 · Nada de detalhe inventado em mapa real.** Os mapas disponíveis das luas de Urano tinham o hemisfério norte pintado por um modelo de imagem. Essa parte foi descartada e aparece lisa, com o tom vizinho.

**ADR-26 · Outras estrelas, só por buraco de minhoca.** Decisão de quem idealizou o jogo, que fecha o antigo ponto em aberto. A travessia dura de 15 s a 1 min conforme a distância; sair da galáxia levará 1 min. A regra (`travel/crossing.js`) é logarítmica: 18 s até Alfa Centauri, 26 s até TRAPPIST-1, 43 s até Kepler-452. As bocas que ligam planetas do Sistema Solar levam o mínimo, 15 s. O calendário não dá saltos: passam os mesmos segundos para todos.

**ADR-27 · Uma boca estelar por sistema.** O jogador escolhe na lista *Estrelas* aonde ela leva. Assim há um só lugar para ir, e não 17 bocas perto da Terra. Só os astros do sistema em que a nave está são simulados; os outros continuam como estrelas no céu, na posição certa.

**ADR-28 · Exoplanetas: números reais, aparência inventada.** Órbita, tamanho, massa e temperatura vêm do catálogo da NASA. Ninguém viu a superfície de nenhum deles: cor e desenho são gerados a partir do tamanho e da temperatura, e o jogo diz isso na ficha de cada um. O que o catálogo não mede (raio estimado pela massa, inclinação, orientação da órbita) é preenchido por estimativa e marcado como tal.

**ADR-29 · Distância das estrelas do céu.** Fora do Sistema Solar o céu muda, e para isso cada estrela precisa de distância. Só 366 das 5.080 têm paralaxe boa no catálogo de Yale. Para as demais a distância é estimada pelo tipo espectral e pelo brilho. Medida contra o Hipparcos, fora do jogo, a metade central das estimativas erra de −33% a +15%, com casos de até o dobro. Os dados do Hipparcos não entram no jogo, por causa da licença.

**ADR-30 · Modo VR com laço próprio.** O gerenciador WebXR do three.js fixa os planos de corte por quadro, e aqui cada camada do universo tem os seus. `src/vr/` conversa direto com o WebXR: a cena é composta uma vez e desenhada por olho. No visor não há planos externos, tremor nem giro contínuo ao andar, porque enjoam. O perfil VR é próprio e não aparece na tela inicial.

**ADR-31 · Imagem preta no Quest 3.** No primeiro teste em um Quest 3 real houve som sem imagem. A causa exata não foi confirmada: o simulador não reproduz. Foram retiradas as diferenças em relação ao caminho mais usado: contexto WebGL já criado compatível com o visor, suavização pelo caminho padrão do WebGL 2 (sem `WEBGL_multisampled_render_to_texture`), amostras juntadas uma vez por quadro, quadro do visor com alfa e profundidade. O jogo confere a própria imagem dentro do visor, troca de caminho se ela estiver preta e, na saída, mostra um relatório (`src/vr/VrReport.js`; nada é enviado). `?vr=compativel` liga o modo mais leve.

**ADR-32 · Dobra em três velocidades.** 5, 50 e 500 vezes a luz, a pedido. O freio perto dos astros é o mesmo, proporcional à distância. Nem 500 vezes a luz serve para sair da galáxia (Andrômeda ficaria a 5 mil anos): isso continua com a boca estelar, em até 1 minuto.

**ADR-33 · Buracos negros, nebulosas e galáxias como sistemas.** São destinos da boca estelar, no mesmo formato das estrelas (`src/data/deepSystems.js`). `shines` marca o corpo central, estrela ou buraco negro. A boca fica do lado da Terra, para a foto real servir de fundo. As fotos aparecem ampliadas, porque no tamanho verdadeiro seriam pontos.

**ADR-34 · Lente gravitacional.** Cada ponto do quadro segue um raio de luz pela métrica de Schwarzschild, em 64 passos (36 no VR e no perfil Econômico). A sombra e o anel saem da conta. Só roda a menos de 4.000 raios do horizonte.

**ADR-35 · Lugares.** Depósito e estação são “lugares” (`src/data/places.js`): destinos válidos como os astros, com posição e velocidade próprias, sem gravidade nem relevo. Só existem no Sistema Solar.

**ADR-36 · Missão sem pouso.** A regra de não pousar continua. A nave paira a menos de 130 m, um drone busca os tubos e um cabo iça o robô. Buscar o robô só depois dos dez tubos.

**ADR-37 · Uma ação por vez.** Um botão só (`J`, o botão dourado, o gatilho direito no VR ou a ORION) faz o que cabe no momento: buscar, acoplar, entregar, consertar. Evita decorar comandos, e é o que torna o jogo praticável no visor.

**ADR-38 · Manutenção sem castigo.** Atrasar o serviço nunca põe a viagem em risco: o reator atrasado só deixa a dobra acelerar pela metade.

**ADR-39 · Sombra na borda dos blocos.** Blocos finos comparam a altura com vizinhos grosseiros, já acertada pela própria borda. Sem isso surgem faixas de sombra falsas nas emendas.
