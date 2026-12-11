extends Node3D
## Preta, Four e Bate — jogo principal (mesa, câmera em primeira pessoa, rodadas e robôs).

const NAMES := ["Você", "Chico", "Zé Bigode", "Raimundo"]
## Lugares na mesa. Vista de cima, o sentido horário é: você (frente) → esquerda → fundo → direita.
const SEAT_DIRS := [Vector3(0, 0, 1), Vector3(-1, 0, 0), Vector3(0, 0, -1), Vector3(1, 0, 0)]
const TABLE_Y := 0.74
const TABLE_HALF := 0.45
const ANTE_BATE := 3  # grãos de milho de cada um pro Bate
const ANTE_FOUR := 1  # grão de cada um pro Four
const PRETA_BET := 3  # a preta é casada por fora: só entra quem quer
const BOT_MILHO := 60  # milho dos robôs no começo da partida
const START_CHIPS := BOT_MILHO
const DECK_POS := Vector3(-0.13, TABLE_Y, 0.0)
const TRASH_POS := Vector3(0.16, TABLE_Y, 0.0)
const ADVANCE_WINDOW := 1.4  # tempo, depois de cada descarte, pra tocar na carta do lixo e avançar
const TRASH_SCALE := 2.5  # carta do lixo bem maior que o monte, pra ler número e naipe
const TRASH_TILT := 0.5  # a carta de cima do lixo fica inclinada pra você (rad)
const HAND_SCALE := 1.5
const FAN_RADIUS := 0.2
const HAND_Y_UP := -0.10
const HAND_Y_DOWN := -0.245
const MELD_SCALE := 1.05
## Chance de cada robô baixar um jogo pronto (o resto ele esconde na mão).
const BOT_MELD_CHANCE := [0.0, 0.6, 0.2, 0.4]
const PILE_SCALE := 1.85
## Câmera em primeira pessoa (mesmo ângulo da primeira versão, sentado mais perto da mesa)
const CAM_POS := Vector3(0, 1.09, 0.74)
const CAM_LOOK := Vector3(0, TABLE_Y, 0.02)
const CAM_FOV := 62.0
## VER MESA: inclina o corpo sobre a mesa (continua em primeira pessoa) e fecha o campo de visão
const CAM_LEAN_POS := Vector3(0, 1.0, 0.44)
const CAM_ZOOM_FOV := 34.0
## VER MESA: câmera quase de cima, pra ler as cartas da mesa

enum Phase { MENU, BUSY, DEAL_WAIT, H_DRAW, H_DISCARD, BOT, ROUND_END }

signal deal_requested

var players: Array = []
var deck: Array = []
var discard: Array = []
var current := 0
var last_winner := -1
var pot_bate := 0
var pot_preta := 0
var pot_four := 0
var preta_open := true
var deck_seed := 0  # semente do baralho desta rodada
var deck_order: Array = []  # ordem do baralho como foi sorteado
var deck_codigo := ""  # impressão digital mostrada antes de dar as cartas
var deal_starter := 0
var reshuffle_rng := RandomNumberGenerator.new()
var preta_bettors: Array = []  # quem casou a preta nesta rodada
var perfil: Perfil
var menu: MenuPrincipal
signal preta_answer(sim: bool)
var four_open := true
var phase := Phase.MENU
var selected := -1
var taken_from_trash := -1
var round_num := 0
var token := 0  # muda a cada rodada/partida para cancelar animações antigas
var hunting := false  # alguém já bateu e o four não saiu: os outros continuam puxando
var round_winner := -1
var round_premio := 0
var round_groups: Array = []
var four_text := ""
var round_bets: Array = []  # [tipo, vencedores, cartas, fichas] de preta/four desta rodada
var advance_open := false
var advance_pressed := false

var camera: Camera3D
var hand_anchor: Node3D
var hand_nodes: Array = []
var bot_roots: Array = [null, null, null, null]
var bot_labels: Array = [null, null, null, null]
var deck_stack: MeshInstance3D
var deck_origin := DECK_POS  # onde o monte está (na distribuição fica na frente de quem dá as cartas)
var deck_yaw := 0.0
var deck_top: Card3D
var trash_top: Card3D
var trash_under: Card3D
var table_items: Array = []
var meld_nodes: Array = [[], [], [], []]
var meld_choices: Array = []
var hand_lowered := false
var hud: Hud
var lamp_luz: OmniLight3D
var font: Font

var base_pitch := 0.0
var cam_yaw := 0.0
var cam_pitch := 0.0
var touch_index := -1
var touch_start := Vector2.ZERO
var dragging := false
var drag_card: Card3D = null  # carta da mão sendo arrastada
var flipped_ids := {}  # cartas da sua mão que você virou (mostrando o verso)
const DROP_Y := 0.115  # arrastou a carta acima disso (no plano da mão) = jogar na mesa


func _ready() -> void:
	randomize()
	font = load("res://assets/fonts/DejaVuSans-Bold.ttf")
	_build_world()
	_build_table()
	_build_camera()
	_build_seats()
	hud = Hud.new()
	hud.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(hud)
	hud.action.connect(_on_action)
	perfil = Perfil.carregar()
	aplicar_graficos()
	for i in 4:
		players.append({"name": NAMES[i], "chips": START_CHIPS, "hand": [], "melds": [], "from_trash": {}, "bot": i != 0, "chips_start": START_CHIPS})
	players[0].chips = perfil.milho
	menu = MenuPrincipal.new()
	menu.setup(hud, perfil)
	add_child(menu)
	menu.jogar.connect(_on_menu_jogar)
	menu.regras.connect(func(): hud.show_rules("back_menu"))
	menu.loja_fechada.connect(_apos_loja)
	_update_deck_visual()
	_update_trash_visual()
	_update_ui()
	_open_main_menu()


## Gráficos leves (padrão no celular): sem sombra e sem anti-serrilhado.
## Alguns celulares (GPU PowerVR, ex.: LG K12) ficam com a mesa toda preta com eles ligados.
func aplicar_graficos() -> void:
	var bonito: bool = perfil != null and perfil.graficos_bonitos
	get_viewport().msaa_3d = Viewport.MSAA_2X if bonito else Viewport.MSAA_DISABLED
	if lamp_luz:
		lamp_luz.shadow_enabled = bonito


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_WM_CLOSE_REQUEST:
		_sync_perfil()


## Seu milho vai pro perfil salvo no aparelho.
func _sync_perfil() -> void:
	if perfil == null or players.is_empty() or players[0].bot:
		return
	perfil.milho = players[0].chips
	perfil.salvar()


func _open_main_menu() -> void:
	_sync_perfil()
	token += 1
	phase = Phase.MENU
	get_tree().paused = false
	hud.hide_overlay()
	hud.set_message("")
	if table_view:
		_toggle_table_view()
	for l in bot_labels:
		if l:
			(l as Node3D).visible = false
	menu.mostrar()


func _on_menu_jogar() -> void:
	players[0].name = perfil.nick if perfil.tem_nick() else NAMES[0]
	_atualizar_avatares()
	players[0].chips = perfil.milho
	menu.esconder()
	if players[0].chips < ANTE_BATE + ANTE_FOUR:
		menu.mostrar_loja(true)
		hud.toast("Pegue milho pra jogar!", Color(1.0, 0.75, 0.25))
		return
	start_match()


func _atualizar_avatares() -> void:
	hud.avatares = [Perfil.avatar_tex(perfil.avatar)]
	for i in range(1, 4):
		hud.avatares.append(Perfil.avatar_tex(Perfil.AVATAR_BOT.get(NAMES[i], i)))
	DisplayServer.screen_set_keep_on(perfil.tela_acesa)
	_update_ui()


## Robôs mais rápidos nas configurações.
func _bot_vel() -> float:
	return 0.5 if perfil != null and perfil.bot_rapido else 1.0


func _apos_loja() -> void:
	players[0].chips = perfil.milho
	if phase == Phase.MENU:
		start_match()
	else:
		hud.hide_overlay()
		start_round()


## Sem milho pra próxima rodada: loja ou menu.
func _sem_milho() -> void:
	phase = Phase.ROUND_END
	_update_ui()
	hud.show_overlay("Seu milho acabou!",
		"[center]Você precisa de pelo menos [b]%d grãos[/b] pra entrar na rodada (Bate %d + Four %d).\n\nPasse na loja de milho: por enquanto é de graça![/center]" % [ANTE_BATE + ANTE_FOUR, ANTE_BATE, ANTE_FOUR],
		[["loja_jogo", "LOJA DE MILHO", Color(0.85, 0.55, 0.1)], ["main_menu", "MENU PRINCIPAL", Color(0.36, 0.3, 0.26)]], 150.0)


## Antes de dar as cartas: quem quer casar a preta?
func _ask_preta(tok: int) -> void:
	preta_bettors = []
	pot_preta = 0
	preta_open = false
	var quer := {}
	for p in 4:
		quer[p] = players[p].chips >= PRETA_BET and randf() < 0.7
	if not players[0].bot:
		quer[0] = false
		if players[0].chips >= PRETA_BET:
			hud.show_overlay("Apostar no jogo de preta?",
				"[center]Quem apostar casa [b][color=#ffd24d]%d grãos de milho[/color][/b].\nQuem mostrar a preta primeiro leva [b]todo o milho casado[/b].\n\nSó quem apostou pode ganhar a preta. Se ninguém fizer, o milho volta pra quem casou.[/center]" % PRETA_BET,
				[["preta_sim", "APOSTAR %d GRÃOS" % PRETA_BET, Color(0.16, 0.16, 0.2)], ["preta_nao", "NÃO APOSTAR", Color(0.36, 0.3, 0.26)]], 170.0)
			quer[0] = await preta_answer
			if tok != token:
				return
	var nomes: Array = []
	for p in 4:
		if quer[p]:
			preta_bettors.append(p)
			players[p].chips -= PRETA_BET
			nomes.append(players[p].name)
	if preta_bettors.size() >= 2:
		pot_preta = PRETA_BET * preta_bettors.size()
		preta_open = true
		hud.set_message("Casaram a preta: %s (%d grãos)" % [", ".join(nomes), pot_preta])
	else:
		for p in preta_bettors:
			players[p].chips += PRETA_BET
		if preta_bettors.size() == 1:
			hud.set_message("Só %s quis casar a preta: sem preta nesta rodada." % nomes[0])
		else:
			hud.set_message("Ninguém casou a preta nesta rodada.")
		preta_bettors = []
	_sync_perfil()
	_update_ui()
	await wait(1.6)


