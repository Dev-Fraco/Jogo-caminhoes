# Plano de implementação

Uma etapa só começa com a anterior verde em `npm test` e `npm run test:e2e`.

| Etapa | Conteúdo | Pronta quando |
|---|---|---|
| **1. Fundação** ✅ | coordenadas, origem móvel, voo, streaming, Terra e Lua básicas, nave provisória, HUD, teclado, mouse e toque | testes desta pasta |
| **2. Terra e Lua completas** ✅* | contagem regressiva e decolagem cinematográfica; relevo real por blocos; mapas de maior resolução; achatamento; nuvens volumétricas; arrasto; sombras; som dos motores | decolar, sobrevoar os Andes e a Lua com relevo a 30 qps num Android intermediário |
| **3. Sistema Solar e nave** ✅* | superfícies de todos os planetas, anéis, luas principais (JPL), cinturões; interior caminhável; mapa; ORION local | sobrevoar os 8 planetas; andar do cockpit ao dormitório |
| **4. Estrelas** | posições 3D, sistemas múltiplos, exoplanetas (NASA), geração procedural rotulada, aberração e Doppler, progressão | visitar Alfa Centauri pela regra decidida em DECISOES.md |
| **5. Galáxias** | Via Láctea em 3D, nebulosas, aglomerados, Nuvens de Magalhães, M31, M33 | sair da Via Láctea sem saltos |
| **6. Fenômenos** | buracos negros com lente gravitacional, Sgr A*, pulsares, supernovas, buracos de minhoca, eventos raros, música | travessia contínua |
| **7. Lançamento** | app Android, KTX2, avaliação do WebGPU, acessibilidade, história | loja e web |

\* Funcional e testada em navegador. **A meta de 30 qps num Android intermediário ainda não foi medida em aparelho real.**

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
