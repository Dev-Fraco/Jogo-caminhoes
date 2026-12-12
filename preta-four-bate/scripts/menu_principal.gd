class_name MenuPrincipal
extends CanvasLayer
## Menu principal desenhado (assets/ui/menu_fundo.jpg) com todas as partes clicáveis:
## perfil, milho (+ loja), configurações, mensagens, apelido + avatares, começar partida,
## loja de milho, perfil do jogador, ranking, regras e roleta.
## A imagem tem 1344x756; o "palco" usa essas coordenadas e é escalado pra caber na tela.

signal jogar
signal regras
signal loja_fechada
signal online_comecar
signal enfeites_mudaram

const FUNDO := preload("res://assets/ui/menu_fundo.jpg")
const MILHO_TEX := preload("res://assets/ui/milho.png")
const CAIXOTE := preload("res://assets/ui/caixote_milho.png")
const TAM := Vector2(1344, 756)
const VERDE := Color(0.15, 0.55, 0.28)
const CINZA := Color(0.36, 0.3, 0.26)
const MADEIRA := Color(0.42, 0.25, 0.12)
const CREME := Color(0.98, 0.93, 0.82)
const PREMIOS := [5, 10, 15, 20, 25, 30, 40, 50]  # roleta do dia (todas as fatias com a mesma chance)
const VERSAO := "3.4"

const MENSAGENS := [
	{"id": "boas_vindas", "titulo": "Bem-vindo à mesa!", "presente": 30,
		"texto": "Que bom ter você no bar! Tome aqui uns grãos de milho pra começar a casar umas pretas."},
	{"id": "jogo_limpo", "titulo": "Jogo limpo, sem trapaça", "presente": 0,
		"texto": "Cada carta é sorteada na hora em que sai do monte: ninguém sabe antes qual vem, nem o jogo nem os robôs. Os robôs só enxergam as cartas deles."},
	{"id": "novidades_18", "titulo": "Novidade: jogo online!", "presente": 15,
		"texto": "Agora dá pra jogar com os amigos no mesmo Wi-Fi: Começar Partida → Online no Wi-Fi. Abra uma mesa pública ou uma sala privada com código. Lugar vazio vira robô, e tem frases prontas pra falar na mesa."},
	{"id": "novidades_17", "titulo": "Novidades da versão 1.7", "presente": 10,
		"texto": "Menu novo do bar, avatares, nível e conquistas, ranking da mesa, roleta do dia com milho grátis, configurações e esta caixa de mensagens."},
]

var hud: Hud
var perfil: Perfil
var root: Control
var fundo_tela: TextureRect
var palco: Control
var tela: Control  # tela por cima do palco (perfil, loja...); null = menu principal
var loja_do_jogo := false
var _nick_edit: LineEdit
var _nome: Label
var _sub_nome: Label
var _barra: Panel
var _barra_txt: Label
var _nivel: Label
var _avatar_img: TextureRect
var _milho_txt: Label
var _msg_badge: PanelContainer
var _msg_badge_txt: Label
var _sel_avatar: Panel
var _avatar_rects: Array = []
var _roda: Control
var _girando := false


var rede: Rede
var modo := "normal"  # normal, campeonato ou treino


func setup(h: Hud, p: Perfil, r: Rede = null) -> void:
	hud = h
	perfil = p
	rede = r


func _ready() -> void:
	layer = 9
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.theme = hud.root.theme
	root.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(root)
	# Fundo que preenche as sobras da tela (celulares mais compridos)
	fundo_tela = TextureRect.new()
	fundo_tela.texture = FUNDO
	fundo_tela.set_anchors_preset(Control.PRESET_FULL_RECT)
	fundo_tela.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	fundo_tela.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	fundo_tela.modulate = Color(0.35, 0.3, 0.27)
	root.add_child(fundo_tela)
	palco = Control.new()
	palco.size = TAM
	palco.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(palco)
	var img := TextureRect.new()
	img.texture = FUNDO
	img.size = TAM
	img.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	img.mouse_filter = Control.MOUSE_FILTER_IGNORE
	palco.add_child(img)
	_montar_palco()
	get_viewport().size_changed.connect(_encaixar)
	_encaixar()
	visible = false
	DisplayServer.screen_set_keep_on(perfil.tela_acesa)


func _encaixar() -> void:
	var vs := get_viewport().get_visible_rect().size
	var k := minf(vs.x / TAM.x, vs.y / TAM.y)
	palco.scale = Vector2(k, k)
	palco.position = (vs - TAM * k) * 0.5


func is_open() -> bool:
	return visible


func _abrir() -> void:
	visible = true
	hud.menu_aberto = true
	hud.game_ui.visible = false
	_atualizar()


func mostrar() -> void:
	_fechar_tela()
	_abrir()


func esconder() -> void:
	visible = false
	hud.menu_aberto = false
	hud.game_ui.visible = not hud.overlay.visible


func mostrar_loja(do_jogo: bool) -> void:
	loja_do_jogo = do_jogo
	_abrir()
	_tela_loja()


# ================================================================== palco (a imagem)

## Área de toque transparente por cima da imagem; ao tocar, clareia um pouco.
func _hot(r: Rect2, acao: Callable, raio := 18) -> Button:
	var b := Button.new()
	b.position = r.position
	b.size = r.size
	b.custom_minimum_size = r.size
	b.focus_mode = Control.FOCUS_NONE
	var vazio := StyleBoxEmpty.new()
	for st in ["normal", "hover", "focus", "disabled", "hover_pressed"]:
		b.add_theme_stylebox_override(st, vazio)
	b.add_theme_stylebox_override("pressed", hud._box(Color(1, 0.95, 0.8, 0.22), raio))
	b.pressed.connect(func(): Som.tocar("clique"))
	b.pressed.connect(acao)
	palco.add_child(b)
	return b


func _texto(pos: Vector2, larg: float, txt: String, tam: int, cor := CREME, alinhar := HORIZONTAL_ALIGNMENT_CENTER) -> Label:
	var l := hud._label(txt, tam, cor, 4)
	l.position = pos
	l.size = Vector2(larg, tam * 1.4)
	l.horizontal_alignment = alinhar
	l.clip_text = true
	palco.add_child(l)
	return l


