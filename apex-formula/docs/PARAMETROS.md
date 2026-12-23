# Parâmetros

Unidades SI. 1 unidade do mundo = 1 metro. Eixos: +X leste, +Y cima, +Z sul.

**Confiança:** *exato* = definição ou constante; *referência* = medida publicada; *estimativa* = valor de engenharia escolhido por nós, a revisar.

## Simulação — `src/config/physics.js`

| Parâmetro | Valor | Confiança | Efeito |
| --- | --- | --- | --- |
| `step` | 1/120 s | escolha | menor = mais estável e mais caro |
| `maxStepsPerFrame` | 8 | escolha | abaixo de 15 FPS o jogo desacelera em vez de travar |
| `gravity` | 9,81 m/s² | referência | valor convencional; em São Paulo é cerca de 9,79 |
| `airDensity` | 1,225 kg/m³ | referência | atmosfera padrão ao nível do mar. Interlagos fica a mais de 700 m, onde é cerca de 8% menor: será definido por circuito na Etapa 2 |
| `solverIterations` | 6 | escolha | rigidez de contatos e pilhas |

## Superfícies — `SURFACES`

Atrito de Coulomb e restituição **entre corpos rígidos** (objetos soltos, assoalho raspando). Todas são *estimativas*.
Não é a aderência dos pneus do carro, que terá modelo próprio na Etapa 3. No contato, o Rapier usa a média dos dois materiais.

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
| `maxPixelRatio` | teto de densidade de pixels |
| `shadowMap` | lado da textura de sombras (0 desliga) |
| `shadowRange` | meia-largura, em metros, da área com sombra |
| `anisotropy` | nitidez do asfalto visto de lado |
| `textureSize` | lado das texturas procedurais; definido ao abrir o jogo |
| `skySize` | lado de cada face do céu |

## Ajustes do jogador — `src/config/settings.js`

`quality`, `targetFps`, `camera` e `showStats`. Para criar um ajuste, acrescente a entrada em `SETTINGS_SCHEMA` com padrão e validação; o salvamento o inclui sozinho.
