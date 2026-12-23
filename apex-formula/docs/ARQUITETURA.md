# Arquitetura

## Princípios

1. **Simulação separada do desenho.** Tudo que decide o resultado da corrida roda sem navegador, e por isso pode ser testado no Node.
2. **Passo fixo de 120 Hz.** O FPS nunca altera a física. O desenho interpola entre os dois últimos passos.
3. **Um dono por responsabilidade.** Só `PhysicsWorld` avança o Rapier, só `GraphicsSystem` fala com o renderizador e só `Storage` grava dados.
4. **Dados fora do código.** Pistas, carros, equipes e compostos serão arquivos de dados: uma pista nova não exige mexer no sistema de corrida.
5. **Forças, não atalhos.** Nenhum sistema escreve velocidade ou posição num veículo durante a pilotagem; ele aplica forças via `physics.addForce()`.

## O que existe hoje

```
src/
  main.js              cria e conecta os sistemas (único arquivo que conhece todos)
  core/
    FixedClock.js      acumulador de passo fixo, pausa, câmera lenta, proteção contra travamento
    GameLoop.js        requestAnimationFrame → simulação → sistemas → desenho, com medição de custo
    SystemManager.js   ciclo de vida: init, fixedUpdate, update, dispose
    EventBus.js        mensagens entre sistemas
  config/
    physics.js         passo, gravidade, ar, superfícies, camadas de colisão
    quality.js         perfis gráficos
    settings.js        ajustes do jogador e sua validação
  physics/
    PhysicsWorld.js    mundo Rapier, geradores de força, eventos de impacto
    PoseTrack.js       pose anterior e atual de cada corpo, para interpolar
    wheelInertia.js    massa e inércia de rodas
  render/
    GraphicsSystem.js  renderizador, céu, sol, sombras, perda de contexto
    AdaptiveQuality.js decide resolução e perfil pelo tempo de quadro
    CameraRig.js       modos de câmera registráveis
    bodyViews.js       liga corpos físicos a objetos 3D (individuais ou instanciados)
    textures.js        texturas procedurais (campo de provas, letreiros)
    groundMaterial.js  solo: foto aérea + detalhe procedural
    TerrainMesh.js     terreno em blocos com 3 níveis de detalhe
    vegetation.js      árvores instanciadas
  vehicle/             carro: Vehicle (passo completo), chassis (corpo e contornos), GroundProbe (chão sob cada roda), tyre, aero, Engine,
                       Transmission (embreagem, câmbio, diferencial), assists (tração, ABS, estabilidade, câmbio automático), AutoDriver e pilotProfile
  vehicle/systems/     TyreState (um pneu), EnergyStore (bateria), Cooling e BrakeState (temperaturas), Damage (peças): cada um só guarda o seu estado
  weather/             Weather (céu, chuva, água na pista, temperaturas) e puddles (mapa de poças, o mesmo na física e no desenho)
  ai/                  RaceDriver: piloto adversário (faixa, ultrapassagem, defesa, espaço lado a lado, erros) só com volante e pedais; PitDriver: faixa de boxes, também para o jogador; pilot: um passo de um piloto, usado pelo jogo e pelos testes
  input/               DriverInput (junta tudo em volante e pedais), TouchControls, GyroSteering, GamepadInput (e assistente), shaping (curvas), DrivingAids (ajudas de freada, curva e direção: só mexem nos comandos do jogador)
  race/                LapTimer, LapTrace (setores e diferença), ReplayRecorder (últimos 90 s a 30 Hz, com adversários), Entrant (progresso e voltas de um inscrito), RaceWeekend (regras, sem tela nem física), Qualifying (saídas, voltas e retorno aos boxes; salto de tempo), RaceControl (bandeiras, limites, punições), DrsControl, Wake (vácuo), strategy (pneu e combustível), reliability (quebras)
  render/carState.js   estado do carro num instante: única fonte de desenho, câmeras, volante e som, ao vivo ou no replay
  render/FieldView.js  adversários instanciados: carros de perto, rodas, inscrições e carros de longe em 4 chamadas de desenho
  render/WeatherView, ParticleView, RacingLineView   céu e chuva; spray, fumaça e faíscas; traçado ideal
  render/Showroom.js   carro do menu, em cena própria
  render/cockpit/      CockpitView (volante, mãos, braços por cinemática inversa) e WheelDisplay (tela)
  audio/               synth (laços gerados por código), CarSound (um carro), AudioSystem (contexto, câmera, volume)
  geometry/car/        carroceria procedural por seções, volante e mãos
  world/drive/         cenário de pilotagem, câmeras do carro e RaceDirector (liga regras, pilotos, física e desenho)
  track/               circuito genérico: TrackData (consultas), geometry (malhas), PitLane e pitGeometry (boxes), walls (muros), structures (construções), TrackPhysics (colisão), loadTrack
  geometry/            malhas puras (zebra, roda)
  world/interlagos/    cenário da pista, volta de inspeção e câmeras
  world/provingGround/ campo de provas: medidas, simulação, visual, câmeras
  save/                armazenamento versionado e ajustes
  ui/                  tela de carregamento, painel comum e um painel por cenário
```

## Para onde cresce

As pastas são criadas na etapa em que ganham código de verdade.

| Sistema pedido | Pasta | Etapa |
| --- | --- | --- |
| Circuitos | `track/` + `public/tracks/<pista>/` (iniciado) | 2 |
| Boxes, engenheiro, carreira | `pit/`, `career/` | 7 |
| Áudio | `audio/` (rádio do engenheiro) | 7 |

