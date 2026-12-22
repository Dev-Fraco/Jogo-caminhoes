# UNIVERSE — Arquitetura técnica

Estado: **Etapa 2 (Terra e Lua completas) concluída.** O que ainda não existe está marcado como *planejado*.
Documentos irmãos: [PLANO.md](PLANO.md) (etapas), [DECISOES.md](DECISOES.md) (decisões e pontos em aberto), [DADOS.md](DADOS.md) (fontes e licenças).

## Missão, estação e tarefas
`data/places.js` descreve os lugares; `CelestialSystem.spot` dá posição e velocidade. `travel/Mission.js` e `spacecraft/ShipWork.js` são lógica pura e gravam no navegador; `App.act()` escolhe a ação do momento. Imagem: `graphics/MarsSurface.js` (pedras, depósito), `StationView.js` e `spacecraft/WorkView.js`.

## 1. As dificuldades centrais e a resposta a cada uma

| Dificuldade | Resposta |
|---|---|
| `float64` em metros tem passo de 33 km no centro da galáxia e 4.194 km em Andrômeda | Posição em ponto fixo setor + local (§3) |
| A GPU trabalha em `float32`: vértices tremem longe da origem | Câmera sempre na origem; diferenças feitas em `float64` na CPU (§4) |
| Profundidade de 5 cm (painel) a 10¹² m (Netuno) | Partição de profundidade por astro (§6) |
| Terra a 30 km/s em volta do Sol | Nave descrita em relação ao astro dominante (§3.3) |
| Viagem sem tela de carregamento | Streaming por demanda, com previsão de trajetória (§5) |
| A 0,9999c a nave anda 5.000 km por passo | Colisão por varredura do segmento e limite por proximidade (§7) |
| Celulares modestos | Perfis, resolução dinâmica e orçamento de memória (§9) |

## 2. Camadas

```
ui/  vr/  spacecraft/  graphics/  ← conhecem Three.js e/ou o DOM
          │  (App.js compõe)
travel/  celestial/  orion/      ← lógica pura
          │
core/  data/                     ← lógica pura, sem dependências
```

Regra verificada por teste: `core`, `data`, `travel`, `celestial` e `orion` (e `audio/mix.js`) não importam Three.js nem tocam no DOM. Por isso a física e as coordenadas rodam em Node, sem navegador.

```
UNIVERSE/
├── index.html
├── css/            main · cockpit (mira e marcadores) · hud · panels (mapa e ORION) · mobile
├── src/
│   ├── main.js     verificação de recursos e tela inicial
│   ├── App.js      composição e laço principal
│   ├── core/       UniversalPosition, ReferenceFrames, astroFrames, SimulationClock,
│   │               StreamingManager, EventBus, contracts, vec3, constants
│   ├── data/       bodies, orbits, rings, maps, asteroids, facts, atmospheres, launchSites, categories,
│   │               starSystems, exoplanets, wormholes, describe (fichas), summaries (aba Resumos)
│   ├── celestial/  Ephemeris, moonOrbits, starOrbits, AsteroidField, CelestialSystem, PlanetQuadtree, WorldStreamer,
│   │               shape (elipsoide), airDensity, terrain/ (cube, tiles, detail, TerrainField)
│   ├── audio/      mix (regras), AudioEngine (WebAudio)
│   ├── travel/     LaunchSequence, FlightModel, Navigation, orbits, relativity, regimes, crossing (duração da travessia), Journal (diário)
│   ├── orion/      Orion (pedidos e respostas, por regras)
│   ├── graphics/   RenderPipeline, PlanetView (malha), BallView (esferas e anéis), CloudVolume, ReliefLoader, terrainWorker, SkyView, SunView, WormholeView, TunnelView, transmittance, quality, shaders/
│   ├── vr/         VrSession (WebXR), controls (Touch → comandos), VrPanel, VrLabels
│   ├── spacecraft/ ShipModel, interior (planta e colisão), Quarters (cômodos), CockpitDisplay, LaunchPad, ExhaustSmoke, materials
│   └── ui/         Hud, InputManager, TouchControls, SolarMap, StarsPanel, SummaryPanel, OrionPanel, format
├── assets/         planets/ (WebP) · stars/ (catálogo)
├── public/         terrain/ (blocos de relevo e cor) · audio/ (falas)
├── tools/          geração reproduzível dos assets
└── tests/          *.test.js (Node) · e2e/ (Chromium)
```

