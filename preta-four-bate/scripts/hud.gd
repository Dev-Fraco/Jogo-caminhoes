class_name Hud
extends CanvasLayer
## HUD 100% touch: botões grandes (o teclado só aparece se você quiser digitar pra mesa).

signal action(name: String)
signal frase(texto: String)  # frase digitada pra conversar com a mesa

const C_BG := Color(0.07, 0.05, 0.04, 0.84)
const C_GOLD := Color(1.0, 0.82, 0.3)
const C_CREAM := Color(0.98, 0.93, 0.82)
const C_GREEN := Color(0.45, 0.95, 0.55)
const AVATAR_CORES := [Color(0.2, 0.55, 0.85), Color(0.85, 0.45, 0.15), Color(0.55, 0.3, 0.75), Color(0.2, 0.6, 0.4)]

var root: Control
var menu_aberto := false  # menu principal na tela: o HUD do jogo fica escondido
const MILHO := "res://assets/ui/milho.png"
var game_ui: Control  # tudo do jogo; some quando abre uma janela
var summary_box: VBoxContainer
var overlay_scroll: ScrollContainer
var overlay_sub: Label
var msg_label: Label
var msg_panel: PanelContainer
var toast_label: Label
var toast_panel: PanelContainer
var buttons := {}
var pot_values := {}  # "bate"/"preta"/"four" -> Label
var pot_panels := {}
var monte_label: Label
var lixo_label: Label
var avatares: Array = []  # foto de cada jogador nas etiquetas de cima
var player_tags: Array = []  # [{panel, name, info, avatar}]
var overlay: Control
var overlay_panel: PanelContainer
var overlay_title: Label
var overlay_body: RichTextLabel
var overlay_buttons: HFlowContainer
var _ui_blockers: Array = []
var _font: Font

const REGRAS := """[b]PRETA, FOUR E BATE[/b] — jogo de baralho do Ceará

[b]Baralho:[/b] 2 baralhos completos (104 cartas). Cada jogador recebe 9 cartas.

[b]Valores:[/b] J = 11, Q = 12, K = 13 e o A vale 14 e também 1.

[b]Jogo (3 cartas):[/b]
• Trinca do mesmo número com naipes diferentes: 8 8 8, J J J, A A A...
• Sequência do mesmo naipe: 7 8 9, 9 10 J, J Q K, Q K A, A 2 3.
  (K A 2 não vale)

[b]BATE:[/b] ganha a rodada quem formar 3 jogos. Na sua vez você compra (do monte ou do lixo) e fica com 10 cartas: bate com 3 jogos de 3 e descarta a que sobrou, ou com um four + 2 trincas.

[b]AVANÇAR PRA BATER:[/b] se alguém jogou uma carta no lixo e você bate com ela, toque na carta do lixo logo depois do descarte: você avança fora da sua vez, pega a carta e bate. Não aparece aviso nenhum, fique de olho! Se não tocar, a vez passa. Os robôs também avançam: vale quem for mais rápido.

[b]CAÇA AO FOUR:[/b] se alguém bater e o four ainda não tiver saído, quem bateu leva o pote do Bate e os outros continuam puxando e descartando até alguém fazer o four. Quem não bateu pode pegar do lixo e ir baixando jogo pra montar o four (o four pode ter até 3 cartas do lixo, mas só sai quando a carta que fecha ele for comprada do monte). Se o monte acabar na caça, o lixo é embaralhado de novo (menos a carta de cima) e todo mundo continua pedindo carta atrás do four. Se quem bateu tinha um four no jogo, já leva o four também. Quem bateu também continua: compra uma carta do monte e, se ela completar um jogo dele na mesa virando four (ex.: 8 8 8 + 8, ou 7 8 9 + 10 do mesmo naipe), leva o four. Quem bateu não pega do lixo na caça.

[b]BAIXAR OU ESCONDER:[/b] quando você arma um jogo, pode baixar na mesa (todo mundo vê, e o jogo já conta pra bater) ou deixar escondido na mão pra ninguém saber que está armado. Baixar uma preta ou um four já vale como mostrar a aposta.

[b]PRETA:[/b] aposta casada por fora (veja abaixo). Ganha quem mostrar primeiro um jogo todo preto (sequência de espadas ♠ ou de paus ♣, ex: 3 4 5 de espadas). A preta só vale com cartas puxadas de dentro (as distribuídas e as compradas do monte): carta pega do lixo não serve pra preta. Se na hora de distribuir mais de um jogador vier com preta, ganha o jogo maior; se empatar, divide meio a meio.

[b]FOUR:[/b] aposta de todos (1 grão cada). É sempre uma carta a mais: 10 J Q K do mesmo naipe, ou 8 8 8 8 de naipes diferentes. O four pode ter até 3 cartas pegas do lixo, mas só é liberado quando a carta que fecha o four é comprada do monte. Ex.: você tem 7♥ 7♠ 7♦ e pega o 7♣ do lixo: ainda não vale. Na outra vez, se vier do monte outro 7 (mesmo repetido), aí vale; se vier outra carta, continua esperando. Four com as 4 cartas do lixo não vale. Mesma regra da preta para quem mostra primeiro e para empate.

[b]Ordem:[/b] as cartas giram no sentido horário. Começa sempre quem está depois de quem ganhou a rodada anterior. Na primeira rodada, cada um puxa uma carta: quem puxar a mais alta é o 'ganhador' e o próximo começa.

[b]Apostas (grãos de milho):[/b] toda rodada cada um põe 3 grãos no Bate e 1 no Four. Se ninguém bater ou ninguém fizer o four, o pote fica pra próxima rodada.

[b]Preta casada:[/b] a preta é apostada por fora. Antes de dar as cartas aparece "Apostar no jogo de preta?": quem aposta casa 3 grãos, e quem mostrar a preta primeiro leva todo o milho casado. Só quem casou pode ganhar a preta. Se ninguém fizer, o milho volta pra quem casou (e precisa de pelo menos 2 casando).
[b]ALL IN:[/b] na mesma pergunta dá pra ir de ALL IN e casar todo o seu milho na preta. Aí quem casou 3 grãos escolhe: PAGAR (cobre o valor, ou paga o que tiver) ou CORRER (perde os 3 grãos e não pode mais ganhar a preta). Se todo mundo correr, quem foi de all in leva o milho casado na hora. Ninguém ganha de outro mais do que ele mesmo apostou: o que sobra volta pro dono. Se a preta não sair, todo o milho casado volta.

[b]Quem dá as cartas:[/b] quem ganhou a rodada recolhe as cartas, traça, embaralha e distribui uma por uma; começa quem está depois dele.

[b]Jogo limpo:[/b] as 104 cartas são sempre as mesmas, nenhuma é criada na hora. O monte não tem ordem pronta: cada carta é sorteada na hora em que alguém compra ou recebe, entre as que ainda estão no monte, com os números aleatórios do próprio celular. Ninguém sabe antes qual carta vai sair, nem o jogo, nem os robôs. Os robôs só enxergam as cartas deles, igual a você. No fim da rodada, VER CARTAS mostra as cartas na ordem em que saíram.

[b]Online no Wi-Fi:[/b] em Começar Partida, escolha Online. Um celular abre a mesa (pública, que aparece pra quem está no mesmo Wi-Fi, ou privada, com código de 5 números) e os outros entram. Lugar vazio é robô. Quem abriu a mesa é o anfitrião: ele começa a partida e as próximas rodadas. Toque em FALAR pra mandar uma frase pra mesa.

[b]Conversar com a mesa:[/b] toque uma vez no microfone (botão vermelho à esquerda) pra ligar a conversa e é só falar, sem apertar mais nada. Quando você termina a frase, Chico, Zé Bigode, Raimundo ou o Tonho da rede respondem em voz alta, e o microfone volta a ouvir sozinho. Toque de novo pra desligar. Chame pelo nome ("Chico, conta uma piada") ou olhe pra pessoa. Dá pra pedir dica ("qual carta eu descarto?"), perguntar quem está ganhando, de quem é a vez, as regras da preta e do four, pedir causo, piada, falar de futebol, forró, comida... Também dá pra digitar no botão ⌨. As vozes já vêm no jogo (funcionam sem internet); pra te ouvir, o celular usa o reconhecimento de voz dele. Em Configurações dá pra ligar as legendas ou desligar a voz deles.

[b]A plateia e o Junim Danado:[/b] o pessoal do bar fica assistindo, uns em pé e outros sentados, conversando entre si e vibrando no fim da rodada. O Junim Danado é o menino que a cada rodada fica do lado de um jogador dando pitaco: diz se pega do lixo ou compra do monte e aponta a carta que ele jogaria. Quando ele fica do lado de outro, de vez em quando entrega o jogo dele pra você ("O Chico tá cheio de copas!"). Toque em JUNIM (ou fale com ele no microfone) pra responder: "Vai pra lá, peste!", "Vai entregar o jogo de outro, abençoado!", "Te aquieta, menino buliçoso!"... Ele vai pro lado de outro jogador, fica calado ou responde. Dá pra desligar em Configurações ("Junim Danado").

[b]Os robôs têm jeito próprio:[/b] o Zé Bigode é defensivo (presta atenção no que o próximo pega do lixo e no que ele baixou, e segura a carta que ele quer), o Raimundo é arriscado (pega do lixo com qualquer melhorazinha) e o Chico é meio-termo. Quando alguém pega a carta que outro soltou, rola provocação na mesa.

[b]Junim pede milho:[/b] quando você bate, o Junim às vezes pede 2 grãos pelo pitaco. Dar ou não é com você (mas ele chama de mão de vaca!).

[b]Modos:[/b] em Começar Partida tem CONTRA ROBÔS, CAMPEONATO DO BAR, MODO TREINO e ONLINE.
• Campeonato: 7 rodadas valendo pontos (bater 3, preta 2, four 2). Quem fizer mais é o campeão; se for você, leva 100 grãos e a garrafa de ouro vai pra prateleira do Chico. Dá pra parar e continuar depois.
• Treino: o Junim fica do teu lado a partida inteira e explica num balão o porquê de cada jogada.

[b]Conquistas, enfeites e loja:[/b] em Perfil você vê as conquistas (cada uma bota um enfeite no bar: bandeirinhas, chapéu de couro, quadro do Padim, galo de barro, sanfona, filtro de barro, placa do fiado, garrafa de ouro e a pipa do Junim), as estatísticas (maior all in, maior sequência, você contra cada robô, campeonatos) e a loja de enfeites, onde se compra com milho as costas das cartas, a toalha da mesa, a cor do rádio e o chapéu do Junim.

[b]Andar pelo bar:[/b] toque em ANDAR (em cima, à esquerda) pra levantar da cadeira. Arraste o dedo no lado esquerdo da tela pra andar (aparece um joystick) e no lado direito pra olhar em volta. Chegando perto das coisas aparece um botão: trocar a música do rádio, fazer carinho no gato e no cachorro, pedir um café no balcão, olhar a rua pela janela, conversar com o Tonho, com o pessoal da mesa e da plateia, falar com o Junim, tocar a sanfona... 1ª/3ª PESSOA troca a câmera. Quando chegar a sua vez aparece o aviso: toque em SENTAR e seu personagem volta pra cadeira.

[b]Rádio:[/b] toque no radinho do balcão pra trocar de música.

[b]Volume dos sons:[/b] em Configurações → VOLUME DOS SONS (ou na Pausa → VOLUME) tem uma barrinha pra cada som: volume geral, cartas e efeitos, vozes do pessoal, rádio, bar (gato, cachorro, grilo, moto) e chuva e trovão. Tudo pra esquerda deixa mudo.

[b]O bar está vivo:[/b] a tarde vira noite pela janela, às vezes chove no telhado (com goteira no balde, relâmpago e trovão), o gato anda no balcão e derruba garrafa, o cachorro magro levanta quando o milho cai e late quando alguém bate, a Dona Maria chama o Chico na porta e o pessoal toma café e cachaça.

[b]Como jogar no celular:[/b]
• No começo da rodada, toque em DISTRIBUIR (ou no monte) pra dar 9 cartas pra cada um.
• Toque no MONTE ou no LIXO (na mesa ou nos botões) para comprar.
• Toque numa carta da sua mão para escolher e depois em DESCARTAR, ou arraste a carta pra cima, até a mesa, e solte pra jogar.
• Arraste uma carta pro lado pra mudar de lugar no leque (ou use ◀ ▶). ORGANIZAR junta os jogos.
• VIRAR vira a carta escolhida na sua mão.
• Arraste o dedo na tela para olhar em volta.
• BAIXAR JOGO acende quando você tem um jogo armado.
• VER MESA dá zoom em primeira pessoa: + / − ou pinça pra aproximar, arraste pra olhar em volta, toque numa carta da mesa pra chegar perto. VOLTAR retorna.
• Quando acender, toque em PRETA!, FOUR! ou BATI!"""


