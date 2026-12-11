class_name MenuPrincipal
extends CanvasLayer
## Menu principal: nickname na primeira vez, perfil (id, partidas), loja de milho e JOGAR.
## Usa os estilos do Hud pra ficar tudo com a mesma cara.

signal jogar
signal regras
signal loja_fechada

const MILHO_TEX := preload("res://assets/ui/milho.png")
const VERDE := Color(0.15, 0.55, 0.28)
const CINZA := Color(0.36, 0.3, 0.26)

var hud: Hud
var perfil: Perfil
var root: Control
var tela: Control  # tela atual
var loja_do_jogo := false  # a loja foi aberta no meio da partida (sem milho)
var _nick_edit: LineEdit
var _nick_erro: Label
var _trocando_nick := false


func setup(h: Hud, p: Perfil) -> void:
	hud = h
	perfil = p


func _ready() -> void:
	layer = 9
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.theme = hud.root.theme
	add_child(root)
	var fundo := ColorRect.new()
	fundo.color = Color(0.03, 0.02, 0.01, 0.8)
	fundo.set_anchors_preset(Control.PRESET_FULL_RECT)
	fundo.mouse_filter = Control.MOUSE_FILTER_STOP
	root.add_child(fundo)
	visible = false


func is_open() -> bool:
	return visible


# ------------------------------------------------------------------ telas

func _abrir() -> void:
	visible = true
	hud.menu_aberto = true
	hud.game_ui.visible = false


func mostrar() -> void:
	_abrir()
	if not perfil.tem_nick():
		_tela_nick()
	else:
		_tela_principal()


func esconder() -> void:
	visible = false
	hud.menu_aberto = false
	hud.game_ui.visible = not hud.overlay.visible


func mostrar_loja(do_jogo: bool) -> void:
	loja_do_jogo = do_jogo
	_abrir()
	_tela_loja()


func _trocar(c: Control) -> void:
	if tela:
		tela.queue_free()
	tela = c
	root.add_child(c)
	c.modulate.a = 0.0
	create_tween().tween_property(c, "modulate:a", 1.0, 0.2)


## Moldura padrão: título grande em cima e conteúdo centralizado.
func _moldura(sub: String) -> VBoxContainer:
	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	var v := hud._vbox(16)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	center.add_child(v)
	var t := hud._label("PRETA, FOUR E BATE", 52, Hud.C_GOLD, 12)
	v.add_child(t)
	var naipes := RichTextLabel.new()
	naipes.bbcode_enabled = true
	naipes.fit_content = true
	naipes.scroll_active = false
	naipes.autowrap_mode = TextServer.AUTOWRAP_OFF
	naipes.mouse_filter = Control.MOUSE_FILTER_IGNORE
	naipes.add_theme_font_size_override("normal_font_size", 20)
	naipes.text = "[center][color=#ddd]♠[/color]  [color=#e44]♥[/color]   [color=#f3e6c8]%s[/color]   [color=#ddd]♣[/color]  [color=#e44]♦[/color][/center]" % sub
	v.add_child(naipes)
	_trocar(center)
	return v


func _painel(min_size: Vector2) -> Array:
	var p := PanelContainer.new()
	var sb := hud._glass(22, Color(1.0, 0.82, 0.3, 0.5))
	sb.bg_color = Color(0.09, 0.06, 0.045, 0.95)
	sb.set_content_margin_all(22)
	p.add_theme_stylebox_override("panel", sb)
	p.custom_minimum_size = min_size
	var v := hud._vbox(14)
	p.add_child(v)
	return [p, v]


func _botao(texto: String, cor: Color, tam: Vector2, fonte: int, acao: Callable, icone: Texture2D = null) -> Button:
	var b := Button.new()
	b.text = texto
	b.custom_minimum_size = tam
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", fonte)
	hud._style_button(b, cor)
	if icone:
		b.icon = icone
		b.add_theme_constant_override("icon_max_width", int(fonte * 1.4))
		b.add_theme_constant_override("h_separation", 12)
	b.pressed.connect(acao)
	b.button_down.connect(func(): hud._bump(b))
	return b