## Transparência: mostra o baralho da rodada inteiro, na ordem em que foi sorteado,
## e a semente + código. O código foi mostrado antes de dar as cartas: se fosse trocada
## qualquer carta no meio da rodada, o código seria outro.
func _mostrar_baralho() -> void:
	if deck_order.is_empty():
		return
	var conf := Rules.deck_code(deck_seed, Rules.deck_from_seed(deck_seed))
	var t := "[center]Semente: [b]%d[/b]\nCódigo mostrado antes de dar as cartas: [b][color=#ffd24d]%s[/color][/b]\nRefazendo o baralho com a semente: [b][color=#7CFC9A]%s[/color][/b] %s[/center]\n\n" % [
		deck_seed, deck_codigo, conf, "✔ igual" if conf == deck_codigo else "✖ diferente"]
	var ordem: Array = deck_order.duplicate()
	ordem.reverse()  # as cartas saem de cima do monte
	var maos := [[], [], [], []]
	for k in 36:
		maos[(deal_starter + k % 4) % 4].append(ordem[k])
	t += "[b]Mãos que cada um recebeu:[/b]\n"
	for j in 4:
		var p: int = (deal_starter + j) % 4
		t += "• %s: %s\n" % [players[p].name, _cards_text(maos[p])]
	t += "\n[b]1ª carta do lixo:[/b] %s\n" % Rules.card_name(ordem[36])
	var resto: Array = ordem.slice(37)
	t += "\n[b]Monte, na ordem em que foi comprado:[/b]\n%s" % _cards_text(resto)
	hud.show_overlay("Baralho da rodada", t, [["voltar_resumo", "VOLTAR", Color(0.15, 0.55, 0.28)]], 400.0)


## Fim da rodada: se a preta casada não saiu, o milho volta pra quem casou.
func _settle_preta() -> bool:
	if not preta_open or pot_preta <= 0:
		return false
	for p in preta_bettors:
		players[p].chips += PRETA_BET
	pot_preta = 0
	preta_open = false
	return true


## Conta a rodada no perfil (partidas jogadas/ganhas, pretas e fours).
func _registrar_rodada() -> void:
	if players[0].bot:
		return
	perfil.partidas += 1
	if round_winner == 0:
		perfil.ganhas += 1
	for i in range(1, 4):
		perfil.registrar_bot(NAMES[i], round_winner == i)
	for b in round_bets:
		if (b[1] as Array).has(0):
			if b[0] == "preta":
				perfil.pretas += 1
			else:
				perfil.fours += 1
	_sync_perfil()


# =================================================================== cenário

func _mat(col: Color, rough := 0.7, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	m.metallic = metal
	return m


func _tile_tex(a: Color, b: Color, grout: bool) -> ImageTexture:
	var img := Image.create(64, 64, false, Image.FORMAT_RGB8)
	for y in 64:
		for x in 64:
			var c := a
			if grout:
				if x % 32 < 2 or y % 32 < 2:
					c = b
			elif (x / 32 + y / 32) % 2 == 1:
				c = b
			img.set_pixel(x, y, c)
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)


func _tri_mat(tex: Texture2D, scale: float, rough := 0.6) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex
	m.uv1_triplanar = true
	m.uv1_scale = Vector3.ONE * scale
	m.roughness = rough
	return m


func _box(size: Vector3, pos: Vector3, mat: Material, parent: Node = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _cyl(top_r: float, bot_r: float, h: float, pos: Vector3, mat: Material, parent: Node = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = top_r
	cm.bottom_radius = bot_r
	cm.height = h
	cm.radial_segments = 24
	mi.mesh = cm
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _build_world() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.05, 0.04, 0.03)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.55, 0.45, 0.36)
	env.ambient_light_energy = 0.55
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	# Lâmpada pendurada em cima da mesa
	var lamp := OmniLight3D.new()
	lamp.position = Vector3(0, 1.5, 0)
	lamp.light_color = Color(1.0, 0.86, 0.62)
	lamp.light_energy = 1.35
	lamp.omni_range = 5.0
	lamp.omni_attenuation = 0.8
	lamp.shadow_enabled = false  # ligada em aplicar_graficos() se o aparelho aguenta
	lamp_luz = lamp
	add_child(lamp)
	var fill := OmniLight3D.new()
	fill.position = Vector3(0, 2.2, -2.8)
	fill.light_color = Color(1.0, 0.75, 0.5)
	fill.light_energy = 1.2
	fill.omni_range = 4.0
	add_child(fill)
	_cyl(0.004, 0.004, 1.2, Vector3(0, 2.2, 0), _mat(Color(0.05, 0.05, 0.05)))
	_cyl(0.05, 0.2, 0.14, Vector3(0, 1.6, 0), _mat(Color(0.12, 0.35, 0.2), 0.4, 0.5))
	var bulb_mat := _mat(Color(1, 0.95, 0.8))
	bulb_mat.emission_enabled = true
	bulb_mat.emission = Color(1, 0.9, 0.6)
	bulb_mat.emission_energy_multiplier = 3.0
	var bulb := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.035
	sm.height = 0.07
	bulb.mesh = sm
	bulb.material_override = bulb_mat
	bulb.position = Vector3(0, 1.52, 0)
	add_child(bulb)

	# Salão do bar: piso de lajota, paredes com azulejo verde embaixo
	var floor_mat := _tri_mat(_tile_tex(Color(0.55, 0.22, 0.14), Color(0.48, 0.18, 0.11), false), 1.0, 0.8)
	_box(Vector3(8, 0.02, 8), Vector3(0, -0.01, 0), floor_mat)
	var tile_mat := _tri_mat(_tile_tex(Color(0.35, 0.6, 0.5), Color(0.85, 0.88, 0.85), true), 3.0, 0.3)
	var paint := _mat(Color(0.86, 0.8, 0.62), 0.9)
	for w in [[Vector3(8, 0, 0.1), Vector3(0, 0, -4)], [Vector3(8, 0, 0.1), Vector3(0, 0, 4)],
			[Vector3(0.1, 0, 8), Vector3(-4, 0, 0)], [Vector3(0.1, 0, 8), Vector3(4, 0, 0)]]:
		var sz: Vector3 = w[0]
		var p: Vector3 = w[1]
		_box(Vector3(sz.x, 1.2, sz.z), p + Vector3(0, 0.6, 0), tile_mat)
		_box(Vector3(sz.x, 1.6, sz.z), p + Vector3(0, 2.0, 0), paint)
	_box(Vector3(8, 0.05, 8), Vector3(0, 2.82, 0), _mat(Color(0.3, 0.25, 0.2)))

	# Balcão e prateleira com garrafas ao fundo
	var wood := _mat(Color(0.35, 0.2, 0.1), 0.6)
	_box(Vector3(3.2, 1.05, 0.6), Vector3(0.3, 0.525, -3.3), wood)
	_box(Vector3(3.4, 0.05, 0.7), Vector3(0.3, 1.075, -3.3), _mat(Color(0.25, 0.25, 0.27), 0.3, 0.6))
	for sh in [1.45, 1.85]:
		_box(Vector3(3.0, 0.04, 0.25), Vector3(0.3, sh, -3.85), wood)
	var cores := [Color(0.3, 0.15, 0.05, 1), Color(0.1, 0.35, 0.1, 1), Color(0.9, 0.9, 0.95, 1), Color(0.55, 0.3, 0.05, 1)]
	for i in 22:
		var sh: float = 1.45 if i < 11 else 1.85
		var x := -1.0 + (i % 11) * 0.26
		var gm := _mat(cores[i % cores.size()], 0.15, 0.1)
		_cyl(0.035, 0.035, 0.22, Vector3(x, sh + 0.13, -3.85), gm)
		_cyl(0.012, 0.03, 0.08, Vector3(x, sh + 0.28, -3.85), gm)
	var placa := Label3D.new()
	placa.text = "BAR DO CHICO"
	placa.font = font
	placa.font_size = 160
	placa.pixel_size = 0.0025
	placa.modulate = Color(1.0, 0.85, 0.3)
	placa.outline_size = 24
	placa.outline_modulate = Color(0.4, 0.05, 0.05)
	placa.position = Vector3(0.3, 2.35, -3.94)
	add_child(placa)


func _build_table() -> void:
	# Mesa de bar de plástico, vermelha
	var red := _mat(Color(0.26, 0.035, 0.03), 0.95)
	_box(Vector3(TABLE_HALF * 2, 0.025, TABLE_HALF * 2), Vector3(0, TABLE_Y - 0.0125, 0), red)
	_box(Vector3(TABLE_HALF * 2 - 0.04, 0.07, TABLE_HALF * 2 - 0.04), Vector3(0, TABLE_Y - 0.06, 0), _mat(Color(0.5, 0.05, 0.04), 0.6))
	for sx in [-1, 1]:
		for sz in [-1, 1]:
			var leg := _cyl(0.022, 0.03, TABLE_Y - 0.05, Vector3(sx * 0.37, (TABLE_Y - 0.05) * 0.5, sz * 0.37), red)
			leg.rotation = Vector3(sz * 0.06, 0, -sx * 0.06)
	# Garrafa e copo americano no canto (ambiente de bar)
	var amber := _mat(Color(0.35, 0.16, 0.03), 0.15, 0.1)
	_cyl(0.035, 0.035, 0.17, Vector3(0.36, TABLE_Y + 0.085, -0.36), amber)
	_cyl(0.013, 0.033, 0.09, Vector3(0.36, TABLE_Y + 0.215, -0.36), amber)
	var glass := _mat(Color(0.95, 0.8, 0.3, 0.75), 0.1)
	glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_cyl(0.032, 0.026, 0.09, Vector3(0.28, TABLE_Y + 0.045, -0.38), glass)

	# Monte (pilha) e lixo
	deck_stack = MeshInstance3D.new()
	deck_stack.mesh = BoxMesh.new()
	deck_stack.material_override = _mat(Color(0.92, 0.9, 0.85), 0.8)
	add_child(deck_stack)
	deck_top = Card3D.new(-1)
	add_child(deck_top)
	trash_under = Card3D.new(-1, true)
	add_child(trash_under)
	trash_top = Card3D.new(-1, true)
	add_child(trash_top)