## Um quadro

```
requestAnimationFrame
 └─ FixedClock.advance(tempo real)
     └─ 0 a 8 vezes: SystemManager.fixedUpdate(1/120)
          física: guarda poses → aplica forças → Rapier → publica impactos
          mundo:  lê os resultados
 └─ SystemManager.update(tempo do quadro, alpha)
      interpola objetos → câmera → painel → qualidade adaptativa
 └─ render
```

## Um passo do carro

```
volante e pedais → 2 raios por roda → 8 subpassos de 1/960 s → força e torque médios → Rapier
  subpasso: suspensão e barras → carga em cada roda → motor, embreagem, câmbio, diferencial, freio
            → rotação da roda → escorregamento → força do pneu → chassi previsto
```

O carro só se move por essas forças. Velocidade e posição são escritas apenas ao colocá-lo no grid ou devolvê-lo à pista, com ele parado.

## Decisões

**Rapier para corpos e contatos; modelo próprio para carro e pneus.** O controlador de veículo do Rapier é simplificado demais para um simulador. Dele usamos corpo rígido, colisões e raios contra a pista. Suspensão, pneus, transmissão e aerodinâmica são nossos, aplicados como forças, com 8 subpassos por passo. Um carro custa cerca de 0,3 ms por passo no contêiner e 22 custam cerca de 3 ms: as rodas colidem como prismas de 12 lados, a carroceria só é testada contra o chão quando algum canto está para tocar nele, e os adversários usam um raio por roda em vez de dois.

**Atrito seco resolvido, não aproximado.** Embreagem, diferencial e freio calculam o torque que igualaria as rotações e o limitam à capacidade da peça. Por isso o carro fica realmente parado, sem tremer.

**Auxílios só mexem em pedais.** Controle de tração e ABS reduzem acelerador e pressão de freio. O controle de estabilidade corta o motor, alivia o freio traseiro e freia a roda dianteira de fora quando a traseira escorrega. Nada gira, segura ou empurra o carro por fora dos pneus.

**Sistemas do carro como multiplicadores.** Pneu, freio, motor e aerodinâmica continuam com o mesmo modelo da Etapa 3; temperatura, desgaste, água e dano entram como fatores calculados uma vez por passo, fora dos subpassos. Jogador e adversários usam os mesmos sistemas, e os adversários ajustam o ritmo pela aderência que sentem.

**Uma direção de prova só.** `RaceControl` recebe a posição de todos e publica eventos (`race:flag`, `race:penalty`, `race:notice`). A tela só escuta.

**Pular o tempo da classificação.** O salto não simula a física: percorre a pista na velocidade planejada de cada piloto e recoloca cada carro onde ele estaria. Quem fecha uma volta no intervalo recebe o tempo previsto dele, com a mesma pequena variação usada nas estimativas. Fora do salto, os tempos saem da física.

**Regras de convivência dos pilotos.** Emparelhado por dentro (meio carro ao lado), a curva é dele; senão, de quem está na frente. A defesa é um movimento por reta. O teto de velocidade atrás de alguém usa a velocidade relativa e vale para todos os carros no caminho, não só o mais próximo. Na reta livre o piloto não respeita o teto teórico, porque vácuo e DRS passam dele.

**120 Hz.** `npm run bench` mede 22 corpos de 800 kg, com 4 raios de suspensão cada, sobre uma malha de 4.309 m. No contêiner de desenvolvimento o custo médio ficou perto de 0,3 ms por passo (cerca de 4% de um núcleo), quase igual entre 32 mil e 258 mil triângulos. Isso não inclui o modelo de pneus nem a IA, e **ainda não foi medido num celular**.

**Céu fotografado num cubo.** O céu com nuvens volumétricas é calculado uma vez e vira fundo e reflexos. Quando o tempo muda, a foto é refeita.

**Reflexos conferidos no aparelho.** Num celular real tudo que olhava para o sol ficou preto: havia valores inválidos nos reflexos do céu. O brilho do sol foi limitado e, ao abrir, o jogo desenha uma esfera de prova; se alguma direção sair preta, usa luz ambiente simples.

**Qualidade adaptativa.** Cada perfil tem um orçamento de pixels, então a tela pequena de um celular usa quase toda a densidade do aparelho. Se faltar desempenho, primeiro cai a resolução, no máximo até 70%, depois o perfil; se quem atrasa é o processador, a resolução não muda. Para cima, só a resolução sobe durante o jogo, com espera crescente, para não oscilar.

**Salvamento.** IndexedDB, com localStorage e memória como reservas. Cada documento leva versão, e as migrações são encadeadas. Versão mais nova que o jogo é recusada em vez de mal interpretada.

**Testes com extensão `.checks.js`.** Evita que o `npm test` da raiz do repositório tente executá-los.

## Limitações conhecidas

- O Rapier embutido no JavaScript tem 4,3 MB (1,7 MB compactado). Trocar pela versão com `.wasm` separado é tarefa da Etapa 8.
- Corpos rígidos não deformam. A velocidade do impacto é confiável; a força de pico não representa um carro real. O modelo de danos usa a variação de velocidade do carro no choque, não a força de pico.
- O determinismo entre taxas de quadros foi testado na mesma máquina, não entre aparelhos diferentes.