func _ready() -> void:
	layer = 10
	_font = load("res://assets/fonts/DejaVuSans-Bold.ttf")
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = _make_theme()
	add_child(root)
	game_ui = Control.new()
	game_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	game_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(game_ui)
	_build_top()
	_build_columns()
	_build_toast()
	_build_overlay()
	_build_conversa()
	set_table_view(false)


# ------------------------------------------------------------------ tema

func _box(col: Color, radius: int = 18, border: Color = Color(0, 0, 0, 0), bw: int = 0) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = col
	s.set_corner_radius_all(radius)
	s.content_margin_left = 14
	s.content_margin_right = 14
	s.content_margin_top = 8
	s.content_margin_bottom = 8
	s.anti_aliasing = true
	if bw > 0:
		s.border_color = border
		s.set_border_width_all(bw)
	return s


## Painel escuro de vidro fumê com borda dourada fininha e sombra.
func _glass(radius: int = 16, border := Color(1.0, 0.82, 0.3, 0.35)) -> StyleBoxFlat:
	var s := _box(C_BG, radius, border, 2)
	s.shadow_color = Color(0, 0, 0, 0.45)
	s.shadow_size = 8
	s.shadow_offset = Vector2(0, 3)
	return s


func _make_theme() -> Theme:
	var t := Theme.new()
	t.default_font = _font
	t.default_font_size = 22
	t.set_stylebox("panel", "PanelContainer", _glass())
	t.set_color("font_color", "Label", Color.WHITE)
	t.set_color("font_outline_color", "Label", Color(0, 0, 0, 0.85))
	t.set_constant("outline_size", "Label", 4)
	t.set_color("default_color", "RichTextLabel", Color.WHITE)
	t.set_font("bold_font", "RichTextLabel", _font)
	t.set_font("normal_font", "RichTextLabel", _font)
	t.set_stylebox("panel", "PopupPanel", _glass())
	var grab := _box(Color(1.0, 0.82, 0.3, 0.6), 6)
	grab.set_content_margin_all(3)
	t.set_stylebox("grabber", "VScrollBar", grab)
	t.set_stylebox("grabber_highlight", "VScrollBar", grab)
	t.set_stylebox("grabber_pressed", "VScrollBar", grab)
	var trilho := _box(Color(1, 1, 1, 0.08), 6)
	trilho.set_content_margin_all(0)
	trilho.content_margin_left = 3
	trilho.content_margin_right = 3
	t.set_stylebox("scroll", "VScrollBar", trilho)
	return t