func _build_camera() -> void:
	camera = Camera3D.new()
	camera.fov = CAM_FOV
	camera.near = 0.02
	add_child(camera)
	camera.position = CAM_POS
	camera.look_at(CAM_LOOK)
	base_pitch = camera.rotation.x
	camera.make_current()
	hand_anchor = Node3D.new()
	hand_anchor.position = Vector3(0, HAND_Y_UP, -0.42)
	hand_anchor.rotation_degrees = Vector3(-6, 0, 0)
	camera.add_child(hand_anchor)


func _yaw(i: int) -> float:
	var d: Vector3 = SEAT_DIRS[i]
	return atan2(d.x, d.z)


func _build_seats() -> void:
	for i in range(1, 4):
		var r := Node3D.new()
		r.position = SEAT_DIRS[i] * 0.62 + Vector3(0, 0.9, 0)
		r.rotation.y = _yaw(i)
		add_child(r)
		bot_roots[i] = r
		var l := Label3D.new()
		l.font = font
		l.font_size = 48
		l.pixel_size = 0.0006
		l.outline_size = 14
		l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		l.no_depth_test = true
		l.position = SEAT_DIRS[i] * 0.66 + Vector3(0, 1.0, 0)
		add_child(l)
		bot_labels[i] = l


# =================================================================== transformações

func _t_deck_top() -> Transform3D:
	var h := deck.size() * 0.00028
	return _t_pile(deck_origin + Vector3(0, h + 0.001, 0), deck_yaw)


## Carta de costas, deitada como numa pilha.
func _t_pile(pos: Vector3, yaw: float) -> Transform3D:
	return Transform3D(Basis.from_euler(Vector3(PI / 2, yaw, 0)).scaled(Vector3.ONE * PILE_SCALE), pos)


## Onde fica o baralho de quem distribui.
func _dealer_spot(p: int) -> Vector3:
	return SEAT_DIRS[p] * (0.24 if p == 0 else 0.3) + Vector3(0, TABLE_Y, 0)


func _t_trash(layer := 0) -> Transform3D:
	if layer == 0:
		return Transform3D(Basis.from_euler(Vector3(-PI / 2, -0.12, 0)).scaled(Vector3.ONE * TRASH_SCALE), TRASH_POS + Vector3(0, 0.002, 0))
	# A de cima fica de pé, apoiada e inclinada pro seu lado, virada um pouco pra você.
	var yaw := atan2(-TRASH_POS.x, CAM_POS.z - TRASH_POS.z) * 0.6
	var b := Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, -PI / 2 + TRASH_TILT)
	var lift := Card3D.H * TRASH_SCALE * 0.5 * sin(TRASH_TILT) + 0.004
	return Transform3D(b.scaled(Vector3.ONE * TRASH_SCALE), TRASH_POS + Vector3(0, lift, 0))


## Carta virada pra cima na mesa, na frente do jogador i.
func _t_seat_table(i: int, lateral: float, dist: float, s := 0.9) -> Transform3D:
	var d: Vector3 = SEAT_DIRS[i]
	var side := Vector3(d.z, 0, -d.x)  # direita de quem está sentado olhando pro centro
	var pos := d * dist + side * lateral + Vector3(0, TABLE_Y + 0.003, 0)
	return Transform3D(Basis.from_euler(Vector3(-PI / 2, _yaw(i), 0)).scaled(Vector3.ONE * s), pos)


## Leque de verdade: as cartas giram em volta de um ponto embaixo (onde ficaria a mão),
## a da direita por cima, deixando o canto de cada uma à mostra.
func _hand_slot_local(i: int, n: int, sel: bool, flipped := false) -> Transform3D:
	var step: float = deg_to_rad(min(7.5, 68.0 / max(n - 1, 1)))
	var a := -(i - (n - 1) / 2.0) * step
	var r := FAN_RADIUS + (0.024 if sel else 0.0)
	var pos := Vector3(0, -FAN_RADIUS, 0) + Vector3(-sin(a), cos(a), 0) * r
	var b := Basis(Vector3(0, 0, 1), a)
	if flipped:
		b = b * Basis(Vector3.UP, PI)
	b = b.scaled(Vector3.ONE * HAND_SCALE)
	return Transform3D(b, pos + Vector3(0, 0, i * 0.0016))


func _bot_slot_local(i: int, n: int) -> Transform3D:
	var spacing: float = min(0.03, 0.3 / max(n - 1, 1))
	var x := (i - (n - 1) / 2.0) * spacing
	var b := Basis.from_euler(Vector3(-0.35, 0, -x * 1.6)).scaled(Vector3.ONE * 1.3)
	return Transform3D(b, Vector3(x, -x * x * 0.8, -i * 0.0012))


func _player_target(p: int, idx: int, n: int) -> Transform3D:
	if p == 0:
		return hand_anchor.global_transform * _hand_slot_local(idx, n, false)
	return bot_roots[p].global_transform * _bot_slot_local(idx, n)


# =================================================================== visual

func _update_deck_visual() -> void:
	var n := deck.size()
	if hud != null:
		hud.set_monte(n, Rules.card_name(discard[-1]) if discard.size() > 0 else "")
	deck_stack.visible = n > 1
	deck_top.visible = n > 0
	if n > 1:
		var h := n * 0.00028
		(deck_stack.mesh as BoxMesh).size = Vector3(Card3D.W * PILE_SCALE * 0.97, h, Card3D.H * PILE_SCALE * 0.97)
		deck_stack.position = deck_origin + Vector3(0, h * 0.5, 0)
		deck_stack.rotation = Vector3(0, deck_yaw, 0)
	if n > 0:
		deck_top.global_transform = _t_deck_top()


func _update_trash_visual() -> void:
	var n := discard.size()
	trash_top.visible = n > 0
	trash_under.visible = n > 1
	if n > 0:
		trash_top.set_card(discard[-1])
		trash_top.global_transform = _t_trash(1)
	if n > 1:
		trash_under.set_card(discard[-2])
		trash_under.global_transform = _t_trash(0)
	if hud != null:
		hud.set_monte(deck.size(), Rules.card_name(discard[-1]) if n > 0 else "")


func _layout_hand(animate := true, skip: Node = null) -> void:
	var n := hand_nodes.size()
	for i in n:
		var c: Card3D = hand_nodes[i]
		if c == skip:
			continue
		var t := _hand_slot_local(i, n, i == selected, flipped_ids.has(c.card_id))
		if animate:
			var tw := c.create_tween()
			tw.tween_property(c, "transform", t, 0.15).set_trans(Tween.TRANS_SINE)
		else:
			c.transform = t


func _rebuild_human_hand() -> void:
	for c in hand_nodes:
		c.queue_free()
	hand_nodes.clear()
	for id in players[0].hand:
		var c := Card3D.new(id, true)
		hand_anchor.add_child(c)
		hand_nodes.append(c)
	_layout_hand(false)


func _rebuild_bot_hand(p: int) -> void:
	var r: Node3D = bot_roots[p]
	for c in r.get_children():
		c.queue_free()
	var n: int = players[p].hand.size()
	for i in n:
		var c := Card3D.new(-1)
		r.add_child(c)
		c.transform = _bot_slot_local(i, n)


func _rebuild_hand(p: int) -> void:
	if p == 0:
		_rebuild_human_hand()
	else:
		_rebuild_bot_hand(p)


## Distância do centro da mesa onde ficam os jogos baixados de cada jogador.
## Onde aparecem as cartas mostradas (preta/four na distribuição): no meio, à vista de todos.
func _show_dist(p: int) -> float:
	return 0.19 if p == 0 else 0.3


func _meld_dist(p: int) -> float:
	return 0.35 if p == 0 else 0.37


func _t_meld(p: int, k: int, j: int, n: int) -> Transform3D:
	if p == 0:
		# Seus jogos ficam perto de você, dos dois lados da mão (o 3º um pouco à frente).
		var lat: float = [-0.235, 0.235, 0.0][mini(k, 2)]
		var dist: float = [0.32, 0.32, 0.19][mini(k, 2)]
		var t0 := _t_seat_table(0, lat + (j - (n - 1) / 2.0) * 0.043 * 1.05, dist, 1.05)
		t0.origin.y += j * 0.0005
		return t0
	var sc: float = MELD_SCALE
	var gap: float = 0.22
	var t := _t_seat_table(p, (k - 1) * gap + (j - (n - 1) / 2.0) * 0.05 * sc, _meld_dist(p), sc)
	t.origin.y += j * 0.0005
	return t


func _refresh_melds(p: int) -> void:
	for c in meld_nodes[p]:
		if is_instance_valid(c):
			c.queue_free()
	meld_nodes[p] = []
	var melds: Array = players[p].melds
	for k in melds.size():
		var g: Array = melds[k]
		for j in g.size():
			var c := Card3D.new(g[j], true)
			add_child(c)
			c.global_transform = _t_meld(p, k, j, g.size())
			meld_nodes[p].append(c)


func _meld_card_count(p: int) -> int:
	var n := 0
	for g in players[p].melds:
		n += g.size()
	return n


func _need_groups(p: int) -> int:
	return 3 - players[p].melds.size()


func _clear_table_items() -> void:
	for n in table_items:
		if is_instance_valid(n):
			n.queue_free()
	table_items.clear()


func _show_cards_on_table(p: int, cards: Array, lateral: float, dist: float) -> void:
	var n := cards.size()
	for k in n:
		var c := Card3D.new(cards[k], true)
		add_child(c)
		var t := _t_seat_table(p, lateral + (k - (n - 1) / 2.0) * 0.06, dist, 1.1)
		t.origin.y += 0.006 + k * 0.0006
		c.global_transform = t
		table_items.append(c)


func fly(id: int, from: Transform3D, to: Transform3D, dur := 0.3) -> void:
	var c := Card3D.new(id)
	add_child(c)
	c.global_transform = from
	var tw := create_tween()
	tw.tween_property(c, "global_transform", to, dur).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	await tw.finished
	c.queue_free()


func wait(t: float) -> void:
	await get_tree().create_timer(t, false).timeout


# =================================================================== UI

