# Vida Real FC (MVP)

Jogo de carreira de treinador estilo Brasfoot, para celular. TypeScript + React + Vite, empacotado em Android com Capacitor.

## Rodar no navegador
```
npm install
npm run dev      # abre em http://localhost:5173
npm test         # testes do motor
```

## Estrutura
- `src/engine/` — regras do jogo (calendário, simulação, tabela, acesso/rebaixamento, salvamento). Sem dependência de interface.
- `src/data/` — mundo (`world.ts`), clubes e elencos 2026 das Séries A–D (`clubs.ts`), pirâmide do Brasileirão (`pyramid.ts`) e formato de pacotes para mods (`pack.ts`).
- `src/ui/` — telas (Escolha do clube, Elenco, Jogos, Tabela).
- `tests/` — testes do motor.

## Campeonato Brasileiro (Série A–D)
Cada carreira simula as 4 divisões ao mesmo tempo (38 rodadas, pontos corridos). No fim da temporada os 4 últimos de A, B e C descem e os 4 primeiros de B, C e D sobem.
O Modo Desafio (Premium) ainda não existe: ele sorteará um clube que joga só estadual, e depende de os estaduais serem criados.

## Gerar APK / AAB
- **Sem instalar nada (pelo celular):** no GitHub, aba *Actions* → *Android (APK + AAB)* → *Run workflow*. Baixe o resultado em *Artifacts*.
- **No PC:** `npm run sync:android`, abra a pasta `android/` no Android Studio e use Build → Generate Signed Bundle / APK.
- Antes de publicar: troque `appId` em `capacitor.config.json` (já é `com.flexonix.vidarealfc`) e assine o AAB com sua chave de upload.

## Lume — jogo imersivo para Meta Quest (WebXR)
Experiência separada em `public/vr/` (Three.js, sem instalar nada no óculos): um mundo aberto noturno e realista, com cerca de 760 m de lado. Tem floresta gerada proceduralmente, um lago onde dá para nadar e mergulhar, uma cachoeira, um planalto, uma montanha e um vale. O clima muda sozinho (limpo, nublado, garoa, chuva e tempestade com raios), há raposas que fogem de você e um mapa no pulso esquerdo. Os sons são gravações reais, posicionados em 3D, e o eco e a reverberação mudam conforme o lugar. Inclui o Desafio dos Vaga-lumes e opções contra enjoo: vinheta, giro em passos, teletransporte e modo sentado. Tem modo VR e modo realidade mista (passthrough).
- **Lugares:** torre de 90 m com elevador de obra e uma tábua no topo (o coração acelera e a tábua enverga e range), píer com barco a remo e caiaque, cabana com fogueira, ruínas, mirante sobre a cachoeira, riacho com ponte no planalto e trilhas de terra ligando tudo.
- **Animais:** raposas, patos no lago, peixes que pulam, garças voando em bando, morcegos, e os sons de coruja, grilos e sapos.
- **Desempenho:** no óculos a qualidade se ajusta sozinha se a taxa de quadros cair.
- **Elevador e barcos:** aperte os botões com o dedo ou com o gatilho; no barco, segure o botão lateral perto do remo e puxe. O botão A entra e sai do barco (no navegador: E).
- **Controles no Quest:** analógico esquerdo anda (clique nele para correr); analógico direito gira (para a frente, teletransporte); gatilho lateral rema quando você nada; botão Y abre as opções; levante o pulso esquerdo para ver o mapa.
- **No Quest:** depois que a versão web for publicada (merge na `main` → GitHub Pages), abra no navegador do Quest: `https://dev-fraco.github.io/Jogo-caminhoes/vr/` e toque em *Entrar em VR*.
- **No PC:** `npm run dev` e abra `/vr/` → *Testar no navegador* (arraste para olhar, WASD para andar).
- Controles: analógico esquerdo anda, direito vira em passos; sem controles (rastreamento de mãos), faça pinça com a mão esquerda para andar.
- Créditos e licenças dos recursos: `public/vr/CREDITOS.md`.
