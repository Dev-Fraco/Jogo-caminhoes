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
- Animações de movimento: **Idle** (parado, 2,72 s), **Walk** (andar, 0,84 s) e **Run** (correr, 0,64 s),
  retargetadas do pacote **Human Soldier Animations 2.0 FREE** (Kevin Iglesias; Unity Asset Store EULA —
  uso comercial livre, revenda dos arquivos originais proibida, por isso só o resultado do retarget entra
  no repositório): `HumanM@Idle01`, `HumanM@Walk01_Forward`, `HumanM@Run01_Forward`. **Crouch** (agachado,
  2,92 s) continua da Quaternius Universal Animation Library (CC0): `Crouch_Idle_Loop` — o pacote novo não
  tem clipe de agachar.
  - `ferramentas/modelos/export_human_soldier.py` (Blender) junta os FBX do pacote (rig HumanM, ossos
    `B-*`) num só glTF; `ferramentas/modelos/retarget_human_soldier.py` faz o retarget para o
    `modelos_fonte/g3dj/models/manequim_base/manequim_base.g3dj`, **sem mexer no Crouch** (já tinha vindo da
    Quaternius). Depois, ModelPack gera o `.mdl`.
  - O rig do pacote só tem 2 segmentos de coluna (Spine/Chest); o `Spine2` do jogo fica sem clipe nesses três
    (segue o `Spine1` animado, sem dobra própria).
  - O retarget corrige sozinho quadros isolados em que a virada de um osso passa perto do oposto da pose de
    repouso do jogo (ponto sem uma direção contínua definida): substitui o quadro ruim pela interpolação dos
    vizinhos. Aconteceu na perna direita do Walk e do Run (ver `suaviza_picos` no script).
- O deslocamento horizontal do quadril é zerado: o personagem anda no lugar e o jogo move a posição. O ritmo
  do andar e do correr acompanha a velocidade do jogador (referência: 3,6 m/s e 8 m/s).
- Pulo e queda: sem clipe próprio; no ar o personagem fica na pose de parado.
- Poses por código por cima dos clipes: mirar e recarregar (braço direito), coice (antebraço) e inclinar ao
  levar tiro. Guardar o braço não tem pose própria: o braço já cai ao lado do corpo no clipe Idle.
- Evidência: `production/qa/evidence/clipes-human-soldier-2026-11-29.png` (Idle/Walk/Run/Crouch do jogo,
  já com o pacote novo) e `clipes-fonte-quaternius-2026-11-29.png` (Crouch, que continua da Quaternius).
- Conhecido: no Crouch, o pé direito do clipe original fica uns 7 cm acima do chão em parte do ciclo.
- Faltam no pacote novo (pedido do jogador, ainda sem clipe): correr e andar com arma (teria que misturar o
  tronco/braços da pose `WeaponHold_*` com as pernas do Walk/Run), pular com e sem arma (sem clipe de pulo
  no pacote; os da Quaternius continuam disponíveis) e trocar de arma (sem clipe de sacar/guardar).
- Emotes e bandeirão: removidos. Serão feitos de novo com o novo sistema de emotes.

**Ainda não conferido no aparelho:** a aparência em movimento no celular (os testes e a evidência são do
esqueleto, não da pele no celular).