func _update_ui() -> void:
	var preta_saiu := false
	for b in round_bets:
		if b[0] == "preta":
			preta_saiu = true
	hud.set_pots(pot_bate, pot_preta, pot_four, preta_open, four_open, "SAIU" if preta_saiu else "—")
	var names: Array = []
	var chips: Array = []
	var counts: Array = []
	for p in players:
		names.append(p.name)
		chips.append(p.chips)
		counts.append(p.hand.size() + _meld_card_count(players.find(p)))
	var show_cur := current if phase in [Phase.H_DRAW, Phase.H_DISCARD, Phase.BOT, Phase.BUSY] else -1
	hud.set_players(names, chips, counts, show_cur)
	for i in range(1, 4):
		var l: Label3D = bot_labels[i]
		l.text = players[i].name
		l.modulate = Color(0.5, 1.0, 0.6) if i == show_cur else Color(1, 1, 1)

	var my_turn := phase == Phase.H_DRAW or phase == Phase.H_DISCARD
	var hand: Array = players[0].hand
	var has_preta := my_turn and preta_open and preta_bettors.has(0) and not Rules.best_preta(hand, players[0].from_trash).is_empty()
	var has_four := my_turn and four_open and not Rules.best_four(hand).is_empty()
	var can_bate := phase == Phase.H_DISCARD and not hunting and not Rules.can_bater(hand, _need_groups(0)).is_empty()
	var can_meld: bool = phase == Phase.H_DISCARD and not hunting and players[0].melds.size() < 3 and hand.size() > 3 \
			and not Rules.all_groups(hand).is_empty()
	hud.set_enabled({
		"deck": phase == Phase.H_DRAW or phase == Phase.DEAL_WAIT,
		"flip": selected >= 0 and hand.size() == hand_nodes.size(),
		"trash": phase == Phase.H_DRAW and discard.size() > 0,
		"discard": phase == Phase.H_DISCARD and selected >= 0,
		"preta": has_preta,
		"four": has_four,
		"bater": can_bate,
		"meld": can_meld,
		"view": phase != Phase.MENU,
		"sort": hand.size() > 0 and hand.size() == hand_nodes.size() and phase in [Phase.H_DRAW, Phase.H_DISCARD, Phase.BOT, Phase.ROUND_END],
		"left": selected > 0,
		"right": selected >= 0 and selected < hand.size() - 1,
	})
	hud.set_glow("preta", has_preta)
	hud.set_glow("four", has_four)
	hud.set_glow("bater", can_bate)
	hud.set_glow("meld", can_meld)
	hud.set_glow("deck", phase == Phase.DEAL_WAIT)
	hud.buttons["deck"].text = "DISTRIBUIR\nCARTAS" if phase == Phase.DEAL_WAIT else "COMPRAR\nMONTE"


func _show_pause_menu() -> void:
	get_tree().paused = true
	hud.show_overlay("Pausa", "[center]Rodada %d[/center]" % round_num,
		[["resume", "CONTINUAR", Color(0.15, 0.5, 0.25)], ["rules_pause", "REGRAS", Color(0.3, 0.28, 0.26)],
		["main_menu", "MENU PRINCIPAL", Color(0.6, 0.2, 0.15)]], 60.0)


func _on_action(a: String) -> void:
	match a:
		"menu":
			if phase != Phase.MENU:
				_show_pause_menu()
		"main_menu":
			_open_main_menu()
		"ver_baralho":
			_mostrar_baralho()
		"voltar_resumo":
			hud.show_last_summary()
		"back_menu":
			hud.hide_overlay()
		"loja_jogo":
			hud.hide_overlay()
			_sync_perfil()
			menu.mostrar_loja(true)
		"preta_sim", "preta_nao":
			hud.hide_overlay()
			preta_answer.emit(a == "preta_sim")
		"rules_pause":
			hud.show_rules("back_pause")
		"back_pause":
			_show_pause_menu()
		"resume":
			get_tree().paused = false
			hud.hide_overlay()
		"start", "new":
			get_tree().paused = false
			hud.hide_overlay()
			start_match()
		"next_round":
			hud.hide_overlay()
			start_round()
		"deck":
			if phase == Phase.DEAL_WAIT:
				deal_requested.emit()
			else:
				human_draw(false)
		"flip":
			_flip_selected()
		"trash":
			human_draw(true)
		"discard":
			human_discard()
		"preta":
			human_bet("preta")
		"four":
			human_bet("four")
		"bater":
			human_bater()
		"meld":
			_open_meld_menu()
		"meld_cancel":
			hud.hide_overlay()
			hud.set_message("Jogo escondido na mão. Escolha uma carta pra descartar.")
		"view":
			_toggle_table_view()
		"zoom_in":
			_table_zoom(ZOOM_STEP)
		"zoom_out":
			_table_zoom(-ZOOM_STEP)
		_ when a.begins_with("meld:"):
			hud.hide_overlay()
			var i: int = int(a.substr(5))
			if i >= 0 and i < meld_choices.size():
				human_meld(meld_choices[i])
		"sort":
			if players[0].hand.size() > 0:
				players[0].hand = Rules.sort_hand(players[0].hand)
				selected = -1
				_rebuild_human_hand()
				_update_ui()
		"left", "right":
			_move_selected(-1 if a == "left" else 1)


func _move_selected(dir: int) -> void:
	var hand: Array = players[0].hand
	var j := selected + dir
	if selected < 0 or j < 0 or j >= hand.size():
		return
	var tmp = hand[selected]
	hand[selected] = hand[j]
	hand[j] = tmp
	var tn = hand_nodes[selected]
	hand_nodes[selected] = hand_nodes[j]
	hand_nodes[j] = tn
	selected = j
	_layout_hand()
	_update_ui()


# =================================================================== toque

func _unhandled_input(event: InputEvent) -> void:
	if menu != null and menu.visible:
		return
	if event is InputEventScreenTouch:
		if event.pressed:
			touches[event.index] = event.position
		else:
			touches.erase(event.index)
	elif event is InputEventScreenDrag:
		if table_view and touches.size() >= 2 and touches.has(event.index):
			# pinça: muda o zoom conforme a distância entre os dois dedos
			var ks: Array = touches.keys()
			var other: Vector2 = touches[ks[0] if ks[0] != event.index else ks[1]]
			var before: float = (touches[event.index] as Vector2).distance_to(other)
			var after: float = event.position.distance_to(other)
			touches[event.index] = event.position
			dragging = true
			if before > 1.0 and after > 1.0:
				_table_zoom((after - before) / 400.0, 0.0)
			return
		if touches.has(event.index):
			touches[event.index] = event.position
	if event is InputEventScreenTouch:
		if event.pressed:
			if touch_index == -1 and not hud.is_point_on_ui(event.position):
				touch_index = event.index
				touch_start = event.position
				dragging = false
				drag_card = null
				if _can_arrange():
					var i := _hand_index_at(event.position)
					if i >= 0:
						drag_card = hand_nodes[i]
		elif event.index == touch_index:
			if dragging and drag_card != null:
				_end_card_drag(event.position)
			elif not dragging:
				_tap(event.position)
			touch_index = -1
			drag_card = null
	elif event is InputEventScreenDrag and event.index == touch_index:
		if not dragging and event.position.distance_to(touch_start) > 14.0:
			dragging = true
		if dragging:
			if drag_card != null and is_instance_valid(drag_card) and _can_arrange():
				_drag_card_to(event.position)
			elif table_view:
				# arrastar = virar o olhar pela mesa (mais devagar com zoom)
				var k: float = 0.0016 * (1.0 - zoom * 0.6)
				look_target.x -= event.relative.x * k
				look_target.z -= event.relative.y * k
				_apply_zoom()
			else:
				drag_card = null
				cam_yaw = clamp(cam_yaw - event.relative.x * 0.0035, -0.75, 0.75)
				cam_pitch = clamp(cam_pitch - event.relative.y * 0.0035, -0.35, 0.45)
				camera.rotation = Vector3(base_pitch + cam_pitch, cam_yaw, 0)


## Pode mexer nas cartas da mão agora? (não durante animações de compra/distribuição)
func _can_arrange() -> bool:
	return phase in [Phase.H_DRAW, Phase.H_DISCARD, Phase.BOT, Phase.ROUND_END] \
			and hand_nodes.size() == players[0].hand.size() and not get_tree().paused and not table_view


func _hand_index_at(pos: Vector2) -> int:
	var o := camera.project_ray_origin(pos)
	var d := camera.project_ray_normal(pos)
	# a de cima (índice maior) tem prioridade
	for i in range(hand_nodes.size() - 1, -1, -1):
		if (hand_nodes[i] as Card3D).ray_hit(o, d) > 0.0:
			return i
	return -1


## Ponto do dedo no plano da mão (coordenadas locais do leque).
func _hand_point(pos: Vector2) -> Vector3:
	var inv := hand_anchor.global_transform.affine_inverse()
	var o := inv * camera.project_ray_origin(pos)
	var d := inv.basis * camera.project_ray_normal(pos)
	if abs(d.z) < 0.0001:
		return Vector3.ZERO
	return o + d * (-o.z / d.z)


func _drag_card_to(pos: Vector2) -> void:
	var p := _hand_point(pos)
	var c := drag_card
	var b := Basis.IDENTITY
	if flipped_ids.has(c.card_id):
		b = Basis(Vector3.UP, PI)
	c.transform = Transform3D(b.scaled(Vector3.ONE * HAND_SCALE), Vector3(p.x, p.y, 0.03))
	# muda de lugar no leque conforme o ângulo em volta do ponto da mão
	var n := hand_nodes.size()
	var step: float = deg_to_rad(min(7.5, 68.0 / max(n - 1, 1)))
	var ang := atan2(-p.x, p.y + FAN_RADIUS)
	var j := int(clamp(round((n - 1) / 2.0 - ang / step), 0, n - 1))
	var i := hand_nodes.find(c)
	if j != i:
		var hand: Array = players[0].hand
		var id = hand[i]
		hand.remove_at(i)
		hand.insert(j, id)
		hand_nodes.remove_at(i)
		hand_nodes.insert(j, c)
	selected = j
	_layout_hand(true, c)
	if p.y > DROP_Y and phase == Phase.H_DISCARD:
		hud.set_message("Solte pra jogar %s na mesa" % c.value_text())


func _end_card_drag(pos: Vector2) -> void:
	var p := _hand_point(pos)
	selected = hand_nodes.find(drag_card)
	if p.y > DROP_Y and phase == Phase.H_DISCARD:
		human_discard()
	else:
		if p.y > DROP_Y and phase != Phase.H_DISCARD:
			hud.set_message("Primeiro compre uma carta; depois arraste pra mesa pra descartar." if phase == Phase.H_DRAW else "Espere a sua vez pra jogar na mesa.")
		_layout_hand()
	_update_ui()


var table_view := false
var zoom := 0.0  # 0 = normal, 1 = bem perto
var look_target := CAM_LOOK  # ponto da mesa pra onde você está olhando
var touches := {}  # dedos na tela (pra pinça)
const ZOOM_OPEN := 0.45  # zoom ao tocar em VER MESA
const ZOOM_STEP := 0.25


