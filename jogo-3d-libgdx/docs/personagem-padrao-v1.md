# SEM LIMITES — Padrão humanoide V1

Base de proporções para o novo sistema de personagens. Todos os personagens masculinos devem usar estas medidas;
o corpo, a roupa, o rosto e o cabelo mudam por cima delas, sem mudar o tamanho.

**Status:** tabela recebida do time (documento de referência). Ainda **não validada** em um modelo 3D real. Antes de
virar padrão definitivo, medir um modelo montado com ela e conferir no jogo.

## Medidas gerais (1,80 m, referência masculina)

| Característica | Medida |
|---|---|
| Altura total | 180 cm |
| Largura dos ombros | 46 cm |
| Largura do peito | 39 cm |
| Largura da cintura | 31 cm |
| Largura do quadril | 36 cm |
| Profundidade do corpo | 22 cm |
| Altura da cabeça | 23 cm |
| Largura da cabeça | 16,5 cm |
| Profundidade da cabeça | 20 cm |

## Cabeça

| Parte | Altura / comprimento | Largura |
|---|---|---|
| Cabeça completa | 23 cm | 16,5 cm |
| Testa | 6 cm | 14 cm |
| Região dos olhos | 4 cm | 14 cm |
| Nariz | 5 cm | 3 cm |
| Boca | 2,5 cm | 6 cm |
| Queixo | 4 cm | 10 cm |
| Pescoço | 8 cm | 9 cm |
| Orelha | 6 cm | 3 cm |

- Olhos separados em aproximadamente 6,5 cm.
- Pescoço conectado à cabeça e ao tronco.
- Mandíbula definida, sem exagero.
- Cabeça estilizada, sem aparência infantil.

## Braços

| Parte | Comprimento | Largura |
|---|---|---|
| Ombro | 10 cm | 14 cm |
| Braço superior | 31 cm | 10,5 cm |
| Cotovelo | — | 9 cm |
| Antebraço | 27 cm | 8,5 cm |
| Pulso | — | 6,5 cm |
| Mão | 19 cm | 9 cm |
| Dedos | 7–9 cm | variável |

Ombro até a ponta dos dedos: cerca de 77 cm.

## Pernas

| Parte | Comprimento | Largura |
|---|---|---|
| Coxa | 46 cm | 17 cm |
| Joelho | — | 11 cm |
| Panturrilha | 41 cm | 12 cm |
| Tornozelo | — | 8 cm |
| Pé | 27 cm | 10 cm |

Volume atlético, sem ficar excessivamente grosso.

## Tronco

| Parte | Altura | Largura |
|---|---|---|
| Peitoral | 20 cm | 39 cm |
| Abdômen | 15 cm | 31 cm |
| Cintura | 8 cm | 31 cm |
| Pelve | 20 cm | 36 cm |
| Costas | 25 cm | 40 cm |

## Distribuição vertical (para a modelagem)

| Região | Altura |
|---|---|
| Cabeça | 23 cm |
| Pescoço | 8 cm |
| Tronco | 42 cm |
| Pelve | 20 cm |
| Pernas | 87 cm |
| **Total** | **180 cm** |

## Esqueleto (rig) recomendado

| Região | Ossos |
|---|---|
| Centro | Root, Hips |
| Coluna | Spine, Spine1, Spine2, Neck, Head |
| Braço direito | Shoulder, UpperArm, Forearm, Hand |
| Braço esquerdo | Shoulder, UpperArm, Forearm, Hand |
| Perna direita | Thigh, Calf, Foot, Toe |
| Perna esquerda | Thigh, Calf, Foot, Toe |
| Mãos | dedos e articulações |
| Rosto | Jaw, Eye_L, Eye_R |

Ossos auxiliares para arma, mochila, capacete e acessórios.

**Atenção ao mapear para o jogo atual:** o modelo atual usa `Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head`,
`RightUpperArm`, `RightForeArm`, `RightHand`, `RightUpperLeg`, `RightLowerLeg`, `RightFoot` (e equivalentes à
esquerda). Os nomes `Thigh` e `Calf` do documento equivalem a `UpperLeg` e `LowerLeg`.

## Padrão visual

- Textura de pele em 2K.
- Roupas com mapas UV separados.
- Olhos com geometria própria.
- Cabelo modelado em mechas.
- Mãos com dedos separados.
- Pés proporcionais.
- Malha preparada para deformação.
- Esqueleto compartilhado entre personagens masculinos e femininos, com ajustes anatômicos.

## Resumo de configuração

| Configuração | Valor |
|---|---|
| Altura | 1,80 m |
| Ombros | 0,46 m |
| Cabeça | 0,23 m |
| Braço | 0,77 m |
| Perna (crotch até o solo) | 0,87 m |
| Pé | 0,27 m |
| Formato | humanoide estilizado |
| Esqueleto | completo |
| Texturas | PBR |
| Formato de saída | GLB/FBX |
| Motor | Java + libGDX |

## Estado atual (personagem principal)

