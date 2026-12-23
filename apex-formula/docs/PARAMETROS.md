# Parâmetros

Unidades SI. 1 unidade do mundo = 1 metro. Eixos: +X leste, +Y cima, +Z sul.

**Confiança:** *exato* = definição ou constante; *referência* = medida publicada; *estimativa* = valor de engenharia escolhido por nós, a revisar.

## Simulação — `src/config/physics.js`

| Parâmetro | Valor | Confiança | Efeito |
| --- | --- | --- | --- |
| `step` | 1/120 s | escolha | menor = mais estável e mais caro |
| `maxStepsPerFrame` | 8 | escolha | abaixo de 15 FPS o jogo desacelera em vez de travar |
| `gravity` | 9,81 m/s² | referência | valor convencional; em São Paulo é cerca de 9,79 |
| `airDensity` | 1,225 kg/m³ | referência | atmosfera padrão ao nível do mar. cada circuito calcula o seu com `airDensityAt(altitude, temperatura)`; em Interlagos dá cerca de 1,09 (765 m, 22 °C supostos) |
| `solverIterations` | 6 | escolha | rigidez de contatos e pilhas |

## Superfícies — `SURFACES`

Atrito de Coulomb e restituição **entre corpos rígidos** (objetos soltos, assoalho raspando). Todas são *estimativas*.
Não é a aderência dos pneus do carro, que está em `TYRE_SURFACES`. No contato, o Rapier usa a média dos dois materiais.

| Superfície | Atrito | Restituição |
| --- | --- | --- |
| Asfalto | 0,80 | 0,10 |
| Concreto | 0,70 | 0,10 |
| Zebra | 0,70 | 0,10 |
| Grama | 0,45 | 0,05 |
| Borracha | 0,90 | 0,30 |
| Aço | 0,35 | 0,10 |

## Rodas de ensaio — `src/world/provingGround/layout.js`