func _montar_palco() -> void:
	# --- cartão do jogador (canto de cima)
	_avatar_img = TextureRect.new()
	_avatar_img.position = Vector2(43, 41)
	_avatar_img.size = Vector2(89, 93)
	_avatar_img.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_avatar_img.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_avatar_img.mouse_filter = Control.MOUSE_FILTER_IGNORE
	palco.add_child(_avatar_img)
	var badge := Panel.new()
	badge.position = Vector2(112, 106)
	badge.size = Vector2(36, 36)
	badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	badge.add_theme_stylebox_override("panel", hud._box(Color(0.3, 0.38, 0.5), 18, Color(0.95, 0.85, 0.55), 3))
	palco.add_child(badge)
	_nivel = hud._label("1", 18, Color.WHITE, 4)
	_nivel.size = badge.size
	badge.add_child(_nivel)
	_nome = _texto(Vector2(156, 50), 186, "", 23, Color.WHITE, HORIZONTAL_ALIGNMENT_LEFT)
	_sub_nome = _texto(Vector2(156, 78), 186, "", 13, Color(0.95, 0.85, 0.7), HORIZONTAL_ALIGNMENT_LEFT)
	_barra = Panel.new()
	_barra.position = Vector2(157, 103)
	_barra.size = Vector2(10, 15)
	_barra.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_barra.add_theme_stylebox_override("panel", hud._box(Color(0.95, 0.7, 0.2), 8))
	palco.add_child(_barra)
	_barra_txt = _texto(Vector2(152, 100), 194, "", 14, Color.WHITE)
	_hot(Rect2(35, 32, 332, 108), _tela_perfil)

	# --- milho, configurações e mensagens
	_milho_txt = _texto(Vector2(1052, 47), 64, "", 25, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT)
	_hot(Rect2(996, 36, 168, 58), func(): mostrar_loja(false), 26)
	_hot(Rect2(1180, 34, 60, 60), _tela_config, 14)
	_hot(Rect2(1250, 34, 62, 60), _tela_mensagens, 14)
	_msg_badge = PanelContainer.new()
	_msg_badge.position = Vector2(1292, 26)
	_msg_badge.custom_minimum_size = Vector2(26, 26)
	_msg_badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bs := hud._box(Color(0.85, 0.12, 0.1), 13, Color.WHITE, 2)
	bs.set_content_margin_all(0)
	_msg_badge.add_theme_stylebox_override("panel", bs)
	_msg_badge_txt = hud._label("1", 14, Color.WHITE, 3)
	_msg_badge.add_child(_msg_badge_txt)
	palco.add_child(_msg_badge)

	# --- apelido
	_nick_edit = LineEdit.new()
	_nick_edit.position = Vector2(138, 369)
	_nick_edit.size = Vector2(350, 40)
	_nick_edit.max_length = Perfil.NICK_MAX
	_nick_edit.placeholder_text = "Digite seu Nick..."
	_nick_edit.add_theme_font_size_override("font_size", 22)
	var vazio := StyleBoxEmpty.new()
	vazio.content_margin_left = 14
	_nick_edit.add_theme_stylebox_override("normal", vazio)
	_nick_edit.add_theme_stylebox_override("focus", vazio)
	_nick_edit.add_theme_color_override("font_color", CREME)
	_nick_edit.add_theme_color_override("font_placeholder_color", Color(0.93, 0.78, 0.55, 0.75))
	_nick_edit.add_theme_color_override("caret_color", Color(1, 0.85, 0.4))
	_nick_edit.text_submitted.connect(func(_t): _salvar_nick())
	palco.add_child(_nick_edit)
	_hot(Rect2(172, 440, 282, 68), _salvar_nick, 22)

	# --- avatares
	_sel_avatar = Panel.new()
	_sel_avatar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var ss := hud._box(Color(0, 0, 0, 0), 14, Color(1.0, 0.85, 0.3), 5)
	ss.draw_center = false
	_sel_avatar.add_theme_stylebox_override("panel", ss)
	palco.add_child(_sel_avatar)
	var xs := [131, 226, 322, 417]
	for k in 4:
		var r := Rect2(xs[k], 593, 79, 79)
		_avatar_rects.append(r)
		var idx := k + 1
		_hot(r, func(): _escolher_avatar(idx), 12)
	var tw := create_tween().set_loops()
	tw.tween_property(_sel_avatar, "modulate:a", 0.55, 0.6)
	tw.tween_property(_sel_avatar, "modulate:a", 1.0, 0.6)

	# --- botões grandes
	_texto(Vector2(602, 513), 306, "Robôs ou online no Wi-Fi", 17, CREME)
	_hot(Rect2(598, 222, 314, 334), _comecar, 26)
	_texto(Vector2(942, 389), 310, "Milho grátis por enquanto", 17, CREME)
	_hot(Rect2(937, 222, 319, 206), func(): mostrar_loja(false), 24)
	_hot(Rect2(937, 452, 319, 106), _tela_perfil, 20)
	_hot(Rect2(597, 580, 204, 128), _tela_ranking, 20)
	_hot(Rect2(823, 580, 204, 128), func(): regras.emit(), 20)
	_hot(Rect2(1049, 580, 204, 128), _tela_roleta, 20)


func _atualizar() -> void:
	_avatar_img.texture = Perfil.avatar_tex(perfil.avatar)
	_nivel.text = str(perfil.nivel())
	_nome.text = perfil.nick if perfil.tem_nick() else "Novo Jogador"
	_sub_nome.text = "ID %s" % perfil.id
	_barra.size.x = maxf(14.0, 186.0 * perfil.xp_no_nivel() / 100.0)
	_barra_txt.text = "%d/100" % perfil.xp_no_nivel()
	_milho_txt.text = _curto(perfil.milho)
	if not _nick_edit.has_focus():
		_nick_edit.text = perfil.nick
	var n := _mensagens_novas()
	_msg_badge.visible = n > 0
	_msg_badge_txt.text = str(n)
	if perfil.avatar >= 1 and perfil.avatar <= 4:
		var r: Rect2 = _avatar_rects[perfil.avatar - 1]
		_sel_avatar.visible = true
		_sel_avatar.position = r.position - Vector2(4, 4)
		_sel_avatar.size = r.size + Vector2(8, 8)
	else:
		_sel_avatar.visible = false


func _curto(n: int) -> String:
	if n >= 100000:
		return "%dk" % (n / 1000)
	return str(n)


func _salvar_nick() -> void:
	var n := Perfil.limpar_nick(_nick_edit.text)
	if n == "":
		hud.toast("Apelido de %d a %d letras" % [Perfil.NICK_MIN, Perfil.NICK_MAX], Color(1.0, 0.5, 0.4))
		_nick_edit.grab_focus()
		return
	perfil.nick = n
	if perfil.criado_em == "":
		perfil.criado_em = Perfil.hoje()
	perfil.salvar()
	_nick_edit.release_focus()
	DisplayServer.virtual_keyboard_hide()
	hud.toast("Apelido salvo!", Color(0.5, 1.0, 0.6))
	_atualizar()


func _escolher_avatar(i: int) -> void:
	Som.tocar("pop")
	perfil.avatar = i
	perfil.salvar()
	_atualizar()


func _comecar() -> void:
	if not perfil.tem_nick():
		hud.toast("Crie seu apelido primeiro!", Color(1.0, 0.75, 0.3))
		_nick_edit.grab_focus()
		return
	_tela_modo()


func _mensagens_novas() -> int:
	var n := 0
	for m in MENSAGENS:
		if not perfil.lidas.has(m.id) or (m.presente > 0 and not perfil.presentes.has(m.id)):
			n += 1
	return n


# ================================================================== telas por cima

func _fechar_tela() -> void:
	_tela_nome = ""
	if tela:
		tela.queue_free()
		tela = null


func _voltar() -> void:
	_fechar_tela()
	_atualizar()


## Tela por cima do menu: fundo escuro, título e o conteúdo no meio.
func _moldura(titulo: String) -> VBoxContainer:
	_fechar_tela()
	var t := Control.new()
	t.set_anchors_preset(Control.PRESET_FULL_RECT)
	var dim := ColorRect.new()
	dim.color = Color(0.02, 0.01, 0.0, 0.78)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.mouse_filter = Control.MOUSE_FILTER_STOP
	t.add_child(dim)
	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	t.add_child(center)
	var v := hud._vbox(10)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	center.add_child(v)
	v.add_child(hud._label(titulo, 40, Hud.C_GOLD, 10))
	tela = t
	root.add_child(t)
	t.modulate.a = 0.0
	create_tween().tween_property(t, "modulate:a", 1.0, 0.18)
	return v