**Personagem padrão do jogo (2026-11-30, versão low poly):** SEM LIMITES feito em código, faces planas, sem
primitivas de caixa. Gerado por `ferramentas/modelos/gerar_personagem_lowpoly.py` sobre o esqueleto completo
Mixamo (65 ossos). Técnica aprendida em `github.com/HUNGPHAM789/claude-blender-lowpoly-humanoid` (MIT,
`lpm.py`): tronco em anéis de seção, membros e cabeça em volumes convexos, cada peça com peso só dos seus
ossos. Medido: no andar, nenhuma aresta deforma; no pulo, 50 de 2.688 arestas. O personagem anterior (abaixo
desta seção, ainda na pasta) tinha 466 no pulo.

Versão anterior (arquivo enviado pelo jogador, convertido):
do arquivo enviado pelo jogador (`Sem_Limites_Character_Rigged.glb`; o jogador informou que foi feito com IA —
ver observação de origem abaixo).

| Arquivo do jogo | Origem |
|---|---|
| `assets/models/sem_limites/sem_limites.mdl` | `Sem_Limites_Character_Rigged.glb`, convertido por `ferramentas/modelos/personagem_glb_para_g3dj.py` |

- **Esqueleto:** completo, padrão Mixamo — os 25 ossos do corpo (Hips…RightToe_End) mais os 40 ossos de
  dedo (polegar a mindinho, 4 segmentos cada). Reconstruído do zero em 2026-11-30 (pedido do jogador):
  - `ferramentas/modelos/personagem_glb_para_g3dj.py --refazer-pesos --trocar-lados`: converte o GLB para
    g3dj, recalcula os pesos por proximidade (os do arquivo original estavam errados — ossos sem peso
    nenhum, sapato pesado na mão — a malha se desmontava ao animar) e gira a cadeia do braço para o
    repouso relaxado (20° da vertical; o rig original tinha o braço ~45° para fora).
  - `ferramentas/modelos/calcular_esqueleto_mixamo.py`: calcula a posição dos 40 ossos de dedo a partir da
    proporção de um esqueleto Mixamo de referência (`mixamo_template.json`, 65 ossos, extraído de um FBX
    Mixamo real), escalada para o tamanho da mão do personagem.
  - `ferramentas/modelos/reconstruir_esqueleto.py`: troca a árvore de ossos do g3dj pelos 65 ossos e
    recalcula o peso de cada vértice pela distância ao osso mais próximo. Tentei primeiro o peso automático
    do Blender (heat diffusion): falhou — a malha vem em ~268 pedaços desconectados (jaqueta, calça, mão,
    sapato são peças separadas), e a difusão de calor não atravessa entre peças soltas.
  - Os ossos de dedo só competem pelo peso dos vértices da própria mão (achados pela peça desconectada que
    contém o osso da mão, não por distância crua): a primeira tentativa usou raio de distância e vazou peso
    de dedo para a calça perto do quadril (a mão fica pertinho do quadril em repouso) — corrigido usando a
    malha já vir em pedaços soltos como fronteira exata.
  - Nenhum clipe atual anima os dedos (ficam na pose de repouso); existem para a malha deformar certo e
    para animações futuras que precisem deles.
- **Animações** (todas pelo nome do clipe, ver `Character.applyClip`): **Idle** (parado), **Crouch**
  (agachado) — Quaternius Universal Animation Library, CC0. **Walk/Run** (andar/correr sem arma),
  **WalkArmed/RunRifle/RunPistol** (com arma), **CrouchWalk/CrouchWalkArmed** (andar agachado),
  **AimRifle/AimPistol** (mirar em pé — pernas travadas na pose do Idle; o arquivo de origem tinha passo),
  **Draw** (puxar a arma), **JumpArmed** (pulo armado) — pacote Mixamo enviado pelo jogador, retargetado por
  `ferramentas/modelos/retarget_mixamo.py`. **JumpSemArma** — `Jump_Loop` da Quaternius.
- O deslocamento horizontal do quadril é zerado: o personagem anda no lugar e o jogo move a posição.
- Poses por código por cima dos clipes: coice (antebraço) e inclinar ao levar tiro. Mirar não tem mais pose
  por código: o clipe AimRifle/AimPistol já põe o braço na frente (ver `Character.clipeDeMira`).
- Evidência: `production/qa/evidence/esqueleto-completo-mixamo-2026-11-30-*.png` (parado, andando, mirando).
- **Origem da arte:** o jogador informou que o personagem foi feito com IA. O arquivo trazido (`.glb` e o
  FBX original dentro do zip) tem marcas de captura de jogo (malhas nomeadas `Mesh_000X.rip`, texturas com
  nome em hash MD5, skin de estilo battle royale comercial) — o `.rip` é o formato do NinjaRipper, uma
  ferramenta de extração de modelo de jogo em execução. O jogador confirmou ciência e autorizou incluir.
- Emotes e bandeirão: removidos. Serão feitos de novo com o novo sistema de emotes.

**Ainda não conferido no aparelho:** a aparência em movimento no celular (os testes e a evidência são do
esqueleto, não da pele no celular).
