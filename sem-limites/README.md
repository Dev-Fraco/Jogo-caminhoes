# SEM LIMITES – BATTLE ROYALE

Projeto novo, em libGDX (Java), independente do restante do repositório.
Status honesto em 30/11/2026: **fundação e sistema de mira integrados e testados no JVM.
O jogo ainda não está jogável**: não há personagem, animações, lobby, sala de treinamento,
bot, controles de toque nem APK (ver "O que falta").

## Estrutura

```
sem-limites/
  settings.gradle, build.gradle, gradle.properties, gradlew   Gradle (wrapper 8.14.3)
  core/                                  módulo Java puro (libGDX 1.13.1)
    src/main/java/com/semlimites/mira/
      AimAssist.java      sistema de mira fornecido pelo usuário (única fonte da mira assistida)
      AimTuning.java      parâmetros desse mesmo sistema (AimAssist depende deles)
    src/test/java/com/semlimites/mira/
      AimAssistTests.java       suíte fornecida, adaptada (ver "Alterações")
      AimAssistSuiteTest.java   executa a suíte sob JUnit 5
```

## Como compilar e testar

Requisitos: JDK 17+ (testado com JDK 21) e acesso ao Maven Central.

```
./gradlew :core:test        # compila e roda a suíte da mira
```

Último resultado: `AimAssistTests` — **38 checagens OK, 0 falhas** (relatório JUnit: 1 teste, 0 falhas).

## Sistema de mira (integração)

- `AimAssist.java` e `AimTuning.java` são idênticos aos arquivos enviados, exceto a linha `package`
  (`com.exemplo.jogo3d` → `com.semlimites.mira`), para seguir o identificador do novo projeto.
- A integração com o jogo é feita pelos três contratos que `AimAssist` já define:
  `Candidato` (alvos, com abdômen e vida), `Visao` (linha de visão, paredes) e `Pivo` (pivô da câmera por yaw).
  `AimAssist.update(...)` deve ser chamado uma vez por quadro, depois da entrada manual e antes do cálculo da direção do tiro.
- **Ainda não ligado** a câmera, personagem, arma ou alvos: esses sistemas ainda não existem no projeto.

## Alterações em relação aos arquivos enviados (documentadas)

1. Linha `package` trocada nos três arquivos (nome do projeto novo). Nenhuma outra linha de
   `AimAssist.java` e `AimTuning.java` foi alterada.
2. `AimAssistTests.java`:
   - **Grupo 10 removido.** Ele testava `AimController`, um arquivo do projeto antigo, que não pode ser usado.
     Com isso, a cobertura do arrasto (`AimController`) deixa de existir aqui.
   - `main` virou `runAll()`, que devolve o número de falhas (para o JUnit). `main` continua existindo e
     sai com código 1 se houver falha.
3. `AimTuning.java` foi incluído porque `AimAssist` não compila sem ele. Se você preferir outro arranjo, avise.

Nenhum arquivo do projeto antigo enviado (`AimController`, `AimSettings`, `AimSettingsUi`, `BotMira`,
`HitDetection`, `Scope`, `ShootingSystem`, `ShootTests`, `Weapon*`, testes correspondentes) foi copiado ou usado.

## Status por fase

| Fase | Situação |
|---|---|
| 1. Projeto libGDX limpo | Parcial: Gradle multi-módulo, core com libGDX. **Sem módulo Android** (ver abaixo). |
| 2. Pesquisa e aquisição de recursos 3D | **Não feita.** O sandbox não tem Blender, não tem Android SDK e não tem acesso a Mixamo/Sketchfab (exigem conta e licença). |
| 3. Personagem humanoide, rig, skinning | Não iniciada (depende da fase 2). |
| 4. Animações | Não iniciada. |
| 5. Armas e câmera | Não iniciada. |
| 6. Lobby 3D | Não iniciada. |
| 7. Sala de treinamento | Não iniciada. |
| 8. Bot invencível | Não iniciada. |
| 9. Integração da mira fornecida | Módulo integrado e testado isoladamente (38/38). Ligação ao jogo pendente. |
| 10. Controles mobile | Não iniciada. |
| 11. Testes, otimização, APK | **Não feito.** Não há Android SDK nesta máquina e `dl.google.com` está bloqueado; um APK não pode ser gerado nem instalado aqui. |

## Ambiente de build do Android (pendente)

O módulo `android` não foi criado nesta etapa: não há como compilá-lo nem testá-lo aqui.
O `settings.gradle` já inclui esse módulo automaticamente quando houver `ANDROID_HOME` ou `local.properties`.

## Dependências

| Dependência | Versão | Uso | Licença |
|---|---|---|---|
| com.badlogicgames.gdx:gdx | 1.13.1 | Matemática (Vector3, MathUtils) e base do jogo | Apache 2.0 |
| org.junit.jupiter:junit-jupiter | 5.10.2 | Somente testes | EPL 2.0 |

## O que falta (ordem sugerida)

1. Decidir a origem do personagem (modelo original feito no Blender ou recurso licenciado com procedência
   comprovada). Esse passo depende de você: a escolha de licença afeta o que pode ir para o APK.
2. Módulo Android e launcher, com a primeira execução real em aparelho ou emulador.
3. Lobby e sala de treinamento ligados à mira, com um bot que nunca morre.
