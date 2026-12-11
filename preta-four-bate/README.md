# Preta, Four e Bate (Godot 4 · 3D · primeira pessoa · mobile)

Jogo de baralho tradicional do Ceará. Você joga numa mesa de bar contra 3 robôs
(Chico, Zé Bigode e Raimundo). Ainda sem modelos de personagens: só a mesa, as cartas e o salão do bar.

## Abrir
1. Instale o **Godot 4.3** (ou mais novo).
2. No Godot: *Importar* → escolha `preta-four-bate/project.godot`.
3. F5 roda no PC (o mouse simula o dedo). Para celular: *Projeto → Exportar → Android*
   (precisa dos export templates e do Android SDK configurados no Godot).

Renderizador: *Compatibility* (OpenGL ES 3), o que roda na maior parte dos celulares. Tela em paisagem.

## Controles (só toque)
- Toque no **monte** ou no **lixo** na mesa (ou nos botões COMPRAR / PEGAR LIXO) para comprar.
- Sua mão fica aberta em leque, com o índice grande no canto de cada carta (estilo baralho de bar).
- Toque numa carta da mão para escolher; **DESCARTAR** joga ela no lixo.
- **BAIXAR JOGO** acende quando você tem um jogo armado: escolha qual baixar na mesa ou
  **DEIXAR ESCONDIDO** na mão. **VER MESA** abaixa o leque pra enxergar a mesa.
- **◀ ▶** mudam a carta escolhida de lugar, **ORGANIZAR** junta os jogos prontos.
- **PRETA!**, **FOUR!** e **BATI!** acendem e piscam quando você pode usar.
- Arraste o dedo na tela para olhar em volta. ☰ abre pausa, regras e nova partida.

## Regras implementadas
- 2 baralhos completos (104 cartas), 9 cartas para cada um.
- Jogo = 3 cartas: trinca do mesmo valor com naipes diferentes, ou sequência do mesmo naipe.
  J=11, Q=12, K=13, A=14 e também 1 (vale A23 e QKA; KA2 não vale).
- **Bate:** na sua vez você compra (fica com 10) e bate com 3 jogos de 3, descartando a que sobra,
  ou com um four + 2 trincas (usa as 10).
- **Baixar ou esconder:** jogo baixado fica na mesa, à vista de todos, e já conta pra bater;
  jogo escondido fica na mão sem ninguém saber. Baixar uma preta ou um four vale como mostrar a aposta.
  Os robôs também escolhem (Chico baixa muito, Zé Bigode quase sempre esconde).
- **Preta:** sequência toda de espadas ou toda de paus. Ganha quem mostrar primeiro. Se na hora de
  distribuir mais de um já vier com preta, ganha o jogo maior (preta de 4 > preta de 3, depois a carta
  mais alta); empate divide o pote meio a meio.
- **Four:** uma carta a mais (10 J Q K do mesmo naipe, ou 8 8 8 8 de naipes diferentes). Mesma regra da preta.
- Sentido horário. Começa quem está depois de quem ganhou a rodada anterior. Na primeira rodada cada um
  puxa uma carta: a mais alta é considerada a "ganhadora" e o próximo começa.
- Apostas por rodada: 5 fichas no Bate, 2 na Preta e 2 no Four. Pote de preta/four sem ganhador acumula.
  Se o monte acabar, o lixo é embaralhado; se não der mais, a rodada termina sem ganhador.

## Estrutura
- `scripts/rules.gd` — regras puras (grupos, preta, four, bater) e a IA dos robôs.
- `scripts/game.gd` — cena 3D, câmera, fluxo das rodadas e dos turnos.
- `scripts/hud.gd` — HUD de toque.
- `scripts/card3d.gd` — carta 3D.
- `assets/cards/` — texturas geradas por `tools/gerar_cartas.py` (Pillow). Fonte: DejaVu Sans Bold.
- `tests/` — `godot --headless --path . -s tests/test_rules.gd` (regras) e `-s tests/test_autoplay.gd`
  (partida automática só com robôs).