## Botão "de verdade": cor cheia, brilho em cima, sombra embaixo e degrau que afunda ao tocar.
func _btn_box(col: Color, state: String) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.anti_aliasing = true
	s.set_corner_radius_all(18)
	s.content_margin_left = 12
	s.content_margin_right = 12
	s.content_margin_top = 6
	s.content_margin_bottom = 6
	match state:
		"normal", "hover":
			s.bg_color = col.lightened(0.08) if state == "hover" else col
			s.border_color = col.darkened(0.45)
			s.border_width_bottom = 6
			s.border_width_top = 2
			s.border_width_left = 2
			s.border_width_right = 2
			s.border_blend = false
			s.shadow_color = Color(0, 0, 0, 0.4)
			s.shadow_size = 6
			s.shadow_offset = Vector2(0, 4)
			s.content_margin_bottom = 8
		"pressed":
			s.bg_color = col.darkened(0.15)
			s.border_color = col.darkened(0.5)
			s.set_border_width_all(2)
			s.content_margin_top = 10
			s.content_margin_bottom = 4
			s.shadow_color = Color(0, 0, 0, 0.3)
			s.shadow_size = 2
		"disabled":
			s.bg_color = Color(0.13, 0.12, 0.11, 0.62)
			s.border_color = Color(1, 1, 1, 0.08)
			s.set_border_width_all(2)
			s.border_width_bottom = 4
			s.content_margin_bottom = 8
		"glow":
			s.bg_color = col.lightened(0.15)
			s.border_color = C_GOLD
			s.set_border_width_all(3)
			s.border_width_bottom = 6
			s.shadow_color = Color(1.0, 0.8, 0.25, 0.75)
			s.shadow_size = 16
			s.content_margin_bottom = 8
	return s


func _style_button(b: Button, col: Color) -> void:
	b.set_meta("col", col)
	for st in ["normal", "hover", "pressed", "disabled"]:
		b.add_theme_stylebox_override(st, _btn_box(col, st))
	b.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	b.add_theme_color_override("font_color", Color.WHITE)
	b.add_theme_color_override("font_hover_color", Color.WHITE)
	b.add_theme_color_override("font_pressed_color", Color(1, 1, 1, 0.9))
	b.add_theme_color_override("font_disabled_color", Color(1, 1, 1, 0.28))
	b.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.7))
	b.add_theme_constant_override("outline_size", 5)


func _button(act: String, text: String, col: Color, size: Vector2, font_size: int = 24) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = size
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", font_size)
	_style_button(b, col)
	b.pressed.connect(func():
		Som.tocar("clique")
		action.emit(act))
	b.button_down.connect(func(): _bump(b))
	buttons[act] = b
	return b


## Pequeno "aperto" ao tocar.
func _bump(b: Control) -> void:
	b.pivot_offset = b.size * 0.5
	var tw := create_tween()
	tw.tween_property(b, "scale", Vector2(0.94, 0.94), 0.06)
	tw.tween_property(b, "scale", Vector2.ONE, 0.12).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func _label(text: String, size: int, col := Color.WHITE, outline := 4) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", col)
	l.add_theme_constant_override("outline_size", outline)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _hbox(sep: int) -> HBoxContainer:
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", sep)
	h.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return h


func _vbox(sep: int) -> VBoxContainer:
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", sep)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return v


# ------------------------------------------------------------------ layout

func _build_top() -> void:
	# Faixa de cima: menu | jogadores | potes
	var bar := _hbox(12)
	bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	bar.offset_left = 16
	bar.offset_right = -16
	bar.offset_top = 12
	bar.alignment = BoxContainer.ALIGNMENT_CENTER
	game_ui.add_child(bar)

	var menu := _button("menu", "☰", Color(0.3, 0.22, 0.15), Vector2(64, 64), 30)
	for st in ["normal", "hover", "pressed", "disabled"]:
		(menu.get_theme_stylebox(st) as StyleBoxFlat).set_corner_radius_all(32)
	bar.add_child(menu)
	_ui_blockers.append(menu)
	var chat := _button("chat", "💬", Color(0.15, 0.4, 0.55), Vector2(64, 64), 26)
	chat.text = "FALAR"
	chat.add_theme_font_size_override("font_size", 15)
	for st in ["normal", "hover", "pressed", "disabled"]:
		(chat.get_theme_stylebox(st) as StyleBoxFlat).set_corner_radius_all(32)
	chat.visible = false
	chat.position = Vector2(16, 88)
	game_ui.add_child(chat)
	_ui_blockers.append(chat)

	var players_box := _hbox(8)
	bar.add_child(players_box)
	for i in 4:
		players_box.add_child(_player_tag(i))

	var gap := Control.new()
	gap.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	gap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bar.add_child(gap)

	var pots := _hbox(6)
	bar.add_child(pots)
	pots.add_child(_pot_badge("bate", "BATE", Color(0.95, 0.65, 0.15)))
	pots.add_child(_pot_badge("preta", "♠ PRETA", Color(0.85, 0.85, 0.9)))
	pots.add_child(_pot_badge("four", "★ FOUR", Color(0.8, 0.5, 1.0)))
	# Monte e lixo
	var mp := PanelContainer.new()
	mp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mp.custom_minimum_size = Vector2(100, 64)
	var mv := _vbox(0)
	mv.alignment = BoxContainer.ALIGNMENT_CENTER
	mp.add_child(mv)
	monte_label = _label("MONTE 0", 15, Color(0.62, 0.83, 1.0))
	lixo_label = _label("LIXO —", 15, C_CREAM)
	mv.add_child(monte_label)
	mv.add_child(lixo_label)
	pots.add_child(mp)

	# Mensagem: faixa no meio, embaixo da barra
	msg_panel = PanelContainer.new()
	var ms := _glass(22, Color(1.0, 0.82, 0.3, 0.55))
	ms.content_margin_left = 22
	ms.content_margin_right = 22
	ms.content_margin_top = 6
	ms.content_margin_bottom = 6
	msg_panel.add_theme_stylebox_override("panel", ms)
	msg_panel.set_anchors_preset(Control.PRESET_CENTER_TOP)
	msg_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	msg_panel.offset_top = 88
	msg_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	game_ui.add_child(msg_panel)
	msg_label = _label("", 21, C_GOLD)
	msg_label.custom_minimum_size = Vector2(560, 0)
	msg_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	msg_panel.add_child(msg_label)
	msg_panel.visible = false