## VER MESA: zoom em primeira pessoa — você se inclina sobre a mesa e o olhar fecha,
## as cartas da mesa ficam grandes. A mão sai da frente. VOLTAR retorna.
func _toggle_table_view() -> void:
	table_view = not table_view
	cam_yaw = 0.0
	cam_pitch = 0.0
	hud.set_table_view(table_view)
	if table_view:
		zoom = ZOOM_OPEN
		look_target = Vector3(0, TABLE_Y, 0.0)
		hand_anchor.visible = false
		_apply_zoom(0.4)
		hud.set_message("+ / − ou pinça pra zoom • arraste pra olhar em volta • toque numa carta pra aproximar")
	else:
		zoom = 0.0
		look_target = CAM_LOOK
		_apply_zoom(0.4)
		get_tree().create_timer(0.4, false).timeout.connect(func(): if not table_view: hand_anchor.visible = true)
		_update_ui()


func _zoom_transform() -> Transform3D:
	var pos := CAM_POS.lerp(CAM_LEAN_POS, zoom)
	return Transform3D.IDENTITY.translated(pos).looking_at(look_target)


func _apply_zoom(anim := 0.0) -> void:
	zoom = clamp(zoom, 0.0, 1.0)
	look_target.x = clamp(look_target.x, -0.5, 0.5)
	look_target.z = clamp(look_target.z, -0.5, 0.42)
	var t := _zoom_transform()
	var fov: float = lerp(CAM_FOV, CAM_ZOOM_FOV, zoom)
	if anim > 0.0:
		var tw := create_tween().set_parallel()
		tw.tween_property(camera, "transform", t, anim).set_trans(Tween.TRANS_SINE)
		tw.tween_property(camera, "fov", fov, anim).set_trans(Tween.TRANS_SINE)
	else:
		camera.transform = t
		camera.fov = fov


func _table_zoom(delta: float, anim := 0.2) -> void:
	zoom += delta
	_apply_zoom(anim)


## Toque numa carta da mesa no VER MESA: olha pra ela e aproxima.
func _table_tap(pos: Vector2) -> void:
	var o := camera.project_ray_origin(pos)
	var d := camera.project_ray_normal(pos)
	var cands: Array = [deck_top, trash_top]
	cands.append_array(table_items)
	for m in meld_nodes:
		cands.append_array(m)
	var best: Card3D = null
	var best_t := INF
	for c in cands:
		if c is Card3D and is_instance_valid(c):
			var t: float = c.ray_hit(o, d, 1.1)
			if t > 0.0 and t < best_t:
				best_t = t
				best = c
	if best != null:
		var alvo := Vector3(best.global_position.x, TABLE_Y, best.global_position.z)
		var mesma := alvo.distance_to(look_target) < 0.03 and zoom > 0.95
		look_target = Vector3(0, TABLE_Y, 0.0) if mesma else alvo
		zoom = ZOOM_OPEN if mesma else 1.0
		if best.card_id >= 0 and best != deck_top and not mesma:
			hud.set_message(Rules.card_name(best.card_id))
	else:
		look_target = Vector3(0, TABLE_Y, 0.0)
		zoom = ZOOM_OPEN
	_apply_zoom(0.3)


## Vira a carta escolhida na sua mão (mostra o verso / volta a frente).
func _flip_selected() -> void:
	if selected < 0 or selected >= hand_nodes.size():
		return
	var id: int = hand_nodes[selected].card_id
	if flipped_ids.has(id):
		flipped_ids.erase(id)
	else:
		flipped_ids[id] = true
	_layout_hand()


func _tap(pos: Vector2) -> void:
	if phase == Phase.MENU or get_tree().paused:
		return
	if table_view:
		_table_tap(pos)
		return
	var o := camera.project_ray_origin(pos)
	var d := camera.project_ray_normal(pos)
	if hand_nodes.size() == players[0].hand.size():
		var i := _hand_index_at(pos)
		if i >= 0:
			selected = -1 if selected == i else i
			_layout_hand()
			_update_ui()
			return
	if advance_open and trash_top.visible and trash_top.ray_hit(o, d, 1.8) > 0.0:
		advance_pressed = true
		return
	if phase == Phase.DEAL_WAIT and deck_top.visible and deck_top.ray_hit(o, d, 1.8) > 0.0:
		deal_requested.emit()
	elif phase == Phase.H_DRAW:
		if deck_top.visible and deck_top.ray_hit(o, d, 1.8) > 0.0:
			human_draw(false)
		elif trash_top.visible and trash_top.ray_hit(o, d, 1.8) > 0.0:
			human_draw(true)


# =================================================================== partida

func start_match() -> void:
	token += 1
	var tok := token
	round_num = 0
	_reset_round_flags()
	pot_bate = 0
	pot_preta = 0
	pot_four = 0
	menu.esconder()
	for l in bot_labels:
		if l:
			(l as Node3D).visible = true
	for p in players:
		p.chips = BOT_MILHO
		p.hand = []
		p.melds = []
		p.from_trash = {}
	if not players[0].bot:
		players[0].chips = perfil.milho
	deck = []
	discard = []
	selected = -1
	_clear_table_items()
	for i in 4:
		_rebuild_hand(i)
		_refresh_melds(i)
	_update_deck_visual()
	_update_trash_visual()
	phase = Phase.BUSY
	_update_ui()
	var w: int = await _draw_for_start(tok)
	if tok != token:
		return
	last_winner = w
	start_round()


## Antes da primeira rodada: cada um puxa uma carta, a mais alta ganha.
func _draw_for_start(tok: int) -> int:
	hud.set_message("Cada um puxa uma carta: a mais alta ganha!")
	deck = Rules.new_deck()
	_update_deck_visual()
	var contenders := [0, 1, 2, 3]
	while true:
		var pulled := {}
		for p in contenders:
			var id: int = deck.pop_back()
			pulled[p] = id
			_update_deck_visual()
			await fly(id, _t_deck_top(), _t_seat_table(p, 0, 0.26, 1.0), 0.35)
			if tok != token:
				return -1
			_show_cards_on_table(p, [id], 0, 0.26)
			await wait(0.25)
		var best := 0
		for p in pulled:
			best = max(best, Rules.rank(pulled[p]))
		var winners: Array = []
		for p in pulled:
			if Rules.rank(pulled[p]) == best:
				winners.append(p)
		await wait(0.8)
		if tok != token:
			return -1
		if winners.size() == 1:
			var w: int = winners[0]
			hud.toast("%s puxou %s!" % [players[w].name, Rules.card_name(pulled[w])])
			var start: int = (w + 1) % 4
			hud.set_message("%s ganhou o sorteio. Quem começa: %s" % [players[w].name, players[start].name])
			await wait(2.0)
			_clear_table_items()
			return w
		var nomes: Array = []
		for p in winners:
			nomes.append(players[p].name)
		hud.set_message("Empate entre %s! Puxam de novo." % " e ".join(nomes))
		await wait(1.6)
		if tok != token:
			return -1
		_clear_table_items()
		contenders = winners
	return 0


func start_round() -> void:
	if not players[0].bot and players[0].chips < ANTE_BATE + ANTE_FOUR:
		_sem_milho()
		return
	token += 1
	var tok := token
	round_num += 1
	_reset_round_flags()
	phase = Phase.BUSY
	selected = -1
	taken_from_trash = -1
	hud.set_message("")
	_update_ui()
	# Quem ganhou a rodada anterior (ou o sorteio) é quem dá as cartas.
	var dealer: int = last_winner if last_winner >= 0 else 0
	current = dealer
	await _gather_anim(dealer, tok)
	if tok != token:
		return
	_clear_table_items()
	var avisos: Array = []
	for p in players:
		var need := ANTE_BATE + ANTE_FOUR
		if p.chips < need and p.bot:
			p.chips += BOT_MILHO
			avisos.append("%s pegou mais %d grãos" % [p.name, BOT_MILHO])
		p.chips_start = p.chips
		p.chips -= need
		p.hand = []
		p.melds = []
		p.from_trash = {}
	pot_bate += ANTE_BATE * 4
	pot_four += ANTE_FOUR * 4
	pot_preta = 0
	preta_open = false
	preta_bettors = []
	four_open = true
	_sync_perfil()
	deck = Rules.new_deck()
	deck_seed = Rules.last_seed
	deck_order = deck.duplicate()
	deck_codigo = Rules.deck_code(deck_seed, deck_order)
	reshuffle_rng.seed = deck_seed + 1
	discard = []
	deck_origin = _dealer_spot(dealer)
	deck_yaw = _yaw(dealer)
	for i in 4:
		_rebuild_hand(i)
		_refresh_melds(i)
	_update_deck_visual()
	_update_trash_visual()
	var starter: int = (dealer + 1) % 4
	deal_starter = starter
	flipped_ids.clear()
	var extra := ("  (" + ", ".join(avisos) + ")") if not avisos.is_empty() else ""
	_update_ui()
	await _ask_preta(tok)
	if tok != token:
		return
	if not players[dealer].bot:
		phase = Phase.DEAL_WAIT
		hud.set_message("Rodada %d — você ganhou, você dá as cartas: toque em DISTRIBUIR%s" % [round_num, extra])
		_update_ui()
		await deal_requested
		if tok != token:
			return
	else:
		hud.set_message("Rodada %d — %s ganhou e vai dar as cartas%s" % [round_num, players[dealer].name, extra])
		_update_ui()
		await wait(1.0)
		if tok != token:
			return
	phase = Phase.BUSY
	_update_ui()
	await _shuffle_anim(dealer, tok)
	if tok != token:
		return
	hud.set_message("%s distribui 9 cartas pra cada um, uma por uma · Baralho nº %s" % ["Você" if dealer == 0 else players[dealer].name, deck_codigo])
	_update_ui()

	# Distribui 9 cartas pra cada, no sentido horário, começando por quem joga primeiro
	for k in Rules.HAND_SIZE:
		for j in 4:
			var p: int = (starter + j) % 4
			var id: int = deck.pop_back()
			players[p].hand.append(id)
			_update_deck_visual()
			var n: int = players[p].hand.size()
			_fly_deal(p, id, n, tok)
			await wait(0.1)
			if tok != token:
				return
	await wait(0.45)
	if tok != token:
		return
	await _deck_to_center(tok)
	if tok != token:
		return
	# Vira uma carta pro lixo
	var first: int = deck.pop_back()
	_update_deck_visual()
	await fly(first, _t_deck_top(), _t_trash(1), 0.3)
	discard.append(first)
	_update_trash_visual()
	_update_ui()
	await _check_deal_bets(tok)
	if tok != token:
		return
	current = starter
	_begin_turn()