func _painel(min_size: Vector2) -> Array:
	var p := PanelContainer.new()
	var sb := hud._box(Color(0.24, 0.14, 0.07, 0.97), 22, Color(1.0, 0.78, 0.35, 0.85), 4)
	sb.shadow_color = Color(0, 0, 0, 0.6)
	sb.shadow_size = 18
	sb.set_content_margin_all(20)
	p.add_theme_stylebox_override("panel", sb)
	p.custom_minimum_size = min_size
	var v := hud._vbox(12)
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
		b.add_theme_constant_override("h_separation", 10)
	b.pressed.connect(func(): Som.tocar("clique"))
	if acao.is_valid():
		b.pressed.connect(acao)
	b.button_down.connect(func(): hud._bump(b))
	return b


func _voltar_btn(acao: Callable = Callable()) -> Button:
	return _botao("VOLTAR", VERDE, Vector2(220, 60), 22, acao if acao.is_valid() else _voltar)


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


## Retrato com moldura arredondada.
func _retrato(tex: Texture2D, tam: float, borda := Color(1.0, 0.85, 0.45)) -> PanelContainer:
	var p := PanelContainer.new()
	p.custom_minimum_size = Vector2(tam, tam)
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sb := hud._box(Color(0.2, 0.12, 0.06), int(tam * 0.18), borda, 3)
	sb.set_content_margin_all(3)
	p.add_theme_stylebox_override("panel", sb)
	var t := TextureRect.new()
	t.texture = tex
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	p.add_child(t)
	return p


func _esq(l: Label) -> Label:
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	return l


# ---- perfil do jogador: estatísticas, conquistas e avatares