`src/systems/` (progressão, eventos), `assets/effects/` e `assets/spacecraft/` serão criadas quando tiverem conteúdo. Não há pastas nem funções vazias.

## 3. Universal Coordinate System

### 3.1 Posição
`posição = setor · 2⁴⁰ m + local`, por eixo. Origem: baricentro do Sistema Solar. Eixos: ICRF.

- O setor é inteiro, exato até 2⁵³: alcance de ±2⁹³ m, cerca de um trilhão de anos-luz.
- O local fica em ±2³⁹ m: **passo de 0,061 mm em qualquer ponto do universo.**
- A diferença entre dois pontos subtrai os setores como inteiros; o erro depende da distância entre eles, não da distância à origem.

### 3.2 Referenciais
Um referencial tem origem móvel, eixos e velocidade. Os cinco níveis formam uma cadeia:

```
supergalactic (5) → galactic (4) → interstellar (3) → ssb / ecliptic (2) → sun, earth, moon… (1) → *-fixed (superfície)
```
`toLocal`, `toUniversal`, `convertPoint` e `convertDirection` convertem entre quaisquer dois. A ida e volta entre todos os pares é testada (erro relativo ≤ 10⁻¹⁴ da distância entre eles).
Um vetor local é um `float64` comum: em referencial galáctico serve para mapa e exibição; o estado de voo fica sempre em `UniversalPosition`.

### 3.3 Estado da nave
`{ referencial, deslocamento (UniversalPosition), velocidade, orientação, velocidade angular }`. O referencial é o do astro cuja esfera de influência contém a nave. Na troca, a posição universal não muda e a velocidade é convertida pela composição de Einstein.

## 4. Origem móvel
A cada quadro, `App.#render` calcula `câmera − astro` em ponto fixo e só então entrega à GPU. A câmera está sempre em (0,0,0). Não existe "rebase" periódico, portanto não existe o tranco que ele causa. A superfície usa blocos com vértices relativos ao centro do próprio bloco.

## 5. Streaming
**`WorldStreamer`** decide *o quê*: nível 0 (ponto de luz), 1 (globo básico) ou 2 (texturas do perfil), pelo maior tamanho aparente entre agora e o trecho que a nave percorrerá em 6 s.
**`PlanetQuadtree`** decide *quais blocos* da superfície. Um bloco só dá lugar aos filhos quando todos os filhos visíveis estão prontos.
**`StreamingManager`** executa: fila por prioridade, concorrência limitada, teto de ms por quadro para geometria, cancelamento, novas tentativas com espera crescente, histerese de 8 s e descarte por orçamento. Item em demanda nunca é descartado.

**Relevo e cor** entram pelo mesmo gerenciador: a malha de um bloco espera o relevo dele, enquanto o pai continua na tela.

*Planejado:* setores de estrelas (etapa 4) e galáxias (etapa 5) usam o mesmo gerenciador, como novos grupos de demanda.

## 6. Renderização
Alvo HDR (`HalfFloat`) → camadas de trás para frente → bloom → ACES, sRGB e pontilhado.

1. Estrelas e astros-ponto. 2. Sol e planetas por distância, cada um com planos de corte próprios. 3. Plataforma. 4. Nave.