# ------------------------------------------------------------ recolher, traçar e embaralhar

## Fim de rodada: todas as cartas da mesa e das mãos voltam pra quem vai dar as cartas.
func _gather_anim(dealer: int, tok: int) -> void:
	var spot := _dealer_spot(dealer)
	var yaw := _yaw(dealer)
	var nodes: Array = []
	for c in hand_nodes:
		nodes.append(c)
	hand_nodes.clear()
	for i in range(1, 4):
		for c in (bot_roots[i] as Node3D).get_children():
			nodes.append(c)
	for p in 4:
		for c in meld_nodes[p]:
			if is_instance_valid(c):
				nodes.append(c)
		meld_nodes[p] = []
	for c in table_items:
		if is_instance_valid(c):
			nodes.append(c)
	table_items.clear()
	for c in [trash_under, trash_top]:
		var t3: Card3D = c
		if t3.visible:
			var k := Card3D.new(t3.card_id, true)
			add_child(k)
			k.global_transform = t3.global_transform
			nodes.append(k)
			t3.visible = false
	if nodes.is_empty() and deck_origin.is_equal_approx(spot):
		return
	hud.set_message("Recolhendo as cartas...")
	var target := _t_pile(spot + Vector3(0, 0.012, 0), yaw)
	var k := 0
	for n in nodes:
		var nd: Node3D = n
		if nd.get_parent() != self:
			nd.reparent(self)
		var tw := create_tween()
		tw.tween_interval(k * 0.018)
		tw.tween_property(nd, "global_transform", target, 0.38).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		tw.tween_callback(nd.queue_free)
		k += 1
	if deck.size() > 0:
		var h := deck.size() * 0.00028
		var tw := create_tween().set_parallel()
		tw.tween_property(deck_stack, "position", spot + Vector3(0, h * 0.5, 0), 0.5).set_trans(Tween.TRANS_SINE)
		tw.tween_property(deck_stack, "rotation", Vector3(0, yaw, 0), 0.5)
		tw.tween_property(deck_top, "global_transform", _t_pile(spot + Vector3(0, h + 0.001, 0), yaw), 0.5).set_trans(Tween.TRANS_SINE)
	await wait(0.5 + k * 0.018)


func _pile_box(h: float) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	var b := BoxMesh.new()
	m.mesh = b
	m.material_override = deck_stack.material_override
	add_child(m)
	var back := Card3D.new(-1)
	m.add_child(back)
	back.name = "Back"
	_set_pile_h(m, h)
	return m


func _set_pile_h(m: MeshInstance3D, h: float) -> void:
	h = maxf(h, 0.0006)
	(m.mesh as BoxMesh).size = Vector3(Card3D.W * PILE_SCALE * 0.97, h, Card3D.H * PILE_SCALE * 0.97)
	m.set_meta("h", h)
	var back: Card3D = m.get_node("Back")
	back.transform = Transform3D(Basis.from_euler(Vector3(PI / 2, 0, 0)).scaled(Vector3.ONE * PILE_SCALE), Vector3(0, h * 0.5 + 0.0006, 0))


## Posição (centro) de uma pilha de altura h apoiada no ponto base.
func _pile_at(m: MeshInstance3D, base: Vector3, dur: float, arc := 0.0) -> void:
	var h: float = m.get_meta("h")
	m.set_meta("base", base)
	var to := base + Vector3(0, h * 0.5, 0)
	var tw := create_tween()
	if arc > 0.0:
		var mid := (m.position + to) * 0.5 + Vector3(0, arc, 0)
		tw.tween_property(m, "position", mid, dur * 0.5).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
		tw.tween_property(m, "position", to, dur * 0.5).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN)
	else:
		tw.tween_property(m, "position", to, dur).set_trans(Tween.TRANS_SINE)


## Quem dá as cartas traça (corta) o baralho e embaralha 3 vezes, intercalando as metades.
## (A animação é só visual: a ordem das cartas já foi sorteada de forma justa em Rules.new_deck.)
func _shuffle_anim(p: int, tok: int) -> void:
	var spot := _dealer_spot(p)
	var yaw := _yaw(p)
	var dv: Vector3 = SEAT_DIRS[p]
	var side := Vector3(dv.z, 0, -dv.x)
	var H := deck.size() * 0.00028
	deck_stack.visible = false
	deck_top.visible = false
	var quem: String = "Você" if p == 0 else players[p].name
	var a := _pile_box(H * 0.5)
	var b := _pile_box(H * 0.5)
	for m in [a, b]:
		m.rotation.y = yaw
	a.position = spot + Vector3(0, H * 0.25, 0)
	b.position = spot + Vector3(0, H * 0.75, 0)
	hud.set_message("%s traça o baralho..." % quem)
	# Corte: a metade de cima vai pro lado, a de baixo passa por cima dela.
	_pile_at(b, spot + side * 0.15, 0.45, 0.07)
	await wait(0.5)
	if tok != token:
		return
	_pile_at(a, spot + side * 0.15 + Vector3(0, H * 0.5, 0), 0.45, 0.09)
	await wait(0.55)
	if tok != token:
		return
	hud.set_message("%s embaralha..." % quem)
	for r in 3:
		# Divide em duas metades, uma de cada lado
		_pile_at(a, spot - side * 0.1, 0.3, 0.05)
		_pile_at(b, spot + side * 0.1, 0.3, 0.03)
		await wait(0.35)
		if tok != token:
			return
		# Intercala: as cartas caem alternadas no meio
		var c := _pile_box(0.0006)
		c.rotation.y = yaw
		c.position = spot
		var steps := 14
		for i in steps:
			var src: MeshInstance3D = a if (i % 2 == 0) != (randf() < 0.25) else b
			var hs: float = src.get_meta("h")
			if hs <= 0.0008:
				src = b if src == a else a
				hs = src.get_meta("h")
			fly(-1, _t_pile(src.position + Vector3(0, hs * 0.5 + 0.002, 0), yaw),
				_t_pile(spot + Vector3(0, c.get_meta("h") + 0.002, 0), yaw), 0.12)
			_set_pile_h(src, hs - H / steps)
			src.position = (src.get_meta("base") as Vector3) + Vector3(0, src.get_meta("h") * 0.5, 0)
			_set_pile_h(c, c.get_meta("h") + H / steps)
			c.position = spot + Vector3(0, c.get_meta("h") * 0.5, 0)
			await wait(0.05)
			if tok != token:
				return
		await wait(0.15)
		a.queue_free()
		b.queue_free()
		# Junta e prepara a próxima embaralhada
		a = c
		_set_pile_h(a, H * 0.5)
		a.position = spot + Vector3(0, H * 0.25, 0)
		b = _pile_box(H * 0.5)
		b.rotation.y = yaw
		b.position = spot + Vector3(0, H * 0.75, 0)
		if tok != token:
			return
	a.queue_free()
	b.queue_free()
	_update_deck_visual()


## Depois de distribuir, o monte vai pro meio da mesa.
func _deck_to_center(tok: int) -> void:
	var h := deck.size() * 0.00028
	var tw := create_tween().set_parallel()
	tw.tween_property(deck_stack, "position", DECK_POS + Vector3(0, h * 0.5, 0), 0.45).set_trans(Tween.TRANS_SINE)
	tw.tween_property(deck_stack, "rotation", Vector3.ZERO, 0.45)
	tw.tween_property(deck_top, "global_transform", _t_pile(DECK_POS + Vector3(0, h + 0.001, 0), 0.0), 0.45).set_trans(Tween.TRANS_SINE)
	await wait(0.5)
	deck_origin = DECK_POS
	deck_yaw = 0.0
	if tok == token:
		_update_deck_visual()


func _fly_deal(p: int, id: int, n: int, tok: int) -> void:
	var show_id := id if p == 0 else -1
	await fly(show_id, _t_deck_top(), _player_target(p, n - 1, n), 0.3)
	if tok != token:
		return
	if p == 0:
		var c := Card3D.new(id, true)
		hand_anchor.add_child(c)
		hand_nodes.append(c)
		_layout_hand(false)
	else:
		_rebuild_bot_hand(p)
	_update_ui()


## Na hora de entregar as cartas: quem já veio com preta/four ganha; empate divide.
func _check_deal_bets(tok: int) -> void:
	for kind in ["preta", "four"]:
		var results := {}
		for p in 4:
			if kind == "preta" and not (preta_open and preta_bettors.has(p)):
				continue
			if kind == "four" and not four_open:
				continue
			var b: Dictionary = Rules.best_preta(players[p].hand) if kind == "preta" else Rules.best_four(players[p].hand)
			if not b.is_empty():
				results[p] = b
		if results.is_empty():
			continue
		var maxv := -1
		for p in results:
			maxv = max(maxv, results[p].valor)
		var winners: Array = []
		for p in results:
			if results[p].valor == maxv:
				winners.append(p)
		if results.size() > 1:
			hud.set_message("Mais de um veio com %s na mão! Vale o jogo maior." % kind)
			for p in results:
				_show_cards_on_table(p, results[p].cards, 0.0, _show_dist(p))
			await wait(1.2)
			if tok != token:
				return
		var cards := {}
		for p in winners:
			cards[p] = results[p].cards
		await _award_bet(kind, winners, cards, results.size() == 1, tok)
		if tok != token:
			return


func _award_bet(kind: String, winners: Array, cards: Dictionary, show := true, tok := -1) -> void:
	var pot := pot_preta if kind == "preta" else pot_four
	round_bets.append([kind, winners.duplicate(), cards[winners[0]], pot])
	var share: int = pot / winners.size()
	var nomes: Array = []
	for i in winners.size():
		var p: int = winners[i]
		players[p].chips += share + (pot % winners.size() if i == 0 else 0)
		nomes.append(players[p].name)
		if show:
			_show_cards_on_table(p, cards[p], 0.0, _show_dist(p))
	if kind == "preta":
		pot_preta = 0
		preta_open = false
	else:
		pot_four = 0
		four_open = false
	var titulo := "PRETA!" if kind == "preta" else "FOUR!"
	var cor := Color(0.95, 0.95, 0.95) if kind == "preta" else Color(0.85, 0.5, 1.0)
	if winners.size() > 1:
		hud.toast("%s Empate!" % titulo, cor)
		hud.set_message("%s empataram no %s e dividem %d grãos" % [" e ".join(nomes), kind, pot])
	else:
		hud.toast("%s %s" % [titulo, nomes[0]], cor)
		hud.set_message("%s mostrou %s e ganhou %d grãos: %s" % [nomes[0], kind, pot, _cards_text(cards[winners[0]])])
	_update_ui()
	await wait(2.2)
	_clear_table_items()


