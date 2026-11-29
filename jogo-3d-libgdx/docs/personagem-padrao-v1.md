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

**Personagem padrão do jogo:** corpo humano (manequim) com a skin tática SEM LIMITES 01 por cima.

| Camada | Arquivo do jogo | Origem |
|---|---|---|
| Corpo base | `assets/models/manequim_base/manequim_base.mdl` | `modelos_fonte/blender/manequim_com_esqueleto.glb` (MPFB2, CC0) |
| Roupa (skin tática) | `assets/models/skin_roupa/skin_roupa.mdl` | `SEM_LIMITES_Roupa_Rigged.glb`, sem as peças de pele e olhos |

- A roupa tem o mesmo esqueleto do corpo. Cada quadro, o jogo copia as juntas do corpo para a roupa (`Character.sincronizaCamada`).
- Os pesos dos dois vêm dos GLB pelo `ferramentas/modelos/conversor_pesos_glb.py`. Para excluir as peças de corpo da roupa, use o quarto argumento: `pele,olho`.
- Teste: `testes-mira/com/exemplo/jogo3d/PersonagensTests.java` confere que a roupa segue as juntas do corpo ao mirar.
- Animações de movimento: **Idle** (parado, 2,50 s), **Walk** (andar, 1,33 s), **Run** (correr, 0,92 s) e
  **Crouch** (agachado, 2,92 s). Retargetadas da Quaternius Universal Animation Library (CC0): Idle_Loop,
  Walk_Loop, Jog_Fwd_Loop e Crouch_Idle_Loop. Geradas por `ferramentas/modelos/retarget_quaternius.py` no
  `modelos_fonte/g3dj/models/manequim_base/manequim_base.g3dj` (depois, ModelPack gera o `.mdl`).
- O deslocamento horizontal do quadril é zerado: o personagem anda no lugar e o jogo move a posição. O ritmo
  do andar e do correr acompanha a velocidade do jogador (referência: 3,6 m/s e 8 m/s).
- Pulo e queda: sem clipe próprio; no ar o personagem fica na pose de parado.
- Poses por código por cima dos clipes: mirar e recarregar (braço direito), coice (antebraço) e inclinar ao
  levar tiro. Guardar o braço não tem pose própria: o braço já cai ao lado do corpo no clipe Idle.
- Evidência: `production/qa/evidence/clipes-manequim-2026-11-29.png` (poses do jogo) e
  `clipes-fonte-quaternius-2026-11-29.png` (mesmos quadros na biblioteca original).
- Conhecido: no Crouch, o pé direito do clipe original fica uns 7 cm acima do chão em parte do ciclo; o Run
  tem a perna de trás bem levantada (é o estilo do clipe da biblioteca).
- Emotes e bandeirão: removidos. Serão feitos de novo com o novo sistema de emotes.

**Ainda não conferido no aparelho:** a aparência em movimento no celular (os testes e a evidência são do
esqueleto, não da pele no celular).