| Parâmetro | Dianteira | Traseira | Confiança |
| --- | --- | --- | --- |
| Raio | 0,360 m | 0,360 m | referência (pneu de 720 mm em aro 18") |
| Largura | 0,305 m | 0,405 m | referência |
| Massa do conjunto | 20 kg | 23 kg | estimativa |
| `axleFactor` (k em I = k·m·r²) | 0,70 | 0,70 | estimativa |

Rolando sem escorregar: `a = g·sen(θ) / (1 + k)`. Com 8° dá 0,803 m/s²; o teste exige erro menor que 3%.

## Trenó — `LAYOUT.sled`

| Parâmetro | Valor | Observação |
| --- | --- | --- |
| `mass` | 800 kg | ordem de grandeza de um monoposto com piloto |
| `thrust` | 60 kN | empuxo máximo |
| `throttleGain` | 30 1/s | rapidez com que o empuxo corrige a velocidade |
| `cutoffDistance` | 3 m | o foguete desliga antes do impacto |
| `dragArea` | 1,1 m² | Cd·A estimado |

## Perfis gráficos — `src/config/quality.js`

Nunca alteram a física.

| Campo | Significado |
| --- | --- |
| `megapixels` | orçamento de pixels da imagem; nunca menos de 1 px por ponto da tela, nem mais que a densidade do aparelho |
| `shadowMap` | lado da textura de sombras (0 desliga) |
| `shadowRange` | meia-largura, em metros, da área com sombra |
| `anisotropy` | nitidez do asfalto visto de lado |
| `textureSize` | lado das texturas procedurais e dos letreiros; definido ao abrir o jogo |
| `skySize` | lado de cada face do céu |

## Ajustes do jogador — `src/config/settings.js`

`scene`, `quality`, `targetFps`, `camera`, `trackCamera`, `driveCamera`, `showStats` e os auxílios `traction`, `abs`, `stability`, `antiSpin` e `automatic`. Para criar um ajuste, acrescente a entrada em `SETTINGS_SCHEMA` com padrão e validação; o salvamento o inclui sozinho.

| Ajuste | Efeito |
| --- | --- |
| `steerMode` | `buttons`, `slide` ou `gyro` |
| `racingLine` | traçado: `off`, `braking` (só onde frear) ou `full` |
| `brakeAssist`, `cornerAssist`, `steerAssist`, `autoDrs` | ajudas, uma a uma |
| `weather`, `tyreWear`, `tyreChoice`, `fuelUse`, `damage`, `raceRules` | condições da sessão |
| `setup`, `setups` | acerto em uso e até 20 guardados; só o que difere do padrão é gravado |
| `gyroSensitivity`, `gyroDeadzone`, `gyroResponse`, `gyroInvert`, `gyroCenter` | volante todo com 40° ÷ sensibilidade; zona morta em graus; expoente da curva; centro em graus |
| `buttonSensitivity`, `buttonReturn` | rapidez para virar e para voltar ao centro |
| `throttleSensitivity`, `brakeSensitivity` | curva do pedal: 0 e 100% não mudam, só o meio do curso |
| `hud` | tamanho (50 a 200%), lugar e transparência (0 a 90%) de cada parte da tela, por orientação; partes em `src/config/hud.js` |
| `gamepads` | mapa de cada aparelho USB, gravado pelo assistente |
| `cameraFov` | correção do campo de visão por câmera (−15° a +20°) |
| `shake`, `volume` | tremor da câmera e volume geral |

## Cockpit, câmeras e som

- **Volante** — `src/config/wheelControls.js`: botões, seletores e passo de cada ajuste. Gira 170° para cada lado com as rodas no batente de 19° (`CAR.steering.wheelAngle`), sempre na proporção exata do esterço.
- **Seletores que mudam a física na hora:** divisão do freio (0,5 ponto por clique), diferencial em aceleração (4 pontos), pressão de freio (2 pontos), dentro de `SETUP_LIMITS`.
- **Câmeras** — `src/world/drive/driveCameras.js`: posição no carro, campo de visão, ganho com a velocidade, rolagem e tremor de cada uma. O tremor sai da velocidade medida da suspensão.
- **Setores** — `LapTrace`: terços da pista. Aproximação, porque a posição oficial das linhas não estava disponível.
- **Som** — `src/audio/synth.js`: V6 de quatro tempos, três explosões por volta (rotação ÷ 20 Hz). Laços em seis rotações, com e sem carga, misturados com potência constante.

## Carro — `src/config/car.js`

Nenhuma equipe publica estes números. Os marcados como *estimativa* foram escolhidos na faixa plausível e calibrados pelo desempenho final, não medidos.

| Parâmetro | Valor | Confiança | Efeito |
| --- | --- | --- | --- |
| `mass` | 830 kg | referência + estimativa | mínimo do regulamento perto de 800 kg, mais 30 kg de combustível |
| `wheelbase`, bitolas | 3,40 m; 1,62 e 1,54 m | estimativa | transferência de peso e giro |
| `frontWeight` | 45,5% | referência | faixa do regulamento é próxima disso |
| `cgHeight` | 0,28 m | estimativa | transferência de peso |
| `inertia` | 980 / 1080 / 140 kg·m² | estimativa | rapidez ao arfar, girar e rolar |
| `tyre.grip` | 1,98 e 1,96 | estimativa | atrito máximo com 4.000 N |
| `tyre.loadSensitivity` | 5,6 e 5,0 × 10⁻⁵ por N | estimativa | quanto o atrito cai com mais carga |
| `tyre.peakAngle`, `peakSlip` | cerca de 6° e 10% | estimativa | onde está o limite |
| `tyre.longitudinal` | 0,95 | calibrado | aceleração e frenagem |
| `tyre.falloff` | 0,22 e 0,20 | estimativa | força perdida ao deslizar |
| `suspension`, `plank` | ver arquivo | estimativa | batentes e assoalho raspando |
| `steering.maxAngle` | 19° | estimativa | raio mínimo de curva |
| `brakes.maxTorque` | 21.500 N·m | calibrado | trava qualquer roda em baixa |
| `aero.*.lift`, `drag` | ver arquivo | calibrado | pressão aerodinâmica, arrasto e equilíbrio (43 a 44% na frente) |
| `aero.groundEffect` | ver arquivo | estimativa | ganho ao abaixar e perda se encostar |
| `engine.torque` | pico de 638 kW (868 cv) a 11.500 rpm | estimativa | só combustão; o elétrico soma até 120 kW |
| `engine.limiter` | 12.500 rpm | estimativa | corte de giro |
| `transmission` | trocas de 45 e 75 ms | estimativa | |
| `gears` | 15,1 a 4,76 | calibrado | 8ª perto do limite na velocidade máxima |

## Setup — `DEFAULT_SETUP` e `SETUP_LIMITS`

Todo item abaixo entra na conta das forças; `sanitizeSetup()` traz valores fora da faixa para a borda.

| Item | Padrão | Faixa |
| --- | --- | --- |
| Asas dianteira e traseira | 25 e 25 | 0 a 50 |
| Altura dianteira e traseira | 52 e 78 mm | 35–70 e 45–100 mm |
| Molas | 300 e 250 N/mm | 180–420 e 150–380 |
| Barras estabilizadoras | 70 e 60 N/mm | 0–260 e 0–200 |
| Amortecedores, compressão | 7.500 e 7.000 N·s/m | 3.000–12.000 |
| Amortecedores, retorno | 11.000 e 10.500 N·s/m | 4.000–14.000 |
| Cambagem | −3,0° e −1,5° | −3,5 a 0 e −2,5 a 0 |
| Convergência | −0,1° e 0,15° | −0,5 a 0,5 e −0,2 a 0,6 |
| Freio na dianteira | 56,5% | 50–70% |
| Pressão de freio | 100% | 70–100% |
| Diferencial (pré-carga, tração, freada) | 80 N·m, 32%, 40% | 0–300, 0–100%, 0–100% |
| Relação final | 1,00 | 0,88–1,12 |
| 8 marchas | 15,1 a 4,76 | 3,5–18, decrescentes |

## Pneus por piso — `TYRE_SURFACES`

Relativo ao asfalto seco, *estimativas*: escape pintado 0,94; zebra 0,93; concreto 0,90; grama 0,40.

## Desempenho medido

Pelos testes automáticos, em plano com ar de 1,10 kg/m³ e em Interlagos com 1,09. Podem variar um pouco entre versões.

| Medida | Resultado |
| --- | --- |
| 0–100, 0–200, 0–300 km/h | 2,38 s, 4,81 s, 11,1 s |
| Velocidade máxima | 331 km/h (342 com asa 5; 315 com asa 45) |
| 320–0 km/h | 104 m em 2,95 s; pico de 6,5 g |
| 150–40 km/h com e sem ABS | 34,9 m e 37,8 m |
| Aceleração lateral a 80, 160 e 250 km/h | 2,1 g, 2,9 g e 4,0 g |
| Volta em Interlagos, piloto automático com margem | 1:15,1 |

O pico de frenagem está no alto da faixa que se costuma citar para a Fórmula 1 (5 a 6 g).

## Estabilidade e placas

| O quê | Onde | Valor |
|---|---|---|
| Deriva traseira em que a estabilidade começa a agir | `StabilityControl` em `src/vehicle/assists.js` | 0,075 rad, total em 0,125 rad |
| Anti-giro (auxílio de jogo): deriva livre, antecipação, força, limite | `ANTI_SPIN` em `src/config/assists.js` | 5°, 0,16 s, 70 1/s², 24 rad/s² |
| Torque na roda dianteira de fora | `brakes.stability` em `src/config/car.js` | 3 200 N·m |
| Deriva pedida pelos botões | `DIGITAL_SLIP` em `src/input/DriverInput.js` | 0,112 rad, menos 45% freando |
| Distâncias das placas | `BOARD_DISTANCES` em `src/track/brakeBoards.js` | 150, 100 e 50 m |
| Curvas que ganham placa | `DROP` no mesmo arquivo | freada de mais de 11 m/s |

As curvas e o lado das setas saem do perfil de velocidade da linha de corrida. O desenho e o lugar das placas são do jogo, não um levantamento das placas reais do autódromo.

## Corrida

| O quê | Onde |
|---|---|
| Equipes, pilotos, pinturas, `power`, `downforce`, `skill` | `src/config/teams.js` |
| Pontos, cortes do Q1 e Q2, luzes, pena por queimar a largada | `RACE` em `src/config/race.js` |
| Duração do Q1, Q2 e Q3 | `QUALIFYING` no mesmo arquivo |
| Faixa de boxes: limite de 80 km/h, aceleração em curva e na freada | `PIT` no mesmo arquivo (limite: referência; o resto: estimativa) |
| Níveis: `grip` é a fração da aderência que os adversários usam, `lapses` a frequência de erros | `DIFFICULTY` no mesmo arquivo |
| Espaço entre carros lado a lado (2,6 m) e outras medidas de pilotagem | topo de `src/ai/RaceDriver.js` |
| Escolhas do jogador: `raceLaps`, `raceDifficulty`, `qualifying`, `raceStart`, `raceOpponents`, `raceSeat`, `launchAssist` | `src/config/settings.js` |

O nível nunca muda o carro dos adversários, só quanto da aderência eles se permitem usar.

## Sistemas da Etapa 6

Nenhum destes números é público. Todos são *estimativas* calibradas para as voltas e temperaturas ficarem plausíveis; os marcados como *referência* seguem ordens de grandeza conhecidas dos regulamentos entre 2014 e 2025.

| O quê | Onde | Valor | Confiança |
| --- | --- | --- | --- |
| Compostos: aderência, janela de temperatura, vida, tabela de água | `COMPOUNDS` em `src/config/tyres.js` | macio +1,8%, duro −1,8% | estimativa |
| Calor, condução, resfriamento, pressão e desgaste | `TYRE_MODEL` | ver arquivo | calibrado: 87 a 108 °C em ritmo forte |
| Pressão ideal com o pneu quente | `TYRE_MODEL.idealPressure` | 1,62 e 1,45 bar | estimativa |
| Bateria e motor elétrico | `ENERGY` em `src/config/powertrain.js` | 4 MJ, 120 kW | referência |
| Combustível | `FUEL` | até 110 kg; 1,62 kg por volta | referência; consumo medido na simulação |
| Limites de temperatura | `COOLING`, `BRAKES` | motor 122 °C, câmbio 138, bateria 62, freio 1.000 | estimativa |
| DRS: diferença e primeira volta | `DRS` em `src/config/rules.js` | 1 s, depois da 1ª volta | referência |
| DRS: metros das zonas | `DRS.zones` | Reta Oposta e Reta dos Boxes | escolhidos pela curvatura da pista, não por documento oficial |
| Vácuo | `src/race/Wake.js`, `aero.wake` em `car.js` | até 75 m | estimativa |
| Danos | `src/config/damage.js` | choque em m/s que afeta e que destrói cada peça | estimativa |
| Clima | `src/config/weather.js` | chuva de 3 e 16 mm/h; água até 2,6 mm | estimativa; molhar e secar levam cerca de 1/5 do tempo real |
| Bandeiras e punições | `FLAGS` e `PENALTIES` em `rules.js` | 5 ou 10 s | referência simplificada |
| Quebras de motor dos adversários | `src/race/reliability.js` | cerca de 3% por carro em 71 voltas, só com danos completos | estimativa |

Os textos de ajuda da garagem e os acertos prontos ficam em `src/config/setupGuide.js`.

## Efeito medido de asas e altura

Carro em reta até a máxima, pressão e arrasto a 250 km/h e curva sustentada a 200 km/h, em plano (médias da simulação).

| Acerto | Máxima | Pressão | Arrasto | Curva a 200 km/h |
| --- | --- | --- | --- | --- |
| Padrão (asas 25, alturas 52 e 78 mm) | 330 km/h | 1.451 kg | 333 kg | 3,33 g |
| Asas em 5 | 342 km/h | 1.318 kg | 283 kg | 3,19 g |
| Asas em 45 | 314 km/h | 1.571 kg | 394 kg | 3,45 g |
| 12 mm mais baixo | 329 km/h | 1.522 kg | 333 kg | 3,42 g |
| 14 mm mais alto | 331 km/h | 1.368 kg | 333 kg | 3,22 g |