func _cards_text(cards: Array) -> String:
	var t: Array = []
	for c in cards:
		t.append(Rules.card_name(c))
	return " ".join(t)


# =================================================================== turnos

func _begin_turn() -> void:
	if phase == Phase.ROUND_END:
		return
	if hunting and current == round_winner:
		current = (current + 1) % 4
	taken_from_trash = -1
	if players[current].bot:
		phase = Phase.BOT
		hud.set_message(("Caça ao four: vez de %s..." if hunting else "Vez de %s...") % players[current].name)
		_update_ui()
		_bot_turn(current, token)
	else:
		phase = Phase.H_DRAW
		if hunting:
			hud.set_message("Caça ao four! Compre e tente fazer o four.")
		else:
			hud.set_message("Sua vez! Compre do monte ou pegue do lixo.")
		_update_ui()


func _end_turn() -> void:
	current = (current + 1) % 4
	_begin_turn()


## Garante que tem carta no monte (embaralha o lixo se precisar). false = acabou.
func _ensure_deck() -> bool:
	if deck.size() > 0:
		return true
	if hunting or discard.size() <= 1:
		return false
	var top: int = discard.pop_back()
	deck = discard
	Rules.fisher_yates(deck, reshuffle_rng)
	discard = [top]
	_update_deck_visual()
	_update_trash_visual()
	hud.toast("Embaralhando o lixo")
	return true


func human_draw(from_trash: bool) -> void:
	if phase != Phase.H_DRAW:
		return
	if from_trash and discard.is_empty():
		return
	var tok := token
	phase = Phase.BUSY
	_update_ui()
	var hand: Array = players[0].hand
	var id: int
	var from: Transform3D
	if from_trash:
		id = discard.pop_back()
		taken_from_trash = id
		players[0].from_trash[id] = true
		from = _t_trash(1)
		_update_trash_visual()
	else:
		if not _ensure_deck():
			_round_draw()
			return
		id = deck.pop_back()
		from = _t_deck_top()
		_update_deck_visual()
	await fly(id, from, _player_target(0, hand.size(), hand.size() + 1), 0.3)
	if tok != token:
		return
	hand.append(id)
	var c := Card3D.new(id, true)
	hand_anchor.add_child(c)
	hand_nodes.append(c)
	selected = hand.size() - 1
	_layout_hand(false)
	phase = Phase.H_DISCARD
	if from_trash:
		hud.set_message("Você pegou %s do lixo. Escolha uma carta pra descartar." % Rules.card_name(id))
	else:
		hud.set_message("Você comprou %s. Escolha uma carta pra descartar." % Rules.card_name(id))
	_update_ui()


func human_discard() -> void:
	if phase != Phase.H_DISCARD or selected < 0:
		return
	var hand: Array = players[0].hand
	var id: int = hand[selected]
	if id == taken_from_trash:
		hud.set_message("Não pode descartar a carta que acabou de pegar do lixo!")
		_layout_hand()
		return
	var tok := token
	await _human_throw(selected)
	if tok != token:
		return
	if await _advance_window(0, tok):
		return
	if tok != token:
		return
	_end_turn()


func _human_throw(idx: int) -> void:
	phase = Phase.BUSY
	var hand: Array = players[0].hand
	var id: int = hand[idx]
	var node: Card3D = hand_nodes[idx]
	var from := node.global_transform
	hand.remove_at(idx)
	hand_nodes.remove_at(idx)
	node.queue_free()
	selected = -1
	_layout_hand()
	_update_ui()
	await fly(id, from, _t_trash(1), 0.28)
	discard.append(id)
	_update_trash_visual()


func human_bet(kind: String) -> void:
	if phase != Phase.H_DRAW and phase != Phase.H_DISCARD:
		return
	if (kind == "preta" and not preta_open) or (kind == "four" and not four_open):
		return
	if kind == "preta" and not preta_bettors.has(0):
		hud.set_message("Você não casou a preta nesta rodada.")
		return
	var b: Dictionary = Rules.best_preta(players[0].hand, players[0].from_trash) if kind == "preta" else Rules.best_four(players[0].hand)
	if b.is_empty():
		if kind == "preta" and not Rules.best_preta(players[0].hand).is_empty():
			hud.set_message("Sua preta usa carta pega do lixo: não vale! Só cartas puxadas de dentro.")
		else:
			hud.set_message("Você não tem %s na mão." % kind)
		return
	var back := phase
	var tok := token
	phase = Phase.BUSY
	_update_ui()
	await _award_bet(kind, [0], {0: b.cards})
	if tok != token:
		return
	if hunting and not four_open:
		_finish_hunt(0, b.cards)
		return
	phase = back
	if phase == Phase.H_DRAW:
		hud.set_message("Agora compre do monte ou pegue do lixo.")
	else:
		hud.set_message("Escolha uma carta pra descartar.")
	_update_ui()


func human_bater() -> void:
	if phase != Phase.H_DISCARD or hunting:
		return
	var res := Rules.can_bater(players[0].hand, _need_groups(0))
	if res.is_empty():
		return
	if res.discard >= 0:
		await _human_throw(players[0].hand.find(res.discard))
	_win_round(0, res.groups)


## Menu pra escolher qual jogo baixar na mesa (ou deixar escondido na mão).
func _open_meld_menu() -> void:
	if phase != Phase.H_DISCARD or hunting:
		return
	meld_choices = Rules.meld_options(players[0].hand)
	if meld_choices.is_empty():
		return
	var opts: Array = []
	for i in meld_choices.size():
		var g: Array = meld_choices[i]
		var cor := Color(0.12, 0.12, 0.14) if Rules.is_valid_preta(g, players[0].from_trash) else (Color(0.45, 0.15, 0.55) if g.size() == 4 else Color(0.2, 0.35, 0.55))
		opts.append(["meld:%d" % i, _cards_text(g), cor])
	opts.append(["meld_cancel", "DEIXAR ESCONDIDO", Color(0.35, 0.3, 0.28)])
	hud.show_overlay("Baixar jogo na mesa?",
		"[center]Baixando, todo mundo vê o jogo (e ele já conta pra bater).\nSe preferir, deixe escondido na mão: ninguém sabe que está armado.[/center]",
		opts, 95.0)


func human_meld(cards: Array) -> void:
	if phase != Phase.H_DISCARD:
		return
	var tok := token
	phase = Phase.BUSY
	selected = -1
	var hand: Array = players[0].hand
	var k: int = players[0].melds.size()
	var last: Signal
	for j in cards.size():
		var idx := hand.find(cards[j])
		var node: Card3D = hand_nodes[idx]
		var from := node.global_transform
		hand.remove_at(idx)
		hand_nodes.remove_at(idx)
		node.queue_free()
		fly(cards[j], from, _t_meld(0, k, j, cards.size()), 0.3)
	_layout_hand()
	_update_ui()
	await wait(0.35)
	if tok != token:
		return
	players[0].melds.append(cards)
	_refresh_melds(0)
	hud.set_message("Você baixou %s" % _cards_text(cards))
	await _meld_bets(0, cards, tok)
	if tok != token:
		return
	phase = Phase.H_DISCARD
	if not Rules.can_bater(hand, _need_groups(0)).is_empty():
		hud.set_message("Você pode bater! Toque em BATI!")
	else:
		hud.set_message("Escolha uma carta pra descartar.")
	_update_ui()


## Baixar uma preta ou um four já conta como mostrar a aposta.
func _meld_bets(p: int, cards: Array, tok: int) -> void:
	var casou: bool = preta_bettors.has(p)
	if preta_open and casou and Rules.is_preta(cards) and Rules.uses_trash(cards, players[p].from_trash):
		hud.set_message("%s baixou uma sequência preta com carta do lixo: não vale como preta." % players[p].name)
		await wait(1.2)
	if preta_open and casou and Rules.is_valid_preta(cards, players[p].from_trash):
		await _award_bet("preta", [p], {p: cards}, false)
		if tok != token:
			return
	if four_open and cards.size() == 4:
		await _award_bet("four", [p], {p: cards}, false)


func _bot_meld(p: int, cards: Array, tok: int) -> void:
	var hand: Array = players[p].hand
	var k: int = players[p].melds.size()
	for j in cards.size():
		var idx := hand.find(cards[j])
		fly(cards[j], _player_target(p, idx, hand.size()), _t_meld(p, k, j, cards.size()), 0.35)
		hand.remove_at(idx)
	_rebuild_hand(p)
	hud.set_message("%s baixou %s" % [players[p].name, _cards_text(cards)])
	_update_ui()
	await wait(0.4)
	if tok != token:
		return
	players[p].melds.append(cards)
	_refresh_melds(p)
	_update_ui()
	await _meld_bets(p, cards, tok)