func _milho_icon(tam: float) -> TextureRect:
	var t := TextureRect.new()
	t.texture = MILHO_TEX
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	t.custom_minimum_size = Vector2(tam, tam)
	t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return t


func _milho_row(n: int, fonte: int) -> HBoxContainer:
	var h := hud._hbox(6)
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	h.add_child(_milho_icon(fonte * 1.3))
	h.add_child(hud._label("%d" % n, fonte, Hud.C_GOLD))
	h.add_child(hud._label("grãos", int(fonte * 0.6), Color(0.85, 0.8, 0.7), 3))
	return h


func _avatar(tam: float, letra: String, cor: Color) -> PanelContainer:
	var av := PanelContainer.new()
	av.custom_minimum_size = Vector2(tam, tam)
	av.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	av.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var ab := hud._box(cor, int(tam / 2), Color(1, 1, 1, 0.8), 3)
	ab.set_content_margin_all(0)
	ab.shadow_color = Color(0, 0, 0, 0.5)
	ab.shadow_size = 8
	av.add_theme_stylebox_override("panel", ab)
	av.add_child(hud._label(letra.substr(0, 1).to_upper(), int(tam * 0.5)))
	return av


# ---- nickname

func _tela_nick() -> void:
	var v := _moldura("Bem-vindo à mesa!")
	var pv := _painel(Vector2(620, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	c.add_child(hud._label("Trocar nickname" if _trocando_nick else "Crie seu nickname", 30, Hud.C_GOLD, 6))
	var info := hud._label("De %d a %d letras. Fica salvo no seu aparelho." % [Perfil.NICK_MIN, Perfil.NICK_MAX], 18, Hud.C_CREAM, 3)
	c.add_child(info)
	_nick_edit = LineEdit.new()
	_nick_edit.custom_minimum_size = Vector2(0, 70)
	_nick_edit.max_length = Perfil.NICK_MAX
	_nick_edit.placeholder_text = "Seu nickname"
	_nick_edit.alignment = HORIZONTAL_ALIGNMENT_CENTER
	_nick_edit.text = perfil.nick
	_nick_edit.add_theme_font_size_override("font_size", 30)
	var es := hud._box(Color(0.02, 0.015, 0.01, 0.9), 14, Color(1.0, 0.82, 0.3, 0.6), 2)
	_nick_edit.add_theme_stylebox_override("normal", es)
	var ef := hud._box(Color(0.02, 0.015, 0.01, 0.95), 14, Hud.C_GOLD, 3)
	_nick_edit.add_theme_stylebox_override("focus", ef)
	_nick_edit.add_theme_color_override("font_color", Color.WHITE)
	_nick_edit.add_theme_color_override("font_placeholder_color", Color(1, 1, 1, 0.3))
	_nick_edit.add_theme_color_override("caret_color", Hud.C_GOLD)
	_nick_edit.text_submitted.connect(func(_t): _confirmar_nick())
	c.add_child(_nick_edit)
	_nick_erro = hud._label("", 18, Color(1.0, 0.45, 0.4), 3)
	c.add_child(_nick_erro)
	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	if _trocando_nick:
		row.add_child(_botao("VOLTAR", CINZA, Vector2(200, 70), 22, func():
			_trocando_nick = false
			_tela_perfil()))
	row.add_child(_botao("CONFIRMAR", VERDE, Vector2(260, 70), 26, _confirmar_nick))
	c.add_child(row)


func _confirmar_nick() -> void:
	var n := Perfil.limpar_nick(_nick_edit.text)
	if n == "":
		_nick_erro.text = "O nickname precisa ter de %d a %d letras." % [Perfil.NICK_MIN, Perfil.NICK_MAX]
		return
	perfil.nick = n
	if perfil.criado_em == "":
		perfil.criado_em = Time.get_date_string_from_system()
	perfil.salvar()
	DisplayServer.virtual_keyboard_hide()
	if _trocando_nick:
		_trocando_nick = false
		_tela_perfil()
	else:
		_tela_principal()


# ---- principal

func _tela_principal() -> void:
	var v := _moldura("o baralho do Ceará")
	var h := hud._hbox(26)
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(h)
	# Cartão do jogador
	var pv := _painel(Vector2(330, 330))
	h.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	c.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(_avatar(96, perfil.nick, Hud.AVATAR_CORES[0]))
	c.add_child(hud._label(perfil.nick, 28))
	c.add_child(hud._label("ID %s" % perfil.id, 16, Color(0.7, 0.68, 0.62), 3))
	c.add_child(_milho_row(perfil.milho, 32))
	c.add_child(hud._label("%d jogadas · %d ganhas" % [perfil.partidas, perfil.ganhas], 17, Hud.C_CREAM, 3))
	# Botões
	var b := hud._vbox(14)
	b.alignment = BoxContainer.ALIGNMENT_CENTER
	h.add_child(b)
	b.add_child(_botao("▶  JOGAR", VERDE, Vector2(380, 92), 36, func(): jogar.emit()))
	b.add_child(_botao("PERFIL", Color(0.22, 0.42, 0.7), Vector2(380, 66), 24, _tela_perfil))
	b.add_child(_botao("LOJA DE MILHO", Color(0.85, 0.55, 0.1), Vector2(380, 66), 24, func(): mostrar_loja(false), MILHO_TEX))
	b.add_child(_botao("REGRAS", CINZA, Vector2(380, 58), 22, func(): regras.emit()))


# ---- perfil

func _tela_perfil() -> void:
	var v := _moldura("Seu perfil")
	var pv := _painel(Vector2(860, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var topo := hud._hbox(20)
	c.add_child(topo)
	topo.add_child(_avatar(84, perfil.nick, Hud.AVATAR_CORES[0]))
	var nv := hud._vbox(2)
	nv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	topo.add_child(nv)
	var nl := hud._label(perfil.nick, 32)
	nl.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	nv.add_child(nl)
	var il := hud._label("ID: %s" % perfil.id, 19, Color(0.75, 0.72, 0.65), 3)
	il.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	nv.add_child(il)
	if perfil.criado_em != "":
		var dl := hud._label("Na mesa desde %s" % perfil.criado_em, 15, Color(0.6, 0.58, 0.52), 3)
		dl.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
		nv.add_child(dl)
	topo.add_child(_botao("COPIAR ID", CINZA, Vector2(150, 54), 16, func():
		DisplayServer.clipboard_set(perfil.id)
		hud.toast("ID copiado")))

	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 12)
	c.add_child(grid)
	var stats := [
		["PARTIDAS JOGADAS", str(perfil.partidas), Color(0.6, 0.85, 1.0)],
		["PARTIDAS GANHAS", str(perfil.ganhas), Hud.C_GREEN],
		["VITÓRIAS", "%d%%" % roundi(perfil.taxa_vitorias()), Hud.C_GOLD],
		["PRETAS GANHAS", str(perfil.pretas), Color(0.92, 0.92, 0.96)],
		["FOURS GANHOS", str(perfil.fours), Color(0.82, 0.55, 1.0)],
		["MILHO", str(perfil.milho), Color(1.0, 0.7, 0.2)],
	]
	for s in stats:
		var tile := PanelContainer.new()
		var ts := hud._box(Color(1, 1, 1, 0.05), 14, Color(s[2], 0.45), 2)
		ts.border_width_top = 4
		ts.set_content_margin_all(10)
		tile.add_theme_stylebox_override("panel", ts)
		tile.custom_minimum_size = Vector2(262, 92)
		var tv := hud._vbox(0)
		tv.alignment = BoxContainer.ALIGNMENT_CENTER
		tile.add_child(tv)
		tv.add_child(hud._label(s[0], 15, s[2], 3))
		if s[0] == "MILHO":
			tv.add_child(_milho_row(perfil.milho, 30))
		else:
			tv.add_child(hud._label(s[1], 34, Color.WHITE))
		grid.add_child(tile)

	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(row)
	row.add_child(_botao("TROCAR NICKNAME", Color(0.22, 0.42, 0.7), Vector2(280, 64), 20, func():
		_trocando_nick = true
		_tela_nick()))
	row.add_child(_botao("VOLTAR", VERDE, Vector2(220, 64), 22, _tela_principal))


# ---- loja

func _tela_loja() -> void:
	var v := _moldura("Loja de Milho")
	var pv := _painel(Vector2(980, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var topo := hud._hbox(10)
	topo.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(topo)
	topo.add_child(hud._label("Seu milho:", 22, Hud.C_CREAM, 3))
	topo.add_child(_milho_row(perfil.milho, 30))
	var packs := hud._hbox(14)
	packs.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(packs)
	var i := 0
	for p in Loja.PACOTES:
		packs.add_child(_pacote_card(p, i))
		i += 1
	var nota := hud._label("Por enquanto é GRÁTIS. Em breve: compra com dinheiro real (R$).", 17, Color(0.75, 0.72, 0.65), 3)
	c.add_child(nota)
	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(row)
	row.add_child(_botao("VOLTAR PRO JOGO" if loja_do_jogo else "VOLTAR", VERDE, Vector2(280, 64), 22, _fechar_loja))


func _pacote_card(p: Dictionary, i: int) -> Control:
	var card := PanelContainer.new()
	var cs := hud._box(Color(0.16, 0.1, 0.04, 0.95), 18, Color(1.0, 0.7, 0.2, 0.6), 2)
	cs.border_width_top = 5
	cs.set_content_margin_all(12)
	cs.shadow_color = Color(0, 0, 0, 0.5)
	cs.shadow_size = 8
	card.add_theme_stylebox_override("panel", cs)
	card.custom_minimum_size = Vector2(218, 0)
	var v := hud._vbox(6)
	card.add_child(v)
	v.add_child(hud._label(String(p.nome).to_upper(), 18, Color(1.0, 0.75, 0.3), 3))
	# Montinho de milho (mais grãos nos pacotes maiores)
	var monte := hud._hbox(-14)
	monte.alignment = BoxContainer.ALIGNMENT_CENTER
	for k in i + 1:
		monte.add_child(_milho_icon(52))
	v.add_child(monte)
	v.add_child(hud._label("+%d grãos" % p.qtd, 26, Hud.C_GOLD))
	var preco := RichTextLabel.new()
	preco.bbcode_enabled = true
	preco.fit_content = true
	preco.scroll_active = false
	preco.autowrap_mode = TextServer.AUTOWRAP_OFF
	preco.mouse_filter = Control.MOUSE_FILTER_IGNORE
	preco.add_theme_font_size_override("normal_font_size", 16)
	preco.text = "[center][color=#888][s]%s[/s][/color]  [color=#7CFC9A]GRÁTIS[/color][/center]" % p.preco if Loja.GRATIS else "[center]%s[/center]" % p.preco
	v.add_child(preco)
	var id: String = p.id
	v.add_child(_botao("PEGAR", VERDE, Vector2(0, 56), 22, func():
		var n := Loja.comprar(id, perfil)
		if n > 0:
			hud.toast("+%d grãos de milho!" % n, Color(1.0, 0.75, 0.25))
			_tela_loja()))
	return card


func _fechar_loja() -> void:
	if loja_do_jogo:
		loja_do_jogo = false
		esconder()
		loja_fechada.emit()
	else:
		_tela_principal()
