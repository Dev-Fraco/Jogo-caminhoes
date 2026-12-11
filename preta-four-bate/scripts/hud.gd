class_name Hud
extends CanvasLayer
## HUD 100% touch: botões grandes, nada de teclado.

signal action(name: String)

const C_BG := Color(0.08, 0.06, 0.05, 0.82)
const C_GOLD := Color(1.0, 0.82, 0.3)

var root: Control
var msg_label: Label
var pots_label: RichTextLabel
var chips_label: RichTextLabel
var toast_label: Label
var buttons := {}
var overlay: Control
var overlay_panel: PanelContainer
var overlay_title: Label
var overlay_body: RichTextLabel
var overlay_buttons: HFlowContainer
var _ui_blockers: Array = []
var _font: Font
var _pots_text := ""
var _monte := 0
var _lixo := ""

const REGRAS := """[b]PRETA, FOUR E BATE[/b] — jogo de baralho do Ceará

[b]Baralho:[/b] 2 baralhos completos (104 cartas). Cada jogador recebe 9 cartas.

[b]Valores:[/b] J = 11, Q = 12, K = 13 e o A vale 14 e também 1.

[b]Jogo (3 cartas):[/b]
• Trinca do mesmo número com naipes diferentes: 8 8 8, J J J, A A A...
• Sequência do mesmo naipe: 7 8 9, 9 10 J, J Q K, Q K A, A 2 3.
  (K A 2 não vale)

[b]BATE:[/b] ganha a rodada quem formar 3 jogos. Na sua vez você compra (do monte ou do lixo) e fica com 10 cartas: bate com 3 jogos de 3 e descarta a que sobrou, ou com um four + 2 trincas.

[b]AVANÇAR PRA BATER:[/b] se alguém jogou uma carta no lixo e você bate com ela, pode avançar fora da sua vez, pegar a carta e bater. Aparece o botão AVANÇAR PRA BATER! por poucos segundos: seja rápido, os outros também avançam. Se mais de um avançar, vale quem foi mais rápido.

[b]CAÇA AO FOUR:[/b] se alguém bater e o four ainda não tiver saído, quem bateu leva o pote do Bate e os outros continuam puxando e descartando até alguém fazer o four. Se o monte acabar antes, o pote do four fica pra próxima. Se quem bateu tinha um four no jogo, já leva o four também.

[b]BAIXAR OU ESCONDER:[/b] quando você arma um jogo, pode baixar na mesa (todo mundo vê, e o jogo já conta pra bater) ou deixar escondido na mão pra ninguém saber que está armado. Baixar uma preta ou um four já vale como mostrar a aposta.

[b]PRETA:[/b] aposta separada. Ganha quem mostrar primeiro um jogo todo preto (sequência de espadas ♠ ou de paus ♣, ex: 3 4 5 de espadas). A preta só vale com cartas puxadas de dentro (as distribuídas e as compradas do monte): carta pega do lixo não serve pra preta. Se na hora de distribuir mais de um jogador vier com preta, ganha o jogo maior; se empatar, divide meio a meio.

[b]FOUR:[/b] aposta separada. É sempre uma carta a mais: 10 J Q K do mesmo naipe, ou 8 8 8 8 de naipes diferentes. Mesma regra da preta para quem mostra primeiro e para empate.

[b]Ordem:[/b] as cartas giram no sentido horário. Começa sempre quem está depois de quem ganhou a rodada anterior. Na primeira rodada, cada um puxa uma carta: quem puxar a mais alta é o 'ganhador' e o próximo começa.

[b]Apostas:[/b] toda rodada cada um põe 5 fichas no Bate, 2 na Preta e 2 no Four. Se ninguém fizer preta ou four, o pote acumula pra próxima rodada.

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
	_build_top()
	_build_columns()
	_build_advance()
	_build_toast()
	_build_overlay()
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
	if bw > 0:
		s.border_color = border
		s.set_border_width_all(bw)
	return s


func _make_theme() -> Theme:
	var t := Theme.new()
	t.default_font = _font
	t.default_font_size = 22
	t.set_stylebox("panel", "PanelContainer", _box(C_BG, 16))
	t.set_color("font_color", "Label", Color.WHITE)
	t.set_color("font_outline_color", "Label", Color.BLACK)
	t.set_constant("outline_size", "Label", 4)
	t.set_color("default_color", "RichTextLabel", Color.WHITE)
	t.set_font("bold_font", "RichTextLabel", _font)
	t.set_font("normal_font", "RichTextLabel", _font)
	return t


func _style_button(b: Button, col: Color) -> void:
	b.add_theme_stylebox_override("normal", _box(col, 20, Color(1, 1, 1, 0.35), 3))
	b.add_theme_stylebox_override("hover", _box(col.lightened(0.12), 20, Color(1, 1, 1, 0.5), 3))
	b.add_theme_stylebox_override("pressed", _box(col.darkened(0.25), 20, Color(1, 1, 1, 0.7), 3))
	b.add_theme_stylebox_override("disabled", _box(Color(0.22, 0.22, 0.22, 0.6), 20, Color(1, 1, 1, 0.1), 3))
	b.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	b.add_theme_color_override("font_color", Color.WHITE)
	b.add_theme_color_override("font_disabled_color", Color(1, 1, 1, 0.35))
	b.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.8))
	b.add_theme_constant_override("outline_size", 4)


func _button(act: String, text: String, col: Color, size: Vector2, font_size: int = 24) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = size
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", font_size)
	_style_button(b, col)
	b.pressed.connect(func(): action.emit(act))
	buttons[act] = b
	return b


# ------------------------------------------------------------------ layout

func _build_top() -> void:
	var menu := _button("menu", "☰", Color(0.25, 0.2, 0.15), Vector2(72, 64), 30)
	menu.set_anchors_preset(Control.PRESET_TOP_LEFT)
	menu.position = Vector2(20, 16)
	root.add_child(menu)
	_ui_blockers.append(menu)

	var pots_panel := PanelContainer.new()
	pots_panel.set_anchors_preset(Control.PRESET_CENTER_TOP)
	pots_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	pots_panel.offset_top = 12
	pots_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(pots_panel)
	var v := VBoxContainer.new()
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	pots_panel.add_child(v)
	pots_label = RichTextLabel.new()
	pots_label.bbcode_enabled = true
	pots_label.fit_content = true
	pots_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	pots_label.scroll_active = false
	pots_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pots_label.add_theme_font_size_override("normal_font_size", 22)
	pots_label.add_theme_font_size_override("bold_font_size", 22)
	v.add_child(pots_label)
	msg_label = Label.new()
	msg_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	msg_label.add_theme_font_size_override("font_size", 24)
	msg_label.add_theme_color_override("font_color", C_GOLD)
	msg_label.custom_minimum_size = Vector2(640, 0)
	msg_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(msg_label)

	var chips_panel := PanelContainer.new()
	chips_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	chips_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	chips_panel.offset_right = -20
	chips_panel.offset_top = 12
	chips_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(chips_panel)
	chips_label = RichTextLabel.new()
	chips_label.bbcode_enabled = true
	chips_label.fit_content = true
	chips_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	chips_label.scroll_active = false
	chips_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	chips_label.add_theme_font_size_override("normal_font_size", 18)
	chips_label.add_theme_font_size_override("bold_font_size", 18)
	chips_panel.add_child(chips_label)


func _column(left: bool) -> VBoxContainer:
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 12)
	col.set_anchors_preset(Control.PRESET_BOTTOM_LEFT if left else Control.PRESET_BOTTOM_RIGHT)
	col.grow_vertical = Control.GROW_DIRECTION_BEGIN
	col.grow_horizontal = Control.GROW_DIRECTION_END if left else Control.GROW_DIRECTION_BEGIN
	if left:
		col.offset_left = 20
		col.offset_right = 20
	else:
		col.offset_left = -20
		col.offset_right = -20
	col.offset_top = -20
	col.offset_bottom = -20
	col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(col)
	return col


func _build_columns() -> void:
	var left := _column(true)
	var cinza := Color(0.3, 0.28, 0.26)
	var sort := _button("sort", "ORGANIZAR", cinza, Vector2(200, 50), 18)
	left.add_child(sort)
	_ui_blockers.append(sort)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	left.add_child(row)
	for b in [_button("left", "◀", cinza, Vector2(50, 56), 24),
			_button("flip", "VIRAR", Color(0.35, 0.25, 0.15), Vector2(84, 56), 18),
			_button("right", "▶", cinza, Vector2(50, 56), 24)]:
		row.add_child(b)
		_ui_blockers.append(b)
	for b in [_button("preta", "PRETA!", Color(0.12, 0.12, 0.14), Vector2(200, 70), 26),
			_button("four", "FOUR!", Color(0.45, 0.15, 0.55), Vector2(200, 70), 26),
			_button("bater", "BATI!", Color(0.75, 0.45, 0.05), Vector2(200, 70), 28)]:
		left.add_child(b)
		_ui_blockers.append(b)

	var right := _column(false)
	for b in [_button("zoom_in", "+  ZOOM", Color(0.2, 0.4, 0.3), Vector2(200, 70), 24),
			_button("zoom_out", "−  ZOOM", Color(0.2, 0.4, 0.3), Vector2(200, 70), 24),
			_button("view", "VER MESA", Color(0.3, 0.28, 0.26), Vector2(200, 54), 18),
			_button("meld", "BAIXAR JOGO", Color(0.2, 0.35, 0.55), Vector2(200, 70), 22),_button("deck", "COMPRAR\nMONTE", Color(0.12, 0.35, 0.6), Vector2(200, 80), 22),
			_button("trash", "PEGAR\nLIXO", Color(0.15, 0.45, 0.3), Vector2(200, 80), 22),
			_button("discard", "DESCARTAR", Color(0.65, 0.15, 0.15), Vector2(200, 80), 23)]:
		right.add_child(b)
		_ui_blockers.append(b)


## Vista da mesa com zoom: some com os botões de jogo e mostra só zoom e VOLTAR.
func set_table_view(on: bool) -> void:
	for k in buttons:
		if k == "menu" or k == "view" or k == "advance":
			continue
		buttons[k].visible = (k == "zoom_in" or k == "zoom_out") == on
	buttons["view"].text = "VOLTAR" if on else "VER MESA"


## Botão grande que aparece por poucos segundos quando a carta do lixo te faz bater.
func _build_advance() -> void:
	var b := _button("advance", "AVANÇAR PRA BATER!", Color(0.85, 0.35, 0.05), Vector2(440, 96), 34)
	b.set_anchors_preset(Control.PRESET_CENTER)
	b.grow_horizontal = Control.GROW_DIRECTION_BOTH
	b.grow_vertical = Control.GROW_DIRECTION_BOTH
	b.position = Vector2(-220, 40)
	b.visible = false
	root.add_child(b)
	_ui_blockers.append(b)


func show_advance(on: bool) -> void:
	var b: Button = buttons["advance"]
	b.visible = on
	b.disabled = false
	set_glow("advance", on)


func _build_toast() -> void:
	toast_label = Label.new()
	toast_label.set_anchors_preset(Control.PRESET_CENTER)
	toast_label.grow_horizontal = Control.GROW_DIRECTION_BOTH
	toast_label.grow_vertical = Control.GROW_DIRECTION_BOTH
	toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_label.add_theme_font_size_override("font_size", 64)
	toast_label.add_theme_constant_override("outline_size", 14)
	toast_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	toast_label.modulate.a = 0.0
	root.add_child(toast_label)


func _build_overlay() -> void:
	overlay = ColorRect.new()
	(overlay as ColorRect).color = Color(0, 0, 0, 0.6)
	overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	overlay.visible = false
	root.add_child(overlay)
	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	overlay.add_child(center)
	overlay_panel = PanelContainer.new()
	overlay_panel.add_theme_stylebox_override("panel", _box(Color(0.1, 0.07, 0.05, 0.96), 24, C_GOLD, 3))
	center.add_child(overlay_panel)
	var m := MarginContainer.new()
	for side in ["left", "right", "top", "bottom"]:
		m.add_theme_constant_override("margin_" + side, 18)
	overlay_panel.add_child(m)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 14)
	m.add_child(v)
	overlay_title = Label.new()
	overlay_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	overlay_title.add_theme_font_size_override("font_size", 40)
	overlay_title.add_theme_color_override("font_color", C_GOLD)
	v.add_child(overlay_title)
	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size = Vector2(820, 380)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	v.add_child(scroll)
	overlay_body = RichTextLabel.new()
	overlay_body.bbcode_enabled = true
	overlay_body.fit_content = true
	overlay_body.scroll_active = false
	overlay_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	overlay_body.add_theme_font_size_override("normal_font_size", 21)
	overlay_body.add_theme_font_size_override("bold_font_size", 22)
	overlay_body.add_theme_color_override("default_color", Color(0.95, 0.92, 0.85))
	scroll.add_child(overlay_body)
	overlay_buttons = HFlowContainer.new()
	overlay_buttons.alignment = FlowContainer.ALIGNMENT_CENTER
	overlay_buttons.custom_minimum_size = Vector2(820, 0)
	overlay_buttons.add_theme_constant_override("h_separation", 16)
	overlay_buttons.add_theme_constant_override("v_separation", 12)
	v.add_child(overlay_buttons)


# ------------------------------------------------------------------ API

## Mostra uma janela. opts = [[nome_da_acao, texto, cor], ...]
func show_overlay(title: String, body: String, opts: Array, body_height: float = 380.0) -> void:
	overlay_title.text = title
	overlay_body.text = body
	(overlay_body.get_parent() as Control).custom_minimum_size.y = body_height
	for c in overlay_buttons.get_children():
		c.queue_free()
	for o in opts:
		var b := Button.new()
		b.text = o[1]
		b.custom_minimum_size = Vector2(240, 72)
		b.focus_mode = Control.FOCUS_NONE
		b.add_theme_font_size_override("font_size", 26)
		_style_button(b, o[2])
		var nome: String = o[0]
		b.pressed.connect(func(): action.emit(nome))
		overlay_buttons.add_child(b)
	overlay.visible = true


func hide_overlay() -> void:
	overlay.visible = false


func show_rules(back_action: String) -> void:
	show_overlay("Regras", REGRAS, [[back_action, "VOLTAR", Color(0.2, 0.4, 0.25)]], 420.0)


func set_message(t: String) -> void:
	msg_label.text = t


func set_pots(bate: int, preta: int, four: int, preta_open: bool, four_open: bool) -> void:
	var p := "[color=#bbbbbb]fechada[/color]" if not preta_open else "[color=#ffd24d]%d[/color]" % preta
	var f := "[color=#bbbbbb]fechado[/color]" if not four_open else "[color=#ffd24d]%d[/color]" % four
	_pots_text = "Bate: [color=#ffd24d]%d[/color]   |   Preta: %s   |   Four: %s" % [bate, p, f]
	_render_pots()


## Cartas no monte (o jogo usa 2 baralhos = 104 cartas).
func set_monte(n: int, lixo := "") -> void:
	_monte = n
	_lixo = lixo
	_render_pots()


func _render_pots() -> void:
	var lx := ("   |   Lixo: [color=#ffffff]%s[/color]" % _lixo) if _lixo != "" else ""
	pots_label.text = "[center]%s\nMonte: [color=#9fd3ff]%d[/color]/%d%s[/center]" % [_pots_text, _monte, Rules.DECK_SIZE, lx]


func set_players(names: Array, chips: Array, counts: Array, current: int) -> void:
	var t := ""
	for i in names.size():
		var nome: String = names[i]
		var linha := "%s  [color=#ffd24d]%d[/color]  (%d cartas)" % [nome, chips[i], counts[i]]
		if i == current:
			linha = "[color=#7CFC9A]▶ [/color]" + linha
		t += linha + ("\n" if i < names.size() - 1 else "")
	chips_label.text = t


func set_enabled(states: Dictionary) -> void:
	for k in states:
		if buttons.has(k):
			buttons[k].disabled = not states[k]


## Botões de aposta piscam quando dá pra usar.
func set_glow(btn: String, on: bool) -> void:
	var b: Button = buttons[btn]
	if on:
		if not b.has_meta("tw"):
			var tw := create_tween().set_loops()
			tw.tween_property(b, "modulate", Color(1.5, 1.4, 0.8), 0.35)
			tw.tween_property(b, "modulate", Color.WHITE, 0.35)
			b.set_meta("tw", tw)
	else:
		if b.has_meta("tw"):
			(b.get_meta("tw") as Tween).kill()
			b.remove_meta("tw")
		b.modulate = Color.WHITE


func toast(t: String, col: Color = C_GOLD) -> void:
	toast_label.text = t
	toast_label.add_theme_color_override("font_color", col)
	toast_label.pivot_offset = toast_label.size * 0.5
	var tw := create_tween()
	toast_label.scale = Vector2(0.5, 0.5)
	toast_label.modulate.a = 1.0
	tw.tween_property(toast_label, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_interval(1.3)
	tw.tween_property(toast_label, "modulate:a", 0.0, 0.4)


## O toque caiu em cima de algum controle do HUD?
func is_point_on_ui(p: Vector2) -> bool:
	if overlay.visible:
		return true
	for c in _ui_blockers:
		var ctl: Control = c
		if ctl.is_visible_in_tree() and ctl.get_global_rect().has_point(p):
			return true
	return false