func _player_tag(i: int) -> Control:
	var p := PanelContainer.new()
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	p.custom_minimum_size = Vector2(150, 64)
	var sb := _glass(14, Color(1, 1, 1, 0.12))
	sb.content_margin_left = 8
	sb.content_margin_right = 10
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	p.add_theme_stylebox_override("panel", sb)
	var h := _hbox(8)
	p.add_child(h)
	var av := PanelContainer.new()
	av.mouse_filter = Control.MOUSE_FILTER_IGNORE
	av.custom_minimum_size = Vector2(40, 40)
	av.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var ab := _box(AVATAR_CORES[i], 20, Color(1, 1, 1, 0.7), 2)
	ab.content_margin_left = 0
	ab.content_margin_right = 0
	ab.content_margin_top = 0
	ab.content_margin_bottom = 0
	av.add_theme_stylebox_override("panel", ab)
	av.clip_children = CanvasItem.CLIP_CHILDREN_AND_DRAW
	var al := _label("?", 20)
	av.add_child(al)
	var at := TextureRect.new()
	at.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	at.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	at.mouse_filter = Control.MOUSE_FILTER_IGNORE
	av.add_child(at)
	h.add_child(av)
	var v := _vbox(0)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	h.add_child(v)
	var nl := _label("", 16, Color.WHITE)
	nl.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	var info := RichTextLabel.new()
	info.bbcode_enabled = true
	info.fit_content = true
	info.autowrap_mode = TextServer.AUTOWRAP_OFF
	info.scroll_active = false
	info.mouse_filter = Control.MOUSE_FILTER_IGNORE
	info.custom_minimum_size = Vector2(88, 0)
	info.add_theme_font_size_override("normal_font_size", 14)
	info.add_theme_font_size_override("bold_font_size", 14)
	v.add_child(nl)
	v.add_child(info)
	player_tags.append({"panel": p, "name": nl, "info": info, "avatar": al, "foto": at, "sb": sb})
	return p


func _pot_badge(key: String, title: String, col: Color) -> Control:
	var p := PanelContainer.new()
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	p.custom_minimum_size = Vector2(96, 64)
	var sb := _glass(14, Color(col, 0.6))
	sb.content_margin_top = 4
	sb.content_margin_bottom = 4
	sb.border_width_top = 4
	p.add_theme_stylebox_override("panel", sb)
	var v := _vbox(-2)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	p.add_child(v)
	v.add_child(_label(title, 13, col, 3))
	var vr := _hbox(3)
	vr.alignment = BoxContainer.ALIGNMENT_CENTER
	vr.add_child(milho_icon(20))
	var val := _label("0", 24, C_GOLD)
	vr.add_child(val)
	v.add_child(vr)
	pot_values[key] = val
	pot_panels[key] = p
	return p


func _column(left: bool) -> VBoxContainer:
	var tray := PanelContainer.new()
	var sb := _glass(20, Color(1, 1, 1, 0.08))
	sb.bg_color = Color(0.05, 0.035, 0.03, 0.45)
	sb.set_content_margin_all(10)
	tray.add_theme_stylebox_override("panel", sb)
	tray.set_anchors_preset(Control.PRESET_BOTTOM_LEFT if left else Control.PRESET_BOTTOM_RIGHT)
	tray.grow_vertical = Control.GROW_DIRECTION_BEGIN
	tray.grow_horizontal = Control.GROW_DIRECTION_END if left else Control.GROW_DIRECTION_BEGIN
	var off := 14.0 if left else -14.0
	tray.offset_left = off
	tray.offset_right = off
	tray.offset_top = -14
	tray.offset_bottom = -14
	tray.mouse_filter = Control.MOUSE_FILTER_IGNORE
	game_ui.add_child(tray)
	var col := _vbox(10)
	tray.add_child(col)
	return col


func _build_columns() -> void:
	var left := _column(true)
	var cinza := Color(0.36, 0.3, 0.26)
	var sort := _button("sort", "⇅ ORGANIZAR", cinza, Vector2(196, 48), 17)
	left.add_child(sort)
	_ui_blockers.append(sort)
	var row := _hbox(6)
	left.add_child(row)
	for b in [_button("left", "◀", cinza, Vector2(52, 54), 22),
			_button("flip", "↻ VIRAR", Color(0.55, 0.36, 0.18), Vector2(80, 54), 16),
			_button("right", "▶", cinza, Vector2(52, 54), 22)]:
		row.add_child(b)
		_ui_blockers.append(b)
	for b in [_button("preta", "♠ PRETA!", Color(0.16, 0.16, 0.2), Vector2(196, 66), 25),
			_button("four", "★ FOUR!", Color(0.52, 0.2, 0.68), Vector2(196, 66), 25),
			_button("bater", "✔ BATI!", Color(0.9, 0.55, 0.08), Vector2(196, 66), 27)]:
		left.add_child(b)
		_ui_blockers.append(b)

	var right := _column(false)
	for b in [_button("zoom_in", "⊕  ZOOM", Color(0.2, 0.5, 0.38), Vector2(196, 66), 23),
			_button("zoom_out", "⊖  ZOOM", Color(0.2, 0.5, 0.38), Vector2(196, 66), 23),
			_button("view", "◉ VER MESA", Color(0.36, 0.3, 0.26), Vector2(196, 48), 17),
			_button("meld", "⬇ BAIXAR JOGO", Color(0.22, 0.42, 0.7), Vector2(196, 62), 19),
			_button("deck", "COMPRAR\nMONTE", Color(0.14, 0.45, 0.78), Vector2(196, 76), 21),
			_button("trash", "PEGAR\nLIXO", Color(0.16, 0.56, 0.36), Vector2(196, 76), 21),
			_button("discard", "⬆ DESCARTAR", Color(0.78, 0.2, 0.18), Vector2(196, 70), 21)]:
		right.add_child(b)
		_ui_blockers.append(b)


## Vista da mesa com zoom: some com os botões de jogo e mostra só zoom e VOLTAR.
func set_table_view(on: bool) -> void:
	for k in buttons:
		if k == "menu" or k == "view" or k == "chat":
			continue
		buttons[k].visible = (k == "zoom_in" or k == "zoom_out") == on
	buttons["view"].text = "⌂ VOLTAR" if on else "◉ VER MESA"


func _build_toast() -> void:
	toast_panel = PanelContainer.new()
	var sb := _glass(26, C_GOLD)
	sb.set_border_width_all(4)
	sb.content_margin_left = 40
	sb.content_margin_right = 40
	sb.content_margin_top = 10
	sb.content_margin_bottom = 14
	sb.shadow_size = 24
	sb.bg_color = Color(0.06, 0.04, 0.03, 0.88)
	toast_panel.add_theme_stylebox_override("panel", sb)
	toast_panel.set_anchors_preset(Control.PRESET_CENTER)
	toast_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	toast_panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	toast_panel.offset_top = -90
	toast_panel.offset_bottom = -90
	toast_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	toast_panel.modulate.a = 0.0
	root.add_child(toast_panel)
	toast_label = _label("", 58, C_GOLD, 12)
	toast_panel.add_child(toast_label)