func _bot_turn(p: int, tok: int) -> void:
	await wait(randf_range(0.7, 1.1) * _bot_vel())
	if tok != token:
		return
	var hand: Array = players[p].hand
	var top: int = discard[-1] if discard.size() > 0 else -1
	var took := -1
	if top >= 0 and Rules.should_take_discard(hand, top):
		discard.pop_back()
		_update_trash_visual()
		took = top
		players[p].from_trash[top] = true
		hud.set_message("%s pegou %s do lixo" % [players[p].name, Rules.card_name(top)])
		await fly(top, _t_trash(1), _player_target(p, hand.size(), hand.size() + 1), 0.35)
		if tok != token:
			return
		hand.append(top)
	else:
		if not _ensure_deck():
			_round_draw()
			return
		var id: int = deck.pop_back()
		_update_deck_visual()
		hud.set_message("%s comprou do monte" % players[p].name)
		await fly(-1, _t_deck_top(), _player_target(p, hand.size(), hand.size() + 1), 0.35)
		if tok != token:
			return
		hand.append(id)
	_rebuild_hand(p)
	_update_ui()
	await wait(randf_range(0.5, 0.9) * _bot_vel())
	if tok != token:
		return

	# Mostra preta / four se tiver
	if preta_open and preta_bettors.has(p):
		var b := Rules.best_preta(hand, players[p].from_trash)
		if not b.is_empty():
			await _award_bet("preta", [p], {p: b.cards})
			if tok != token:
				return
	if four_open:
		var b := Rules.best_four(hand)
		if not b.is_empty():
			await _award_bet("four", [p], {p: b.cards})
			if tok != token:
				return
			if hunting:
				_finish_hunt(p, b.cards)
				return

	if hunting:
		await _bot_throw(p, Rules.best_discard(hand, took))
		if tok != token:
			return
		_end_turn()
		return

	# Baixa algum jogo? (cada robô tem seu jeito: uns mostram, outros escondem)
	var prontos: Array = []
	for idx in Rules.max_cover(hand).groups:
		prontos.append(Rules.idx_to_cards(hand, idx))
	for g in prontos:
		if players[p].melds.size() >= 3 or hand.size() - g.size() < 2:
			break
		if randf() < BOT_MELD_CHANCE[p]:
			await _bot_meld(p, g, tok)
			if tok != token:
				return

	# Bate?
	var res := Rules.can_bater(hand, _need_groups(p))
	if not res.is_empty():
		if res.discard >= 0:
			await _bot_throw(p, hand.find(res.discard))
		_win_round(p, res.groups)
		return

	await _bot_throw(p, Rules.best_discard(hand, took))
	if tok != token:
		return
	if await _advance_window(p, tok):
		return
	if tok != token:
		return
	_end_turn()


func _bot_throw(p: int, idx: int) -> void:
	var hand: Array = players[p].hand
	var id: int = hand[idx]
	var from := _player_target(p, idx, hand.size())
	hand.remove_at(idx)
	_rebuild_hand(p)
	_update_ui()
	hud.set_message("%s descartou %s" % [players[p].name, Rules.card_name(id)])
	await fly(id, from, _t_trash(1), 0.35)
	discard.append(id)
	_update_trash_visual()
	_update_ui()


# =================================================================== fim de rodada

func _win_round(p: int, groups: Array) -> void:
	token += 1
	var tok := token
	phase = Phase.ROUND_END
	advance_open = false
	var premio := pot_bate
	players[p].chips += premio
	pot_bate = 0
	_clear_table_items()
	var novos := groups
	groups = players[p].melds + groups
	players[p].melds = groups
	players[p].hand = []
	_rebuild_hand(p)
	_refresh_melds(p)
	hud.toast("BATEU! %s" % players[p].name, Color(1.0, 0.75, 0.2))
	if perfil.vibrar:
		Input.vibrate_handheld(300)
	last_winner = p
	round_winner = p
	round_premio = premio
	round_groups = groups
	four_text = ""
	_update_ui()
	await wait(2.2)
	if tok != token:
		return
	# Bateu com um four na mão? Já leva o four também.
	if four_open:
		for g in novos:
			if g.size() == 4:
				await _award_bet("four", [p], {p: g}, false)
				if tok != token:
					return
				four_text = "%s bateu com four: %s" % [players[p].name, _cards_text(g)]
				break
	if four_open:
		# O four ainda não saiu: todo mundo (menos quem bateu) continua puxando.
		hunting = true
		phase = Phase.BUSY
		hud.toast("CAÇA AO FOUR!", Color(0.85, 0.5, 1.0))
		hud.set_message("%s bateu, mas o four ainda não saiu! Todos continuam puxando até alguém fazer o four." % players[p].name)
		_update_ui()
		await wait(2.4)
		if tok != token:
			return
		current = p
		_end_turn()
		return
	_show_round_end()


## Fim da caça: alguém fez o four.
func _finish_hunt(p: int, cards: Array) -> void:
	token += 1
	hunting = false
	phase = Phase.ROUND_END
	four_text = "%s fez o four: %s" % [players[p].name, _cards_text(cards)]
	_update_ui()
	var tok := token
	await wait(1.6)
	if tok != token:
		return
	_show_round_end()


func _show_round_end() -> void:
	phase = Phase.ROUND_END
	hunting = false
	_update_ui()
	var p := round_winner
	var faixas: Array = []
	for b in round_bets:
		var nomes: Array = []
		for w in b[1]:
			nomes.append(players[w].name)
		var cor := Color(0.92, 0.92, 0.96) if b[0] == "preta" else Color(0.82, 0.55, 1.0)
		var titulo := "♠ PRETA" if b[0] == "preta" else "★ FOUR"
		faixas.append({"title": titulo, "color": cor, "cards": b[2],
			"text": "%s  +%d" % [" e ".join(nomes), b[3]]})
	if four_open:
		faixas.append({"title": "★ FOUR", "color": Color(0.82, 0.55, 1.0), "cards": [],
			"text": "Ninguém fez: %d grãos ficam pra próxima" % pot_four})
	if _settle_preta():
		faixas.append({"title": "♠ PRETA", "color": Color(0.92, 0.92, 0.96), "cards": [],
			"text": "Ninguém fez: o milho casado voltou pra quem apostou"})
	_registrar_rodada()
	hud.set_message("")
	hud.show_summary("Você bateu!" if p == 0 else "%s bateu!" % players[p].name,
		"Levou %d grãos do Bate · Rodada %d · Baralho nº %s" % [round_premio, round_num, deck_codigo],
		round_groups, faixas, _standings(p),
		"Próxima rodada começa com %s" % players[(p + 1) % 4].name,
		[["ver_baralho", "VER BARALHO", Color(0.36, 0.3, 0.26)], ["next_round", "PRÓXIMA RODADA  ▶", Color(0.15, 0.55, 0.28)]])


func _standings(winner: int) -> Array:
	var out: Array = []
	for i in 4:
		var pl: Dictionary = players[i]
		out.append({"name": pl.name, "chips": pl.chips, "idx": i, "win": i == winner,
			"delta": pl.chips - int(pl.get("chips_start", pl.chips))})
	return out


func _round_draw() -> void:
	token += 1
	advance_open = false
	if hunting:
		hud.toast("Monte acabou!", Color(0.85, 0.5, 1.0))
		_show_round_end()
		return
	phase = Phase.ROUND_END
	var faixas: Array = [{"title": "BATE", "color": Color(0.95, 0.65, 0.15), "cards": [],
			"text": "%d grãos ficam pra próxima rodada" % pot_bate}]
	if _settle_preta():
		faixas.append({"title": "♠ PRETA", "color": Color(0.92, 0.92, 0.96), "cards": [],
			"text": "Ninguém fez: o milho casado voltou pra quem apostou"})
	_registrar_rodada()
	_update_ui()
	hud.show_summary("Ninguém bateu", "O monte acabou · Rodada %d · Baralho nº %s" % [round_num, deck_codigo], [],
		faixas,
		_standings(-1), "Próxima rodada começa com %s" % players[(last_winner + 1) % 4].name if last_winner >= 0 else "",
		[["ver_baralho", "VER BARALHO", Color(0.36, 0.3, 0.26)], ["next_round", "PRÓXIMA RODADA  ▶", Color(0.15, 0.55, 0.28)]])


func _reset_round_flags() -> void:
	hunting = false
	round_winner = -1
	round_premio = 0
	round_groups = []
	four_text = ""
	round_bets = []
	advance_open = false
	advance_pressed = false


# ------------------------------------------------------------ avançar pra bater

## Quem bate com a carta que acabou de cair no lixo?
func _advance_candidates(d: int) -> Array:
	var out: Array = []
	if hunting or discard.is_empty():
		return out
	var card: int = discard[-1]
	for k in range(1, 4):
		var p := (d + k) % 4
		var h: Array = players[p].hand.duplicate()
		h.append(card)
		var res := Rules.can_bater(h, _need_groups(p))
		if not res.is_empty() and res.discard != card:
			out.append(p)
	return out


## Depois de um descarte: quem bate com a carta pode avançar, fora da vez, e pegar ela.
## Retorna true se alguém avançou (a rodada já foi resolvida).
func _advance_window(d: int, tok: int) -> bool:
	if hunting or discard.is_empty():
		return false
	var card: int = discard[-1]
	var cands := _advance_candidates(d)
	# Cada robô que bate com a carta tem um tempo de reação sorteado; o mais rápido avança.
	var bot_t := INF
	var bot_p := -1
	for p in cands:
		if players[p].bot:
			var r := randf_range(0.7, ADVANCE_WINDOW)
			if r < bot_t:
				bot_t = r
				bot_p = p
	# Você pode tentar em qualquer descarte dos outros (sem aviso nenhum: a pausa é sempre igual).
	var human_try: bool = d != 0 and not players[0].bot
	if not human_try and bot_p < 0:
		return false
	advance_open = human_try
	advance_pressed = false
	var winner := -1
	var t := 0.0
	var limit: float = minf(bot_t, ADVANCE_WINDOW)
	while t < limit:
		await wait(0.05)
		if tok != token:
			advance_open = false
			return true
		t += 0.05
		if advance_pressed:
			advance_pressed = false
			if cands.has(0):
				winner = 0
				break
			hud.set_message("Você não bate com %s." % Rules.card_name(card))
			advance_open = false  # uma tentativa por carta
	advance_open = false
	if winner < 0:
		if bot_p >= 0 and t >= bot_t - 0.001:
			winner = bot_p
		else:
			return false
	await _do_advance(winner, tok)
	return true


func _do_advance(w: int, tok: int) -> void:
	phase = Phase.BUSY
	var card: int = discard.pop_back()
	_update_trash_visual()
	players[w].from_trash[card] = true
	hud.toast("AVANÇOU!", Color(1.0, 0.6, 0.2))
	hud.set_message("%s avançou e pegou %s pra bater!" % [players[w].name, Rules.card_name(card)])
	var hand: Array = players[w].hand
	await fly(card, _t_trash(1), _player_target(w, hand.size(), hand.size() + 1), 0.3)
	if tok != token:
		return
	hand.append(card)
	_rebuild_hand(w)
	_update_ui()
	await wait(0.5)
	if tok != token:
		return
	var res := Rules.can_bater(hand, _need_groups(w))
	if res.is_empty():  # não deve acontecer
		current = w
		_end_turn()
		return
	if res.discard >= 0:
		if w == 0:
			await _human_throw(hand.find(res.discard))
		else:
			await _bot_throw(w, hand.find(res.discard))
		if tok != token:
			return
	current = w
	_win_round(w, res.groups)


func _chips_text() -> String:
	var t := ""
	for pl in players:
		t += "%s: [color=#ffd24d]%d[/color] grãos\n" % [pl.name, pl.chips]
	return t