func _tela_perfil() -> void:
	var v := _moldura("Perfil do Jogador")
	var pv := _painel(Vector2(940, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var topo := hud._hbox(16)
	c.add_child(topo)
	topo.add_child(_retrato(Perfil.avatar_tex(perfil.avatar), 84))
	var nv := hud._vbox(0)
	nv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	nv.alignment = BoxContainer.ALIGNMENT_CENTER
	topo.add_child(nv)
	nv.add_child(_esq(hud._label(perfil.nick if perfil.tem_nick() else "Novo Jogador", 28)))
	nv.add_child(_esq(hud._label("ID: %s" % perfil.id, 17, Color(0.95, 0.85, 0.7), 3)))
	nv.add_child(_esq(hud._label("Nível %d · %d/100 XP%s" % [perfil.nivel(), perfil.xp_no_nivel(),
		("  · Na mesa desde " + perfil.criado_em) if perfil.criado_em != "" else ""], 15, Color(0.85, 0.78, 0.65), 3)))
	# avatares
	var avs := hud._vbox(4)
	topo.add_child(avs)
	avs.add_child(hud._label("AVATAR", 13, Color(1.0, 0.8, 0.4), 3))
	var ar := hud._hbox(6)
	avs.add_child(ar)
	for i in Perfil.AVATARES.size():
		var b := Button.new()
		b.custom_minimum_size = Vector2(48, 48)
		b.focus_mode = Control.FOCUS_NONE
		b.icon = Perfil.avatar_tex(i)
		b.expand_icon = true
		var sel := i == perfil.avatar
		var st := hud._box(Color(0.15, 0.09, 0.05), 10, Hud.C_GOLD if sel else Color(1, 1, 1, 0.2), 3 if sel else 2)
		st.set_content_margin_all(2)
		for s in ["normal", "hover", "pressed", "focus"]:
			b.add_theme_stylebox_override(s, st)
		var idx := i
		b.pressed.connect(func():
			perfil.avatar = idx
			perfil.salvar()
			_tela_perfil())
		ar.add_child(b)
	topo.add_child(_botao("COPIAR ID", CINZA, Vector2(130, 50), 15, func():
		DisplayServer.clipboard_set(perfil.id)
		hud.toast("ID copiado")))

	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 10)
	c.add_child(grid)
	var stats := [
		["PARTIDAS JOGADAS", str(perfil.partidas), Color(0.6, 0.85, 1.0)],
		["PARTIDAS GANHAS", str(perfil.ganhas), Hud.C_GREEN],
		["VITÓRIAS", "%d%%" % roundi(perfil.taxa_vitorias()), Hud.C_GOLD],
		["PRETAS GANHAS", str(perfil.pretas), Color(0.92, 0.92, 0.96)],
		["FOURS GANHOS", str(perfil.fours), Color(0.82, 0.55, 1.0)],
		["MILHO", "", Color(1.0, 0.7, 0.2)],
	]
	for s in stats:
		var tile := PanelContainer.new()
		var ts := hud._box(Color(0, 0, 0, 0.25), 14, Color(s[2], 0.5), 2)
		ts.border_width_top = 4
		ts.set_content_margin_all(6)
		tile.add_theme_stylebox_override("panel", ts)
		tile.custom_minimum_size = Vector2(293, 74)
		var tv := hud._vbox(0)
		tv.alignment = BoxContainer.ALIGNMENT_CENTER
		tile.add_child(tv)
		tv.add_child(hud._label(s[0], 14, s[2], 3))
		if s[0] == "MILHO":
			tv.add_child(_milho_row(perfil.milho, 26))
		else:
			tv.add_child(hud._label(s[1], 30, Color.WHITE))
		grid.add_child(tile)

	var feitas := perfil.conquistas().filter(func(q): return q[2]).size()
	var atalhos := hud._hbox(12)
	atalhos.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(atalhos)
	atalhos.add_child(_botao("★ CONQUISTAS %d/%d" % [feitas, perfil.conquistas().size()], Color(0.6, 0.42, 0.08),
		Vector2(280, 58), 19, _tela_conquistas))
	atalhos.add_child(_botao("ESTATÍSTICAS", Color(0.2, 0.42, 0.62), Vector2(250, 58), 19, _tela_estatisticas))
	atalhos.add_child(_botao("ENFEITES", Color(0.55, 0.2, 0.35), Vector2(220, 58), 19, _tela_enfeites))

	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(row)
	row.add_child(_botao("TROCAR APELIDO", Color(0.22, 0.42, 0.7), Vector2(250, 60), 19, func():
		_voltar()
		_nick_edit.grab_focus()))
	row.add_child(_voltar_btn())


# ---- conquistas, estatísticas e enfeites

func _tela_conquistas() -> void:
	var v := _moldura("Conquistas")
	var pv := _painel(Vector2(1000, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	c.add_child(hud._label("Cada conquista bota um enfeite novo no Bar do Chico.", 17, CREME, 3))
	var grade := GridContainer.new()
	grade.columns = 3
	grade.add_theme_constant_override("h_separation", 10)
	grade.add_theme_constant_override("v_separation", 10)
	c.add_child(grade)
	for q in perfil.conquistas():
		var feito: bool = q[2]
		var tile := PanelContainer.new()
		var ts := hud._box(Color(0.45, 0.3, 0.05, 0.6) if feito else Color(0, 0, 0, 0.3), 12,
			Hud.C_GOLD if feito else Color(1, 1, 1, 0.12), 2)
		ts.set_content_margin_all(8)
		tile.add_theme_stylebox_override("panel", ts)
		tile.custom_minimum_size = Vector2(312, 96)
		var tv := hud._vbox(2)
		tv.alignment = BoxContainer.ALIGNMENT_CENTER
		tile.add_child(tv)
		tv.add_child(hud._label(("★ " if feito else "☆ ") + String(q[0]), 18, Hud.C_GOLD if feito else Color(0.7, 0.66, 0.6), 3))
		tv.add_child(hud._label(q[1], 14, CREME if feito else Color(0.6, 0.56, 0.5), 2))
		var e := hud._label(("Enfeite: " if feito else "Libera: ") + String(q[3]), 13,
			Color(0.6, 0.95, 0.6) if feito else Color(0.55, 0.5, 0.45), 2)
		e.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		tv.add_child(e)
		grade.add_child(tile)
	var r := hud._hbox(0)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	r.add_child(_voltar_btn(_tela_perfil))
	c.add_child(r)


func _tela_estatisticas() -> void:
	var v := _moldura("Estatísticas")
	var pv := _painel(Vector2(1000, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 10)
	c.add_child(grid)
	var stats := [
		["MAIOR ALL IN", "%d grãos" % perfil.maior_allin, Color(1.0, 0.5, 0.35)],
		["MAIOR SEQUÊNCIA", "%d batidas" % perfil.maior_seq, Hud.C_GREEN],
		["SEQUÊNCIA AGORA", str(perfil.seq_atual), Color(0.6, 0.85, 1.0)],
		["CAMPEONATOS", "%d de %d" % [perfil.campeonatos, perfil.camp_jogados], Hud.C_GOLD],
		["RODADAS", str(perfil.partidas), Color(0.6, 0.85, 1.0)],
		["VOCÊ BATEU", "%d (%d%%)" % [perfil.ganhas, roundi(perfil.taxa_vitorias())], Hud.C_GREEN],
		["PRETAS / FOURS", "%d / %d" % [perfil.pretas, perfil.fours], Color(0.82, 0.55, 1.0)],
		["MILHO PRO JUNIM", "%d grãos" % perfil.junim_milho, Color(1.0, 0.75, 0.3)],
	]
	for st in stats:
		var tile := PanelContainer.new()
		var ts := hud._box(Color(0, 0, 0, 0.25), 14, Color(st[2], 0.5), 2)
		ts.border_width_top = 4
		ts.set_content_margin_all(6)
		tile.add_theme_stylebox_override("panel", ts)
		tile.custom_minimum_size = Vector2(232, 78)
		var tv := hud._vbox(0)
		tv.alignment = BoxContainer.ALIGNMENT_CENTER
		tile.add_child(tv)
		tv.add_child(hud._label(st[0], 14, st[2], 3))
		tv.add_child(hud._label(st[1], 26, Color.WHITE))
		grid.add_child(tile)
	c.add_child(_esq(hud._label("CONTRA CADA ROBÔ (rodadas na mesma mesa)", 16, Color(1.0, 0.8, 0.4), 3)))
	var lin := hud._hbox(10)
	lin.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(lin)
	for nome in ["Chico", "Zé Bigode", "Raimundo"]:
		var b: Dictionary = perfil.bots.get(nome, {})
		var tile := PanelContainer.new()
		var ts := hud._box(Color(0, 0, 0, 0.25), 14, Color(1, 1, 1, 0.12), 2)
		ts.set_content_margin_all(8)
		tile.add_theme_stylebox_override("panel", ts)
		tile.custom_minimum_size = Vector2(310, 0)
		var h := hud._hbox(10)
		tile.add_child(h)
		h.add_child(_retrato(Perfil.avatar_tex(int(b.get("av", Perfil.AVATAR_BOT.get(nome, 1)))), 56))
		var tv := hud._vbox(0)
		h.add_child(tv)
		tv.add_child(_esq(hud._label(nome, 20)))
		var voce := int(b.get("voce", 0))
		var ele := int(b.get("ganhas", 0))
		tv.add_child(_esq(hud._label("Você %d × %d %s" % [voce, ele, nome.split(" ")[0]], 16,
			Hud.C_GREEN if voce >= ele else Color(1.0, 0.55, 0.45), 3)))
		tv.add_child(_esq(hud._label("%d rodadas juntos" % int(b.get("partidas", 0)), 13, Color(0.8, 0.75, 0.65), 2)))
		lin.add_child(tile)
	var r := hud._hbox(0)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	r.add_child(_voltar_btn(_tela_perfil))
	c.add_child(r)


const CATEGORIAS := [["verso", "COSTAS DAS CARTAS"], ["toalha", "MESA"], ["radio", "RÁDIO"], ["chapeu", "CHAPÉU DO JUNIM"]]


func _tela_enfeites() -> void:
	var v := _moldura("Enfeites do Bar")
	var pv := _painel(Vector2(1060, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var topo := hud._hbox(12)
	topo.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(topo)
	topo.add_child(hud._label("Compre com milho e use na mesa. Seu milho:", 18, CREME, 3))
	topo.add_child(_milho_row(perfil.milho, 24))
	for cat in CATEGORIAS:
		var h := hud._hbox(8)
		c.add_child(h)
		var t := _esq(hud._label(cat[1], 15, Color(1.0, 0.8, 0.4), 3))
		t.custom_minimum_size = Vector2(190, 0)
		h.add_child(t)
		for e in Perfil.LOJA_ENFEITES:
			if e[1] != cat[0]:
				continue
			var id_e: String = e[0]
			var tem := perfil.tem_enfeite(id_e)
			var usando := perfil.enfeite(cat[0]) == id_e
			var txt := String(e[2]) + ("\n✔ USANDO" if usando else ("\nUSAR" if tem else "\n%d grãos" % int(e[3])))
			var cor := Color(0.15, 0.55, 0.28) if usando else (CINZA if tem else Color(0.6, 0.42, 0.08))
			var b := _botao(txt, cor, Vector2(205, 66), 15, func(): _escolher_enfeite(id_e))
			h.add_child(b)
	var r := hud._hbox(0)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	r.add_child(_voltar_btn(_tela_perfil))
	c.add_child(r)


func _escolher_enfeite(id_e: String) -> void:
	for e in Perfil.LOJA_ENFEITES:
		if e[0] != id_e:
			continue
		if not perfil.tem_enfeite(id_e):
			if perfil.milho < int(e[3]):
				hud.toast("Falta milho! Precisa de %d grãos." % int(e[3]), Color(1.0, 0.55, 0.45))
				return
			perfil.milho -= int(e[3])
			perfil.comprados[id_e] = true
			hud.toast("Comprou: %s" % e[2], Color(1.0, 0.85, 0.4))
			Som.tocar("milho")
		perfil.usando[e[1]] = id_e
		perfil.salvar()
		enfeites_mudaram.emit()
	_tela_enfeites()


# ---- loja

func _tela_loja() -> void:
	var v := _moldura("Loja de Milho")
	var pv := _painel(Vector2(980, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var topo := hud._hbox(16)
	topo.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(topo)
	var cx := TextureRect.new()
	cx.texture = CAIXOTE
	cx.custom_minimum_size = Vector2(150, 90)
	cx.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	cx.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	topo.add_child(cx)
	topo.add_child(hud._label("Seu milho:", 22, CREME, 3))
	topo.add_child(_milho_row(perfil.milho, 30))
	var packs := hud._hbox(14)
	packs.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(packs)
	var i := 0
	for p in Loja.PACOTES:
		packs.add_child(_pacote_card(p, i))
		i += 1
	c.add_child(hud._label("Por enquanto é GRÁTIS. Em breve: compra com dinheiro real (R$).", 16, Color(0.9, 0.82, 0.7), 3))
	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(row)
	row.add_child(_botao("VOLTAR PRO JOGO" if loja_do_jogo else "VOLTAR", VERDE, Vector2(280, 60), 22, _fechar_loja))


func _pacote_card(p: Dictionary, i: int) -> Control:
	var card := PanelContainer.new()
	var cs := hud._box(Color(0.14, 0.08, 0.03, 0.95), 18, Color(1.0, 0.7, 0.2, 0.6), 2)
	cs.border_width_top = 5
	cs.set_content_margin_all(10)
	card.add_theme_stylebox_override("panel", cs)
	card.custom_minimum_size = Vector2(218, 0)
	var v := hud._vbox(4)
	card.add_child(v)
	v.add_child(hud._label(String(p.nome).to_upper(), 18, Color(1.0, 0.75, 0.3), 3))
	var monte := hud._hbox(-20)
	monte.alignment = BoxContainer.ALIGNMENT_CENTER
	for k in i + 1:
		monte.add_child(_milho_icon(56))
	v.add_child(monte)
	v.add_child(hud._label("+%d grãos" % p.qtd, 26, Hud.C_GOLD))
	var preco := RichTextLabel.new()
	preco.bbcode_enabled = true
	preco.fit_content = true
	preco.scroll_active = false
	preco.autowrap_mode = TextServer.AUTOWRAP_OFF
	preco.mouse_filter = Control.MOUSE_FILTER_IGNORE
	preco.add_theme_font_size_override("normal_font_size", 16)
	preco.text = "[center][color=#998877][s]%s[/s][/color]  [color=#7CFC9A]GRÁTIS[/color][/center]" % p.preco if Loja.GRATIS else "[center]%s[/center]" % p.preco
	v.add_child(preco)
	var id: String = p.id
	v.add_child(_botao("PEGAR", VERDE, Vector2(0, 54), 22, func():
		var n := Loja.comprar(id, perfil)
		if n > 0:
			hud.toast("+%d grãos de milho!" % n, Color(1.0, 0.75, 0.25))
			_tela_loja()))
	return card


func _fechar_loja() -> void:
	if loja_do_jogo:
		loja_do_jogo = false
		_fechar_tela()
		esconder()
		loja_fechada.emit()
	else:
		_voltar()


# ---- ranking da mesa

func _tela_ranking() -> void:
	var v := _moldura("Ranking da Mesa")
	var pv := _painel(Vector2(820, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var lista: Array = [{"nome": perfil.nick if perfil.tem_nick() else "Você", "av": perfil.avatar,
		"p": perfil.partidas, "g": perfil.ganhas, "eu": true}]
	var nomes: Array = perfil.bots.keys()
	for nome in Perfil.AVATAR_BOT:
		if not nomes.has(nome):
			nomes.append(nome)
	for nome in nomes:
		if nome == perfil.nick:
			continue
		var b: Dictionary = perfil.bots.get(nome, {"partidas": 0, "ganhas": 0})
		var av: int = int(b.get("av", Perfil.AVATAR_BOT.get(nome, 0)))
		lista.append({"nome": nome, "av": av, "p": int(b.partidas), "g": int(b.ganhas), "eu": false})
	lista.sort_custom(func(a, b): return a.g > b.g or (a.g == b.g and a.p < b.p))
	var cab := hud._hbox(10)
	c.add_child(cab)
	for h in [["", 52], ["JOGADOR", 330], ["VITÓRIAS", 120], ["PARTIDAS", 120], ["%", 90]]:
		var l := hud._label(h[0], 14, Color(1.0, 0.8, 0.4), 3)
		l.custom_minimum_size = Vector2(h[1], 0)
		cab.add_child(l)
	var cores := [Color(1.0, 0.82, 0.25), Color(0.8, 0.82, 0.86), Color(0.85, 0.55, 0.3), Color(0.5, 0.45, 0.4)]
	var sc := ScrollContainer.new()
	sc.custom_minimum_size = Vector2(0, mini(lista.size(), 5) * 68)
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	c.add_child(sc)
	var lb := hud._vbox(8)
	lb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sc.add_child(lb)
	for i in lista.size():
		var e: Dictionary = lista[i]
		var row := PanelContainer.new()
		var rs := hud._box(Color(1.0, 0.82, 0.3, 0.16) if e.eu else Color(0, 0, 0, 0.25), 12,
			Hud.C_GOLD if e.eu else Color(1, 1, 1, 0.08), 2)
		rs.set_content_margin_all(6)
		row.add_theme_stylebox_override("panel", rs)
		var h := hud._hbox(10)
		row.add_child(h)
		var med := PanelContainer.new()
		med.custom_minimum_size = Vector2(52, 52)
		var ms := hud._box(cores[mini(i, 3)], 26, Color(1, 1, 1, 0.6), 2)
		ms.set_content_margin_all(0)
		med.add_theme_stylebox_override("panel", ms)
		med.add_child(hud._label("%dº" % (i + 1), 20, Color(0.15, 0.08, 0.02) if i < 3 else Color.WHITE, 0))
		h.add_child(med)
		var jog := hud._hbox(10)
		jog.custom_minimum_size = Vector2(330, 0)
		jog.add_child(_retrato(Perfil.avatar_tex(e.av), 52))
		jog.add_child(_esq(hud._label(e.nome + ("  (você)" if e.eu and perfil.tem_nick() else ""), 21)))
		h.add_child(jog)
		for val in [str(e.g), str(e.p), ("%d%%" % roundi(100.0 * e.g / e.p)) if e.p > 0 else "—"]:
			var l := hud._label(val, 24, Color.WHITE)
			l.custom_minimum_size = Vector2(120 if val != "" else 90, 0)
			h.add_child(l)
		lb.add_child(row)
	c.add_child(hud._label("Você, os robôs e quem jogou com você online no Wi-Fi.", 15, Color(0.85, 0.78, 0.65), 3))
	var r := hud._hbox(0)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	r.add_child(_voltar_btn())
	c.add_child(r)


# ---- roleta do dia

class Roda extends Control:
	var premios: Array = []
	var fonte: Font

	func _draw() -> void:
		var n := premios.size()
		var c := size * 0.5
		var r := minf(size.x, size.y) * 0.5
		var cores := [Color(0.85, 0.2, 0.15), Color(0.95, 0.7, 0.15), Color(0.2, 0.6, 0.3), Color(0.2, 0.45, 0.8)]
		draw_circle(c, r, Color(0.35, 0.2, 0.08))
		var a := TAU / n
		for i in n:
			var pts := PackedVector2Array([c])
			for k in 13:
				var t := -PI / 2 + a * i + a * k / 12.0
				pts.append(c + Vector2(cos(t), sin(t)) * (r - 10))
			draw_colored_polygon(pts, cores[i % cores.size()])
		for i in n:
			var t := -PI / 2 + a * i
			draw_line(c, c + Vector2(cos(t), sin(t)) * (r - 10), Color(1, 0.9, 0.6), 3)
		for i in n:
			var t := -PI / 2 + a * (i + 0.5)
			draw_set_transform(c + Vector2(cos(t), sin(t)) * r * 0.64, t + PI / 2, Vector2.ONE)
			var txt := str(premios[i])
			var w := fonte.get_string_size(txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 34).x
			draw_string_outline(fonte, Vector2(-w / 2, 12), txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 34, 6, Color(0, 0, 0, 0.6))
			draw_string(fonte, Vector2(-w / 2, 12), txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 34, Color.WHITE)
		draw_set_transform(Vector2.ZERO, 0, Vector2.ONE)
		for k in 24:
			var t := TAU * k / 24.0
			draw_circle(c + Vector2(cos(t), sin(t)) * (r - 5), 3.5, Color(1, 0.95, 0.7))
		draw_circle(c, r * 0.16, Color(0.95, 0.75, 0.2))
		draw_circle(c, r * 0.11, Color(0.6, 0.35, 0.1))


func _tela_roleta() -> void:
	var v := _moldura("Roleta do Dia")
	var pv := _painel(Vector2(700, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	c.add_child(hud._label("Gire uma vez por dia e ganhe grãos de milho de graça!", 18, CREME, 3))
	var area := Control.new()
	area.custom_minimum_size = Vector2(380, 380)
	area.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	c.add_child(area)
	_roda = Roda.new()
	_roda.premios = PREMIOS
	_roda.fonte = hud._font
	_roda.size = Vector2(360, 360)
	_roda.position = Vector2(10, 14)
	_roda.pivot_offset = _roda.size * 0.5
	area.add_child(_roda)
	var seta := Polygon2D.new()
	seta.polygon = PackedVector2Array([Vector2(172, 0), Vector2(208, 0), Vector2(190, 44)])
	seta.color = Color(1.0, 0.9, 0.5)
	area.add_child(seta)
	var seta2 := Line2D.new()
	seta2.points = PackedVector2Array([Vector2(172, 0), Vector2(208, 0), Vector2(190, 44), Vector2(172, 0)])
	seta2.width = 3
	seta2.default_color = Color(0.4, 0.2, 0.05)
	area.add_child(seta2)
	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(row)
	var pode := perfil.pode_girar()
	var girar := _botao("GIRAR!" if pode else "VOLTE AMANHÃ", Color(0.85, 0.35, 0.1), Vector2(240, 62), 24, Callable())
	girar.disabled = not pode
	girar.pressed.connect(func(): _girar(girar))
	row.add_child(girar)
	row.add_child(_voltar_btn(func():
		if not _girando:
			_voltar()))


func _girar(btn: Button) -> void:
	if _girando or not perfil.pode_girar():
		return
	_girando = true
	btn.disabled = true
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	var i := rng.randi_range(0, PREMIOS.size() - 1)  # todas as fatias com a mesma chance
	var a := TAU / PREMIOS.size()
	var alvo := TAU * 6 - (i + 0.5) * a + rng.randf_range(-0.3, 0.3) * a
	_roda.rotation = 0.0
	var tw := create_tween()
	tw.tween_property(_roda, "rotation", alvo, 4.2).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	var fatia := -1
	while tw.is_running():
		var f := int(floor(_roda.rotation / a))
		if f != fatia:
			fatia = f
			Som.tocar("roleta_tique", -2.0, 0.05, 0)
		await get_tree().process_frame
	Som.tocar("premio")
	var premio: int = PREMIOS[i]
	perfil.milho += premio
	perfil.roleta_dia = Perfil.hoje()
	perfil.salvar()
	hud.toast("+%d grãos de milho!" % premio, Color(1.0, 0.8, 0.3))
	btn.text = "VOLTE AMANHÃ"
	_girando = false


# ---- configurações

func _tela_config() -> void:
	var v := _moldura("Configurações")
	var pv := _painel(Vector2(760, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	_opcao(c, "Velocidade dos robôs", "Rápida: os robôs pensam mais rápido na vez deles.",
		["NORMAL", "RÁPIDA"], 1 if perfil.bot_rapido else 0, func(k):
			perfil.bot_rapido = k == 1)
	_opcao(c, "Sons", "Cartas, embaralhar, milho e a sanfoninha do bate.",
		["NÃO", "SIM"], 1 if perfil.sons else 0, func(k):
			perfil.sons = k == 1
			Som.ligado = perfil.sons)
	_opcao(c, "Personagens falam", "Chico, Zé, Raimundo e Tonho respondem em voz alta quando você conversa com eles.",
		["NÃO", "SIM"], 1 if perfil.voz_personagens else 0, func(k):
			perfil.voz_personagens = k == 1
			var g := get_parent()
			if g and g.get("voz"):
				g.voz.falar_ligado = perfil.voz_personagens)
	_opcao(c, "Legendas da conversa", "Mostra em balão o que você e o pessoal falam.",
		["NÃO", "SIM"], 1 if perfil.legendas else 0, func(k):
			perfil.legendas = k == 1)
	_opcao(c, "Junim Danado", "O menino que fica do lado de um jogador a cada rodada, dando pitaco e apontando as cartas.",
		["NÃO", "SIM"], 1 if perfil.pitaco else 0, func(k):
			perfil.pitaco = k == 1)
	_opcao(c, "Rádio tocando", "O radinho em cima do balcão toca música (abaixa sozinho quando o pessoal fala).",
		["NÃO", "SIM"], 1 if perfil.radio else 0, func(k):
			perfil.radio = k == 1)
	_opcao(c, "Vibrar ao bater", "O celular vibra quando alguém bate.",
		["NÃO", "SIM"], 1 if perfil.vibrar else 0, func(k):
			perfil.vibrar = k == 1
			if perfil.vibrar:
				Input.vibrate_handheld(120))
	_opcao(c, "Gráficos", "Leve: sem sombras. Use se a mesa ficar preta ou o celular travar.",
		["LEVE", "BONITO"], 1 if perfil.graficos_bonitos else 0, func(k):
			perfil.graficos_bonitos = k == 1
			var g := get_parent()
			if g and g.has_method("aplicar_graficos"):
				g.aplicar_graficos())
	_opcao(c, "Tela sempre acesa", "A tela não apaga enquanto você joga.",
		["NÃO", "SIM"], 1 if perfil.tela_acesa else 0, func(k):
			perfil.tela_acesa = k == 1
			DisplayServer.screen_set_keep_on(perfil.tela_acesa))
	c.add_child(hud._label("Versão %s · ID %s" % [VERSAO, perfil.id], 15, Color(0.8, 0.72, 0.6), 3))
	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(row)
	row.add_child(_botao("VOLUME DOS SONS", Color(0.2, 0.42, 0.62), Vector2(280, 60), 19, func():
		hud.abrir_volumes(perfil.volumes, perfil.salvar)))
	row.add_child(_botao("APAGAR PERFIL", Color(0.6, 0.15, 0.12), Vector2(230, 60), 19, _confirmar_apagar))
	row.add_child(_voltar_btn())


func _opcao(c: VBoxContainer, titulo: String, desc: String, opcoes: Array, atual: int, ao_mudar: Callable) -> void:
	var p := PanelContainer.new()
	var ps := hud._box(Color(0, 0, 0, 0.25), 14, Color(1, 1, 1, 0.1), 2)
	ps.set_content_margin_all(10)
	p.add_theme_stylebox_override("panel", ps)
	c.add_child(p)
	var h := hud._hbox(12)
	p.add_child(h)
	var tv := hud._vbox(2)
	tv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(tv)
	tv.add_child(_esq(hud._label(titulo, 21, Color.WHITE)))
	tv.add_child(_esq(hud._label(desc, 14, Color(0.85, 0.78, 0.65), 3)))
	var botoes: Array = []
	for k in opcoes.size():
		var b := Button.new()
		b.text = opcoes[k]
		b.custom_minimum_size = Vector2(110, 50)
		b.focus_mode = Control.FOCUS_NONE
		b.add_theme_font_size_override("font_size", 17)
		hud._style_button(b, VERDE if k == atual else CINZA)
		h.add_child(b)
		botoes.append(b)
	for k in botoes.size():
		var kk := k
		(botoes[k] as Button).pressed.connect(func():
			ao_mudar.call(kk)
			perfil.salvar()
			for j in botoes.size():
				hud._style_button(botoes[j], VERDE if j == kk else CINZA))


func _confirmar_apagar() -> void:
	var v := _moldura("Apagar perfil?")
	var pv := _painel(Vector2(640, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var l := hud._label("Isso apaga seu apelido, ID, estatísticas, conquistas e milho deste aparelho. Não dá pra desfazer.", 19, CREME, 3)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size = Vector2(600, 0)
	c.add_child(l)
	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(row)
	row.add_child(_botao("APAGAR TUDO", Color(0.7, 0.15, 0.12), Vector2(230, 60), 20, func():
		perfil.apagar()
		hud.toast("Perfil apagado")
		_voltar()))
	row.add_child(_botao("CANCELAR", VERDE, Vector2(200, 60), 20, _tela_config))


# ---- mensagens

func _tela_mensagens() -> void:
	var v := _moldura("Mensagens")
	var pv := _painel(Vector2(820, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	for m in MENSAGENS:
		var nova: bool = not perfil.lidas.has(m.id)
		perfil.lidas[m.id] = true
		var card := PanelContainer.new()
		var cs := hud._box(Color(0.98, 0.92, 0.78) if true else Color(), 14, Color(0.6, 0.4, 0.15), 2)
		cs.set_content_margin_all(12)
		card.add_theme_stylebox_override("panel", cs)
		c.add_child(card)
		var h := hud._hbox(14)
		card.add_child(h)
		var tv := hud._vbox(4)
		tv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(tv)
		var tt := _esq(hud._label(("● " if nova else "") + String(m.titulo), 20, Color(0.45, 0.2, 0.05), 0))
		tv.add_child(tt)
		var tx := _esq(hud._label(m.texto, 15, Color(0.25, 0.15, 0.08), 0))
		tx.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		tx.custom_minimum_size = Vector2(560, 0)
		tv.add_child(tx)
		if int(m.presente) > 0:
			var pegou: bool = perfil.presentes.has(m.id)
			var mid: String = m.id
			var qtd: int = m.presente
			var b := _botao("RESGATADO" if pegou else "PEGAR +%d" % qtd, VERDE, Vector2(150, 56), 17, func():
				if perfil.presentes.has(mid):
					return
				perfil.presentes[mid] = true
				perfil.milho += qtd
				perfil.salvar()
				hud.toast("+%d grãos de milho!" % qtd, Color(1.0, 0.8, 0.3))
				_tela_mensagens(), MILHO_TEX)
			b.disabled = pegou
			h.add_child(b)
	perfil.salvar()
	var r := hud._hbox(0)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	r.add_child(_voltar_btn())
	c.add_child(r)


# ---- começar: contra robôs ou online

var _tela_nome := ""
var _lista_mesas: VBoxContainer
var _cod_edit: LineEdit


func _ligar_rede() -> void:
	if rede == null or rede.sala_mudou.is_connected(_on_sala_mudou):
		return
	rede.sala_mudou.connect(_on_sala_mudou)
	rede.mesas_mudaram.connect(func():
		if _tela_nome == "online" and is_instance_valid(_lista_mesas):
			_preencher_mesas())
	rede.conectado.connect(func():
		if visible:
			_tela_sala())
	rede.falhou.connect(func(m: String):
		hud.toast(m, Color(1.0, 0.55, 0.45))
		if visible and _tela_nome == "sala":
			_tela_online())
	rede.caiu.connect(func(m: String):
		if visible and _tela_nome == "sala":
			hud.toast(m, Color(1.0, 0.55, 0.45))
			_tela_online())


func _on_sala_mudou() -> void:
	if visible and _tela_nome == "sala":
		_tela_sala()


func _tela_modo() -> void:
	var v := _moldura("Começar Partida")
	_tela_nome = "modo"
	var pv := _painel(Vector2(860, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var grade := GridContainer.new()
	grade.columns = 2
	grade.add_theme_constant_override("h_separation", 18)
	grade.add_theme_constant_override("v_separation", 14)
	c.add_child(grade)
	grade.add_child(_cartao_modo("CONTRA ROBÔS", "Você contra Chico, Zé Bigode e Raimundo.", VERDE, func():
		_jogar_modo("normal")))
	var camp_txt := "7 rodadas valendo pontos. Quem fizer mais leva o troféu e 100 grãos."
	if not perfil.camp.is_empty():
		camp_txt = "Continuar: rodada %d de 7." % (int(perfil.camp.get("rodada", 0)) + 1)
	grade.add_child(_cartao_modo("CAMPEONATO DO BAR", camp_txt, Color(0.72, 0.5, 0.08), func():
		_jogar_modo("campeonato")))
	grade.add_child(_cartao_modo("MODO TREINO", "O Junim fica do teu lado a partida toda explicando cada jogada.",
		Color(0.45, 0.22, 0.55), func(): _jogar_modo("treino")))
	grade.add_child(_cartao_modo("ONLINE NO WI-FI", "Jogue com os amigos que estão no mesmo Wi-Fi. Lugar vazio vira robô.",
		Color(0.2, 0.42, 0.75), _tela_online))
	var r := hud._hbox(0)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	r.add_child(_voltar_btn())
	c.add_child(r)


func _jogar_modo(m: String) -> void:
	modo = m
	_fechar_tela()
	jogar.emit()


func _cartao_modo(titulo: String, desc: String, cor: Color, acao: Callable) -> Control:
	var p := PanelContainer.new()
	var ps := hud._box(Color(0, 0, 0, 0.28), 18, Color(cor, 0.8), 2)
	ps.set_content_margin_all(14)
	p.add_theme_stylebox_override("panel", ps)
	var v := hud._vbox(10)
	p.add_child(v)
	v.add_child(_botao(titulo, cor, Vector2(370, 84), 26, acao))
	var l := hud._label(desc, 16, CREME, 3)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size = Vector2(370, 0)
	v.add_child(l)
	return p


func _bloco(titulo: String, larg: float) -> Array:
	var p := PanelContainer.new()
	var ps := hud._box(Color(0, 0, 0, 0.28), 16, Color(1, 1, 1, 0.1), 2)
	ps.set_content_margin_all(14)
	p.add_theme_stylebox_override("panel", ps)
	p.custom_minimum_size = Vector2(larg, 0)
	var v := hud._vbox(10)
	p.add_child(v)
	v.add_child(hud._label(titulo, 20, Color(1.0, 0.8, 0.4), 3))
	return [p, v]


func _tela_online() -> void:
	_ligar_rede()
	rede.procurar()
	var v := _moldura("Jogar Online")
	_tela_nome = "online"
	var pv := _painel(Vector2(1000, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var row := hud._hbox(16)
	c.add_child(row)
	# Abrir mesa
	var esq := _bloco("ABRIR UMA MESA", 440)
	row.add_child(esq[0])
	var ev: VBoxContainer = esq[1]
	var d := hud._label("Seu celular comanda a mesa e os amigos entram nele.", 16, CREME, 3)
	d.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ev.add_child(d)
	ev.add_child(_botao("MESA PÚBLICA", VERDE, Vector2(0, 62), 22, func(): _abrir_mesa(true)))
	ev.add_child(hud._label("Aparece pra todo mundo no mesmo Wi-Fi", 14, Color(0.85, 0.78, 0.65), 3))
	ev.add_child(_botao("SALA PRIVADA", Color(0.45, 0.22, 0.55), Vector2(0, 62), 22, func(): _abrir_mesa(false)))
	ev.add_child(hud._label("Só entra quem tiver o código", 14, Color(0.85, 0.78, 0.65), 3))
	# Entrar
	var dir := _bloco("MESAS NO WI-FI", 500)
	row.add_child(dir[0])
	var dv: VBoxContainer = dir[1]
	var sc := ScrollContainer.new()
	sc.custom_minimum_size = Vector2(0, 150)
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	dv.add_child(sc)
	_lista_mesas = hud._vbox(8)
	_lista_mesas.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sc.add_child(_lista_mesas)
	_preencher_mesas()
	dv.add_child(hud._label("TEM UM CÓDIGO?", 16, Color(1.0, 0.8, 0.4), 3))
	var cr := hud._hbox(10)
	dv.add_child(cr)
	_cod_edit = LineEdit.new()
	_cod_edit.placeholder_text = "5 números"
	_cod_edit.max_length = 6
	_cod_edit.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_NUMBER
	_cod_edit.custom_minimum_size = Vector2(260, 56)
	_cod_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_cod_edit.add_theme_font_size_override("font_size", 26)
	_cod_edit.alignment = HORIZONTAL_ALIGNMENT_CENTER
	_cod_edit.text_submitted.connect(func(_t): _entrar_codigo())
	cr.add_child(_cod_edit)
	cr.add_child(_botao("ENTRAR", Color(0.2, 0.42, 0.75), Vector2(160, 56), 20, _entrar_codigo))
	var nota := hud._label("Todos precisam estar no mesmo Wi-Fi (ou no ponto de acesso do celular de alguém).", 15, Color(0.85, 0.78, 0.65), 3)
	nota.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	c.add_child(nota)
	var r := hud._hbox(0)
	r.alignment = BoxContainer.ALIGNMENT_CENTER
	r.add_child(_voltar_btn(func():
		rede.parar_busca()
		_tela_modo()))
	c.add_child(r)


func _preencher_mesas() -> void:
	for ch in _lista_mesas.get_children():
		ch.queue_free()
	if rede.mesas.is_empty():
		var l := hud._label("Procurando mesas públicas...", 17, Color(0.8, 0.74, 0.65), 3)
		l.custom_minimum_size = Vector2(0, 60)
		_lista_mesas.add_child(l)
		return
	for ip in rede.mesas:
		var m: Dictionary = rede.mesas[ip]
		var h := hud._hbox(10)
		h.add_child(_retrato(Perfil.avatar_tex(int(m.avatar)), 46))
		var t := _esq(hud._label("Mesa de %s" % m.nome, 19))
		t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(t)
		if int(m.v) != Rede.VERSAO_REDE:
			h.add_child(hud._label("versão diferente", 14, Color(1.0, 0.6, 0.5), 3))
		elif int(m.vagas) <= 0:
			h.add_child(hud._label("cheia", 16, Color(0.8, 0.7, 0.6), 3))
		else:
			var alvo: String = ip
			h.add_child(hud._label("%d vaga%s" % [m.vagas, "s" if int(m.vagas) > 1 else ""], 15, Hud.C_GREEN, 3))
			h.add_child(_botao("ENTRAR", VERDE, Vector2(120, 48), 17, func(): _entrar(alvo)))
		_lista_mesas.add_child(h)


func _tem_milho() -> bool:
	if perfil.milho < 4:
		hud.toast("Pegue milho na loja primeiro!", Color(1.0, 0.75, 0.3))
		return false
	return true


func _entrar(ip: String) -> void:
	if not _tem_milho():
		return
	hud.toast("Conectando...", Color(0.6, 0.85, 1.0))
	rede.entrar(ip)


func _entrar_codigo() -> void:
	if not _tem_milho():
		return
	hud.toast("Conectando...", Color(0.6, 0.85, 1.0))
	rede.entrar_codigo(_cod_edit.text)


func _abrir_mesa(pub: bool) -> void:
	if not _tem_milho():
		return
	rede.parar_busca()
	var erro := rede.criar(pub)
	if erro != "":
		hud.toast(erro, Color(1.0, 0.55, 0.45))
		return
	_tela_sala()


func _tela_sala() -> void:
	if not rede.ativo:
		_tela_online()
		return
	var dono = rede.sala[0]
	var v := _moldura("Mesa de %s" % (str(dono.nick) if dono != null else "..."))
	_tela_nome = "sala"
	var pv := _painel(Vector2(940, 0))
	v.add_child(pv[0])
	var c: VBoxContainer = pv[1]
	var topo := hud._hbox(14)
	topo.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(topo)
	topo.add_child(hud._label("CÓDIGO DA MESA:", 20, Color(1.0, 0.8, 0.4), 3))
	topo.add_child(hud._label(rede.codigo, 44, Hud.C_GOLD, 8))
	topo.add_child(hud._label("Pública: aparece no Wi-Fi" if rede.publica else "Privada: passe o código", 16, CREME, 3))
	var cad := hud._hbox(12)
	cad.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(cad)
	for i in 4:
		var lugar = rede.sala[i]
		var p := PanelContainer.new()
		var eu: bool = i == rede.minha_cadeira
		var ps := hud._box(Color(1.0, 0.82, 0.3, 0.14) if eu else Color(0, 0, 0, 0.28), 16,
			Hud.C_GOLD if eu else Color(1, 1, 1, 0.1), 2)
		ps.set_content_margin_all(10)
		p.add_theme_stylebox_override("panel", ps)
		p.custom_minimum_size = Vector2(200, 0)
		var pvb := hud._vbox(6)
		p.add_child(pvb)
		if lugar != null:
			var rt := _retrato(Perfil.avatar_tex(int(lugar.avatar)), 84)
			rt.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
			pvb.add_child(rt)
			pvb.add_child(hud._label(str(lugar.nick), 20))
			var tag := "ANFITRIÃO" if i == 0 else "NA MESA"
			if eu:
				tag += " · VOCÊ"
			pvb.add_child(hud._label(tag, 13, Hud.C_GREEN if i == 0 else Color(0.7, 0.85, 1.0), 3))
		else:
			var rt := _retrato(Perfil.avatar_tex(int(Perfil.AVATAR_BOT.values()[(i + 2) % 3])), 84, Color(1, 1, 1, 0.2))
			rt.modulate = Color(1, 1, 1, 0.35)
			rt.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
			pvb.add_child(rt)
			pvb.add_child(hud._label("Vaga livre", 20, Color(0.75, 0.7, 0.62)))
			pvb.add_child(hud._label("um robô joga aqui", 13, Color(0.7, 0.65, 0.58), 3))
		cad.add_child(p)
	var row := hud._hbox(14)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	c.add_child(row)
	if rede.anfitriao:
		row.add_child(_botao("COMEÇAR PARTIDA", VERDE, Vector2(320, 66), 24, func():
			if not _tem_milho():
				return
			_fechar_tela()
			online_comecar.emit()))
		row.add_child(_botao("FECHAR MESA", Color(0.6, 0.18, 0.14), Vector2(220, 66), 20, func():
			rede.sair()
			_tela_online()))
	else:
		var l := hud._label("Esperando %s começar a partida..." % (str(dono.nick) if dono != null else "o anfitrião"), 19, CREME, 3)
		row.add_child(l)
		row.add_child(_botao("SAIR", Color(0.6, 0.18, 0.14), Vector2(160, 60), 20, func():
			rede.sair()
			_tela_online()))