func _build_overlay() -> void:
	overlay = ColorRect.new()
	(overlay as ColorRect).color = Color(0.02, 0.01, 0.0, 0.66)
	overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	overlay.visible = false
	root.add_child(overlay)
	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	overlay.add_child(center)
	overlay_panel = PanelContainer.new()
	var ps := _box(Color(0.09, 0.06, 0.045, 0.97), 26, C_GOLD, 3)
	ps.shadow_color = Color(0, 0, 0, 0.6)
	ps.shadow_size = 30
	ps.set_content_margin_all(0)
	overlay_panel.add_theme_stylebox_override("panel", ps)
	center.add_child(overlay_panel)
	var outer := _vbox(0)
	overlay_panel.add_child(outer)
	# Cabeçalho verde de feltro
	var head := PanelContainer.new()
	var hs := _box(Color(0.08, 0.32, 0.18), 0)
	hs.corner_radius_top_left = 23
	hs.corner_radius_top_right = 23
	hs.border_color = Color(1.0, 0.82, 0.3, 0.7)
	hs.border_width_bottom = 2
	hs.content_margin_top = 10
	hs.content_margin_bottom = 8
	head.add_theme_stylebox_override("panel", hs)
	outer.add_child(head)
	var hv := _vbox(0)
	head.add_child(hv)
	overlay_title = _label("", 38, C_GOLD, 8)
	hv.add_child(overlay_title)
	var naipes := RichTextLabel.new()
	naipes.bbcode_enabled = true
	naipes.fit_content = true
	naipes.scroll_active = false
	naipes.autowrap_mode = TextServer.AUTOWRAP_OFF
	naipes.mouse_filter = Control.MOUSE_FILTER_IGNORE
	naipes.add_theme_font_size_override("normal_font_size", 18)
	naipes.text = "[center][color=#111]♠[/color]  [color=#e33]♥[/color]  [color=#111]♣[/color]  [color=#e33]♦[/color][/center]"
	hv.add_child(naipes)
	overlay_sub = _label("", 18, C_CREAM, 4)
	overlay_sub.visible = false
	hv.add_child(overlay_sub)

	var m := MarginContainer.new()
	for side in ["left", "right", "top", "bottom"]:
		m.add_theme_constant_override("margin_" + side, 20)
	outer.add_child(m)
	var v := _vbox(16)
	m.add_child(v)
	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size = Vector2(820, 380)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	v.add_child(scroll)
	overlay_scroll = scroll
	summary_box = _vbox(12)
	summary_box.visible = false
	v.add_child(summary_box)
	overlay_body = RichTextLabel.new()
	overlay_body.bbcode_enabled = true
	overlay_body.fit_content = true
	overlay_body.scroll_active = false
	overlay_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	overlay_body.add_theme_font_size_override("normal_font_size", 21)
	overlay_body.add_theme_font_size_override("bold_font_size", 22)
	overlay_body.add_theme_color_override("default_color", C_CREAM)
	overlay_body.add_theme_constant_override("line_separation", 4)
	scroll.add_child(overlay_body)
	overlay_buttons = HFlowContainer.new()
	overlay_buttons.alignment = FlowContainer.ALIGNMENT_CENTER
	overlay_buttons.custom_minimum_size = Vector2(820, 0)
	overlay_buttons.add_theme_constant_override("h_separation", 18)
	overlay_buttons.add_theme_constant_override("v_separation", 12)
	v.add_child(overlay_buttons)


# ------------------------------------------------------------------ API

## Mostra uma janela. opts = [[nome_da_acao, texto, cor], ...]
func show_overlay(title: String, body: String, opts: Array, body_height: float = 380.0) -> void:
	overlay_title.text = title
	overlay_body.text = body
	overlay_sub.visible = false
	overlay_scroll.visible = true
	summary_box.visible = false
	(overlay_body.get_parent() as Control).custom_minimum_size.y = body_height
	_open_overlay(opts)


