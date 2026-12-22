# Plano de implementação

Uma etapa só começa com a anterior verde em `npm test` e `npm run test:e2e`.

| Etapa | Conteúdo | Pronta quando |
|---|---|---|
| **1. Fundação** ✅ | coordenadas, origem móvel, voo, streaming, Terra e Lua básicas, nave provisória, HUD, teclado, mouse e toque | testes desta pasta |
| **2. Terra e Lua completas** | contagem regressiva e decolagem cinematográfica; relevo real por blocos; mapas de maior resolução; achatamento; nuvens volumétricas; arrasto; sombras; som dos motores | decolar, sobrevoar os Andes e a Lua com relevo a 30 qps num Android intermediário |
| **3. Sistema Solar e nave** | superfícies de todos os planetas, anéis, luas principais (JPL), cinturões; interior caminhável; mapa; ORION local | sobrevoar os 8 planetas; andar do cockpit ao dormitório |
| **4. Estrelas** | posições 3D, sistemas múltiplos, exoplanetas (NASA), geração procedural rotulada, aberração e Doppler, progressão | visitar Alfa Centauri pela regra decidida em DECISOES.md |
| **5. Galáxias** | Via Láctea em 3D, nebulosas, aglomerados, Nuvens de Magalhães, M31, M33 | sair da Via Láctea sem saltos |
| **6. Fenômenos** | buracos negros com lente gravitacional, Sgr A*, pulsares, supernovas, buracos de minhoca, eventos raros, música | travessia contínua |
| **7. Lançamento** | app Android, KTX2, avaliação do WebGPU, acessibilidade, história | loja e web |

## Limitações conhecidas da etapa 1
- Planetas além de Terra e Lua são pontos de luz com posição e brilho calculados. O HUD avisa.
- Terra e Lua não têm relevo geométrico. A Lua usa mapa de 1.024 px e fica borrada em voo baixo.
- As nuvens são uma camada fina; não há arrasto nem chuva.
- Não há contagem regressiva, som, ORION, mapa, interior caminhável, progressão ou salvamento.
- A nave é provisória.
- WebGPU é só detectado.
- Sem teste em Android real.