- **Atmosfera:** Rayleigh, Mie e ozônio integrados por pixel, com tabela de transmitância calculada na CPU. O espalhamento múltiplo é aproximado.
- **Superfície:** `TerrainField` é a fonte única de altura para malha, voo e altímetro. Cada bloco vira, num worker, um mapa com inclinação e sombra projetada pelo relevo; abaixo da resolução dos dados há ruído procedural.
- **Nuvens:** marcha por volume em meia resolução perto da camada (Alto e Ultra) e camada plana de longe; as duas se fundem.
- **Lançamento:** nas vistas externas, plataforma, nave e fumaça dividem a mesma profundidade. A sombra da nave vem de uma silhueta invisível.
- **Estrelas:** tamanho aparente real, com escurecimento de limbo, cor pela temperatura e granulação de perto.
- **Exoplanetas:** o mesmo desenho de esfera dos planetas, com cor calculada no lugar do mapa (`PROCEDURAL`).
- **Por câmera:** `App.#render` compõe o quadro uma vez; `App.#draw` o desenha por câmera. Na tela há uma; no modo VR, uma por olho, com a projeção assimétrica do visor e os planos de corte de cada camada. Só nave e plataforma têm paralaxe entre os olhos.

## 7. Viagem
- Variável integrada: celeridade `u = γv`. A velocidade `v = u/√(1+u²/c²)` é menor que c por construção.
- **Assistido:** a alavanca define velocidade; aceleração limitada pelo regime; motores compensam a gravidade.
- **Inercial:** a alavanca define empuxo; gravidade do astro dominante com integrador simplético. Órbitas reais são possíveis.
- **Ar:** densidade da atmosfera-padrão de 1976, arrasto quadrático e limite de velocidade pela pressão dinâmica.
- **Terreno:** a nave olha à frente, sobe diante de montanhas e nunca toca o solo.
- **Lançamento:** `LaunchSequence` é uma máquina de estados pura que devolve comandos, falas e planos de câmera.
- **Limite por proximidade:** proporcional à altitude e à distância de frenagem relativística.
- **Sistemas estelares:** `CelestialSystem.enter` troca o conjunto ativo de astros. A posição continua em ponto fixo a partir do Sol, então nada precisa ser recalculado.
- **Travessia:** `FlightModel.transit` conta de 15 a 60 s; a nave sai pela boca gêmea, de frente para a estrela.
- O relógio corre 1:1. O tempo próprio da nave é acumulado à parte.

## 8. Comunicação entre módulos
Comandos (`command:*`) saem da interface; fatos (`flight:*`, `nav:*`, `scale:*`, `stream:*`) saem dos sistemas. A lista única está em `core/contracts.js` e o `EventBus` recusa nomes fora dela. O áudio já é um ouvinte desses fatos; a ORION também; progressão e eventos serão, sem alterar os emissores. O estado contínuo é lido pelo retrato (`snapshot`) montado no `App`.

## 9. Desempenho no Android

| Risco | Mitigação atual | Situação |
|---|---|---|
| Atmosfera por pixel | 8 amostras no Econômico; descarte fora da casca | medir em aparelho |
| Ruído da superfície | 2 oitavas no Econômico; oitavas somem com a distância | medir em aparelho |
| Memória de vídeo | texturas 2K, máscaras em 1 canal: ~37 MB no Econômico | medido no Chromium |
| Aquecimento | resolução dinâmica até 55% | medir em aparelho |
| Travada ao enviar textura 4K | envio durante a aproximação, fora do primeiro desenho | melhora com KTX2/Basis (*planejado*) |
| Coleta de lixo por vetores temporários | 34 astros por quadro; os distantes são só um ponto | medir em aparelho |
| Perda de contexto WebGL | aviso ao jogador | restauração automática *planejada* |

**Nenhum aparelho Android real foi testado até aqui.** A verificação usou Chromium com GPU por software e emulação de toque; ela prova funcionamento, não taxa de quadros.

## 10. Critérios de teste
Coordenadas: passo de 1 m exato de 6.800 km a 14 Gpc. Efemérides: diferença da interpolação < 25 cm; ponto subsolar < 0,01°. Voo: órbita com Δa/a < 10⁻⁹ por volta; sem travessia de planeta a 0,9999c; Terra→Lua sem salto. Streaming: sem buracos, sem vazamento. Ponta a ponta: tecla, mouse e toque reais, sem erro no console.