func _open_overlay(opts: Array) -> void:
	for c in overlay_buttons.get_children():
		c.queue_free()
	for o in opts:
		var b := Button.new()
		b.text = o[1]
		b.custom_minimum_size = Vector2(250, 74)
		b.focus_mode = Control.FOCUS_NONE
		b.add_theme_font_size_override("font_size", 26)
		_style_button(b, o[2])
		var nome: String = o[0]
		b.pressed.connect(func():
			Som.tocar("clique")
			action.emit(nome))
		b.button_down.connect(func(): _bump(b))
		overlay_buttons.add_child(b)
	var was_visible := overlay.visible
	overlay.visible = true
	game_ui.visible = false
	if not was_visible:
		overlay.modulate.a = 0.0
		overlay_panel.pivot_offset = overlay_panel.size * 0.5
		overlay_panel.scale = Vector2(0.9, 0.9)
		var tw := create_tween().set_parallel()
		tw.tween_property(overlay, "modulate:a", 1.0, 0.18)
		tw.tween_property(overlay_panel, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func hide_overlay() -> void:
	overlay.visible = false
	game_ui.visible = not menu_aberto


func milho_icon(tam: float) -> TextureRect:
	var t := TextureRect.new()
	t.texture = load(MILHO)
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	t.custom_minimum_size = Vector2(tam, tam)
	t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return t


# ------------------------------------------------------------------ resumo da rodada

## Carta pequena desenhada (número em cima, naipe grande), vermelha ou preta.
func _mini_card(id: int, w := 50.0) -> Control:
	var p := PanelContainer.new()
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	p.custom_minimum_size = Vector2(w, w * 1.4)
	var sb := _box(Color(0.99, 0.97, 0.92), 7, Color(0.55, 0.5, 0.42), 1)
	sb.set_content_margin_all(2)
	sb.shadow_color = Color(0, 0, 0, 0.5)
	sb.shadow_size = 4
	sb.shadow_offset = Vector2(1, 2)
	p.add_theme_stylebox_override("panel", sb)
	var red := Rules.suit(id) == 1 or Rules.suit(id) == 2
	var col := Color(0.82, 0.08, 0.1) if red else Color(0.08, 0.08, 0.1)
	var v := _vbox(-6)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	p.add_child(v)
	v.add_child(_label(Rules.rank_text(Rules.rank(id)), int(w * 0.42), col, 0))
	v.add_child(_label(Rules.SUIT_SYMBOLS[Rules.suit(id)], int(w * 0.5), col, 0))
	return p


func _cards_row(ids: Array, w := 50.0) -> HBoxContainer:
	var h := _hbox(4)
	for id in ids:
		h.add_child(_mini_card(id, w))
	return h


func _section(title: String, col: Color) -> Array:
	var p := PanelContainer.new()
	var sb := _box(Color(1, 1, 1, 0.04), 14, Color(col, 0.35), 2)
	sb.set_content_margin_all(10)
	p.add_theme_stylebox_override("panel", sb)
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var v := _vbox(8)
	p.add_child(v)
	var t := _label(title, 16, col, 3)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	v.add_child(t)
	return [p, v]


## Tela de fim de rodada: jogos de quem bateu, apostas e placar.
## faixas = [{title, color, cards, text}], placar = [{name, chips, delta, idx, win}]
var _last_summary: Array = []


func show_last_summary() -> void:
	if not _last_summary.is_empty():
		callv("show_summary", _last_summary)


func show_summary(title: String, sub: String, groups: Array, faixas: Array, placar: Array,
		footer: String, opts: Array) -> void:
	_last_summary = [title, sub, groups, faixas, placar, footer, opts]
	overlay_title.text = title
	overlay_sub.text = sub
	overlay_sub.visible = sub != ""
	overlay_scroll.visible = false
	summary_box.visible = true
	for c in summary_box.get_children():
		c.queue_free()
	var cols := _hbox(14)
	summary_box.add_child(cols)

	# Esquerda: jogos e apostas
	var left := _vbox(10)
	left.custom_minimum_size = Vector2(470, 0)
	cols.add_child(left)
	if groups.size() > 0:
		var sec := _section("JOGOS DA BATIDA", C_GOLD)
		left.add_child(sec[0])
		var grid := HFlowContainer.new()
		grid.add_theme_constant_override("h_separation", 16)
		grid.add_theme_constant_override("v_separation", 8)
		grid.mouse_filter = Control.MOUSE_FILTER_IGNORE
		sec[1].add_child(grid)
		for g in groups:
			grid.add_child(_cards_row(g, 44.0 if groups.size() > 3 else 48.0))
	for f in faixas:
		var sec := _section(f.title, f.color)
		left.add_child(sec[0])
		var h := _hbox(12)
		sec[1].add_child(h)
		if (f.cards as Array).size() > 0:
			h.add_child(_cards_row(f.cards, 36.0))
		var l := _label(f.text, 18, C_CREAM, 3)
		l.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(l)

	# Direita: placar
	var sec := _section("PLACAR", Color(0.6, 0.85, 1.0))
	(sec[0] as Control).custom_minimum_size = Vector2(330, 0)
	(sec[0] as Control).size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	cols.add_child(sec[0])
	var ordem := placar.duplicate()
	ordem.sort_custom(func(a, b): return a.chips > b.chips)
	for pl in ordem:
		var row := PanelContainer.new()
		row.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var rs := _box(Color(1.0, 0.82, 0.3, 0.16) if pl.win else Color(1, 1, 1, 0.05), 12,
			C_GOLD if pl.win else Color(1, 1, 1, 0.06), 2)
		rs.content_margin_top = 5
		rs.content_margin_bottom = 5
		row.add_theme_stylebox_override("panel", rs)
		var h := _hbox(10)
		row.add_child(h)
		var av := PanelContainer.new()
		av.custom_minimum_size = Vector2(36, 36)
		av.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var ab := _box(AVATAR_CORES[pl.idx], 18, Color(1, 1, 1, 0.7), 2)
		ab.set_content_margin_all(0)
		av.add_theme_stylebox_override("panel", ab)
		av.add_child(_label(("♛" if pl.win else (pl.name as String).substr(0, 1)), 18))
		h.add_child(av)
		var nm := _label(pl.name, 18)
		nm.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
		nm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(nm)
		var d: int = pl.delta
		var dl := _label(("+%d" % d) if d > 0 else str(d), 16,
			C_GREEN if d > 0 else (Color(1.0, 0.45, 0.4) if d < 0 else Color(0.7, 0.7, 0.7)), 3)
		dl.custom_minimum_size = Vector2(52, 0)
		h.add_child(dl)
		var cb := _hbox(3)
		cb.custom_minimum_size = Vector2(84, 0)
		cb.alignment = BoxContainer.ALIGNMENT_END
		cb.add_child(milho_icon(22))
		cb.add_child(_label("%d" % pl.chips, 18, C_GOLD))
		h.add_child(cb)
		sec[1].add_child(row)

	if footer != "":
		var ft := _label(footer, 17, Color(0.8, 0.76, 0.68), 3)
		summary_box.add_child(ft)
	_open_overlay(opts)


func show_rules(back_action: String) -> void:
	show_overlay("Regras", REGRAS, [[back_action, "VOLTAR", Color(0.2, 0.5, 0.3)]], 420.0)


func set_message(t: String) -> void:
	msg_label.text = t
	msg_panel.visible = t != ""


func set_pots(bate: int, preta: int, four: int, preta_open: bool, four_open: bool, preta_fechada := "SAIU") -> void:
	_set_pot("bate", bate, true)
	_set_pot("preta", preta, preta_open, preta_fechada)
	_set_pot("four", four, four_open)


func _set_pot(key: String, v: int, open: bool, fechado := "SAIU") -> void:
	var l: Label = pot_values[key]
	var txt := str(v) if open else fechado
	if l.text != txt:
		if l.text != "" and open:
			Som.tocar("milho", -5.0, 0.1, 150)
		l.text = txt
		l.pivot_offset = l.size * 0.5
		var tw := create_tween()
		tw.tween_property(l, "scale", Vector2(1.3, 1.3), 0.1)
		tw.tween_property(l, "scale", Vector2.ONE, 0.2)
	l.add_theme_font_size_override("font_size", 24 if open else 18)
	l.add_theme_color_override("font_color", C_GOLD if open else Color(0.6, 0.6, 0.6))
	(pot_panels[key] as Control).modulate = Color.WHITE if open else Color(1, 1, 1, 0.6)
	(l.get_parent().get_child(0) as Control).visible = open


## Cartas no monte (o jogo usa 2 baralhos = 104 cartas).
func set_monte(n: int, lixo := "") -> void:
	monte_label.text = "MONTE %d" % n
	lixo_label.text = "LIXO %s" % (lixo if lixo != "" else "—")


func set_players(names: Array, chips: Array, counts: Array, current: int) -> void:
	for i in mini(names.size(), player_tags.size()):
		var tag: Dictionary = player_tags[i]
		var nome: String = names[i]
		(tag.name as Label).text = nome
		(tag.avatar as Label).text = nome.substr(0, 1)
		(tag.foto as TextureRect).texture = avatares[i] if i < avatares.size() else null
		(tag.info as RichTextLabel).text = "[img=15x15]%s[/img][color=#ffd24d]%d[/color]  [color=#bbbbbb]%d cartas[/color]" % [MILHO, chips[i], counts[i]]
		var sb: StyleBoxFlat = tag.sb
		var atual := i == current
		sb.border_color = C_GREEN if atual else Color(1, 1, 1, 0.12)
		sb.set_border_width_all(3 if atual else 2)
		sb.bg_color = Color(0.06, 0.2, 0.09, 0.88) if atual else C_BG
		sb.shadow_color = Color(0.3, 1.0, 0.45, 0.45) if atual else Color(0, 0, 0, 0.45)


func set_enabled(states: Dictionary) -> void:
	for k in states:
		if buttons.has(k):
			buttons[k].disabled = not states[k]


## Botões de aposta brilham e pulsam quando dá pra usar.
func set_glow(btn: String, on: bool) -> void:
	var b: Button = buttons[btn]
	var col: Color = b.get_meta("col")
	if on:
		if not b.has_meta("tw"):
			b.add_theme_stylebox_override("normal", _btn_box(col, "glow"))
			b.add_theme_stylebox_override("hover", _btn_box(col, "glow"))
			var tw := create_tween().set_loops()
			tw.tween_property(b, "modulate", Color(1.35, 1.3, 1.0), 0.4)
			tw.tween_property(b, "modulate", Color.WHITE, 0.4)
			b.set_meta("tw", tw)
	else:
		if b.has_meta("tw"):
			(b.get_meta("tw") as Tween).kill()
			b.remove_meta("tw")
			b.add_theme_stylebox_override("normal", _btn_box(col, "normal"))
			b.add_theme_stylebox_override("hover", _btn_box(col, "hover"))
		b.modulate = Color.WHITE


func toast(t: String, col: Color = C_GOLD) -> void:
	var up := t.to_upper()
	if up.begins_with("BATEU"):
		Som.tocar("bateu")
	elif up.begins_with("PRETA"):
		Som.tocar("preta")
	elif up.begins_with("FOUR"):
		Som.tocar("four")
	elif up.begins_with("AVANÇOU"):
		Som.tocar("avancou")
	elif up.begins_with("CAÇA"):
		Som.tocar("caca")
	elif t.begins_with("+"):
		Som.tocar("milho_muito")
	else:
		Som.tocar("aviso", -4.0)
	toast_label.text = t
	toast_label.add_theme_color_override("font_color", col)
	var sb: StyleBoxFlat = toast_panel.get_theme_stylebox("panel")
	sb.border_color = col
	sb.shadow_color = Color(col, 0.35)
	toast_panel.reset_size()
	toast_panel.pivot_offset = toast_panel.get_combined_minimum_size() * 0.5
	if toast_panel.has_meta("tw"):
		(toast_panel.get_meta("tw") as Tween).kill()
	var tw := create_tween()
	toast_panel.set_meta("tw", tw)
	toast_panel.scale = Vector2(0.5, 0.5)
	toast_panel.modulate.a = 1.0
	tw.tween_property(toast_panel, "scale", Vector2.ONE, 0.28).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_interval(1.3)
	tw.tween_property(toast_panel, "modulate:a", 0.0, 0.4)


## Chat rápido: só aparece no jogo online.
func set_chat(on: bool) -> void:
	buttons["chat"].visible = on
	var y := 160.0 if on else 88.0
	buttons["mic"].position = Vector2(16, y)
	buttons["digitar"].position = Vector2(88, y + 6)
	buttons["junim"].position = Vector2(148, y + 6)
	buttons["andar"].position = Vector2(258 if buttons["junim"].visible else 148, y + 6)


# ------------------------------------------------------------------ conversa por voz

var legenda: PanelContainer  # "Ouvindo..." + o que já entendeu
var legenda_label: Label
var caixa_texto: PanelContainer
var campo_texto: LineEdit
var _mic_ativo := false
var _baloes := {}  # lugar -> balão na tela (um por vez)


func _build_conversa() -> void:
	var mic := _button("mic", "", Color(0.55, 0.2, 0.15), Vector2(64, 64), 28)
	for st in ["normal", "hover", "pressed", "disabled"]:
		(mic.get_theme_stylebox(st) as StyleBoxFlat).set_corner_radius_all(32)
	var ic := IconeMic.new()
	ic.set_anchors_preset(Control.PRESET_FULL_RECT)
	ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mic.add_child(ic)
	mic.position = Vector2(16, 88)
	game_ui.add_child(mic)
	_ui_blockers.append(mic)
	var dig := _button("digitar", "⌨", Color(0.3, 0.26, 0.2), Vector2(52, 52), 24)
	for st in ["normal", "hover", "pressed", "disabled"]:
		(dig.get_theme_stylebox(st) as StyleBoxFlat).set_corner_radius_all(26)
	dig.position = Vector2(88, 94)
	game_ui.add_child(dig)
	_ui_blockers.append(dig)
	var jun := _button("junim", "JUNIM", Color(0.62, 0.45, 0.08), Vector2(104, 52), 19)
	for st in ["normal", "hover", "pressed", "disabled"]:
		(jun.get_theme_stylebox(st) as StyleBoxFlat).set_corner_radius_all(26)
	jun.position = Vector2(148, 94)
	game_ui.add_child(jun)
	_ui_blockers.append(jun)
	var andar := _button("andar", "ANDAR", Color(0.2, 0.45, 0.6), Vector2(104, 52), 19)
	for st in ["normal", "hover", "pressed", "disabled"]:
		(andar.get_theme_stylebox(st) as StyleBoxFlat).set_corner_radius_all(26)
	andar.position = Vector2(258, 94)
	game_ui.add_child(andar)
	_ui_blockers.append(andar)

	legenda = PanelContainer.new()
	var sb := _box(Color(0.07, 0.05, 0.04, 0.88), 16, Color(0.85, 0.3, 0.2), 2)
	legenda.add_theme_stylebox_override("panel", sb)
	legenda.mouse_filter = Control.MOUSE_FILTER_IGNORE
	legenda.set_anchors_preset(Control.PRESET_CENTER_TOP)
	legenda.offset_top = 215
	legenda.grow_horizontal = Control.GROW_DIRECTION_BOTH
	legenda_label = _label("", 20, C_CREAM, 3)
	legenda_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	legenda_label.custom_minimum_size = Vector2(420, 0)
	legenda.add_child(legenda_label)
	legenda.visible = false
	root.add_child(legenda)

	caixa_texto = PanelContainer.new()
	caixa_texto.add_theme_stylebox_override("panel", _box(C_BG, 18, C_GOLD, 2))
	caixa_texto.set_anchors_preset(Control.PRESET_CENTER_TOP)
	caixa_texto.offset_top = 90
	caixa_texto.grow_horizontal = Control.GROW_DIRECTION_BOTH
	var h := _hbox(10)
	h.mouse_filter = Control.MOUSE_FILTER_PASS
	caixa_texto.add_child(h)
	campo_texto = LineEdit.new()
	campo_texto.custom_minimum_size = Vector2(520, 56)
	campo_texto.placeholder_text = "Fale com a mesa (ex.: Chico, conta uma piada)"
	campo_texto.add_theme_font_size_override("font_size", 22)
	campo_texto.max_length = 160
	campo_texto.text_submitted.connect(func(_t): _enviar_texto())
	h.add_child(campo_texto)
	var env := Button.new()
	env.text = "FALAR"
	env.custom_minimum_size = Vector2(110, 56)
	env.focus_mode = Control.FOCUS_NONE
	env.add_theme_font_size_override("font_size", 20)
	_style_button(env, Color(0.2, 0.5, 0.3))
	env.pressed.connect(_enviar_texto)
	h.add_child(env)
	var fe := Button.new()
	fe.text = "✕"
	fe.custom_minimum_size = Vector2(56, 56)
	fe.focus_mode = Control.FOCUS_NONE
	fe.add_theme_font_size_override("font_size", 22)
	_style_button(fe, Color(0.36, 0.3, 0.26))
	fe.pressed.connect(fechar_digitar)
	h.add_child(fe)
	caixa_texto.visible = false
	root.add_child(caixa_texto)
	_ui_blockers.append(caixa_texto)


func abrir_digitar() -> void:
	caixa_texto.visible = true
	campo_texto.text = ""
	campo_texto.grab_focus()


func fechar_digitar() -> void:
	caixa_texto.visible = false
	campo_texto.release_focus()
	DisplayServer.virtual_keyboard_hide()


func _enviar_texto() -> void:
	var t := campo_texto.text.strip_edges()
	fechar_digitar()
	if t != "":
		frase.emit(t)


## Microfone ligado: o botão fica vermelho e pulsa com a voz.
## Microfone: vermelho pulsando enquanto ouve; laranja quando o pessoal está falando.
func mic_estado(ligado: bool, nivel := 0.0, _texto := "") -> void:
	var b: Button = buttons["mic"]
	if ligado != _mic_ativo:
		_mic_ativo = ligado
		_style_button(b, Color(0.9, 0.15, 0.1) if ligado else Color(0.55, 0.2, 0.15))
		for st in ["normal", "hover", "pressed", "disabled"]:
			(b.get_theme_stylebox(st) as StyleBoxFlat).set_corner_radius_all(32)
	b.pivot_offset = b.size * 0.5
	b.scale = Vector2.ONE * (1.0 + 0.25 * clampf(nivel, 0.0, 1.0)) if ligado else Vector2.ONE


func mostrar_legenda(t: String, segundos := 0.0) -> void:
	legenda.visible = true
	legenda_label.text = t
	legenda.reset_size()
	if legenda.has_meta("tw"):
		(legenda.get_meta("tw") as Tween).kill()
		legenda.remove_meta("tw")
	legenda.modulate.a = 1.0
	if segundos > 0.0:
		var tw := create_tween()
		legenda.set_meta("tw", tw)
		tw.tween_interval(segundos)
		tw.tween_property(legenda, "modulate:a", 0.0, 0.4)
		tw.tween_callback(func(): legenda.visible = false)


func esconder_legenda() -> void:
	legenda.visible = false


## Balão de fala embaixo da etiqueta do jogador i.
func balao(i: int, texto: String, dur := 2.6) -> void:
	if i < 0 or i >= player_tags.size():
		return
	var tag: Control = player_tags[i].panel
	var r := tag.get_global_rect()
	_balao(i, texto, dur, Vector2(r.position.x + r.size.x * 0.5, r.end.y + 8))


## Balão solto na tela (ex.: em cima do Tonho da rede).
func balao_em(chave: Variant, pos: Vector2, texto: String, dur := 2.6) -> void:
	_balao(chave, texto, dur, pos)


func _balao(chave: Variant, texto: String, dur: float, ponto: Vector2) -> void:
	if _baloes.has(chave) and is_instance_valid(_baloes[chave]):
		(_baloes[chave] as Node).queue_free()
	var p := PanelContainer.new()
	var sb := _box(Color(0.98, 0.95, 0.86), 16, Color(0.4, 0.25, 0.1), 3)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	sb.shadow_color = Color(0, 0, 0, 0.4)
	sb.shadow_size = 8
	p.add_theme_stylebox_override("panel", sb)
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var lb := _label(texto, 19, Color(0.25, 0.12, 0.04), 0)
	if texto.length() > 34:
		lb.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		lb.custom_minimum_size = Vector2(360, 0)
	p.add_child(lb)
	root.add_child(p)
	_baloes[chave] = p
	Som.tocar("pop")
	p.reset_size()
	var tam := p.get_combined_minimum_size()
	p.position = Vector2(ponto.x - tam.x * 0.5, ponto.y)
	p.position.x = clampf(p.position.x, 8.0, root.size.x - tam.x - 8.0)
	p.position.y = clampf(p.position.y, 8.0, root.size.y - tam.y - 8.0)
	p.scale = Vector2(0.6, 0.6)
	p.pivot_offset = Vector2(tam.x * 0.5, 0)
	var tw := create_tween()
	tw.tween_property(p, "scale", Vector2.ONE, 0.2).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_interval(dur)
	tw.tween_property(p, "modulate:a", 0.0, 0.4)
	tw.tween_callback(p.queue_free)


## O toque caiu em cima de algum controle do HUD?
func is_point_on_ui(p: Vector2) -> bool:
	if overlay.visible:
		return true
	for c in _ui_blockers:
		var ctl: Control = c
		if ctl.is_visible_in_tree() and ctl.get_global_rect().has_point(p):
			return true
	return false


## Desenho do microfone (a fonte do jogo não tem o emoji).
class IconeMic:
	extends Control

	func _draw() -> void:
		var c := size * 0.5
		var w := Color.WHITE
		draw_rect(Rect2(c + Vector2(-7, -18), Vector2(14, 22)), w)
		draw_circle(c + Vector2(0, -18), 7, w)
		draw_circle(c + Vector2(0, 4), 7, w)
		draw_arc(c + Vector2(0, 0), 12, 0.15, PI - 0.15, 16, w, 3.0, true)
		draw_line(c + Vector2(0, 12), c + Vector2(0, 19), w, 3.0)
		draw_line(c + Vector2(-8, 19), c + Vector2(8, 19), w, 3.0)


# ------------------------------------------------------------ painel de volume

var volumes_painel: Control


## Painel com uma barrinha por canal (geral, efeitos, vozes, rádio, ambiente, chuva).
## Muda na hora; ao fechar chama `ao_fechar` (que salva o perfil).
func abrir_volumes(vols: Dictionary, ao_fechar: Callable) -> void:
	if volumes_painel:
		volumes_painel.queue_free()
	var t := Control.new()
	t.set_anchors_preset(Control.PRESET_FULL_RECT)
	t.process_mode = Node.PROCESS_MODE_ALWAYS
	volumes_painel = t
	var dim := ColorRect.new()
	dim.color = Color(0.02, 0.01, 0.0, 0.72)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.mouse_filter = Control.MOUSE_FILTER_STOP
	t.add_child(dim)
	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	t.add_child(center)
	var painel := PanelContainer.new()
	var sb := _box(Color(0.24, 0.14, 0.07, 0.97), 22, Color(1.0, 0.78, 0.35, 0.85), 4)
	sb.set_content_margin_all(22)
	painel.add_theme_stylebox_override("panel", sb)
	painel.custom_minimum_size = Vector2(820, 0)
	center.add_child(painel)
	var v := _vbox(12)
	painel.add_child(v)
	v.add_child(_label("Volume dos Sons", 34, C_GOLD, 8))
	for c in Som.CANAIS:
		var canal: String = c[0]
		var h := _hbox(14)
		v.add_child(h)
		var nome := _label(c[1], 19, Color(0.98, 0.93, 0.82), 3)
		nome.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
		nome.custom_minimum_size = Vector2(340, 0)
		nome.clip_text = true
		h.add_child(nome)
		var sl := HSlider.new()
		sl.min_value = 0
		sl.max_value = 100
		sl.step = 5
		sl.value = roundf(float(vols.get(canal, c[2])) * 100.0)
		sl.custom_minimum_size = Vector2(330, 48)
		sl.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		sl.focus_mode = Control.FOCUS_NONE
		var trilho := _box(Color(0.1, 0.06, 0.03), 8, Color(1, 1, 1, 0.15), 1)
		trilho.content_margin_top = 6
		trilho.content_margin_bottom = 6
		sl.add_theme_stylebox_override("slider", trilho)
		var cheio := _box(Color(0.95, 0.7, 0.2), 8)
		cheio.content_margin_top = 6
		cheio.content_margin_bottom = 6
		sl.add_theme_stylebox_override("grabber_area", cheio)
		sl.add_theme_stylebox_override("grabber_area_highlight", cheio)
		sl.add_theme_icon_override("grabber", _bolinha(30, Color(1.0, 0.9, 0.6)))
		sl.add_theme_icon_override("grabber_highlight", _bolinha(34, Color(1.0, 0.95, 0.75)))
		h.add_child(sl)
		var pct := _label("", 20, Color.WHITE, 3)
		pct.custom_minimum_size = Vector2(80, 0)
		h.add_child(pct)
		var mostrar := func(val: float) -> void:
			pct.text = "MUDO" if val <= 0.0 else "%d%%" % int(val)
			pct.add_theme_color_override("font_color", Color(1.0, 0.5, 0.4) if val <= 0.0 else Color.WHITE)
		mostrar.call(sl.value)
		sl.value_changed.connect(func(val: float):
			vols[canal] = val / 100.0
			Som.aplicar_volumes(vols)
			mostrar.call(val)
			if canal in ["Master", "Efeitos"]:
				Som.tocar("clique", 0.0, 0.06, 120))
	var dica := _label("Arraste pra esquerda pra abaixar. Tudo pra esquerda deixa mudo.", 15, Color(0.85, 0.78, 0.65), 3)
	v.add_child(dica)
	var row := _hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(row)
	var padrao := Button.new()
	padrao.text = "PADRÃO"
	padrao.custom_minimum_size = Vector2(200, 60)
	padrao.focus_mode = Control.FOCUS_NONE
	padrao.add_theme_font_size_override("font_size", 22)
	_style_button(padrao, Color(0.36, 0.3, 0.26))
	padrao.pressed.connect(func():
		vols.clear()
		Som.aplicar_volumes(vols)
		abrir_volumes(vols, ao_fechar))
	row.add_child(padrao)
	var ok := Button.new()
	ok.text = "PRONTO"
	ok.custom_minimum_size = Vector2(220, 60)
	ok.focus_mode = Control.FOCUS_NONE
	ok.add_theme_font_size_override("font_size", 22)
	_style_button(ok, C_GREEN.darkened(0.35))
	ok.pressed.connect(func():
		Som.tocar("clique")
		t.queue_free()
		volumes_painel = null
		if ao_fechar.is_valid():
			ao_fechar.call())
	row.add_child(ok)
	root.add_child(t)


func _bolinha(tam: int, cor: Color) -> Texture2D:
	var img := Image.create(tam, tam, false, Image.FORMAT_RGBA8)
	var c := (tam - 1) * 0.5
	for y in tam:
		for x in tam:
			var d := Vector2(x - c, y - c).length()
			var a := clampf(c - d + 0.5, 0.0, 1.0)
			var borda := clampf(d - (c - 3.0), 0.0, 1.0)
			img.set_pixel(x, y, Color(cor.lerp(Color(0.45, 0.25, 0.08), borda), a))
	return ImageTexture.create_from_image(img)

