# SEM LIMITES – BATTLE ROYALE

Jogo Android em libGDX (Java). Este diretório é o projeto inteiro e foi pensado para virar um repositório próprio.

## Estado atual (honesto)

Jogável no computador (desktop/Xvfb) com: lobby (botão TREINAMENTO funciona), sala de treinamento 3D com
analógico, câmera em terceira pessoa, botão FOGO, recarga, bot que nunca morre e contagem de acertos.
**Ainda não há personagem humanoide, animações, sistema de mira integrado nem APK verificado.**

| Área | Situação |
|---|---|
| Projeto Gradle (core, desktop, android) | Pronto. Core e desktop compilam e rodam. Android configurado, **não compilado** (ver abaixo). |
| Personagem 3D (decisão 1) | **Bloqueado.** Os três recursos do itch.io (akuyzer, theunseenvulga x2) não são acessíveis: `ENOTFOUND` no ambiente. Nenhum modelo foi baixado, avaliado ou usado. Precisa liberar esses domínios ou enviar os arquivos/licenças. |
| Blender (decisão 2) | Não instalado. Não é necessário no momento: nenhum modelo foi preparado. |
| Android e APK (decisão 3) | Módulo `android` criado (AndroidLauncher, manifesto, ícone, natives). Workflow em `.github/workflows/android-apk.yml` instala o SDK e gera o APK como artefato. **Não executado**: o workflow só roda quando o projeto estiver num repositório com a pasta na raiz. Sem SDK local e sem acesso a `dl.google.com`, o APK não pode ser gerado aqui. |
| Sistema de mira (decisão 4) | `AimAssist` e `AimTuning` integrados sem alteração de lógica. **Não ligado** ao jogo: aguarda a ligação com câmera/alvos. Nenhuma outra mira foi criada. |
| Lobby 3D (decisão 5) | Tela 2D com botões; sem personagem no pedestal. Só TREINAMENTO funciona; os demais aparecem como "em breve". Nome/nível/moedas não existem ainda. |
| Sala de treinamento | Cenário temporário (piso, paredes, coberturas, marcadores). Bot é uma cápsula **temporária**. Tiro por raio do centro da câmera. |
| Bot invencível | Implementado e testado: nunca morre, sem animação de morte, acertos e dano registrados. |
| Câmera | Órbita em terceira pessoa com limites de pitch/distância. **Sem prevenção de clipping em paredes** ainda. |
| Entrada mobile | Analógico virtual (com zona morta), arrasto na metade direita para girar, botões FOGO e RECARREGAR. Testado com mouse no desktop; toque no Android não testado. |
| Armas | Estrutura (`WeaponSpec`, `WeaponState`) com pente, reserva, cadência e recarga. Só uma arma de teste; sem modelo 3D. |
| Máquina de estados de animação | Lógica de decisão testada. **Não conectada a clipes**, porque não há personagem. |

## Como rodar

```
./gradlew :core:test                       # testes (mira, bot, arma, câmera, joystick, animação)
./gradlew :desktop:run                     # abre o jogo no computador
```

Teste de fumaça (sem interação, fecha sozinho e grava captura):

```
JAVA_OPTS="-Dsmoke.seconds=5 -Dsmoke.shot=/caminho/lobby.png -Dsmoke.screen=lobby" \
  ./gradlew :desktop:installDist && desktop/build/install/desktop/bin/desktop
JAVA_OPTS="-Dsmoke.seconds=5 -Dsmoke.screen=training" desktop/build/install/desktop/bin/desktop
```

No modo `training`, o jogo dá 4 tiros automáticos e imprime o placar (`SMOKE tiro N: acertos=...`).

## Verificações feitas

- `:core:test`: 22 testes unitários novos + suíte de 38 checagens da mira. Todos passam.
- Desktop sob Xvfb: lobby e sala de treinamento abrem, desenham e fecham com código 0.
- Tiro automático na sala: 4 de 4 acertos registrados, bot continua vivo.
- Clique real (AWT Robot no Xvfb): lobby → TREINAMENTO → sala → VOLTAR → lobby; as capturas bateram byte a byte com as do lobby e da sala.

Achado: o ponto de mira central cai a 1,5 m de altura, e a cápsula temporária conta isso como **cabeça** (×2).
Com o personagem real, as regiões de dano serão recalculadas pelo esqueleto.

## Decisões de projeto

- O código do jogo antigo não foi usado. Exceção: `AimAssist.java` e `AimTuning.java`, idênticos aos enviados, exceto pela linha `package`.
- `AimAssistTests.java` foi adaptado: o Grupo 10 (que dependia de `AimController`, do jogo antigo) foi removido, e `main` virou `runAll()` para o JUnit.
- Fonte padrão do libGDX: só ASCII. Por isso os rótulos estão sem acentos (ex.: INVENTARIO, CONFIGURACOES). Trocar por FreeType quando houver fonte aprovada.

## Dependências

| Dependência | Versão | Uso | Licença |
|---|---|---|---|
| gdx, gdx-backend-lwjgl3, gdx-backend-android | 1.13.1 | Engine | Apache 2.0 |
| junit-jupiter | 5.10.2 | Testes | EPL 2.0 |
| Android Gradle Plugin | 8.5.2 | Build Android | Apache 2.0 |

## O que falta (ordem sugerida)

1. Liberar `*.itch.io` no ambiente, ou me enviar os arquivos e a página de licença. Eu avalio os três candidatos e registro procedência e licença em `docs/licencas.md`.
2. Ligar o personagem: esqueleto, clipes e máquina de estados, com hitboxes por osso.
3. Ligar a mira fornecida (`AimAssist`) à câmera e aos alvos.
4. Rodar o workflow de APK no GitHub e instalar o APK num aparelho ou emulador.
