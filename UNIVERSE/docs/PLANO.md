# Plano de implementação

Uma etapa só começa com a anterior verde em `npm test` e `npm run test:e2e`.

| Etapa | Conteúdo | Pronta quando |
|---|---|---|
| **1. Fundação** ✅ | coordenadas, origem móvel, voo, streaming, Terra e Lua básicas, nave provisória, HUD, teclado, mouse e toque | testes desta pasta |
| **2. Terra e Lua completas** ✅* | contagem regressiva e decolagem cinematográfica; relevo real por blocos; mapas de maior resolução; achatamento; nuvens volumétricas; arrasto; sombras; som dos motores | decolar, sobrevoar os Andes e a Lua com relevo a 30 qps num Android intermediário |
| **3. Sistema Solar e nave** ✅* | superfícies de todos os planetas, anéis, luas principais (JPL), cinturões; interior caminhável; mapa; ORION local | sobrevoar os 8 planetas; andar do cockpit ao dormitório |
| **4. Estrelas** ✅ | posições 3D, sistemas múltiplos, exoplanetas (NASA), geração procedural rotulada, aberração e Doppler, progressão | visitar Alfa Centauri em 18 s pela boca estelar (ADR-26) |
| **5. Galáxias** ✅ | Via Láctea no céu e vista de fora, 34 fotos do Hubble e do Webb no lugar verdadeiro, 7 nebulosas e 6 galáxias visitáveis, 78 mil estrelas a mais | sair da Via Láctea sem tela de carregamento |
| **6. Fenômenos** (em parte) | feito: 4 buracos negros com lente gravitacional, pulsar do Caranguejo; falta: supernovas, eventos raros, música. Plano original: buracos negros com lente gravitacional, Sgr A*, pulsares, supernovas, buracos de minhoca, eventos raros, música | travessia contínua |
| **7. Lançamento** | app Android, KTX2, avaliação do WebGPU, acessibilidade, história | loja e web |

\* Funcional e testada em navegador. **A meta de 30 qps num Android intermediário ainda não foi medida em aparelho real.**

## Extra: missão em Marte, estação e tarefas ✅
Dez tubos e o robô em Jezero, recolhidos por um drone e um cabo sem pousar; acoplagem na Estação Espacial; filtro, computador e reator para cuidar; telescópio e estante de amostras. No VR, o gatilho direito faz a ação do momento.

Limitações:
- O robô está junto do depósito por escolha do jogo. O de verdade já saiu de lá.
- A posição de cada tubo no chão, a dos degraus finos do relevo e a das pedras são ilustrativas.
- A estação segue a altitude e a inclinação reais, mas não a posição do dia. O modelo não gira os painéis.
- Não dá para entrar na estação: o astronauta não sai da nave.
- Desempenho em Marte e perto da estação ainda não medido num Quest 3.

## Limitações conhecidas das etapas 5 e 6
- Nebulosas e galáxias são a foto real, vista do lado da Terra. Não há volume: ao voar de lado, ela não muda.
- Nas galáxias, a estrela que serve de ponto de observação é inventada, e há poucas galáxias de fundo.
- A Via Láctea vista de fora é uma reconstrução por fórmula, não uma imagem medida.
- Os buracos negros são calculados sem rotação. O disco de gás tem cor e brilho ilustrativos, e a nave para longe do horizonte.
- O pulsar do Caranguejo ainda não pisca.
- O custo do buraco negro no Quest 3 não foi medido no aparelho; no modo VR a conta usa menos passos.

## Extra: modo VR ✅
Meta Quest 3 pelo navegador, com os controles Touch. Testado só com um visor simulado (IWER); falta o teste no aparelho.

## Limitações conhecidas da etapa 4 e do modo VR
- São 17 sistemas escolhidos, com 41 planetas. As outras estrelas do céu não podem ser visitadas.
- Os exoplanetas são esferas sem relevo, com aparência inventada. Não há luas, porque nenhuma foi confirmada.
- A aberração e o efeito Doppler valem para o céu e a posição dos astros; a cor dos planetas vistos em alta velocidade não muda.
- As estrelas do céu que não podem ser visitadas não têm resumo próprio.
- O diário guarda os lugares visitados neste navegador. A posição da nave ainda não é salva.
- Modo VR: sem sombras projetadas, sem nuvens volumosas e sem brilho difuso, para manter dois olhos a 72 quadros por segundo. O desempenho no Quest 3 não foi medido.
- Modo VR: exige os controles (as mãos livres não funcionam) e página https. O mapa não está no painel do visor; destinos e estrelas estão.

## Limitações conhecidas da etapa 3
- Fobos, Deimos e Vesta têm forma irregular; aqui são esferas com o mapa real.
- Só Terra, Lua, Marte e Mercúrio têm relevo medido em malha. As outras luas e os planetas anões são esferas lisas com mapa de fotos; de perto, as crateras pequenas são procedurais.
- Os mapas de Júpiter e Saturno têm 1.024 pontos de largura e são ilustrativos. As faixas de Vênus, Urano, Netuno e Titã são procedurais sobre a cor média real.
- Regiões nunca fotografadas (norte das luas de Urano, partes de Tritão, Plutão e Caronte) aparecem sem detalhe, de propósito.
- O cinturão mostra 4.701 corpos do catálogo como pontos no mapa. No céu, só os que teriam brilho para serem vistos. Não há asteroides em 3D além de Ceres e Vesta.
- A ORION entende pedidos por regras; não conversa livremente. A voz depende de o aparelho ter uma voz em português.
- As demais luas do Sistema Solar (mais de duzentas) não estão no jogo.

## Limitações conhecidas da etapa 2
- Dobra e buracos de minhoca são ficção; a imagem dentro da boca é ilustrativa.
- Cor da Terra: ~1,2 km por ponto fora dos recortes. Nos recortes, de ~600 m a 10 m (só em Alcântara).
- Relevo global: ~2,5 km por ponto; 620 m nos Andes e Himalaia; 155 m nos picos; 39 m em Alcântara. Abaixo disso o detalhe é procedural.
- Terras abaixo do nível do mar (Mar Morto, Países Baixos) aparecem na altitude zero.
- As nuvens seguem um mapa fixo, não a meteorologia do dia. No Econômico são uma camada fina.
- Não há chuva, ondas geométricas, cidades nem árvores.
- A sombra do relevo tem a resolução do bloco de dados e se atualiza a cada ~1° de movimento do Sol.
- A nave e a plataforma são provisórias.

## Limitações conhecidas da etapa 1
- Não há progressão nem salvamento.
- A nave é provisória.
- WebGPU é só detectado.
- Sem teste em Android real.
