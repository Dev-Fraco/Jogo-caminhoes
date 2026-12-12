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
## Jeito de cada robô: Zé é defensivo (segura a carta que o próximo quer),
## Raimundo é arriscado (pega do lixo com qualquer melhorazinha), Chico é meio-termo.
const PERSONALIDADE := {
	"chico": {"margem": 4.0, "defesa": 0.5},
	"ze": {"margem": 4.6, "defesa": 1.2},
	"raimundo": {"margem": 2.4, "defesa": 0.0},
}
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
var deck_antes: Array = []  # a pilha recolhida da mesa, antes de traçar e embaralhar
var deck_codigo := ""  # impressão digital mostrada antes de dar as cartas
var deal_starter := 0
var reshuffle_rng := RandomNumberGenerator.new()
var preta_bettors: Array = []  # quem casou a preta nesta rodada (e não correu do all in)
var preta_stakes := {}  # quanto cada um pôs na preta (quem correu do all in continua aqui)
var _preta_allin := false  # a preta dessa rodada teve all in
var allin_resp := {}  # resposta ao all in: true = pagou, false = correu
var _pergunta_allin := {}  # {"quem": nome, "v": quanto pagar} enquanto espera sua resposta
var perfil: Perfil
var menu: MenuPrincipal
var four_open := true
var phase := Phase.MENU
var selected := -1
var taken_from_trash := -1
var round_num := 0
var token := 0  # muda a cada rodada/partida para cancelar animações antigas
var hunting := false  # alguém já bateu e o four não saiu: os outros continuam puxando
var caca_embaralhos := 0  # quantas vezes o lixo virou monte de novo durante a caça
const CACA_MAX_EMBARALHOS := 8  # trava de segurança (na prática o four sai bem antes)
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
var lua_luz: OmniLight3D
var ceu_mat: ShaderMaterial
var porta_pivo: Node3D
var ambiente: Environment
var bar: BarVida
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
	Som.ligado = perfil.sons
	players.append({"name": NAMES[0], "chips": START_CHIPS, "hand": [], "melds": [], "from_trash": {}, "bot": false,
		"chips_start": START_CHIPS, "remote": 0, "avatar": perfil.avatar})
	for i in range(1, 4):
		players.append(_robo(i))
	players[0].chips = perfil.milho
	_criar_rede()
	_criar_conversa()
	menu = MenuPrincipal.new()
	menu.setup(hud, perfil, rede)
	add_child(menu)
	menu.online_comecar.connect(comecar_online)
	menu.jogar.connect(_on_menu_jogar)
	menu.regras.connect(func(): hud.show_rules("back_menu"))
	menu.loja_fechada.connect(_apos_loja)
	enfeites_bar = EnfeitesBar.new()
	add_child(enfeites_bar)
	enfeites_bar.setup(self)
	enfeites_bar.aplicar(perfil)
	menu.enfeites_mudaram.connect(func(): enfeites_bar.aplicar(perfil))
	passeio = Passeio.new()
	add_child(passeio)
	passeio.setup(self)
	for c in Som.CANAIS:
		Som.bus(c[0])
	Som.aplicar_volumes(perfil.volumes)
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
	if pos_cor:
		pos_cor.visible = bonito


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
	if passeio and passeio.ativo:
		passeio._sentar_agora()
	_sync_perfil()
	if online:
		_sair_online()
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
	_sair_online()
	players[0].name = perfil.nick if perfil.tem_nick() else NAMES[0]
	_atualizar_avatares()
	players[0].chips = perfil.milho
	menu.esconder()
	modo = menu.modo
	if modo == "campeonato" and perfil.camp.is_empty():
		perfil.camp = {"rodada": 0, "pontos": [0, 0, 0, 0]}
		perfil.camp_jogados += 1
		perfil.salvar()
	if modo == "treino":
		_junim_rodada = -1
	if players[0].chips < ANTE_BATE + ANTE_FOUR:
		menu.mostrar_loja(true)
		hud.toast("Pegue milho pra jogar!", Color(1.0, 0.75, 0.25))
		return
	start_match()


func _atualizar_avatares() -> void:
	if not cliente:
		players[0].avatar = perfil.avatar
	hud.avatares = []
	for i in 4:
		hud.avatares.append(Perfil.avatar_tex(int(players[i].get("avatar", 0))))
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


## Chance de cada robô ir de all in / pagar um all in (o Raimundo é o mais doido).
var bot_allin := {"Chico": 0.03, "Zé Bigode": 0.015, "Raimundo": 0.07}
const BOT_PAGA := {"Chico": 0.35, "Zé Bigode": 0.2, "Raimundo": 0.6}


## Antes de dar as cartas: quem quer casar a preta? (robôs decidem; as pessoas respondem)
## Resposta: 0 não, 1 casa PRETA_BET grãos, 2 ALL IN (todo o milho).
func _ask_preta(tok: int) -> void:
	preta_bettors = []
	preta_stakes = {}
	pot_preta = 0
	preta_open = false
	preta_resp = {}
	for p in 4:
		if players[p].chips < PRETA_BET:
			preta_resp[p] = 0
		elif players[p].bot:
			var r := randf()
			preta_resp[p] = 2 if r < float(bot_allin.get(players[p].name, 0.02)) and players[p].chips >= 10 else (1 if r < 0.7 else 0)
		elif p == 0:
			_mostrar_pergunta_preta()
		else:
			_enviar(p, {"t": "ask_preta"})
	if preta_resp.size() < 4:
		_msg("Apostar na preta? Esperando a resposta de todos...")
	var t := 0.0
	while preta_resp.size() < 4 and t < 20.0:
		await wait(0.1)
		if tok != token:
			return
		t += 0.1
	for p in 4:
		if not preta_resp.has(p):
			preta_resp[p] = 0
			if p == 0:
				_pergunta_preta = false
				hud.hide_overlay()
			else:
				_enviar(p, {"t": "fecha_preta"})
	var nomes: Array = []
	var allins: Array = []
	for p in 4:
		var r := int(preta_resp[p])
		if r == 0:
			continue
		var v: int = players[p].chips if r == 2 else PRETA_BET
		preta_bettors.append(p)
		preta_stakes[p] = v
		players[p].chips -= v
		nomes.append(players[p].name)
		if r == 2:
			allins.append(p)
	_sync_perfil()
	_update_ui()
	_preta_allin = not allins.is_empty()
	if preta_bettors.size() >= 2 and not allins.is_empty():
		await _rodada_allin(allins, tok)
		if tok != token:
			return
	pot_preta = 0
	for p in preta_stakes:
		pot_preta += int(preta_stakes[p])
	if preta_bettors.size() >= 2:
		preta_open = true
		nomes = preta_bettors.map(func(x): return players[x].name)
		_msg("Casaram a preta: %s (%d grãos)" % [", ".join(nomes), pot_preta])
	elif preta_bettors.size() == 1 and preta_stakes.size() >= 2:
		# todo mundo correu do all in: quem foi com tudo leva o milho casado
		var w: int = preta_bettors[0]
		players[w].chips += pot_preta
		_toast("%s levou a preta no grito!" % players[w].name, Color(1.0, 0.45, 0.3))
		_msg("Todo mundo correu do all in: %s leva os %d grãos casados." % [players[w].name, pot_preta])
		round_bets.append(["preta", [w], [], pot_preta])
		pot_preta = 0
		preta_bettors = []
		preta_stakes = {}
	else:
		for p in preta_stakes:
			players[p].chips += int(preta_stakes[p])
		if preta_bettors.size() == 1:
			_msg("Só %s quis casar a preta: sem preta nesta rodada." % nomes[0])
		else:
			_msg("Ninguém casou a preta nesta rodada.")
		preta_bettors = []
		preta_stakes = {}
		pot_preta = 0
	_sync_perfil()
	_update_ui()
	await wait(1.6)


## Alguém foi de ALL IN: quem casou pouco decide se paga (cobre o valor) ou corre
## (perde o que casou e sai da preta).
func _rodada_allin(allins: Array, tok: int) -> void:
	var maior := 0
	var quem := ""
	for p in allins:
		if int(preta_stakes[p]) > maior:
			maior = int(preta_stakes[p])
			quem = players[p].name
	_toast("ALL IN! %s" % " e ".join(allins.map(func(x): return players[x].name)), Color(1.0, 0.35, 0.25))
	_msg("%s foi de ALL IN na preta (%d grãos)! Quem casou paga ou corre." % [quem, maior])
	for p in allins:
		_comentar("allin", p)
	allin_resp = {}
	var falta: Array = []
	for p in preta_bettors:
		if allins.has(p):
			continue
		var pagar: int = mini(players[p].chips, maior - int(preta_stakes[p]))
		if pagar <= 0:
			allin_resp[p] = true
			continue
		falta.append(p)
		if players[p].bot:
			allin_resp[p] = randf() < float(BOT_PAGA.get(players[p].name, 0.35))
		elif p == 0:
			_mostrar_pergunta_allin(quem, pagar)
		else:
			_enviar(p, {"t": "ask_allin", "quem": quem, "v": pagar})
	await wait(1.4)
	var t := 0.0
	while falta.any(func(x): return not allin_resp.has(x)) and t < 20.0:
		await wait(0.1)
		if tok != token:
			return
		t += 0.1
	for p in falta:
		if not allin_resp.has(p):
			allin_resp[p] = false
			if p == 0:
				_pergunta_allin = {}
				hud.hide_overlay()
			else:
				_enviar(p, {"t": "fecha_preta"})
	for p in falta:
		var pagar: int = mini(players[p].chips, maior - int(preta_stakes[p]))
		if allin_resp[p]:
			players[p].chips -= pagar
			preta_stakes[p] = int(preta_stakes[p]) + pagar
			_msg("%s pagou o all in (+%d grãos)." % [players[p].name, pagar])
		else:
			preta_bettors.erase(p)
			_msg("%s correu: perde os %d grãos casados." % [players[p].name, int(preta_stakes[p])])
		_update_ui()
		await wait(0.9)
		if tok != token:
			return


func _mostrar_pergunta_allin(quem: String, pagar: int) -> void:
	_pergunta_allin = {"quem": quem, "v": pagar}
	hud.show_overlay("ALL IN na preta!",
		"[center][b]%s[/b] apostou [b][color=#ff6a4d]todo o milho[/color][/b] na preta!\n\nPra continuar na preta, pague [b][color=#ffd24d]%d grãos[/color][/b] (se não tiver tudo isso, você paga o que tem e só disputa até esse valor).\nSe correr, perde os grãos que já casou e não pode ganhar a preta.[/center]" % [quem, pagar],
		[["allin_pagar", "PAGAR %d GRÃOS" % pagar, Color(0.7, 0.2, 0.12)], ["allin_correr", "CORRER", Color(0.36, 0.3, 0.26)]], 170.0)


## Divide a preta entre quem mostrou (como os potes do pôquer: ninguém ganha de outro
## mais do que ele mesmo apostou; o que sobra volta pro dono). Devolve quanto cada um recebe.
func _dividir_preta(winners: Array) -> Dictionary:
	var paga := {}
	var niveis: Array = []
	for p in preta_stakes:
		if not niveis.has(int(preta_stakes[p])):
			niveis.append(int(preta_stakes[p]))
	niveis.sort()
	var antes := 0
	for nv in niveis:
		var camada := 0
		var donos: Array = []
		for p in preta_stakes:
			if int(preta_stakes[p]) >= nv:
				camada += nv - antes
				donos.append(p)
		var ganha: Array = winners.filter(func(w): return int(preta_stakes.get(w, 0)) >= nv)
		if ganha.is_empty():
			for p in donos:
				paga[p] = int(paga.get(p, 0)) + nv - antes  # ninguém pode ganhar essa parte: volta
		else:
			for i in ganha.size():
				paga[ganha[i]] = int(paga.get(ganha[i], 0)) + camada / ganha.size() + (camada % ganha.size() if i == 0 else 0)
		antes = nv
	return paga


func _mostrar_pergunta_preta() -> void:
	_pergunta_preta = true
	hud.show_overlay("Apostar no jogo de preta?",
		"[center]Quem apostar casa [b][color=#ffd24d]%d grãos de milho[/color][/b].\nQuem mostrar a preta primeiro leva [b]todo o milho casado[/b].\n\nSó quem apostou pode ganhar a preta. Se ninguém fizer, o milho volta pra quem casou.\n[color=#ff8a6a]ALL IN: você casa todo o seu milho; quem casou tem que pagar ou correr.[/color][/center]" % PRETA_BET,
		[["preta_sim", "APOSTAR %d GRÃOS" % PRETA_BET, Color(0.16, 0.16, 0.2)],
		["preta_allin", "ALL IN (%d)" % int(players[0].chips), Color(0.7, 0.2, 0.12)],
		["preta_nao", "NÃO APOSTAR", Color(0.36, 0.3, 0.26)]], 170.0)


## Sorteia uma carta do monte NA HORA: o monte não tem ordem pronta. Cada carta é escolhida
## entre as que sobraram no momento em que alguém compra ou recebe, com números aleatórios
## do sistema do aparelho (os mesmos usados em criptografia). Ninguém sabe antes qual vem:
## nem o jogo, nem os robôs.
func _tirar_do_monte() -> int:
	var n := deck.size()
	if n == 0:
		return -1
	var i := _aleatorio(n)
	var id: int = deck[i]
	deck.remove_at(i)
	deck_order.append(id)
	return id


var _crypto := Crypto.new()


## Número aleatório de 0 a n-1, sem viés (descarta o pedaço que não divide certinho).
func _aleatorio(n: int) -> int:
	var limite := (4294967296 / n) * n
	while true:
		var b := _crypto.generate_random_bytes(4)
		var x := b.decode_u32(0)
		if x < limite:
			return x % n
	return 0


## Fim da rodada: as cartas na ordem em que foram sorteadas (cada uma na hora de sair).
func _mostrar_baralho() -> void:
	if deck_order.size() < 37:
		return
	var ordem: Array = deck_order
	var t := "[center]O monte não tem ordem pronta: cada carta foi sorteada na hora em que saiu, entre as que ainda estavam no monte. Ninguém sabia antes qual ia vir, nem o jogo nem os robôs.[/center]\n\n"
	var maos := [[], [], [], []]
	for k in 36:
		maos[(deal_starter + k % 4) % 4].append(ordem[k])
	t += "[b]Mãos que cada um recebeu:[/b]\n"
	for j in 4:
		var p: int = (deal_starter + j) % 4
		t += "• %s: %s\n" % [players[p].name, _cards_text(maos[p])]
	t += "\n[b]1ª carta do lixo:[/b] %s\n" % Rules.card_name(ordem[36])
	t += "\n[b]Cartas compradas do monte, na ordem em que saíram:[/b]\n%s" % _cards_text(ordem.slice(37))
	hud.show_overlay("Cartas da rodada", t, [["voltar_resumo", "VOLTAR", Color(0.15, 0.55, 0.28)]], 400.0)


## Fim da rodada: se a preta casada não saiu, o milho volta pra quem casou.
func _settle_preta() -> bool:
	if not preta_open or pot_preta <= 0:
		return false
	for p in preta_stakes:
		players[p].chips += int(preta_stakes[p])
	preta_stakes = {}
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
		perfil.seq_atual += 1
		perfil.maior_seq = maxi(perfil.maior_seq, perfil.seq_atual)
	else:
		perfil.seq_atual = 0
	for i in range(1, 4):
		perfil.registrar_bot(players[i].name, round_winner == i, int(players[i].get("avatar", i)), round_winner == 0)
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


const SH := "res://assets/shaders/"
var pos_cor: ColorRect


func _sh(nome: String, params := {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load(SH + nome + ".gdshader")
	for k in params:
		m.set_shader_parameter(k, params[k])
	return m


func _madeira(eixo: int, tabua := 0.0, semente := 0.0, clara := Color(0.52, 0.32, 0.17),
		escura := Color(0.26, 0.14, 0.06), verniz := 0.4) -> ShaderMaterial:
	return _sh("madeira", {"eixo": eixo, "tabua": tabua, "semente": semente,
		"cor_clara": clara, "cor_escura": escura, "verniz": verniz})


## Sombra de contato no chão (os móveis "assentam" no piso mesmo sem sombra de verdade).
func _sombra_chao(pos: Vector3, tam: Vector2, forca := 0.6, quadrada := false, yaw := 0.0) -> void:
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = tam
	mi.mesh = pm
	mi.material_override = _sh("sombra", {"forca": forca, "quadrada": quadrada})
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.position = pos + Vector3(0, 0.003, 0)
	mi.rotation.y = yaw
	add_child(mi)


func _quad(size: Vector2, pos: Vector3, mat: Material, rot := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = size
	mi.mesh = qm
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	add_child(mi)
	return mi


func _build_world() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.02, 0.02, 0.03)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.46, 0.38, 0.31)
	env.ambient_light_energy = 0.42
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 1.05
	env.fog_enabled = true
	env.fog_light_color = Color(0.10, 0.075, 0.05)
	env.fog_density = 0.045
	env.fog_sky_affect = 0.0
	ambiente = env
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	# ---- Luz: lamparinas de flandre (fogo de querosene). A de cima da mesa clareia o jogo.
	lamp_luz = _lamparina(Vector3(0, 1.52, 0), "pendurada", 1.5, 5.5)
	_lamparina(Vector3(0.95, 1.05, -3.12), "balcao", 0.6, 3.2)       # em cima do balcão
	_lamparina(Vector3(-3.86, 1.62, -0.55), "parede", 0.4, 2.6)      # no prego da parede, perto do banco
	_lamparina(Vector3(3.86, 1.62, 0.9), "parede", 0.32, 2.4)        # parede do lado da rede
	_radio(Vector3(-0.55, 1.05, -3.18))
	# luar entrando pela janela
	var lua := OmniLight3D.new()
	lua_luz = lua
	lua.position = Vector3(-2.7, 1.6, -3.5)
	lua.light_color = Color(0.45, 0.55, 0.9)
	lua.light_energy = 0.35
	lua.omni_range = 2.2
	add_child(lua)
	_poeira()

	# ---- Piso de lajota, paredes de reboco com barra pintada, telhado de telha-canal
	_box(Vector3(8, 0.02, 8), Vector3(0, -0.01, 0), _sh("piso"))
	var parede := _sh("parede")
	const H := 2.85
	const T := 0.12
	# janela na parede do fundo: x de -3.2 a -2.2, y de 1.0 a 2.1
	_box(Vector3(0.8, H, T), Vector3(-3.6, H / 2, -4), parede)
	_box(Vector3(6.2, H, T), Vector3(0.9, H / 2, -4), parede)
	_box(Vector3(1.0, 1.0, T), Vector3(-2.7, 0.5, -4), parede)
	_box(Vector3(1.0, H - 2.1, T), Vector3(-2.7, (H + 2.1) / 2, -4), parede)
	_box(Vector3(8, H, T), Vector3(0, H / 2, 4), parede)
	_box(Vector3(T, H, 8), Vector3(-4, H / 2, 0), parede)
	_box(Vector3(T, H, 8), Vector3(4, H / 2, 0), parede)
	_box(Vector3(8, 0.05, 8), Vector3(0, H + 0.025, 0), _sh("telha"))
	var caibro := _madeira(2, 0.0, 1.0, Color(0.22, 0.14, 0.08), Color(0.09, 0.06, 0.04), 0.8)
	for i in 14:
		_box(Vector3(0.06, 0.07, 8), Vector3(-3.9 + i * 0.6, H - 0.035, 0), caibro)
	var viga := _madeira(0, 0.0, 2.0, Color(0.25, 0.16, 0.09), Color(0.1, 0.06, 0.035), 0.8)
	for z in [-1.6, 1.6]:
		_box(Vector3(8, 0.16, 0.13), Vector3(0, H - 0.15, z), viga)
	_janela()
	_porta()

	# ---- Balcão de madeira e prateleira com garrafas
	var frente := _madeira(1, 0.11, 3.0, Color(0.45, 0.27, 0.13), Color(0.2, 0.1, 0.05), 0.55)
	_box(Vector3(3.2, 1.0, 0.6), Vector3(0.3, 0.5, -3.3), frente)
	_box(Vector3(3.4, 0.05, 0.72), Vector3(0.3, 1.025, -3.3), _madeira(0, 0.0, 4.0, Color(0.4, 0.22, 0.1), Color(0.16, 0.08, 0.04), 0.22))
	_sombra_chao(Vector3(0.3, 0, -3.25), Vector2(3.8, 1.1), 0.7, true)
	var prat := _madeira(0, 0.0, 5.0)
	for sh in [1.45, 1.85]:
		_box(Vector3(3.0, 0.035, 0.24), Vector3(0.3, sh, -3.82), prat)
	var vidros := [
		_sh("vidro", {"cor": Color(0.32, 0.14, 0.03, 1.0)}),
		_sh("vidro", {"cor": Color(0.08, 0.28, 0.08, 1.0)}),
		_sh("vidro", {"cor": Color(0.85, 0.88, 0.9, 0.7), "opaco_min": 0.15}),
		_sh("vidro", {"cor": Color(0.55, 0.3, 0.05, 1.0)}),
	]
	var rotulo := _mat(Color(0.62, 0.55, 0.4), 0.8)
	for i in 22:
		var sh: float = 1.45 if i < 11 else 1.85
		var x := -1.0 + (i % 11) * 0.26 + (hash(i) % 7) * 0.006
		var gm: Material = vidros[(i * 7 + i / 3) % vidros.size()]
		_cyl(0.034, 0.034, 0.2, Vector3(x, sh + 0.12, -3.85), gm)
		_cyl(0.012, 0.03, 0.08, Vector3(x, sh + 0.26, -3.85), gm)
		if i % 3 != 1:
			_cyl(0.0355, 0.0355, 0.07, Vector3(x, sh + 0.1, -3.85), rotulo)
	var placa := Label3D.new()
	placa.text = "BAR DO CHICO"
	placa.font = font
	placa.font_size = 150
	placa.pixel_size = 0.0025
	placa.modulate = Color(0.42, 0.1, 0.07)
	placa.outline_size = 0
	placa.shaded = true
	placa.double_sided = false
	placa.position = Vector3(0.3, 2.35, -3.935)
	add_child(placa)
	_relogio(Vector3(2.6, 2.2, -3.935))
	for p in range(1, 4):
		_cadeira(p)
	_enfeites()
	_criar_milho()

	# ---- Pós-processamento: vinheta + grão (sempre) e correção de cor (modo BONITO)
	var pl := CanvasLayer.new()
	pl.layer = 1
	add_child(pl)
	pos_cor = ColorRect.new()
	pos_cor.material = _sh("cor")
	pos_cor.set_anchors_preset(Control.PRESET_FULL_RECT)
	pos_cor.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pos_cor.visible = false
	pl.add_child(pos_cor)
	var vin := ColorRect.new()
	vin.material = _sh("pos")
	vin.set_anchors_preset(Control.PRESET_FULL_RECT)
	vin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pl.add_child(vin)


func _poeira() -> void:
	var pd := CPUParticles3D.new()
	pd.amount = 60
	pd.lifetime = 16.0
	pd.preprocess = 16.0
	pd.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	pd.emission_box_extents = Vector3(0.4, 0.3, 0.4)
	pd.position = Vector3(0, 1.15, 0)
	pd.direction = Vector3(0, 1, 0)
	pd.spread = 180.0
	pd.initial_velocity_min = 0.004
	pd.initial_velocity_max = 0.014
	pd.gravity = Vector3(0, -0.0015, 0)
	var g := Gradient.new()
	g.set_color(0, Color(1, 1, 1, 0))
	g.set_color(1, Color(1, 1, 1, 0))
	g.add_point(0.3, Color(1, 1, 1, 1))
	g.add_point(0.7, Color(1, 1, 1, 1))
	pd.color_ramp = g
	var qm := QuadMesh.new()
	qm.size = Vector2(0.0025, 0.0025)
	var mm := StandardMaterial3D.new()
	mm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mm.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	mm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mm.vertex_color_use_as_albedo = true
	mm.albedo_color = Color(1.0, 0.85, 0.6, 0.45)
	qm.material = mm
	pd.mesh = qm
	pd.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(pd)


func _janela() -> void:
	var mad := _madeira(1, 0.0, 6.0, Color(0.3, 0.33, 0.3), Color(0.14, 0.17, 0.15), 0.7)
	var cx := -2.7
	var z := -4.0
	# marco
	_box(Vector3(1.1, 0.06, 0.16), Vector3(cx, 2.13, z), mad)
	_box(Vector3(1.16, 0.05, 0.24), Vector3(cx, 0.985, z + 0.03), mad)
	for sx in [-1, 1]:
		_box(Vector3(0.06, 1.16, 0.16), Vector3(cx + sx * 0.53, 1.55, z), mad)
	# grade de ferro
	var ferro := _mat(Color(0.06, 0.06, 0.06), 0.5, 0.7)
	for i in 5:
		_cyl(0.008, 0.008, 1.1, Vector3(cx - 0.4 + i * 0.2, 1.55, z - 0.03), ferro)
	_box(Vector3(1.0, 0.02, 0.012), Vector3(cx, 1.55, z - 0.03), ferro)
	# folhas abertas pra dentro
	var folha := _madeira(1, 0.1, 7.0, Color(0.22, 0.42, 0.38), Color(0.12, 0.25, 0.22), 0.75)
	for sx in [-1, 1]:
		var piv := Node3D.new()
		piv.position = Vector3(cx + sx * 0.5, 1.55, z + 0.08)
		piv.rotation.y = sx * deg_to_rad(-105)
		add_child(piv)
		_box(Vector3(0.5, 1.08, 0.03), Vector3(-sx * 0.25, 0, 0), folha, piv)
	# lá fora: noite no sertão
	ceu_mat = _sh("ceu")
	_quad(Vector2(2.6, 2.2), Vector3(cx, 1.6, -4.9), ceu_mat)


func _porta() -> void:
	var tab := _madeira(1, 0.13, 8.0, Color(0.42, 0.24, 0.12), Color(0.18, 0.09, 0.04), 0.7)
	# a folha da porta gira na dobradiça (a Dona Maria abre pra chamar o Chico)
	porta_pivo = Node3D.new()
	porta_pivo.position = Vector3(-3.95, 0, -1.86)
	add_child(porta_pivo)
	_box(Vector3(0.05, 2.05, 0.92), Vector3(0, 1.025, 0.46), tab, porta_pivo)
	_cyl(0.012, 0.012, 0.04, Vector3(0.04, 1.0, 0.81), _mat(Color(0.3, 0.25, 0.15), 0.35, 0.8), porta_pivo).rotation.z = PI / 2
	var marco := _madeira(1, 0.0, 9.0)
	_box(Vector3(0.08, 2.12, 0.07), Vector3(-3.93, 1.06, -1.89), marco)
	_box(Vector3(0.08, 2.12, 0.07), Vector3(-3.93, 1.06, -0.91), marco)
	_box(Vector3(0.08, 0.07, 1.05), Vector3(-3.93, 2.1, -1.4), marco)


func _relogio(pos: Vector3) -> void:
	var aro := _cyl(0.16, 0.16, 0.03, pos, _mat(Color(0.08, 0.08, 0.08), 0.4, 0.3))
	aro.rotation.x = PI / 2
	var face := _cyl(0.145, 0.145, 0.032, pos + Vector3(0, 0, 0.001), _mat(Color(0.92, 0.9, 0.82), 0.6))
	face.rotation.x = PI / 2
	var preto := _mat(Color(0.05, 0.05, 0.05), 0.5)
	for i in 12:
		var a := i * TAU / 12.0
		var m := _box(Vector3(0.006, 0.02, 0.004), pos + Vector3(sin(a) * 0.125, cos(a) * 0.125, 0.018), preto)
		m.rotation.z = -a
	var h := Time.get_time_dict_from_system()
	for p in [[0.065, 0.009, (h.hour % 12 + h.minute / 60.0) / 12.0], [0.1, 0.006, h.minute / 60.0]]:
		var a: float = p[2] * TAU
		var m := _box(Vector3(p[1], p[0], 0.004), pos + Vector3(sin(a) * p[0] * 0.45, cos(a) * p[0] * 0.45, 0.022), preto)
		m.rotation.z = -a


## Cadeira de madeira vazia no lugar de cada adversário.
func _cadeira(p: int) -> void:
	var r := Node3D.new()
	r.position = SEAT_DIRS[p] * 0.8
	r.rotation.y = _yaw(p)
	add_child(r)
	cadeira_roots[p] = r
	var assento := _madeira(0, 0.1, 10.0 + p, Color(0.36, 0.21, 0.11), Color(0.15, 0.08, 0.035), 0.5)
	var pe := _madeira(1, 0.0, 11.0 + p, Color(0.34, 0.2, 0.1), Color(0.14, 0.075, 0.035), 0.5)
	_box(Vector3(0.42, 0.035, 0.4), Vector3(0, 0.46, 0), assento, r)
	for sx in [-1, 1]:
		_box(Vector3(0.035, 0.45, 0.035), Vector3(sx * 0.18, 0.225, -0.17), pe, r)
		_box(Vector3(0.035, 0.97, 0.035), Vector3(sx * 0.18, 0.485, 0.18), pe, r)
		_box(Vector3(0.02, 0.025, 0.34), Vector3(sx * 0.18, 0.16, 0.0), pe, r)
	for y in [0.72, 0.88]:
		_box(Vector3(0.36, 0.07, 0.02), Vector3(0, y, 0.185), assento, r)
	var g := r.global_transform.origin
	_sombra_chao(Vector3(g.x, 0, g.z), Vector2(0.62, 0.62), 0.5, true, _yaw(p))


func _build_table() -> void:
	# Mesa de madeira de tábuas, envernizada e gasta pelo uso
	var tampo := _madeira(0, 0.15, 0.0, Color(0.34, 0.2, 0.1), Color(0.13, 0.07, 0.035), 0.42)
	tampo.set_shader_parameter("meia", Vector2(TABLE_HALF, TABLE_HALF))
	tampo.set_shader_parameter("marcas", true)
	_box(Vector3(TABLE_HALF * 2, 0.035, TABLE_HALF * 2), Vector3(0, TABLE_Y - 0.0175, 0), tampo)
	var pe := _madeira(1, 0.0, 12.0, Color(0.42, 0.25, 0.12), Color(0.18, 0.09, 0.04), 0.45)
	var saia := _madeira(0, 0.0, 13.0, Color(0.42, 0.25, 0.12), Color(0.18, 0.09, 0.04), 0.45)
	var lado := TABLE_HALF * 2 - 0.1
	_box(Vector3(lado, 0.09, 0.025), Vector3(0, TABLE_Y - 0.08, TABLE_HALF - 0.05), saia)
	_box(Vector3(lado, 0.09, 0.025), Vector3(0, TABLE_Y - 0.08, -TABLE_HALF + 0.05), saia)
	var saia_z := _box(Vector3(lado, 0.09, 0.025), Vector3(TABLE_HALF - 0.05, TABLE_Y - 0.08, 0), saia)
	saia_z.rotation.y = PI / 2
	saia_z = _box(Vector3(lado, 0.09, 0.025), Vector3(-TABLE_HALF + 0.05, TABLE_Y - 0.08, 0), saia)
	saia_z.rotation.y = PI / 2
	for sx in [-1, 1]:
		for sz in [-1, 1]:
			_box(Vector3(0.055, TABLE_Y - 0.035, 0.055), Vector3(sx * (TABLE_HALF - 0.06), (TABLE_Y - 0.035) * 0.5, sz * (TABLE_HALF - 0.06)), pe)
	_sombra_chao(Vector3.ZERO, Vector2(1.5, 1.5), 0.65, true)
	# Garrafa de cerveja e copo americano em cima do balcão
	var ambar := _sh("vidro", {"cor": Color(0.36, 0.15, 0.02, 1.0), "opaco_min": 0.55})
	var gp := Vector3(1.45, 1.05, -3.15)
	_cyl(0.034, 0.034, 0.17, gp + Vector3(0, 0.085, 0), ambar)
	_cyl(0.012, 0.032, 0.07, gp + Vector3(0, 0.205, 0), ambar)
	_cyl(0.012, 0.012, 0.04, gp + Vector3(0, 0.26, 0), ambar)
	_cyl(0.0353, 0.0353, 0.075, gp + Vector3(0, 0.075, 0), _mat(Color(0.55, 0.47, 0.28), 0.6))
	_cyl(0.0135, 0.0135, 0.008, gp + Vector3(0, 0.282, 0), _mat(Color(0.75, 0.7, 0.6), 0.3, 0.8))
	var cp := Vector3(1.32, 1.05, -3.2)
	var cerveja := _mat(Color(0.85, 0.55, 0.1, 0.85), 0.1)
	cerveja.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_cyl(0.027, 0.022, 0.065, cp + Vector3(0, 0.0345, 0), cerveja)
	_cyl(0.0285, 0.0275, 0.012, cp + Vector3(0, 0.073, 0), _mat(Color(0.97, 0.95, 0.88), 0.9))
	_cyl(0.031, 0.025, 0.09, cp + Vector3(0, 0.045, 0), _sh("vidro", {"cor": Color(0.9, 0.93, 0.95, 0.6), "opaco_min": 0.12}))

	# Monte (pilha) e lixo
	deck_stack = MeshInstance3D.new()
	deck_stack.mesh = BoxMesh.new()
	deck_stack.material_override = _sh("monte")
	add_child(deck_stack)
	deck_top = Card3D.new(-1)
	add_child(deck_top)
	trash_under = Card3D.new(-1, true)
	add_child(trash_under)
	trash_top = Card3D.new(-1, true)
	add_child(trash_top)


# ------------------------------------------------------------ enfeites do bar

var _mariposas: Array = []
var cadeira_roots: Array = [null, null, null, null]
var pessoas: Array = [null, null, null, null]
var _dando := -1  # quem está distribuindo (pro gesto de dar as cartas)
var _helice: Node3D
var _rede_pivo: Node3D
var _na_rede: Pessoa
var _t_cena := 0.0


## Cilindro esticado de um ponto a outro (cordas, fios).
func _linha(a: Vector3, b: Vector3, r: float, mat: Material, pai: Node = self) -> MeshInstance3D:
	var m := _cyl(r, r, a.distance_to(b), (a + b) * 0.5, mat, pai)
	(m.mesh as CylinderMesh).radial_segments = 5
	var d := (b - a).normalized()
	if absf(d.dot(Vector3.UP)) < 0.999:
		m.basis = Basis(Quaternion(Vector3.UP, d))
	return m


func _enfeites() -> void:
	# halo das lâmpadas
	# mariposas rodando a lâmpada
	var asa := StandardMaterial3D.new()
	asa.albedo_color = Color(0.32, 0.27, 0.2)
	asa.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	asa.cull_mode = BaseMaterial3D.CULL_DISABLED
	for i in 3:
		var mi := MeshInstance3D.new()
		var qm := QuadMesh.new()
		qm.size = Vector2(0.016, 0.009)
		mi.mesh = qm
		mi.material_override = asa
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)
		_mariposas.append(mi)
	_ventilador(Vector3(1.4, 2.85, -0.9))
	_rede()
	_plateia()
	bar = BarVida.new()
	add_child(bar)
	bar.setup(self)
	_freezer()
	_engradados()
	_cartaz()


func _animar_cenario(delta: float) -> void:
	_t_cena += delta
	var t := _t_cena
	_milho_detectar()
	_animar_graos_na_mao()
	for i in _mariposas.size():
		var mi: MeshInstance3D = _mariposas[i]
		var ph := i * 2.1
		var w := 2.2 + i * 0.7
		var r := 0.11 + 0.05 * sin(t * 0.8 + ph) + 0.03 * sin(t * 3.1 + ph * 2.0)
		var ang := t * w * (1.0 if i % 2 == 0 else -1.0) + ph
		mi.position = Vector3(cos(ang) * r, 1.66 + 0.05 * sin(t * 1.7 + ph) + 0.015 * sin(t * 9.0 + ph), sin(ang) * r)
		mi.scale = Vector3(0.35 + 0.65 * absf(sin(t * 38.0 + ph)), 1, 1)
	if _helice:
		_helice.rotation.y = t * 2.4
	_tremular_lamparinas(t)
	_animar_radio(delta)
	if _rede_pivo:
		# balanço: vai pro lado da parede, o pé encosta e empurra de volta
		_rede_pivo.rotation.z = -0.05 + 0.2 * sin(t * TAU / 3.4)
	_animar_pessoas()
	_animar_plateia(delta)


## As pessoas sentadas: quem é cada uma (avatar), quantas cartas tem, pra onde olhar.
func _animar_pessoas() -> void:
	if players.size() < 4:
		return
	var ativa := phase in [Phase.H_DRAW, Phase.H_DISCARD, Phase.BOT, Phase.BUSY]
	for i in range(1, 4):
		if cadeira_roots[i] == null:
			continue
		var av := int(players[i].get("avatar", i))
		var pe: Pessoa = pessoas[i]
		if pe == null or pe.avatar != av:
			if pe != null:
				pe.queue_free()
			pe = Pessoa.new(av)
			cadeira_roots[i].add_child(pe)
			pessoas[i] = pe
		pe.n_cartas = (bot_roots[i] as Node3D).get_child_count()
		pe.minha_vez = ativa and current == i
		if ativa and current == 0:
			pe.olhar_vez = camera.global_position + Vector3(0, -0.15, 0)
		elif ativa and current != i:
			pe.olhar_vez = (cadeira_roots[current] as Node3D).global_transform * Vector3(0, 1.17, 0)
		else:
			pe.olhar_vez = Vector3(0, TABLE_Y, 0)


func _gesto_local(p: int, alvo: Vector3, dur: float, modo: String) -> void:
	if p >= 1 and p <= 3 and pessoas[p] != null:
		(pessoas[p] as Pessoa).gesto(alvo, dur, modo)


## Quem mexe o braço quando uma carta voa de a pra b: [cadeira, modo, ponta] ou [].
func _gesto_de(a: Array, b: Array) -> Array:
	if _dando >= 0:
		return [_dando, "dar", "b"]
	if a[0] == "hand" and b[0] != "hand":
		return [int(a[1]), "por", "b"]
	if b[0] == "hand" and a[0] != "hand":
		return [int(b[1]), "pegar", "a"]
	return []


func _ventilador(teto: Vector3) -> void:
	var metal := _mat(Color(0.75, 0.73, 0.68), 0.35, 0.5)
	_cyl(0.012, 0.012, 0.3, teto + Vector3(0, -0.15, 0), metal)
	_cyl(0.06, 0.04, 0.03, teto + Vector3(0, -0.015, 0), metal)
	_cyl(0.07, 0.09, 0.09, teto + Vector3(0, -0.34, 0), metal)
	_helice = Node3D.new()
	_helice.position = teto + Vector3(0, -0.37, 0)
	add_child(_helice)
	var pa := _madeira(0, 0.0, 14.0, Color(0.5, 0.33, 0.18), Color(0.25, 0.14, 0.06), 0.35)
	for i in 3:
		var b := Node3D.new()
		b.rotation.y = i * TAU / 3.0
		_helice.add_child(b)
		var p := _box(Vector3(0.52, 0.008, 0.12), Vector3(0.36, 0, 0), pa, b)
		p.rotation.x = 0.12
		_box(Vector3(0.12, 0.012, 0.025), Vector3(0.1, 0, 0), metal, b)


## Rede de dormir armada ao lado da parede direita, entre a parede do fundo e um esteio.
## Tem um morador deitado nela, que empurra o pé na parede pra se balançar.
func _rede() -> void:
	var a := Vector3(3.35, 1.85, -3.93)
	var b := Vector3(3.35, 1.85, -0.85)
	# esteio de madeira segurando a ponta da frente
	var esteio := _madeira(1, 0.0, 15.0, Color(0.36, 0.22, 0.12), Color(0.15, 0.08, 0.04), 0.7)
	_box(Vector3(0.12, 2.85, 0.12), Vector3(3.35, 1.425, -0.75), esteio)
	_sombra_chao(Vector3(3.35, 0, -0.75), Vector2(0.35, 0.35), 0.5)
	var ferro := _mat(Color(0.1, 0.1, 0.1), 0.5, 0.7)
	_cyl(0.01, 0.01, 0.06, a + Vector3(0, 0, 0.03), ferro).rotation.x = PI / 2
	_cyl(0.01, 0.01, 0.06, b + Vector3(0, 0, -0.03), ferro).rotation.x = PI / 2
	# o pano balança em volta da linha entre os dois ganchos
	_rede_pivo = Node3D.new()
	_rede_pivo.position = (a + b) * 0.5
	add_child(_rede_pivo)
	var o := _rede_pivo.position
	var dir := (b - a).normalized()
	var comp := a.distance_to(b)
	var lado := dir.cross(Vector3.UP).normalized()
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	const NU := 28
	const NV := 12
	var pts := []
	for i in NU + 1:
		var u := float(i) / NU
		var s := sin(PI * u)
		var linha := []
		for j in NV + 1:
			var v := float(j) / NV
			var x := 2.0 * v - 1.0
			var p := a + dir * comp * (0.18 + 0.64 * u) + Vector3.DOWN * (0.38 + 0.42 * s)
			p += lado * x * 0.5 * (0.12 + 0.88 * pow(s, 0.6))
			p += Vector3.DOWN * (1.0 - x * x) * 0.13 * s
			linha.append(p - o)
		pts.append(linha)
	for i in NU:
		for j in NV:
			var q := [pts[i][j], pts[i + 1][j], pts[i + 1][j + 1], pts[i][j + 1]]
			var uv := [Vector2(float(i) / NU, float(j) / NV), Vector2(float(i + 1) / NU, float(j) / NV),
					Vector2(float(i + 1) / NU, float(j + 1) / NV), Vector2(float(i) / NU, float(j + 1) / NV)]
			for k in [0, 1, 2, 0, 2, 3]:
				st.set_uv(uv[k])
				st.add_vertex(q[k])
	st.generate_normals()
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	mi.material_override = _sh("rede")
	_rede_pivo.add_child(mi)
	var corda := _mat(Color(0.78, 0.72, 0.6), 0.9)
	for ponta in [[a - o, pts[0]], [b - o, pts[NU]]]:
		var g: Vector3 = ponta[0]
		var borda: Array = ponta[1]
		for j in range(0, NV + 1, 2):
			_linha(g, borda[j], 0.003, corda, _rede_pivo)
	_sombra_chao(Vector3(3.35, 0, -2.39), Vector2(0.9, 2.2), 0.4)
	# o morador deitado: quadril no fundo do pano, cabeça pro lado do esteio
	_na_rede = Pessoa.new(5, true)
	_na_rede.parede_pe = Vector3(3.93, 0.98, -2.78)
	_na_rede.olhar_vez = Vector3(0, 0.9, 0)
	_na_rede.position = Vector3(3.35, 0.47, -2.44) - o
	_rede_pivo.add_child(_na_rede)


func _freezer() -> void:
	var c := Vector3(-3.55, 0, -2.7)
	var branco := _mat(Color(0.86, 0.87, 0.85), 0.3, 0.1)
	_box(Vector3(0.66, 0.82, 1.15), c + Vector3(0, 0.45, 0), branco)
	_box(Vector3(0.7, 0.07, 1.19), c + Vector3(0, 0.895, 0), branco)
	_box(Vector3(0.68, 0.06, 1.17), c + Vector3(0, 0.03, 0), _mat(Color(0.12, 0.12, 0.13), 0.6))
	_box(Vector3(0.02, 0.025, 0.32), c + Vector3(0.355, 0.86, 0), _mat(Color(0.2, 0.2, 0.22), 0.4, 0.5))
	var faixa := _mat(Color(0.7, 0.1, 0.08), 0.4)
	_box(Vector3(0.005, 0.12, 1.0), c + Vector3(0.332, 0.62, 0), faixa)
	_sombra_chao(c, Vector2(0.95, 1.45), 0.65, true)


func _engradados() -> void:
	var plast := _mat(Color(0.62, 0.09, 0.06), 0.55)
	var furo := _mat(Color(0.25, 0.03, 0.02), 0.7)
	var ambar := _sh("vidro", {"cor": Color(0.32, 0.14, 0.02, 1.0), "opaco_min": 0.6})
	var tampa := _mat(Color(0.75, 0.7, 0.55), 0.3, 0.8)
	var lugares := [[Vector3(-1.75, 0, -3.55), 0.05], [Vector3(-1.75, 0.3, -3.55), -0.06], [Vector3(-1.75, 0, -3.0), 0.5]]
	for n in lugares.size():
		var r := Node3D.new()
		r.position = lugares[n][0]
		r.rotation.y = lugares[n][1]
		add_child(r)
		_box(Vector3(0.48, 0.29, 0.36), Vector3(0, 0.145, 0), plast, r)
		for sx in [-1, 1]:
			_box(Vector3(0.12, 0.04, 0.005), Vector3(0, 0.22, sx * 0.181), furo, r)
		var topo := n != 0
		if topo:
			for i in 6:
				for j in 4:
					var p := Vector3(-0.2 + i * 0.08, 0.29, -0.12 + j * 0.08)
					_cyl(0.012, 0.025, 0.07, p + Vector3(0, 0.03, 0), ambar, r)
					_cyl(0.014, 0.014, 0.008, p + Vector3(0, 0.068, 0), tampa, r)
	_sombra_chao(Vector3(-1.75, 0, -3.3), Vector2(0.8, 1.3), 0.6, true)


func _cartaz() -> void:
	var papel := _mat(Color(0.86, 0.8, 0.55), 0.95)
	var pos := Vector3(-1.72, 1.62, -3.935)
	_box(Vector3(0.38, 0.52, 0.002), pos, papel)
	var l := Label3D.new()
	l.text = "FORRÓ\nPÉ DE SERRA\n\nSÁBADO\n20H"
	l.font = font
	l.font_size = 64
	l.pixel_size = 0.0011
	l.modulate = Color(0.55, 0.08, 0.05)
	l.outline_size = 0
	l.shaded = true
	l.line_spacing = -8
	l.position = pos + Vector3(0, 0.0, 0.003)
	add_child(l)
	for sx in [-1, 1]:
		_cyl(0.006, 0.006, 0.004, pos + Vector3(sx * 0.16, 0.23, 0.003), _mat(Color(0.6, 0.6, 0.6), 0.3, 0.9)).rotation.x = PI / 2


# ------------------------------------------------------------ milho na mesa
## Cada um tem um montinho de grãos no canto direito da mesa. Quem aposta pega o milho
## e põe no meio da mesa; aí você (seu braço) junta e põe no prato. Quem ganha pega do prato.
## Tudo é só visual: segue o milho de cada um e dos potes (funciona igual no online).

const MILHO_MAX := 60
const MILHO_CENTRO := Vector3(0.005, TABLE_Y, 0.0)
const PRATO_POS := Vector3(-0.005, TABLE_Y, -0.175)
const PRATO_FUNDO := 0.007
var _milho_mm: Array = []          # 0..3 montes de cada cadeira, 4 = prato, 5 = meio da mesa
var _milho_vis := [0, 0, 0, 0, 0, 0]
var _milho_ult: Array = []
var _milho_fila: Array = []
var _milho_ocupado := false
var _carregando: Array = []        # grãos indo na mão de alguém: [nós, Callable da mão]
var braco: BracoJogador
var _grao_mesh: SphereMesh
var _grao_mat: StandardMaterial3D


func _canto_milho(p: int) -> Vector3:
	var d: Vector3 = SEAT_DIRS[p]
	var side := Vector3(d.z, 0, -d.x)  # direita de quem está sentado
	return d * 0.39 + side * 0.39 + Vector3(0, TABLE_Y, 0)


func _milho_base(i: int) -> Vector3:
	if i < 4:
		return _canto_milho(i)
	if i == 4:
		return PRATO_POS + Vector3(0, PRATO_FUNDO, 0)
	return MILHO_CENTRO


## Onde fica o grão nº i de um montinho: camadas em espiral, formando um montinho.
func _grao_local(i: int) -> Transform3D:
	var camada := i / 18
	var j := i % 18
	var ang := j * 2.39996 + camada * 1.1
	var r := 0.0082 * sqrt(j + 0.5) * (1.0 - camada * 0.2)
	var pos := Vector3(cos(ang) * r, 0.0035 + camada * 0.0052, sin(ang) * r)
	var h := float(hash(i * 7 + 3) % 1000) / 1000.0
	var b := Basis.from_euler(Vector3(h * 2.0, h * 6.3, h * 1.3))
	return Transform3D(b, pos)


func _criar_milho() -> void:
	_grao_mesh = SphereMesh.new()
	_grao_mesh.radius = 0.0058
	_grao_mesh.height = 0.0085
	_grao_mesh.radial_segments = 8
	_grao_mesh.rings = 4
	_grao_mat = StandardMaterial3D.new()
	_grao_mat.albedo_color = Color(0.98, 0.72, 0.14)
	_grao_mat.roughness = 0.35
	_grao_mat.vertex_color_use_as_albedo = true
	for i in 6:
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = true
		mm.mesh = _grao_mesh
		mm.instance_count = MILHO_MAX
		for k in MILHO_MAX:
			mm.set_instance_transform(k, _grao_local(k).scaled_local(Vector3(1.0, 0.75, 0.85)))
			var h := float(hash(k * 13 + i) % 1000) / 1000.0
			mm.set_instance_color(k, Color(1.0, 0.86 + h * 0.14, 0.75 + h * 0.25))
		mm.visible_instance_count = 0
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = mm
		mi.material_override = _grao_mat
		mi.position = _milho_base(i)
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)
		_milho_mm.append(mm)
	# prato de ágata (branco com a borda azul)
	var agata := _mat(Color(0.93, 0.93, 0.9), 0.18)
	agata.cull_mode = BaseMaterial3D.CULL_DISABLED
	_cyl(0.052, 0.052, 0.005, PRATO_POS + Vector3(0, 0.0025, 0), agata)
	var parede := _cyl(0.085, 0.052, 0.022, PRATO_POS + Vector3(0, 0.011, 0), agata)
	(parede.mesh as CylinderMesh).cap_top = false
	(parede.mesh as CylinderMesh).cap_bottom = false
	var aro := MeshInstance3D.new()
	var tm := TorusMesh.new()
	tm.inner_radius = 0.082
	tm.outer_radius = 0.09
	tm.rings = 32
	aro.mesh = tm
	aro.material_override = _mat(Color(0.12, 0.25, 0.6), 0.2)
	aro.position = PRATO_POS + Vector3(0, 0.022, 0)
	aro.scale = Vector3(1, 0.5, 1)
	add_child(aro)
	_sombra_chao_mesa(PRATO_POS, 0.2)
	braco = BracoJogador.new()
	add_child(braco)


func _sombra_chao_mesa(pos: Vector3, tam: float) -> void:
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(tam, tam)
	mi.mesh = pm
	mi.material_override = _sh("sombra", {"forca": 0.45})
	mi.position = pos + Vector3(0, 0.0006, 0)
	add_child(mi)


func _milho_alvo() -> Array:
	var a: Array = []
	for i in 4:
		a.append(mini(int(players[i].chips), MILHO_MAX))
	a.append(mini(pot_bate + pot_preta + pot_four, MILHO_MAX))
	a.append(0)
	return a


func _milho_mostrar() -> void:
	for i in 6:
		(_milho_mm[i] as MultiMesh).visible_instance_count = clampi(int(_milho_vis[i]), 0, MILHO_MAX)


## Chamado todo quadro: vê quem pôs ou tirou milho e anima.
func _milho_detectar() -> void:
	if _milho_mm.is_empty() or players.size() < 4:
		return
	braco.montar(int(players[0].get("avatar", 0)))
	var agora: Array = []
	for i in 4:
		agora.append(int(players[i].chips))
	agora.append(pot_bate + pot_preta + pot_four)
	if _milho_ult.is_empty() or phase == Phase.MENU:
		_milho_ult = agora
		if not _milho_ocupado:
			_milho_vis = _milho_alvo()
			_milho_mostrar()
		return
	if agora == _milho_ult:
		return
	var dpote: int = agora[4] - _milho_ult[4]
	var apostas: Array = []
	var ganhos: Array = []
	for i in 4:
		var d: int = agora[i] - _milho_ult[i]
		if d < 0 and dpote > 0:
			apostas.append([i, -d])
		elif d > 0 and dpote < 0:
			ganhos.append([i, d])
	_milho_ult = agora
	if not apostas.is_empty():
		_milho_fila.append(["aposta", apostas])
	if not ganhos.is_empty():
		_milho_fila.append(["ganho", ganhos])
	if not _milho_ocupado:
		if _milho_fila.is_empty():
			_milho_vis = _milho_alvo()
			_milho_mostrar()
		else:
			_milho_rodar()


func _milho_rodar() -> void:
	_milho_ocupado = true
	while not _milho_fila.is_empty():
		var ev: Array = _milho_fila.pop_front()
		if ev[0] == "aposta":
			await _anim_apostas(ev[1])
		else:
			await _anim_ganhos(ev[1])
	_milho_ocupado = false
	_milho_vis = _milho_alvo()
	_milho_mostrar()


## A mão de quem está na cadeira p vai até um ponto da mesa.
func _mao_ir(p: int, alvo: Vector3, dur: float, modo: String) -> void:
	if p == 0:
		braco.mao_alvo = alvo + Vector3(0, 0.025, 0.02)
	elif pessoas[p] != null:
		(pessoas[p] as Pessoa).gesto(alvo, dur, modo)


func _mao_de(p: int) -> Vector3:
	if p == 0:
		return braco.mao()
	if pessoas[p] != null:
		return (pessoas[p] as Pessoa).mao_global()
	return _canto_milho(p)


## Tira k grãos de um montinho e põe na mão (eles vão junto com a mão).
func _pegar_graos(origem: int, n: int, mao: Callable) -> Array:
	var k := clampi(n, 1, 10)
	var nos: Array = []
	var base := _milho_base(origem)
	var topo := clampi(int(_milho_vis[origem]), 0, MILHO_MAX)
	for i in k:
		var g := MeshInstance3D.new()
		g.mesh = _grao_mesh
		g.material_override = _grao_mat
		add_child(g)
		g.global_position = base + _grao_local(maxi(topo - 1 - i, 0)).origin
		nos.append(g)
	_milho_vis[origem] = maxi(int(_milho_vis[origem]) - n, 0)
	_milho_mostrar()
	_carregando.append([nos, mao])
	return nos


## Solta os grãos da mão num montinho.
func _soltar_graos(nos: Array, destino: int, n: int) -> void:
	for c in _carregando:
		if c[0] == nos:
			_carregando.erase(c)
			break
	var base := _milho_base(destino)
	var tw := create_tween().set_parallel(true)
	for i in nos.size():
		var alvo := base + _grao_local(mini(int(_milho_vis[destino]) + i, MILHO_MAX - 1)).origin
		tw.tween_property(nos[i], "global_position", alvo, 0.18 + i * 0.015).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	await tw.finished
	for g in nos:
		(g as Node).queue_free()
	_milho_vis[destino] = int(_milho_vis[destino]) + n
	_milho_mostrar()
	Som.tocar("milho", -6.0)


func _animar_graos_na_mao() -> void:
	for c in _carregando:
		var mao: Vector3 = (c[1] as Callable).call()
		var nos: Array = c[0]
		for i in nos.size():
			var ang := i * 2.4
			var alvo := mao + Vector3(cos(ang) * 0.012, -0.012 + (i % 3) * 0.004, sin(ang) * 0.012)
			var g: Node3D = nos[i]
			g.global_position = g.global_position.lerp(alvo, 0.5)


func _anim_por_no_meio(p: int, n: int) -> void:
	var pilha := _canto_milho(p)
	_mao_ir(p, pilha, 0.35, "pegar")
	await wait(0.32)
	var nos := _pegar_graos(p, n, _mao_de.bind(p))
	_mao_ir(p, MILHO_CENTRO, 0.5, "por")
	await wait(0.5)
	await _soltar_graos(nos, 5, n)
	if p == 0:
		braco.mao_alvo = BracoJogador.DESCANSO


func _anim_apostas(lista: Array) -> void:
	for k in lista.size():
		_anim_por_no_meio(int(lista[k][0]), int(lista[k][1]))
		await wait(0.2)
	await wait(1.15)
	# você junta o milho do meio e põe no prato
	braco.mao_alvo = MILHO_CENTRO + Vector3(0, 0.025, 0.03)
	await wait(0.45)
	var n: int = _milho_vis[5]
	if n > 0:
		var nos := _pegar_graos(5, n, braco.mao)
		braco.mao_alvo = PRATO_POS + Vector3(0, 0.05, 0.01)
		await wait(0.5)
		await _soltar_graos(nos, 4, n)
	braco.mao_alvo = BracoJogador.DESCANSO
	await wait(0.3)


func _anim_ganhos(lista: Array) -> void:
	for item in lista:
		var p: int = item[0]
		var n: int = item[1]
		_mao_ir(p, PRATO_POS, 0.4, "pegar")
		await wait(0.38)
		var nos := _pegar_graos(4, n, _mao_de.bind(p))
		_mao_ir(p, _canto_milho(p), 0.5, "por")
		await wait(0.55)
		await _soltar_graos(nos, p, n)
		if p == 0:
			braco.mao_alvo = BracoJogador.DESCANSO
		await wait(0.15)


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
		l.position = SEAT_DIRS[i] * 0.84 + Vector3(0, 1.5, 0)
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
	mesa_mostra = []
	_marcar()
	for n in table_items:
		if is_instance_valid(n):
			n.queue_free()
	table_items.clear()


func _show_cards_on_table(p: int, cards: Array, lateral: float, dist: float) -> void:
	mesa_mostra.append([p, cards.duplicate(), lateral, dist])
	_marcar()
	var n := cards.size()
	for k in n:
		var c := Card3D.new(cards[k], true)
		add_child(c)
		var t := _t_seat_table(p, lateral + (k - (n - 1) / 2.0) * 0.06, dist, 1.1)
		t.origin.y += 0.006 + k * 0.0006
		c.global_transform = t
		table_items.append(c)


func fly(id: int, from: Transform3D, to: Transform3D, dur := 0.3, pouso := "carta_pousa") -> void:
	if pouso != "":
		Som.tocar("carta_desliza", -8.0)
	var c := Card3D.new(id)
	add_child(c)
	c.global_transform = from
	var tw := create_tween()
	tw.tween_property(c, "global_transform", to, dur).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	await tw.finished
	if pouso != "":
		Som.tocar(pouso, -3.0 if pouso == "descarte" else -6.0)
	c.queue_free()


func wait(t: float) -> void:
	await get_tree().create_timer(t, false).timeout


# =================================================================== UI

func _update_ui() -> void:
	_marcar()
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

	var my_turn := _my_turn()
	if my_turn and not _era_minha_vez and phase == Phase.H_DRAW:
		Som.tocar("sua_vez")
	_era_minha_vez = my_turn
	var draw_now := my_turn and phase == Phase.H_DRAW
	var discard_now := my_turn and phase == Phase.H_DISCARD
	var deal_now := phase == Phase.DEAL_WAIT and current == 0
	var hand: Array = players[0].hand
	var has_preta := my_turn and preta_open and preta_bettors.has(0) and not Rules.best_preta(hand, players[0].from_trash).is_empty()
	var four_valido := my_turn and four_open and not _melhor_four(0).is_empty()
	var has_four := four_valido or (my_turn and four_open and not _melhor_four(0, true).is_empty())
	var can_bate := discard_now and not hunting and not Rules.can_bater(hand, _need_groups(0)).is_empty()
	var can_meld: bool = discard_now and players[0].melds.size() < 3 and hand.size() > 3 \
			and not Rules.all_groups(hand).is_empty()
	hud.set_enabled({
		"deck": draw_now or deal_now,
		"flip": selected >= 0 and hand.size() == hand_nodes.size(),
		"trash": draw_now and discard.size() > 0,
		"discard": discard_now and selected >= 0,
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
	hud.set_glow("four", four_valido)
	hud.set_glow("bater", can_bate)
	hud.set_glow("meld", can_meld)
	hud.set_glow("deck", deal_now)
	hud.buttons["deck"].text = "DISTRIBUIR\nCARTAS" if deal_now else "COMPRAR\nMONTE"


func _show_pause_menu() -> void:
	if online:
		# Online não dá pra parar o jogo dos outros
		hud.show_overlay("Menu", "[center]Rodada %d · Jogo online: a mesa continua rodando[/center]" % round_num,
			[["resume", "CONTINUAR", Color(0.15, 0.5, 0.25)], ["rules_pause", "REGRAS", Color(0.3, 0.28, 0.26)],
			["volume", "VOLUME", Color(0.2, 0.42, 0.62)],
			["main_menu", "FECHAR A MESA" if not cliente else "SAIR DA MESA", Color(0.6, 0.2, 0.15)]], 60.0)
		return
	get_tree().paused = true
	hud.show_overlay("Pausa", "[center]Rodada %d[/center]" % round_num,
		[["resume", "CONTINUAR", Color(0.15, 0.5, 0.25)], ["rules_pause", "REGRAS", Color(0.3, 0.28, 0.26)],
		["volume", "VOLUME", Color(0.2, 0.42, 0.62)],
		["main_menu", "MENU PRINCIPAL", Color(0.6, 0.2, 0.15)]], 60.0)


func _on_action(a: String) -> void:
	if a.begins_with("junim_") and a != "junim_fechar":
		hud.hide_overlay()
		_responder_junim(a.substr(6))
		return
	match a:
		"mic":
			_apertou_mic()
		"digitar":
			hud.abrir_digitar()
		"junim":
			if not hud.overlay.visible:
				_mostrar_respostas_junim()
		"junim_fechar":
			hud.hide_overlay()
		"andar":
			if passeio:
				if passeio.pode_levantar():
					passeio.levantar()
				elif table_view:
					hud.toast("Volte da VISTA DA MESA primeiro.", Color(1.0, 0.7, 0.4))
		"camp_fim":
			hud.hide_overlay()
			_camp_final()
		"camp_novo":
			hud.hide_overlay()
			menu.modo = "campeonato"
			_on_menu_jogar()
		"milho_dar", "milho_nao":
			_responder_pedido_milho(a == "milho_dar")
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
		"preta_sim", "preta_nao", "preta_allin":
			_pergunta_preta = false
			hud.hide_overlay()
			var r := {"preta_sim": 1, "preta_nao": 0, "preta_allin": 2}[a] as int
			if cliente:
				_pedir("preta", r)
			elif not preta_resp.has(0):
				preta_resp[0] = r
		"allin_pagar", "allin_correr":
			_pergunta_allin = {}
			hud.hide_overlay()
			if cliente:
				_pedir("allin", a == "allin_pagar")
			elif not allin_resp.has(0):
				allin_resp[0] = a == "allin_pagar"
		"chat":
			_abrir_chat()
		"chat_fechar":
			hud.hide_overlay()
			_voltar_pergunta()
		"fechar_resumo":
			hud.hide_overlay()
		"rules_pause":
			hud.show_rules("back_pause")
		"volume":
			hud.abrir_volumes(perfil.volumes, perfil.salvar)
		"back_pause":
			_show_pause_menu()
		"resume":
			get_tree().paused = false
			hud.hide_overlay()
		"start", "new":
			if online:
				return
			get_tree().paused = false
			hud.hide_overlay()
			start_match()
		"next_round":
			hud.hide_overlay()
			if not cliente and phase == Phase.ROUND_END:
				start_round()
		"deck":
			_tocar_monte()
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
		_ when a.begins_with("chat:"):
			hud.hide_overlay()
			_voltar_pergunta()
			if cliente:
				_pedir("chat", int(a.substr(5)))
			else:
				_falar(0, int(a.substr(5)))
		_ when a.begins_with("meld:"):
			hud.hide_overlay()
			var i: int = int(a.substr(5))
			if i >= 0 and i < meld_choices.size():
				human_meld(meld_choices[i])
		"sort":
			if players[0].hand.size() > 0:
				Som.tocar("recolher", -4.0)
				players[0].hand = Rules.sort_hand(players[0].hand)
				selected = -1
				_rebuild_human_hand()
				_update_ui()
		"left", "right":
			_move_selected(-1 if a == "left" else 1)


## Monte: na hora de dar as cartas distribui; na sua vez compra.
func _tocar_monte() -> void:
	if phase == Phase.DEAL_WAIT and current == 0:
		if cliente:
			_pedir("deck")
		else:
			deal_requested.emit()
	else:
		human_draw(false)


func _move_selected(dir: int) -> void:
	var hand: Array = players[0].hand
	var j := selected + dir
	if selected < 0 or j < 0 or j >= hand.size():
		return
	Som.tocar("tick")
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
	if passeio and passeio.ativo:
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
		Som.tocar("tick", -4.0)
		var hand: Array = players[0].hand
		var id = hand[i]
		hand.remove_at(i)
		hand.insert(j, id)
		hand_nodes.remove_at(i)
		hand_nodes.insert(j, c)
	selected = j
	_layout_hand(true, c)
	if p.y > DROP_Y and phase == Phase.H_DISCARD and _my_turn():
		hud.set_message("Solte pra jogar %s na mesa" % c.value_text())


func _end_card_drag(pos: Vector2) -> void:
	var p := _hand_point(pos)
	selected = hand_nodes.find(drag_card)
	if p.y > DROP_Y and phase == Phase.H_DISCARD and _my_turn():
		human_discard()
	else:
		if p.y > DROP_Y and not (phase == Phase.H_DISCARD and _my_turn()):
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
	Som.tocar("carta_vira")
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
			Som.tocar("carta_toque")
			_layout_hand()
			_update_ui()
			return
	if _radio_no and _toque_no_radio(o, d):
		_trocar_faixa()
		return
	if advance_open and trash_top.visible and trash_top.ray_hit(o, d, 1.8) > 0.0:
		if cliente:
			_pedir("avancar", trash_top.card_id)
			advance_open = false  # uma tentativa por carta
		else:
			advance_pressed = true
		return
	if phase == Phase.DEAL_WAIT and current == 0 and deck_top.visible and deck_top.ray_hit(o, d, 1.8) > 0.0:
		_tocar_monte()
	elif _my_turn() and phase == Phase.H_DRAW:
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
		p.chips = BOT_MILHO if p.bot else int(p.get("milho_ini", BOT_MILHO))
		p.hand = []
		p.melds = []
		p.from_trash = {}
		p.ult_lixo = false
		p.ult_carta = -1
	if not players[0].bot:
		players[0].chips = perfil.milho
	deck = []
	discard = []
	selected = -1
	last_winner = -1
	_clear_table_items()
	for i in 4:
		_rebuild_hand(i)
		_refresh_melds(i)
	_update_deck_visual()
	_update_trash_visual()
	_atualizar_avatares()
	phase = Phase.BUSY
	_update_ui()
	var w: int = await _draw_for_start(tok)
	if tok != token:
		return
	last_winner = w
	start_round()


## Antes da primeira rodada: baralho novo, embaralhado de verdade; cada um puxa uma carta, a mais alta ganha.
func _draw_for_start(tok: int) -> int:
	deck_origin = _dealer_spot(0)
	deck_yaw = _yaw(0)
	deck_antes = Rules.baralho_da_caixa()
	deck_seed = Rules.nova_semente()
	deck = Rules.embaralhar_fisico(deck_antes, deck_seed)
	_update_deck_visual()
	_msg("Baralho novo (104 cartas): %s traça e embaralha" % players[0].name)
	_fx_seat("shuffle", 0)
	await _shuffle_anim(0, tok)
	if tok != token:
		return -1
	_fx({"t": "center"})
	await _deck_to_center(tok)
	if tok != token:
		return -1
	_msg("Cada um puxa uma carta: a mais alta ganha!")
	var contenders := [0, 1, 2, 3]
	while true:
		var pulled := {}
		for p in contenders:
			var id: int = _tirar_do_monte()
			pulled[p] = id
			_update_deck_visual()
			await _fly_d(id, ["deck"], ["seat", p, 0.0, 0.26, 1.0], 0.35)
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
			_toast("%s puxou %s!" % [players[w].name, Rules.card_name(pulled[w])])
			var start: int = (w + 1) % 4
			_msg("%s ganhou o sorteio. Quem começa: %s" % [players[w].name, players[start].name])
			await wait(2.0)
			_clear_table_items()
			_devolver_sorteio(pulled)
			return w
		var nomes: Array = []
		for p in winners:
			nomes.append(players[p].name)
		_msg("Empate entre %s! Puxam de novo." % " e ".join(nomes))
		await wait(1.6)
		if tok != token:
			return -1
		_clear_table_items()
		_devolver_sorteio(pulled)
		contenders = winners
	return 0


## As cartas puxadas no sorteio voltam pra cima do monte.
func _devolver_sorteio(pulled: Dictionary) -> void:
	for p in pulled:
		deck.append(pulled[p])
	_update_deck_visual()


## Fim da rodada: quem vai dar as cartas recolhe tudo do jeito que ficou na mesa.
## O resto do monte fica embaixo; por cima vão o lixo e, a partir de quem está depois dele,
## os jogos baixados e as mãos de cada um. São sempre as mesmas 104 cartas.
func _pilha_recolhida(dealer: int) -> Array:
	var pilha: Array = deck.duplicate()
	pilha.append_array(discard)
	for k in range(1, 5):
		var p := (dealer + k) % 4
		for g in players[p].melds:
			pilha.append_array(g)
		pilha.append_array(players[p].hand)
	# Conferência: as 104 cartas, cada uma uma vez só
	var visto := {}
	var limpa: Array = []
	for c in pilha:
		if c >= 0 and c < Rules.DECK_SIZE and not visto.has(c):
			visto[c] = true
			limpa.append(c)
	if limpa.size() != Rules.DECK_SIZE:
		push_error("Pilha com %d cartas (esperava %d)" % [limpa.size(), Rules.DECK_SIZE])
		for c in Rules.DECK_SIZE:
			if not visto.has(c):
				limpa.append(c)
	return limpa


func start_round() -> void:
	if cliente:
		return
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
	_msg("")
	_update_ui()
	# Convidado sem milho: um robô assume o lugar dele e ele vai pra loja.
	for p in range(1, 4):
		var pl: Dictionary = players[p]
		if int(pl.remote) != 0 and pl.chips < ANTE_BATE + ANTE_FOUR:
			_enviar(p, {"t": "sem_milho"})
			pl.remote = 0
			pl.bot = true
			_toast("%s ficou sem milho: um robô assume" % pl.name, Color(1.0, 0.75, 0.3))
	# Quem ganhou a rodada anterior (ou o sorteio) é quem dá as cartas.
	var dealer: int = last_winner if last_winner >= 0 else 0
	current = dealer
	_fx_seat("gather", dealer)
	await _gather_anim(dealer, tok)
	if tok != token:
		return
	_clear_table_items()
	var pilha := _pilha_recolhida(dealer)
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
		p.ult_lixo = false
		p.ult_carta = -1
	pot_bate += ANTE_BATE * 4
	pot_four += ANTE_FOUR * 4
	pot_preta = 0
	preta_open = false
	preta_bettors = []
	four_open = true
	_sync_perfil()
	deck_antes = pilha
	deck_seed = Rules.nova_semente()
	deck = Rules.embaralhar_fisico(pilha, deck_seed)
	deck_order = []  # vai anotando as cartas na ordem em que forem sorteadas
	deck_codigo = ""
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
		_msg("Rodada %d — %s ganhou e vai dar as cartas%s" % [round_num, players[dealer].name, extra], dealer,
			"Rodada %d — você ganhou, você dá as cartas: toque em DISTRIBUIR%s" % [round_num, extra])
		_update_ui()
		if int(players[dealer].remote) != 0:
			_auto_distribuir(dealer, tok)
		await deal_requested
		if tok != token:
			return
	else:
		_msg("Rodada %d — %s ganhou e vai dar as cartas%s" % [round_num, players[dealer].name, extra])
		_update_ui()
		await wait(1.0)
		if tok != token:
			return
	phase = Phase.BUSY
	_update_ui()
	_fx_seat("shuffle", dealer)
	await _shuffle_anim(dealer, tok)
	if tok != token:
		return
	_msg("%s distribui 9 cartas pra cada um, uma por uma" % players[dealer].name)
	_update_ui()

	# Distribui 9 cartas pra cada, no sentido horário, começando por quem joga primeiro
	_dando = dealer
	for k in Rules.HAND_SIZE:
		for j in 4:
			var p: int = (starter + j) % 4
			var id: int = _tirar_do_monte()
			players[p].hand.append(id)
			_update_deck_visual()
			var n: int = players[p].hand.size()
			_fly_deal(p, id, n, tok)
			await wait(0.1)
			if tok != token:
				_dando = -1
				return
	_dando = -1
	await wait(0.45)
	if tok != token:
		return
	_fx({"t": "center"})
	await _deck_to_center(tok)
	if tok != token:
		return
	# Vira uma carta pro lixo
	var first: int = _tirar_do_monte()
	_update_deck_visual()
	await _fly_d(first, ["deck"], ["trash", 1], 0.3)
	discard.append(first)
	_update_trash_visual()
	_update_ui()
	await _check_deal_bets(tok)
	if tok != token:
		return
	current = starter
	_begin_turn()


## Convidado que demora pra distribuir: o jogo distribui por ele.
func _auto_distribuir(dealer: int, tok: int) -> void:
	await wait(15.0)
	if tok == token and phase == Phase.DEAL_WAIT and current == dealer:
		deal_requested.emit()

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
	Som.tocar("recolher")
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
## A ordem que sai é a de Rules.embaralhar_fisico (o mesmo corte e as mesmas embaralhadas).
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
	Som.tocar("tracar")
	# Corte: a metade de cima vai pro lado, a de baixo passa por cima dela.
	_pile_at(b, spot + side * 0.15, 0.45, 0.07)
	await wait(0.5)
	if tok != token:
		return
	_pile_at(a, spot + side * 0.15 + Vector3(0, H * 0.5, 0), 0.45, 0.09)
	await wait(0.55)
	if tok != token:
		return
	for r in Rules.EMBARALHADAS:
		hud.set_message("%s embaralha... %d/%d" % [quem, r + 1, Rules.EMBARALHADAS])
		Som.tocar("embaralhar", -2.0, 0.08)
		# Divide em duas metades, uma de cada lado
		_pile_at(a, spot - side * 0.1, 0.2, 0.05)
		_pile_at(b, spot + side * 0.1, 0.2, 0.03)
		await wait(0.22)
		if tok != token:
			return
		# Intercala: as cartas caem alternadas no meio
		var c := _pile_box(0.0006)
		c.rotation.y = yaw
		c.position = spot
		var steps := 10
		for i in steps:
			var src: MeshInstance3D = a if (i % 2 == 0) != (randf() < 0.25) else b
			var hs: float = src.get_meta("h")
			if hs <= 0.0008:
				src = b if src == a else a
				hs = src.get_meta("h")
			fly(-1, _t_pile(src.position + Vector3(0, hs * 0.5 + 0.002, 0), yaw),
				_t_pile(spot + Vector3(0, c.get_meta("h") + 0.002, 0), yaw), 0.1, "")
			_set_pile_h(src, hs - H / steps)
			src.position = (src.get_meta("base") as Vector3) + Vector3(0, src.get_meta("h") * 0.5, 0)
			_set_pile_h(c, c.get_meta("h") + H / steps)
			c.position = spot + Vector3(0, c.get_meta("h") * 0.5, 0)
			await wait(0.035)
			if tok != token:
				return
		await wait(0.08)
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
	Som.tocar("monte_mesa")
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
	await _fly_d(id, ["deck"], ["hand", p, n - 1, n], 0.3, p)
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
			_msg("Mais de um veio com %s na mão! Vale o jogo maior." % kind)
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


func _award_bet(kind: String, winners: Array, cards: Dictionary, show := true, _tok := -1) -> void:
	var pot := pot_preta if kind == "preta" else pot_four
	var nomes: Array = []
	if kind == "preta" and not preta_stakes.is_empty():
		var paga := _dividir_preta(winners)
		if _preta_allin and winners.has(0) and not players[0].bot and perfil:
			perfil.maior_allin = maxi(perfil.maior_allin, int(paga.get(0, 0)))
		pot = 0
		for q in paga:
			players[q].chips += int(paga[q])
			if winners.has(q):
				pot += int(paga[q])
		preta_stakes = {}
	else:
		var share: int = pot / winners.size()
		for i in winners.size():
			players[winners[i]].chips += share + (pot % winners.size() if i == 0 else 0)
	round_bets.append([kind, winners.duplicate(), cards[winners[0]], pot])
	for i in winners.size():
		var p: int = winners[i]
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
		_toast("%s Empate!" % titulo, cor)
		_msg("%s empataram no %s e dividem %d grãos" % [" e ".join(nomes), kind, pot])
	else:
		_toast("%s %s" % [titulo, nomes[0]], cor)
		_msg("%s mostrou %s e ganhou %d grãos: %s" % [nomes[0], kind, pot, _cards_text(cards[winners[0]])])
	_update_ui()
	await wait(2.2)
	_clear_table_items()


func _cards_text(cards: Array) -> String:
	var t: Array = []
	for c in cards:
		t.append(Rules.card_name(c))
	return " ".join(t)


# =================================================================== turnos

## Regra do four: pode ter até 3 cartas pegas do lixo, mas só é liberado se a
## última carta que a pessoa puxou veio do monte (um four todo de cartas novas
## sempre vale). Devolve "" se vale, ou o motivo de não valer.
func _four_motivo(p: int, cartas: Array) -> String:
	var lixo: Dictionary = players[p].from_trash
	var n := 0
	for c in cartas:
		if lixo.has(c):
			n += 1
	if n == 0:
		return ""
	if n >= 4:
		return "Four com as 4 cartas pegas do lixo não vale."
	# Com carta do lixo, o four só vale quando a carta que o fecha foi comprada do monte
	# (ex.: 7♥ 7♠ 7♦ + 7♣ do lixo não vale; na outra vez vem outro 7 do monte: aí vale).
	var do_lixo := _cards_text(cartas.filter(func(c): return lixo.has(c)))
	if bool(players[p].get("ult_lixo", false)):
		return "Sua última carta veio do lixo: o four (que tem %s do lixo) só vale quando você comprar do monte a carta que fecha ele." % do_lixo
	if not cartas.has(int(players[p].get("ult_carta", -1))):
		return "O four tem %s do lixo: só vale quando a carta que você compra do monte fecha o four." % do_lixo
	return ""


## Melhor four de p: cartas da mão, sozinhas ou junto com um jogo já baixado na mesa
## (de qualquer tamanho). com_lixo: ignora a regra do lixo (só pra explicar o motivo).
func _melhor_four(p: int, com_lixo := false) -> Dictionary:
	var hand: Array = players[p].hand
	var b := {}
	var opcoes: Array = []  # [cartas, k do jogo da mesa ou -1, cartas da mão]
	for g in Rules.all_groups(hand):
		if g.size == 4:
			var cs := Rules.idx_to_cards(hand, g.idx)
			opcoes.append([cs, -1, cs, g.top])
	var melds: Array = players[p].melds
	for k in melds.size():
		var da_mesa: Array = melds[k]
		var pool: Array = da_mesa + hand
		for g in Rules.all_groups(pool):
			if g.size != 4:
				continue
			var cs := Rules.idx_to_cards(pool, g.idx)
			var mao: Array = []
			var n_mesa := 0
			for i in g.idx:
				if i >= da_mesa.size():
					mao.append(pool[i])
				else:
					n_mesa += 1
			if n_mesa > 0:
				opcoes.append([cs, k, mao, g.top])
	for o in opcoes:
		if not com_lixo and _four_motivo(p, o[0]) != "":
			continue
		if b.is_empty() or int(o[3]) > int(b.valor):
			b = {"cards": o[0], "valor": o[3]}
			if int(o[1]) >= 0:
				b["meld"] = o[1]
				b["mao"] = o[2]
	return b


## Depois de mostrar o four: se usou um jogo da mesa, as cartas da mão vão pra junto dele.
func _usar_four(p: int, b: Dictionary) -> void:
	if not b.has("meld"):
		return
	var k := int(b.meld)
	var g: Array = (players[p].melds[k] as Array).duplicate()
	for c in b.mao:
		players[p].hand.erase(int(c))
		g.append(int(c))
	players[p].melds[k] = _ordenar_jogo(g)
	_rebuild_hand(p)
	_refresh_melds(p)
	_update_ui()


## Ordem bonita pra mostrar o jogo na mesa (sequência com Ás baixo começa pelo Ás).
static func _ordenar_jogo(g: Array) -> Array:
	var o := g.duplicate()
	var baixo := false
	for c in o:
		if Rules.rank(c) == 2:
			baixo = true
	o.sort_custom(func(x, y):
		var rx := Rules.rank(x)
		var ry := Rules.rank(y)
		if baixo:
			rx = 1 if rx == 14 else rx
			ry = 1 if ry == 14 else ry
		if rx == ry:
			return Rules.suit(x) < Rules.suit(y)
		return rx < ry)
	return o


## É a sua vez de jogar (neste aparelho)?
func _my_turn() -> bool:
	return (phase == Phase.H_DRAW or phase == Phase.H_DISCARD) and current == 0 and not players[0].bot


func _begin_turn() -> void:
	if phase == Phase.ROUND_END:
		return
	taken_from_trash = -1
	var vez := ("Caça ao four: vez de %s..." if hunting else "Vez de %s...") % players[current].name
	if players[current].bot:
		phase = Phase.BOT
		_msg(vez)
		_update_ui()
		_bot_turn(current, token)
	else:
		phase = Phase.H_DRAW
		var dica := "Sua vez! Compre do monte ou pegue do lixo."
		if hunting:
			dica = "Caça ao four! Compre do monte (quem bateu não pega do lixo)." if current == round_winner \
					else "Caça ao four! Compre do monte ou pegue do lixo e vá fazendo jogo."
		_msg(vez, current, dica)
		_update_ui()
		if current == 0 and perfil.vibrar and online:
			Input.vibrate_handheld(80)
		_vez_remota(current)


func _end_turn() -> void:
	current = (current + 1) % 4
	_begin_turn()


## Garante que tem carta no monte (embaralha o lixo se precisar). false = acabou.
func _ensure_deck() -> bool:
	if deck.size() > 0:
		return true
	if discard.size() <= 1:
		return false
	if hunting:
		# Na caça o monte acabou: embaralha o lixo de novo e todo mundo continua atrás do four.
		if caca_embaralhos >= CACA_MAX_EMBARALHOS:
			return false
		caca_embaralhos += 1
	var top: int = discard.pop_back()
	deck = Rules.embaralhar_fisico(discard, reshuffle_rng.randi())
	discard = [top]
	_update_deck_visual()
	_update_trash_visual()
	if hunting:
		_toast("Monte acabou! Embaralhando de novo", Color(0.85, 0.5, 1.0))
		_msg("O monte acabou na caça: o lixo foi embaralhado e virou monte. Todo mundo continua pedindo carta atrás do four!")
	else:
		_toast("Embaralhando o lixo")
	return true


## Compra (do monte ou do lixo) pra cadeira p: você (0) ou quem joga em outro celular.
func human_draw(from_trash: bool, p := 0) -> void:
	if cliente:
		if _my_turn() and phase == Phase.H_DRAW:
			_pedir("comprar", from_trash)
		return
	if phase != Phase.H_DRAW or current != p:
		return
	if from_trash and discard.is_empty():
		return
	if from_trash and hunting and p == round_winner:
		_negar(p, "Na caça ao four, quem bateu só compra do monte: four com carta do lixo não vale.")
		return
	var tok := token
	phase = Phase.BUSY
	_update_ui()
	var hand: Array = players[p].hand
	var id: int
	var from: Array
	if from_trash:
		id = discard.pop_back()
		taken_from_trash = id
		players[p].from_trash[id] = true
		players[p].ult_lixo = true
		players[p].ult_carta = id
		from = ["trash", 1]
		_update_trash_visual()
	else:
		if not _ensure_deck():
			_round_draw()
			return
		id = _tirar_do_monte()
		players[p].ult_lixo = false
		players[p].ult_carta = id
		from = ["deck"]
		_update_deck_visual()
	await _fly_d(id, from, ["hand", p, hand.size(), hand.size() + 1], 0.3, -2 if from_trash else p)
	if tok != token:
		return
	hand.append(id)
	if p == 0:
		var c := Card3D.new(id, true)
		hand_anchor.add_child(c)
		hand_nodes.append(c)
		selected = hand.size() - 1
		_layout_hand(false)
	else:
		_rebuild_bot_hand(p)
	phase = Phase.H_DISCARD
	var nome: String = players[p].name
	if from_trash:
		_provocar(p)
		_msg("%s pegou %s do lixo" % [nome, Rules.card_name(id)], p,
			"Você pegou %s do lixo. Escolha uma carta pra descartar." % Rules.card_name(id))
	else:
		var dica := "Escolha uma carta pra descartar."
		if four_open and not players[p].bot and not _melhor_four(p).is_empty():
			dica = "Você tem o four! Toque em FOUR!"
		_msg("%s comprou do monte" % nome, p, "Você comprou %s. %s" % [Rules.card_name(id), dica])
	_update_ui()
	_vez_remota(p)


## Descarta: você usa a carta escolhida; quem está em outro celular manda qual carta.
func human_discard(p := 0, card := -1) -> void:
	if cliente:
		if not _my_turn() or phase != Phase.H_DISCARD or selected < 0 or selected >= players[0].hand.size():
			return
		var cid: int = players[0].hand[selected]
		if cid == taken_from_trash:
			hud.set_message("Não pode descartar a carta que acabou de pegar do lixo!")
			Som.tocar("negado")
			_layout_hand()
			return
		_pedir("descartar", cid)
		return
	if phase != Phase.H_DISCARD or current != p:
		return
	var hand: Array = players[p].hand
	var idx := -1
	if p == 0 and card < 0:
		idx = selected
	else:
		idx = hand.find(card)
	if idx < 0 or idx >= hand.size():
		return
	var id: int = hand[idx]
	if id == taken_from_trash:
		_negar(p, "Não pode descartar a carta que acabou de pegar do lixo!")
		if p == 0:
			_layout_hand()
		return
	var tok := token
	await _seat_throw(p, idx)
	if tok != token:
		return
	if await _advance_window(p, tok):
		return
	if tok != token:
		return
	_end_turn()


## Joga a carta idx da mão de p no lixo (com animação, igual pra todo mundo).
func _seat_throw(p: int, idx: int) -> void:
	phase = Phase.BUSY
	var hand: Array = players[p].hand
	var id: int = hand[idx]
	var from: Array = ["hand", p, idx, hand.size()]
	if p == 0 and idx < hand_nodes.size():
		var node: Card3D = hand_nodes[idx]
		from = ["xf", node.global_transform, from]
		hand_nodes.remove_at(idx)
		node.queue_free()
		selected = -1
	hand.remove_at(idx)
	if p == 0:
		_layout_hand()
	else:
		_rebuild_bot_hand(p)
	_msg("%s descartou %s" % [players[p].name, Rules.card_name(id)], p, "Você descartou %s" % Rules.card_name(id))
	_update_ui()
	await _fly_d(id, from, ["trash", 1], 0.3)
	discard.append(id)
	_update_trash_visual()
	_update_ui()


func human_bet(kind: String, p := 0) -> void:
	if cliente:
		if _my_turn():
			_pedir("aposta", kind)
		return
	if (phase != Phase.H_DRAW and phase != Phase.H_DISCARD) or current != p:
		return
	if (kind == "preta" and not preta_open) or (kind == "four" and not four_open):
		return
	if kind == "preta" and not preta_bettors.has(p):
		_negar(p, "Você não casou a preta nesta rodada.")
		return
	var hand: Array = players[p].hand
	var b: Dictionary = Rules.best_preta(hand, players[p].from_trash) if kind == "preta" else _melhor_four(p)
	if b.is_empty():
		if kind == "preta" and not Rules.best_preta(hand).is_empty():
			_negar(p, "Sua preta usa carta pega do lixo: não vale! Só cartas puxadas de dentro.")
		elif kind == "four" and not _melhor_four(p, true).is_empty():
			_negar(p, _four_motivo(p, _melhor_four(p, true).cards))
		else:
			_negar(p, "Você não tem %s na mão." % kind)
		return
	var back := phase
	var tok := token
	phase = Phase.BUSY
	_update_ui()
	await _award_bet(kind, [p], {p: b.cards})
	if tok != token:
		return
	if kind == "four":
		_usar_four(p, b)
	if hunting and not four_open:
		_finish_hunt(p, b.cards)
		return
	phase = back
	_msg_seat(p, "Agora compre do monte ou pegue do lixo." if phase == Phase.H_DRAW else "Escolha uma carta pra descartar.")
	_update_ui()


func human_bater(p := 0) -> void:
	if cliente:
		if _my_turn() and phase == Phase.H_DISCARD:
			_pedir("bater")
		return
	if phase != Phase.H_DISCARD or hunting or current != p:
		return
	var res := Rules.can_bater(players[p].hand, _need_groups(p))
	if res.is_empty():
		return
	var tok := token
	if res.discard >= 0:
		await _seat_throw(p, players[p].hand.find(res.discard))
		if tok != token:
			return
	_win_round(p, res.groups)


## Menu pra escolher qual jogo baixar na mesa (ou deixar escondido na mão).
func _open_meld_menu() -> void:
	if not _my_turn() or phase != Phase.H_DISCARD:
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


func human_meld(cards: Array, p := 0) -> void:
	if cliente:
		_pedir("baixar", cards)
		return
	if phase != Phase.H_DISCARD or current != p or (hunting and p == round_winner):
		return
	var hand: Array = players[p].hand
	# Confere: as cartas estão na mão e formam um jogo de verdade
	var ok := false
	var alvo := cards.duplicate()
	alvo.sort()
	for g in Rules.meld_options(hand):
		var gg: Array = (g as Array).duplicate()
		gg.sort()
		if gg == alvo:
			ok = true
			break
	if not ok or players[p].melds.size() >= 3:
		return
	var tok := token
	phase = Phase.BUSY
	await _seat_meld(p, cards, tok)
	if tok != token:
		return
	if hunting and not four_open:
		_finish_hunt(p, cards)
		return
	phase = Phase.H_DISCARD
	if hunting:
		_msg_seat(p, "Escolha uma carta pra descartar.")
		_update_ui()
		return
	if not Rules.can_bater(hand, _need_groups(p)).is_empty():
		_msg_seat(p, "Você pode bater! Toque em BATI!")
	else:
		_msg_seat(p, "Escolha uma carta pra descartar.")
	_update_ui()


## Baixar uma preta ou um four já conta como mostrar a aposta.
func _meld_bets(p: int, cards: Array, tok: int) -> void:
	var casou: bool = preta_bettors.has(p)
	if preta_open and casou and Rules.is_preta(cards) and Rules.uses_trash(cards, players[p].from_trash):
		_msg("%s baixou uma sequência preta com carta do lixo: não vale como preta." % players[p].name)
		await wait(1.2)
	if preta_open and casou and Rules.is_valid_preta(cards, players[p].from_trash):
		await _award_bet("preta", [p], {p: cards}, false)
		if tok != token:
			return
	if four_open and cards.size() == 4:
		var motivo := _four_motivo(p, cards)
		if motivo != "":
			_msg("%s baixou um four que não vale agora: %s" % [players[p].name, motivo])
			await wait(1.4)
			return
		await _award_bet("four", [p], {p: cards}, false)


## Baixa um jogo da mão de p na mesa.
func _seat_meld(p: int, cards: Array, tok: int) -> void:
	var hand: Array = players[p].hand
	var k: int = players[p].melds.size()
	for j in cards.size():
		var idx := hand.find(cards[j])
		var from: Array = ["hand", p, idx, hand.size()]
		if p == 0 and idx < hand_nodes.size():
			var node: Card3D = hand_nodes[idx]
			from = ["xf", node.global_transform, from]
			hand_nodes.remove_at(idx)
			node.queue_free()
		hand.remove_at(idx)
		_fly_d(cards[j], from, ["meld", p, k, j, cards.size()], 0.35)
	if p == 0:
		selected = -1
		_layout_hand()
	else:
		_rebuild_bot_hand(p)
	_msg("%s baixou %s" % [players[p].name, _cards_text(cards)], p, "Você baixou %s" % _cards_text(cards))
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
	var pega := false
	if top >= 0:
		if not (hunting and p == round_winner):
			pega = Rules.should_take_discard(hand, top, _personalidade(p).margem)
	if pega:
		_provocar(p)
		discard.pop_back()
		_update_trash_visual()
		took = top
		players[p].from_trash[top] = true
		players[p].ult_lixo = true
		players[p].ult_carta = top
		_msg("%s pegou %s do lixo" % [players[p].name, Rules.card_name(top)])
		await _fly_d(top, ["trash", 1], ["hand", p, hand.size(), hand.size() + 1], 0.35)
		if tok != token:
			return
		hand.append(top)
	else:
		if not _ensure_deck():
			_round_draw()
			return
		var id: int = _tirar_do_monte()
		players[p].ult_lixo = false
		players[p].ult_carta = id
		_update_deck_visual()
		_msg("%s comprou do monte" % players[p].name)
		await _fly_d(id, ["deck"], ["hand", p, hand.size(), hand.size() + 1], 0.35, p)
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
		var b := _melhor_four(p)
		if not b.is_empty():
			await _award_bet("four", [p], {p: b.cards})
			if tok != token:
				return
			_usar_four(p, b)
			if hunting:
				_finish_hunt(p, b.cards)
				return

	if hunting:
		# Quem não bateu vai fazendo jogo na mesa (pode até sair o four baixando).
		if p != round_winner:
			var jogos: Array = []
			for idx in Rules.max_cover(hand).groups:
				jogos.append(Rules.idx_to_cards(hand, idx))
			for g in jogos:
				if players[p].melds.size() >= 3 or hand.size() - g.size() < 2:
					break
				await _seat_meld(p, g, tok)
				if tok != token:
					return
				if not four_open:
					_finish_hunt(p, g)
					return
			if four_open:
				var b2 := _melhor_four(p)
				if not b2.is_empty():
					await _award_bet("four", [p], {p: b2.cards})
					if tok != token:
						return
					_usar_four(p, b2)
					_finish_hunt(p, b2.cards)
					return
		await _seat_throw(p, Rules.best_discard(hand, took, _perigo_para(p)))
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
			await _seat_meld(p, g, tok)
			if tok != token:
				return

	# Bate?
	var res := Rules.can_bater(hand, _need_groups(p))
	if not res.is_empty():
		if res.discard >= 0:
			await _seat_throw(p, hand.find(res.discard))
			if tok != token:
				return
		_win_round(p, res.groups)
		return

	await _seat_throw(p, Rules.best_discard(hand, took, _perigo_para(p)))
	if tok != token:
		return
	if await _advance_window(p, tok):
		return
	if tok != token:
		return
	_end_turn()


# =================================================================== fim de rodada

func _win_round(p: int, groups: Array) -> void:
	token += 1
	var tok := token
	phase = Phase.ROUND_END
	advance_open = false
	avanco_ok = {}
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
	_toast("BATEU! %s" % players[p].name, Color(1.0, 0.75, 0.2))
	_fx({"t": "vibrar"})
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
			if g.size() == 4 and not Rules.uses_trash(g, players[p].from_trash):
				await _award_bet("four", [p], {p: g}, false)
				if tok != token:
					return
				four_text = "%s bateu com four: %s" % [players[p].name, _cards_text(g)]
				break
	if four_open:
		# O four ainda não saiu: todo mundo (menos quem bateu) continua puxando.
		hunting = true
		phase = Phase.BUSY
		_toast("CAÇA AO FOUR!", Color(0.85, 0.5, 1.0))
		if randf() < 0.6:
			_comentar("caca", randi_range(1, 3))
		_msg("%s bateu, mas o four ainda não saiu! Todos continuam puxando (até quem bateu) até alguém fazer o four. Quem não bateu pode pegar do lixo e ir fazendo jogo." % players[p].name)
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
	var p := round_winner
	var faixas: Array = []
	for b in round_bets:
		var cor := Color(0.92, 0.92, 0.96) if b[0] == "preta" else Color(0.82, 0.55, 1.0)
		var titulo := "♠ PRETA" if b[0] == "preta" else "★ FOUR"
		faixas.append({"title": titulo, "color": cor, "cards": b[2], "quem": b[1], "text": "+%d" % b[3]})
	if four_open:
		faixas.append({"title": "★ FOUR", "color": Color(0.82, 0.55, 1.0), "cards": [], "quem": [],
			"text": "Ninguém fez: %d grãos ficam pra próxima" % pot_four})
	if _settle_preta():
		faixas.append({"title": "♠ PRETA", "color": Color(0.92, 0.92, 0.96), "cards": [], "quem": [],
			"text": "Ninguém fez: o milho casado voltou pra quem apostou"})
	_update_ui()
	_fim_de_rodada({"win": p, "premio": round_premio, "groups": round_groups, "faixas": faixas,
		"placar": _standings(p), "proximo": (p + 1) % 4})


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
	avanco_ok = {}
	if hunting:
		_toast("Monte acabou!", Color(0.85, 0.5, 1.0))
		_show_round_end()
		return
	phase = Phase.ROUND_END
	var faixas: Array = [{"title": "BATE", "color": Color(0.95, 0.65, 0.15), "cards": [], "quem": [],
			"text": "%d grãos ficam pra próxima rodada" % pot_bate}]
	if _settle_preta():
		faixas.append({"title": "♠ PRETA", "color": Color(0.92, 0.92, 0.96), "cards": [], "quem": [],
			"text": "Ninguém fez: o milho casado voltou pra quem apostou"})
	_update_ui()
	_fim_de_rodada({"win": -1, "premio": 0, "groups": [], "faixas": faixas, "placar": _standings(-1),
		"proximo": (last_winner + 1) % 4 if last_winner >= 0 else -1})


## Fim de rodada: monta o resumo aqui e manda pra quem está nos outros celulares.
func _fim_de_rodada(d: Dictionary) -> void:
	d["t"] = "resumo"
	d["rn"] = round_num
	d["cod"] = deck_codigo
	d["seed"] = deck_seed
	d["ordem"] = deck_order
	d["antes"] = deck_antes
	d["starter"] = deal_starter
	d["four_text"] = four_text
	d["rb"] = round_bets
	if online and not cliente:
		_flush()
		for s in _remotos():
			rede.enviar(s, _resumo_para(d, s))
	_apresentar_resumo(d)


## O resumo com as cadeiras vistas de quem está na cadeira s.
func _resumo_para(d: Dictionary, s: int) -> Dictionary:
	var r := d.duplicate(true)
	r.win = _L(int(d.win), s)
	r.proximo = _L(int(d.proximo), s)
	r.starter = _L(int(d.starter), s)
	for f in r.faixas:
		var q: Array = []
		for w in f.quem:
			q.append(_L(int(w), s))
		f.quem = q
	for pl in r.placar:
		pl.idx = _L(int(pl.idx), s)
		pl.win = int(pl.idx) == int(r.win)
	r.rb = _bets_para(d.rb, s)
	r.placar.sort_custom(func(a, b): return a.idx < b.idx)
	return r


# =================================================================== conversa por voz
# Você fala (microfone) ou digita; o Conversa entende e escolhe quem responde;
# o Voz lê a resposta em voz alta e a pessoa mexe a boca com o balão na tela.

const CHAVE_DO_NOME := {"Chico": "chico", "Zé Bigode": "ze", "Raimundo": "raimundo"}
var conversa: Conversa
var voz: Voz


func _criar_conversa() -> void:
	conversa = Conversa.new()
	voz = Voz.new()
	voz.falar_ligado = perfil.voz_personagens
	add_child(voz)
	voz.ouvindo.connect(func(n, _t): hud.mic_estado(true, n))
	voz.entendeu.connect(_ouvir_frase)
	voz.falhou.connect(func(m):
		hud.mic_estado(voz.conversa_ligada)
		hud.mostrar_legenda(m, 3.5))
	voz.conversa_mudou.connect(func(on): hud.mic_estado(on))
	voz.comecou_fala.connect(_personagem_comecou)
	voz.posicao = _cabeca_de
	hud.frase.connect(_ouvir_frase)
	hud.buttons["mic"].visible = true
	if not voz.pode_ouvir():
		hud.buttons["mic"].modulate.a = 0.55  # no PC: o microfone só explica que é no celular


func _apertou_mic() -> void:
	if not voz.pode_ouvir():
		hud.mostrar_legenda("No celular, toque no microfone e converse. Aqui, digite a frase.", 3.0)
		hud.abrir_digitar()
		return
	if voz.conversa_ligada:
		voz.desligar_conversa()
		hud.toast("Conversa desligada", Color(0.85, 0.75, 0.6))
	else:
		voz.ligar_conversa()
		hud.toast("Conversa ligada: é só falar", Color(1.0, 0.55, 0.45))


func _process_conversa() -> void:
	# o microfone não ouve com menu ou janela aberta
	voz.pausar(phase == Phase.MENU or hud.overlay.visible or hud.menu_aberto or hud.caixa_texto.visible)
	if voz.conversa_ligada and not voz.ativo:
		hud.mic_estado(true, 0.0)


func _cabeca_de(chave: String) -> Vector3:
	if bar and bar.cabeca(chave) != Vector3.INF:
		return bar.cabeca(chave)
	if chave == "menino" and menino != null:
		return menino.global_position + Vector3(0, 1.05, 0)
	if chave == "tonho" and _na_rede != null:
		return _na_rede.global_position + Vector3(0, 0.7, 0)
	var p := _lugar_da_chave(chave)
	if p >= 1 and pessoas[p] != null:
		return (pessoas[p] as Node3D).global_position + Vector3(0, 1.15, 0)
	return camera.global_position


## Chave do personagem sentado no lugar p ("" se for gente de verdade).
func _chave_lugar(p: int) -> String:
	if p < 1 or p > 3 or p >= players.size():
		return ""
	if online and not bool(players[p].get("bot", false)) and not cliente:
		return ""
	return CHAVE_DO_NOME.get(str(players[p].name), "")


func _lugar_da_chave(chave: String) -> int:
	for p in range(1, 4):
		if _chave_lugar(p) == chave:
			return p
	return -1


func _presentes() -> Array:
	var l := []
	for p in range(1, 4):
		var c := _chave_lugar(p)
		if c != "":
			l.append(c)
	if _na_rede != null:
		l.append("tonho")
	return l


## Pra quem a câmera está apontando.
func _olhando() -> String:
	var frente := -camera.global_transform.basis.z
	var melhor := ""
	var menor := 0.32
	var alvos := {}
	for p in range(1, 4):
		var c := _chave_lugar(p)
		if c != "" and pessoas[p] != null:
			alvos[c] = (pessoas[p] as Node3D).global_position + Vector3(0, 1.1, 0)
	if _na_rede != null:
		alvos["tonho"] = _na_rede.global_position + Vector3(0, 0.6, 0)
	for c in alvos:
		var d: Vector3 = (alvos[c] - camera.global_position).normalized()
		var ang := frente.angle_to(d)
		if ang < menor:
			menor = ang
			melhor = c
	return melhor


func _nome_falado(p: int) -> String:
	return "você" if p == 0 else str(players[p].name)


## Dica de verdade, com a mesma conta que os robôs fazem (frase marcada do Conversa).
func _dica() -> String:
	var mao: Array = players[0].hand
	if phase == Phase.MENU or mao.is_empty():
		return Conversa.montar_dica("menu")
	var cobre: int = Rules.max_cover(mao).cover
	if current != 0:
		return Conversa.montar_dica("espera", _nome_falado(current), -1, cobre)
	if hunting and round_winner == 0:
		return Conversa.montar_dica("bateu")
	if mao.size() >= 10:
		return Conversa.montar_dica("descartar", "", mao[Rules.best_discard(mao)], cobre)
	if not discard.is_empty() and Rules.should_take_discard(mao, discard[-1]):
		return Conversa.montar_dica("lixo", "", discard[-1], cobre)
	return Conversa.montar_dica("monte", "", -1, cobre)


func _contexto_conversa() -> Dictionary:
	var milho := {}
	var cartas := {}
	var lider := 0
	var pato := 0
	for p in players.size():
		if int(players[p].chips) > int(players[lider].chips):
			lider = p
		if int(players[p].chips) < int(players[pato].chips):
			pato = p
		var c := _chave_lugar(p)
		if c != "":
			milho[c] = int(players[p].chips)
			cartas[c] = (players[p].hand as Array).size()
	var t := Time.get_time_dict_from_system()
	return {
		"eu": conversa.apelido if conversa.apelido != "" else (str(players[0].name) if str(players[0].name) != NAMES[0] else "parceiro"),
		"presentes": _presentes(), "olhando": _olhando(), "tempo": Time.get_ticks_msec() / 1000.0,
		"milho": milho, "cartas": cartas, "meu_milho": int(players[0].chips),
		"lider": _nome_falado(lider), "lider_milho": int(players[lider].chips), "pato": _nome_falado(pato),
		"vez": _nome_falado(current), "dica": _dica(),
		"horas": "%d:%d" % [t.hour, t.minute],
	}


func _ouvir_frase(texto: String) -> void:
	texto = texto.strip_edges()
	if texto == "":
		return
	if perfil.legendas:
		hud.mostrar_legenda("Você: " + texto, Voz.duracao(texto) + 1.5)
	var pro_junim := Conversa.junim_resposta(texto) if perfil.pitaco and menino != null else ""
	if pro_junim != "":
		_responder_junim(pro_junim)
		return
	var resp := conversa.responder(texto, _contexto_conversa())
	for r in resp:
		_personagem_diz(r.quem, r.texto, r.partes)


func _personagem_diz(chave: String, texto: String, partes: Array = []) -> void:
	var pp: Dictionary = Conversa.PERSONAGENS.get(chave, {"tom": 1.5, "ritmo": 1.15})
	voz.falar(chave, texto, float(pp.tom), float(pp.ritmo), partes)


## A fala começou: balão + boca mexendo.
func _personagem_comecou(chave: String, texto: String, com_voz := false, dur := 0.0) -> void:
	var pp: Dictionary = Conversa.PERSONAGENS.get(chave, {"ritmo": 1.0})
	if dur <= 0.0:
		dur = Voz.duracao(texto, float(pp.ritmo))
	var balao := perfil.legendas or not com_voz  # sem voz no aparelho, o balão é o único jeito de ouvir
	if bar and bar.pessoa_de(chave) != null:
		var pe: Pessoa = bar.pessoa_de(chave)
		pe.falar(dur)
		if balao:
			var cab := pe.global_position + Vector3(0, 1.75, 0)
			var pos := camera.unproject_position(cab) - Vector2(0, 50) if not camera.is_position_behind(cab) \
					else Vector2(hud.root.size.x * 0.25, hud.root.size.y * 0.4)
			pos.x = clampf(pos.x, 160.0, hud.root.size.x - 160.0)
			hud.balao_em(chave, pos, "Dona Maria: " + texto, dur)
		return
	if chave == "menino":
		if menino != null:
			menino.falar(dur)
			if balao:
				var cab := menino.global_position + Vector3(0, 1.2, 0)
				var pos := camera.unproject_position(cab) - Vector2(0, 60) if not camera.is_position_behind(cab) \
						else Vector2(hud.root.size.x * 0.75, hud.root.size.y * 0.45)
				pos.x = clampf(pos.x, 160.0, hud.root.size.x - 160.0)
				hud.balao_em("menino", pos, "Junim: " + texto, dur)
		return
	if chave == "tonho":
		if _na_rede != null:
			_na_rede.falar(dur)
			if balao:
				var cab := _na_rede.global_position + Vector3(0, 0.75, 0)
				if not camera.is_position_behind(cab):
					hud.balao_em("tonho", camera.unproject_position(cab) - Vector2(0, 90), "Tonho: " + texto, dur)
				else:
					hud.balao_em("tonho", Vector2(hud.root.size.x * 0.5, 150), "Tonho (na rede): " + texto, dur)
		return
	var p := _lugar_da_chave(chave)
	if p < 0:
		return
	if balao:
		hud.balao(p, texto, dur)
	if pessoas[p] != null:
		(pessoas[p] as Pessoa).falar(dur)


## Comentário espontâneo de um robô (fim de rodada, caça ao four...).
## Comentário de alguém pela chave (chico, ze, raimundo, tonho), se ele estiver no bar.
func _comentario_de(chave: String, evento: String) -> void:
	if voz.falando() or not voz.liberar_microfone():
		return
	if chave != "tonho" and _lugar_da_chave(chave) < 0:
		return
	var f := conversa.comentario(evento, chave, _contexto_conversa())
	if not f.is_empty():
		_personagem_diz(chave, f.texto, f.partes)


func _personalidade(p: int) -> Dictionary:
	return PERSONALIDADE.get(_chave_lugar(p), PERSONALIDADE.chico)


## Cartas perigosas de soltar: o que o próximo jogador já mostrou que quer.
func _perigo_para(p: int) -> Dictionary:
	var defesa: float = _personalidade(p).defesa
	var r := {}
	if defesa <= 0.0 or players.size() < 4:
		return r
	var q := (p + 1) % 4
	var pegou: Array = players[q].from_trash.keys()
	var jogos: Array = players[q].melds
	if pegou.is_empty() and jogos.is_empty():
		return r
	for c in players[p].hand:
		var v := Rules.perigo_carta(c, pegou, jogos) * defesa
		if v > 0.0:
			r[c] = v
	return r


## Provocação: quem pega o descarte de alguém tira onda, ou quem soltou reclama.
func _provocar(p: int) -> void:
	var de := (p + 3) % 4
	if _junim_andando or randf() > 0.55:
		return
	if players[p].bot and _chave_lugar(p) != "":
		await wait(0.9)
		_comentar("pegou_teu" if not players[de].bot else "pegou_lixo", p)
	elif players[de].bot and _chave_lugar(de) != "":
		await wait(0.9)
		_comentar("levou_meu", de)


func _comentar(evento: String, p: int) -> void:
	var c := _chave_lugar(p)
	if c == "" or voz.falando() or not voz.liberar_microfone():
		return
	var f := conversa.comentario(evento, c, _contexto_conversa())
	if not f.is_empty():
		_personagem_diz(c, f.texto, f.partes)


func _pessoa_fala(p: int) -> void:
	if p >= 1 and p <= 3 and pessoas[p] != null:
		(pessoas[p] as Pessoa).falar(2.2)


func _apresentar_resumo(d: Dictionary) -> void:
	var p: int = d.win
	round_winner = p
	if bar:
		bar.fim_rodada(p)
	_plateia_reage(p)
	for i in range(1, 4):
		if pessoas[i] == null:
			continue
		if i == p:
			(pessoas[i] as Pessoa).comemorar()
		elif p >= 0 and randf() < 0.6:
			(pessoas[i] as Pessoa).lamentar()
	if p >= 1 and randf() < 0.7:
		_comentar("ganhei", p)
	elif p == 0 and randf() < 0.6:
		_comentar("voce_ganhou", randi_range(1, 3))
	elif randf() < 0.4:
		var outro := randi_range(1, 3)
		if outro != p:
			_comentar("perdi", outro)
	round_num = d.rn
	deck_codigo = d.cod
	deck_seed = d.seed
	deck_order = d.ordem
	deck_antes = d.get("antes", [])
	deal_starter = d.starter
	four_text = d.four_text
	round_bets = d.rb
	var faixas: Array = []
	for f in d.faixas:
		var nomes: Array = []
		for w in f.quem:
			nomes.append(players[int(w)].name)
		var txt: String = f.text
		if not nomes.is_empty():
			txt = "%s  %s" % [" e ".join(nomes), txt]
		faixas.append({"title": f.title, "color": f.color, "cards": f.cards, "text": txt})
	_registrar_rodada()
	var camp_fim := false
	if modo == "campeonato" and not online and not perfil.camp.is_empty():
		var fx := _camp_pontuar(d)
		fx.erase("ordem")
		faixas.insert(0, fx)
		camp_fim = int(perfil.camp.rodada) >= CAMP_RODADAS
	if enfeites_bar:
		enfeites_bar.aplicar(perfil)
	_msg("")
	hud.set_message("")
	var opts: Array = [["ver_baralho", "VER CARTAS", Color(0.36, 0.3, 0.26)]]
	if cliente:
		opts.append(["fechar_resumo", "OK (o anfitrião começa)", Color(0.15, 0.55, 0.28)])
	elif camp_fim:
		opts.append(["camp_fim", "VER O CAMPEÃO  🏆", Color(0.72, 0.5, 0.08)])
	else:
		opts.append(["next_round", "PRÓXIMA RODADA  ▶", Color(0.15, 0.55, 0.28)])
	Som.tocar("vitoria" if p == 0 and not players[0].bot else "fim_rodada")
	_junim_pede = p == 0 and not players[0].bot and not online and perfil.pitaco \
		and _junim_calado != round_num and players[0].chips >= 10 and randf() < 0.75
	if _junim_pede:
		opts.insert(1, ["milho_dar", "DAR 2 GRÃOS PRO JUNIM", Color(0.75, 0.55, 0.1)])
		opts.insert(2, ["milho_nao", "NÃO DOU", Color(0.45, 0.2, 0.18)])
		_pedir_milho_depois()
	var prox: int = d.proximo
	var footer := ("Próxima rodada começa com %s" % players[prox].name) if prox >= 0 else ""
	_resumo_opts = opts
	if p >= 0:
		hud.show_summary("Você bateu!" if p == 0 and not players[0].bot else "%s bateu!" % players[p].name,
			"Levou %d grãos do Bate · Rodada %d" % [d.premio, round_num],
			d.groups, faixas, d.placar, footer, opts)
	else:
		hud.show_summary("Ninguém bateu", "O monte acabou · Rodada %d" % round_num, [],
			faixas, d.placar, footer, opts)


func _reset_round_flags() -> void:
	hunting = false
	caca_embaralhos = 0
	round_winner = -1
	round_premio = 0
	round_groups = []
	four_text = ""
	round_bets = []
	advance_open = false
	advance_pressed = false
	avanco_ok = {}
	avanco_press = {}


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
	# Toda pessoa (aqui ou em outro celular) pode tentar em qualquer descarte dos outros,
	# sem aviso nenhum: a pausa é sempre igual.
	avanco_ok = {}
	for p in 4:
		if p != d and not players[p].bot:
			avanco_ok[p] = true
	if avanco_ok.is_empty() and bot_p < 0:
		return false
	avanco_press = {}
	advance_open = avanco_ok.has(0)
	advance_pressed = false
	_update_ui()
	var winner := -1
	var t := 0.0
	var limit: float = minf(bot_t, ADVANCE_WINDOW)
	while t < limit:
		await wait(0.05)
		if tok != token:
			advance_open = false
			avanco_ok = {}
			return true
		t += 0.05
		if advance_pressed:
			advance_pressed = false
			avanco_press[0] = true
		for s in avanco_press.keys():
			if not avanco_ok.has(s):
				continue
			if cands.has(s):
				winner = s
				break
			_negar(s, "Você não bate com %s." % Rules.card_name(card))
			avanco_ok.erase(s)  # uma tentativa por carta
			if s == 0:
				advance_open = false
		avanco_press = {}
		if winner >= 0:
			break
	advance_open = false
	avanco_ok = {}
	_update_ui()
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
	players[w].ult_lixo = true
	players[w].ult_carta = card
	_toast("AVANÇOU!", Color(1.0, 0.6, 0.2))
	_msg("%s avançou e pegou %s pra bater!" % [players[w].name, Rules.card_name(card)])
	var hand: Array = players[w].hand
	await _fly_d(card, ["trash", 1], ["hand", w, hand.size(), hand.size() + 1], 0.3)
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
		await _seat_throw(w, hand.find(res.discard))
		if tok != token:
			return
	current = w
	_win_round(w, res.groups)


func _chips_text() -> String:
	var t := ""
	for pl in players:
		t += "%s: [color=#ffd24d]%d[/color] grãos\n" % [pl.name, pl.chips]
	return t


# =================================================================== online
# Quem abre a mesa (anfitrião) roda o jogo de verdade. Cada convidado recebe:
#  - "snap": o estado da mesa como ele vê (as cartas dos outros chegam viradas);
#  - "fly": uma carta voando de um lugar pra outro;
#  - animações (recolher, embaralhar), mensagens, avisos e o resumo da rodada.
# O convidado só manda pedidos ("comprar", "descartar"...), e o anfitrião confere tudo.

const AFK_TEMPO := 40.0  # segundos pra jogar antes do jogo jogar por você
const FRASES := ["Bate logo!", "Vixe Maria!", "Tô armado!", "Que sorte, hein!", "Boa jogada!",
	"Eita, lascou!", "Rapaz...", "Valeu, boa partida!"]

var rede: Rede
var online := false
var cliente := false  # este celular entrou na mesa de outro
var minha := 0  # cadeira deste celular na mesa do anfitrião
var _sujo := false
var _afk_n := 0
var msg_geral := ""
var msg_seat := -1
var msg_pessoal := ""
var mesa_mostra: Array = []  # [cadeira, cartas, lateral, distância] mostradas no meio da mesa
var preta_resp := {}
var avanco_ok := {}  # quem pode tentar avançar nesta carta
var avanco_press := {}  # quem tocou na carta do lixo
var _ult_snap := {}
var _era_minha_vez := false
var _pergunta_preta := false  # a pergunta da preta está esperando sua resposta


## Fechou o chat no meio da pergunta da preta: ela volta pra tela.
func _voltar_pergunta() -> void:
	if _pergunta_preta:
		_mostrar_pergunta_preta()
	elif not _pergunta_allin.is_empty():
		_mostrar_pergunta_allin(_pergunta_allin.quem, _pergunta_allin.v)


func _criar_rede() -> void:
	rede = Rede.new()
	rede.name = "Rede"
	rede.perfil = perfil
	add_child(rede)
	rede.evento.connect(_on_evento)
	rede.pedido_recebido.connect(_on_pedido)
	rede.saiu.connect(_on_saiu)
	rede.caiu.connect(func(m: String):
		if online:
			_sair_online()
			_open_main_menu()
			hud.toast(m, Color(1.0, 0.6, 0.4)))


## Cadeira global g vista de quem está na cadeira s (cada um se vê embaixo, na cadeira 0).
func _L(g: int, s: int) -> int:
	return g if g < 0 else (g - s + 4) % 4


func _remotos() -> Array:
	var out: Array = []
	if not online or cliente:
		return out
	for p in range(1, 4):
		if int(players[p].remote) != 0:
			out.append(p)
	return out


func _enviar(p: int, d: Dictionary) -> void:
	if online and not cliente and int(players[p].remote) != 0:
		rede.enviar(p, d)


func _pedir(acao: String, arg: Variant = null) -> void:
	rede.pedir(acao, arg)


## Mensagem da faixa de cima. Quem está na cadeira `seat` vê `pessoal` (se tiver).
func _msg(geral: String, seat := -1, pessoal := "") -> void:
	msg_geral = geral
	msg_seat = seat if pessoal != "" else -1
	msg_pessoal = pessoal
	if not cliente:
		hud.set_message(pessoal if seat == 0 and pessoal != "" and not players[0].bot else geral)
	_marcar()


## Só pra quem está na cadeira p.
func _msg_seat(p: int, t: String) -> void:
	if p == 0:
		hud.set_message(t)
	else:
		_enviar(p, {"t": "msg", "x": t})


## Jogada recusada: aviso + som de "não pode".
func _negar(p: int, t: String) -> void:
	if p == 0:
		hud.set_message(t)
		Som.tocar("negado")
	else:
		_enviar(p, {"t": "msg", "x": t, "neg": true})


func _toast(t: String, col: Color = Hud.C_GOLD) -> void:
	hud.toast(t, col)
	_fx({"t": "toast", "x": t, "c": col.to_html()})


func _marcar() -> void:
	if online and not cliente:
		_sujo = true


func _process(_delta: float) -> void:
	_animar_cenario(_delta)
	_process_conversa()
	if _sujo:
		_flush()


## Manda o estado da mesa pra todo mundo (se mudou algo).
func _flush() -> void:
	_sujo = false
	for s in _remotos():
		rede.enviar(s, _snap_para(s))


## Manda um efeito pra todos os convidados (as cadeiras dentro dele já estão certas).
func _fx(d: Dictionary) -> void:
	if not online or cliente:
		return
	_flush()
	for s in _remotos():
		rede.enviar(s, d)


func _fx_seat(tipo: String, g: int) -> void:
	if not online or cliente:
		return
	_flush()
	for s in _remotos():
		rede.enviar(s, {"t": tipo, "p": _L(g, s)})


## Onde fica um lugar da mesa ([tipo, ...]) neste aparelho.
func _loc(d: Array) -> Transform3D:
	match d[0]:
		"deck":
			return _t_deck_top()
		"trash":
			return _t_trash(int(d[1]))
		"hand":
			return _player_target(int(d[1]), int(d[2]), int(d[3]))
		"meld":
			return _t_meld(int(d[1]), int(d[2]), int(d[3]), int(d[4]))
		"seat":
			return _t_seat_table(int(d[1]), float(d[2]), float(d[3]), float(d[4]))
		"xf":
			return d[1]
	return _t_deck_top()


func _loc_para(d: Array, s: int) -> Array:
	if d[0] == "xf":
		return _loc_para(d[2], s)
	var r := d.duplicate()
	if r[0] in ["hand", "meld", "seat"]:
		r[1] = _L(int(r[1]), s)
	return r


## Carta voando, igual em todos os celulares. dono: -2 todos veem a carta,
## >= 0 só aquela cadeira vê (compra do monte, distribuição).
func _fly_d(id: int, a: Array, b: Array, dur := 0.3, dono := -2) -> void:
	var pouso := "descarte" if b[0] == "trash" else "carta_pousa"
	var g := _gesto_de(a, b)
	if online and not cliente:
		_flush()
		for s in _remotos():
			var ev := {"t": "fly", "id": id if (dono == -2 or dono == s) else -1,
				"a": _loc_para(a, s), "b": _loc_para(b, s), "d": dur, "s": pouso}
			if not g.is_empty():
				ev["g"] = [_L(int(g[0]), s), g[1], g[2]]
			rede.enviar(s, ev)
	if not g.is_empty():
		_gesto_local(int(g[0]), (_loc(a) if g[2] == "a" else _loc(b)).origin, dur, str(g[1]))
	var ver: bool = dono == -2 or (dono == 0 and not players[0].bot)
	await fly(id if ver else -1, _loc(a), _loc(b), dur, pouso)


func _bets_para(bets: Array, s: int) -> Array:
	var out: Array = []
	for b in bets:
		var w: Array = []
		for x in b[1]:
			w.append(_L(int(x), s))
		out.append([b[0], w, b[2], b[3]])
	return out


## Estado da mesa como o jogador da cadeira s enxerga.
func _snap_para(s: int) -> Dictionary:
	var seats: Array = []
	for l in 4:
		var g := (l + s) % 4
		var pl: Dictionary = players[g]
		var mao: Array = []
		if g == s:
			mao = pl.hand.duplicate()
		else:
			mao.resize(pl.hand.size())
			mao.fill(-1)
		seats.append({"n": pl.name, "c": pl.chips, "cs": int(pl.get("chips_start", pl.chips)),
			"a": int(pl.get("avatar", 0)), "h": mao, "m": pl.melds,
			"ft": pl.from_trash.keys() if g == s else [], "ul": bool(pl.get("ult_lixo", false)) if g == s else false, "uc": int(pl.get("ult_carta", -1)) if g == s else -1, "b": pl.bot})
	var rot := Basis(Vector3.UP, s * PI / 2.0)
	var ph := phase
	if (phase == Phase.H_DRAW or phase == Phase.H_DISCARD) and current != s:
		ph = Phase.BOT
	elif phase == Phase.DEAL_WAIT and current != s:
		ph = Phase.BUSY
	var shows: Array = []
	for e in mesa_mostra:
		shows.append([_L(int(e[0]), s), e[1], e[2], e[3]])
	var pb: Array = []
	for p in preta_bettors:
		pb.append(_L(int(p), s))
	return {"t": "snap", "seats": seats, "dn": deck.size(), "do": rot * deck_origin, "dy": deck_yaw + s * PI / 2.0,
		"lx": discard.slice(maxi(0, discard.size() - 2)), "ln": discard.size(),
		"pots": [pot_bate, pot_preta, pot_four], "po": preta_open, "fo": four_open, "pb": pb,
		"rb": _bets_para(round_bets, s), "cur": _L(current, s), "ph": ph, "hu": hunting,
		"rw": _L(round_winner, s), "rn": round_num, "cod": deck_codigo, "ts": shows,
		"ao": avanco_ok.has(s), "tft": taken_from_trash if current == s else -1,
		"msg": msg_pessoal if msg_seat == s else msg_geral}


# ------------------------------------------------------------ convidado: aplica o que chega

func _on_evento(d: Dictionary) -> void:
	match str(d.get("t", "")):
		"inicio":
			_comecar_cliente()
			return
	if not (online and cliente):
		return
	match str(d.t):
		"snap":
			_aplicar_snap(d)
		"fly":
			if d.has("g"):
				var g: Array = d.g
				_gesto_local(int(g[0]), (_loc(d.a) if g[2] == "a" else _loc(d.b)).origin, float(d.d), str(g[1]))
			fly(int(d.id), _loc(d.a), _loc(d.b), float(d.d), str(d.get("s", "carta_pousa")))
		"toast":
			hud.toast(str(d.x), Color(str(d.c)))
		"msg":
			hud.set_message(str(d.x))
			if d.get("neg", false):
				Som.tocar("negado")
		"vibrar":
			if perfil.vibrar:
				Input.vibrate_handheld(300)
		"gather":
			_gather_anim(int(d.p), token)
		"shuffle":
			_shuffle_anim(int(d.p), token)
		"center":
			_deck_to_center(token)
		"ask_preta":
			_mostrar_pergunta_preta()
		"ask_allin":
			_mostrar_pergunta_allin(str(d.quem), int(d.v))
		"fecha_preta":
			_pergunta_preta = false
			_pergunta_allin = {}
			if hud.overlay.visible and (hud.overlay_title.text.begins_with("Apostar") or hud.overlay_title.text.begins_with("ALL IN")):
				hud.hide_overlay()
		"resumo":
			_apresentar_resumo(d)
		"chat":
			hud.balao(int(d.p), str(d.x))
			_pessoa_fala(int(d.p))
		"sem_milho":
			_sair_online()
			_open_main_menu()
			menu.mostrar_loja(false)
			hud.toast("Seu milho acabou! Pegue mais na loja.", Color(1.0, 0.75, 0.3))


func _comecar_cliente() -> void:
	modo = "normal"
	online = true
	cliente = true
	minha = rede.minha_cadeira
	token += 1
	_reset_round_flags()
	_ult_snap = {}
	get_tree().paused = false
	hud.hide_overlay()
	menu.esconder()
	hud.set_chat(true)
	for l in bot_labels:
		if l:
			(l as Node3D).visible = true
	for p in players:
		p.hand = []
		p.melds = []
		p.from_trash = {}
		p.ult_lixo = false
		p.ult_carta = -1
		p.bot = false
	deck = []
	discard = []
	selected = -1
	mesa_mostra = []
	_clear_table_items()
	for i in 4:
		_rebuild_hand(i)
		_refresh_melds(i)
	_update_deck_visual()
	_update_trash_visual()
	phase = Phase.BUSY
	hud.set_message("Entrando na mesa...")
	_update_ui()


func _mudou(chave: String, v: Variant) -> bool:
	var h := var_to_str(v).hash()
	if _ult_snap.get(chave, -1) == h:
		return false
	_ult_snap[chave] = h
	return true


func _aplicar_snap(d: Dictionary) -> void:
	var fase_antes := phase
	current = d.cur
	phase = d.ph
	hunting = d.hu
	round_winner = d.rw
	round_num = d.rn
	deck_codigo = d.cod
	taken_from_trash = d.tft
	pot_bate = d.pots[0]
	pot_preta = d.pots[1]
	pot_four = d.pots[2]
	preta_open = d.po
	four_open = d.fo
	preta_bettors = d.pb
	round_bets = d.rb
	advance_open = d.ao
	var seats: Array = d.seats
	var fotos := false
	for l in 4:
		var sd: Dictionary = seats[l]
		var pl: Dictionary = players[l]
		pl.name = sd.n
		pl.chips = sd.c
		pl.chips_start = sd.cs
		if int(pl.get("avatar", -1)) != int(sd.a):
			pl.avatar = sd.a
			fotos = true
		pl.bot = sd.b if l != 0 else false
		if l == 0:
			pl.from_trash = {}
			for c in sd.ft:
				pl.from_trash[c] = true
			pl.ult_lixo = bool(sd.get("ul", false))
			pl.ult_carta = int(sd.get("uc", -1))
			_mesclar_mao(sd.h)
		elif _mudou("h%d" % l, (sd.h as Array).size()):
			pl.hand = sd.h
			_rebuild_bot_hand(l)
		if _mudou("m%d" % l, sd.m):
			pl.melds = sd.m
			_refresh_melds(l)
	if _mudou("deck", [d.dn, d.do, d.dy]):
		deck.resize(int(d.dn))
		deck.fill(-1)
		deck_origin = d.do
		deck_yaw = d.dy
		_update_deck_visual()
	if _mudou("lixo", [d.ln, d.lx]):
		var lx: Array = d.lx
		discard = []
		for i in int(d.ln) - lx.size():
			discard.append(-1)
		discard.append_array(lx)
		_update_trash_visual()
	if _mudou("mesa", d.ts):
		_clear_table_items()
		for e in d.ts:
			_show_cards_on_table(int(e[0]), e[1], float(e[2]), float(e[3]))
	if _mudou("msg", d.msg):
		hud.set_message(str(d.msg))
	if fotos:
		_atualizar_avatares()
	# Começou outra rodada: fecha o resumo que ficou aberto
	if fase_antes == Phase.ROUND_END and phase != Phase.ROUND_END and hud.overlay.visible \
			and not hud.overlay_title.text.begins_with("Apostar"):
		hud.hide_overlay()
	_update_ui()


## Junta a mão que veio do anfitrião com a ordem que você arrumou no seu leque.
func _mesclar_mao(h: Array) -> void:
	var atual: Array = players[0].hand
	var resto := h.duplicate()
	var novo: Array = []
	for c in atual:
		if resto.has(c):
			novo.append(c)
			resto.erase(c)
	novo.append_array(resto)
	if novo == atual and hand_nodes.size() == atual.size():
		return
	var so_uma := resto.size() == 1 and novo.size() == atual.size() + 1 and hand_nodes.size() == atual.size()
	players[0].hand = novo
	for k in flipped_ids.keys():
		if not novo.has(k):
			flipped_ids.erase(k)
	if so_uma:
		var c := Card3D.new(novo[-1], true)
		hand_anchor.add_child(c)
		hand_nodes.append(c)
		if _my_turn() and phase == Phase.H_DISCARD:
			selected = novo.size() - 1
		_layout_hand(false)
	else:
		selected = -1
		_rebuild_human_hand()


# ------------------------------------------------------------ anfitrião: pedidos dos convidados

func _on_pedido(p: int, acao: String, arg: Variant) -> void:
	if not online or cliente or p <= 0 or p > 3 or int(players[p].remote) == 0:
		return
	match acao:
		"comprar":
			human_draw(bool(arg), p)
		"descartar":
			human_discard(p, int(arg))
		"baixar":
			if arg is Array:
				var cs: Array = []
				for c in arg:
					cs.append(int(c))
				human_meld(cs, p)
		"aposta":
			if str(arg) in ["preta", "four"]:
				human_bet(str(arg), p)
		"bater":
			human_bater(p)
		"deck":
			if phase == Phase.DEAL_WAIT and current == p:
				deal_requested.emit()
		"preta":
			if not preta_resp.has(p):
				preta_resp[p] = clampi(int(arg), 0, 2)
		"allin":
			if not allin_resp.has(p):
				allin_resp[p] = bool(arg)
		"avancar":
			if avanco_ok.has(p) and not discard.is_empty() and int(arg) == int(discard[-1]):
				avanco_press[p] = true
		"chat":
			_falar(p, int(arg))


func _falar(p: int, i: int) -> void:
	if i < 0 or i >= FRASES.size():
		return
	var g := p
	if cliente:
		_pedir("chat", i)
		return
	hud.balao(g, FRASES[i])
	_pessoa_fala(g)
	for s in _remotos():
		rede.enviar(s, {"t": "chat", "p": _L(g, s), "x": FRASES[i]})


func _abrir_chat() -> void:
	var opts: Array = []
	for i in FRASES.size():
		opts.append(["chat:%d" % i, FRASES[i], Color(0.15, 0.4, 0.55)])
	opts.append(["chat_fechar", "FECHAR", Color(0.36, 0.3, 0.26)])
	hud.show_overlay("Falar na mesa", "", opts, 0.0)


## Convidado na vez: se demorar demais, o jogo joga por ele.
func _vez_remota(p: int) -> void:
	if int(players[p].remote) == 0:
		return
	_afk_n += 1
	var n := _afk_n
	var tok := token
	await wait(AFK_TEMPO)
	if tok == token and n == _afk_n and current == p and int(players[p].remote) != 0:
		_msg_seat(p, "Você demorou: o jogo jogou por você.")
		_jogar_por(p)


## Jogada automática pela cadeira p (demorou ou saiu da mesa).
func _jogar_por(p: int) -> void:
	var tok := token
	if phase == Phase.H_DRAW and current == p:
		await human_draw(false, p)
		if tok != token:
			return
	if phase == Phase.H_DISCARD and current == p:
		var hand: Array = players[p].hand
		var idx := Rules.best_discard(hand, taken_from_trash)
		if idx >= 0 and idx < hand.size():
			human_discard(p, hand[idx])


## Alguém saiu da mesa no meio da partida: um robô assume o lugar.
func _on_saiu(c: int) -> void:
	if not online or cliente or c <= 0:
		return
	var pl: Dictionary = players[c]
	if int(pl.remote) == 0:
		return
	pl.remote = 0
	pl.bot = true
	_toast("%s saiu: um robô assume" % pl.name, Color(1.0, 0.6, 0.4))
	if not preta_resp.has(c):
		preta_resp[c] = 0
	if not allin_resp.has(c):
		allin_resp[c] = false
	if phase == Phase.DEAL_WAIT and current == c:
		deal_requested.emit()
	elif current == c and phase == Phase.H_DRAW:
		phase = Phase.BOT
		_bot_turn(c, token)
	elif current == c and phase == Phase.H_DISCARD:
		_jogar_por(c)
	_update_ui()


## O anfitrião tocou em COMEÇAR na sala: quem está lá joga, o resto vira robô.
func comecar_online() -> void:
	modo = "normal"
	online = true
	cliente = false
	minha = 0
	rede.fechar_entrada()
	for g in range(1, 4):
		var lugar = rede.sala[g]
		if lugar != null:
			players[g] = {"name": str(lugar.nick), "chips": int(lugar.milho), "milho_ini": int(lugar.milho),
				"hand": [], "melds": [], "from_trash": {}, "bot": false, "remote": int(lugar.peer),
				"avatar": int(lugar.avatar), "chips_start": int(lugar.milho)}
		else:
			players[g] = _robo(g)
	players[0].name = perfil.nick
	players[0].avatar = perfil.avatar
	players[0].bot = false
	players[0].remote = 0
	hud.set_chat(true)
	for s in _remotos():
		rede.enviar(s, {"t": "inicio"})
	start_match()


func _robo(i: int) -> Dictionary:
	return {"name": NAMES[i], "chips": BOT_MILHO, "hand": [], "melds": [], "from_trash": {}, "bot": true,
		"remote": 0, "avatar": int(Perfil.AVATAR_BOT.get(NAMES[i], i)), "chips_start": BOT_MILHO}


func _jogadores_offline() -> void:
	for i in range(1, 4):
		players[i] = _robo(i)
	players[0].remote = 0
	players[0].avatar = perfil.avatar


## Sai do jogo online (fecha a mesa, se for o anfitrião).
func _sair_online() -> void:
	if online and cliente:
		_sync_perfil()
	online = false
	cliente = false
	minha = 0
	_sujo = false
	if rede:
		rede.sair()
	hud.set_chat(false)
	_jogadores_offline()


# =================================================================== plateia e o menino do pitaco

## Quem está assistindo: [avatar, modo, posição no chão, pose dos braços, grupo de conversa].
const PLATEIA := [
	[7, "em_pe", Vector3(-1.05, 0, -1.95), 1, 0],
	[9, "em_pe", Vector3(-0.5, 0, -2.3), 2, 0],
	[8, "em_pe", Vector3(1.4, 0, -1.6), 0, 0],
	[11, "sentado", Vector3(-2.25, 0, -0.95), 0, 1],
	[10, "sentado", Vector3(-2.3, 0, -0.2), 0, 1],
]
const MENINO_POS := Vector3(0.56, 0, 0.47)
var plateia: Array = []  # Pessoa
var menino: Pessoa
var _ouve := {}  # Pessoa da plateia -> pra quem ela está olhando na conversa
var _plateia_prox := [1.5, 3.0]  # quando cada grupo troca de assunto
var _pitaco_chave := ""
var junim_lugar := 0  # do lado de quem o Junim está nesta rodada
var _junim_rodada := -1
var _junim_rodada_ant := -1
var _junim_calado := -1  # rodada em que mandaram ele se aquietar
var _junim_andando := false
var _junim_vez := ""
var _junim_tam0 := 0
var _junim_cur_ult := -1
var _turnos := 0  # conta as vezes (muda quando passa a vez)
var _pitaco_base := ""
var _pitaco_decisao := {}
var _pitaco_em := 0.0  # quando o menino fala o pitaco pendente
var _pitaco_pend := {}
var _apontar_no: Node3D
var _apontar_pos := Vector3.INF
var _apontar_ate := 0.0


func _plateia() -> void:
	var banco := _madeira(0, 0.12, 21.0, Color(0.38, 0.22, 0.11), Color(0.15, 0.08, 0.035), 0.55)
	for item in PLATEIA:
		var pos: Vector3 = item[2]
		var pe := Pessoa.new(int(item[0]), false, str(item[1]))
		pe.pose = int(item[3])
		pe.position = pos
		pe.rotation.y = atan2(pos.x, pos.z) + randf_range(-0.25, 0.25)
		add_child(pe)
		plateia.append(pe)
		_sombra_chao(Vector3(pos.x, 0, pos.z), Vector2(0.55, 0.55), 0.45)
		if item[1] == "sentado":
			# tamborete de madeira
			var r := pe.rotation.y
			var c := pos + Vector3(sin(r), 0, cos(r)) * 0.02
			_box(Vector3(0.36, 0.04, 0.34), c + Vector3(0, 0.44, 0), banco).rotation.y = r
			for sx in [-1, 1]:
				for sz in [-1, 1]:
					var o := Basis(Vector3.UP, r) * Vector3(sx * 0.14, 0, sz * 0.13)
					_box(Vector3(0.035, 0.43, 0.035), c + o + Vector3(0, 0.215, 0), banco).rotation.y = r
	menino = Pessoa.new(6, false, "crianca")
	menino.position = MENINO_POS
	menino.scale = Vector3.ONE * 0.64
	menino.rotation.y = atan2(MENINO_POS.x - 0.05, MENINO_POS.z - 0.42)
	add_child(menino)
	_sombra_chao(MENINO_POS, Vector2(0.4, 0.4), 0.45)


func _animar_plateia(delta: float) -> void:
	if plateia.is_empty() or players.size() < 4:
		return
	var ativa := phase in [Phase.H_DRAW, Phase.H_DISCARD, Phase.BOT, Phase.BUSY]
	var foco := Vector3(0, TABLE_Y, 0)
	if ativa and current >= 1 and cadeira_roots[current] != null:
		foco = (cadeira_roots[current] as Node3D).global_transform * Vector3(0, 1.17, 0)
	elif ativa and current == 0:
		foco = Vector3(0, 0.95, 0.55)
	# conversa: em cada grupo um fala e os outros olham pra ele
	for g in 2:
		_plateia_prox[g] -= delta
		var membros: Array = []
		for i in PLATEIA.size():
			if int(PLATEIA[i][4]) == g:
				membros.append(plateia[i])
		if _plateia_prox[g] <= 0.0:
			_plateia_prox[g] = randf_range(2.5, 6.5)
			if randf() < 0.35:
				# pausa na conversa: todo mundo olha o jogo
				for m in membros:
					_ouve.erase(m)
			else:
				var fala: Pessoa = membros[randi() % membros.size()]
				fala.falar(randf_range(1.6, 3.8))
				for m in membros:
					_ouve[m] = fala if m != fala else membros[(membros.find(fala) + 1) % membros.size()]
		for m in membros:
			var ouve = _ouve.get(m)
			(m as Pessoa).olhar_vez = foco if ouve == null else (ouve as Node3D).global_position + Vector3(0, 1.55 if (ouve as Pessoa).em_pe else 1.15, 0)
			(m as Pessoa).olhar_mesa = foco
	_animar_menino(delta)


## Junim Danado: a cada rodada fica do lado de um jogador, olha as cartas dele e dá pitaco
## (e aponta). Do lado de um robô, de vez em quando entrega o jogo do robô pra você.
func _animar_menino(_delta: float) -> void:
	if menino == null:
		return
	menino.visible = perfil.pitaco or modo == "treino"
	hud.buttons["junim"].visible = perfil.pitaco and phase != Phase.MENU and modo != "treino"
	hud.buttons["andar"].visible = phase != Phase.MENU
	hud.buttons["andar"].position.x = 258.0 if hud.buttons["junim"].visible else 148.0
	var t := _t_cena
	_junim_rodada_nova()
	# o Junim dá passo quando anda em volta da mesa
	menino.andar = move_toward(menino.andar, 1.0 if _junim_andando else 0.0, _delta * 5.0)
	if menino.andar > 0.0:
		menino._fase += _delta * 9.0
	if current != _junim_cur_ult:
		_junim_cur_ult = current
		_turnos += 1
	var chave := ""
	var dec := {}
	var p := junim_lugar
	var falando_ok := (perfil.pitaco or modo == "treino") and not get_tree().paused and not table_view and _junim_calado != round_num \
			and not _junim_andando
	var top: int = discard[-1] if discard.size() > 0 else -1
	if falando_ok and p == 0 and _my_turn():
		var hand: Array = players[0].hand
		var ordenada := hand.duplicate()
		ordenada.sort()
		var base := "%d:%d:%s:%s%s" % [phase, top, str(ordenada), str(hud.buttons["bater"].disabled), str(hud.buttons["preta"].disabled)]
		if base != _pitaco_base:
			# decide uma vez por jogada (o desempate do robô é sorteado)
			_pitaco_base = base
			_pitaco_decisao = {}
			if phase == Phase.H_DRAW:
				var pode_lixo := top >= 0 and not (hunting and round_winner == 0)
				if pode_lixo and Rules.should_take_discard(hand, top):
					_pitaco_decisao = {"tipo": "lixo", "carta": top}
				else:
					_pitaco_decisao = {"tipo": "monte", "carta": -1}
			elif phase == Phase.H_DISCARD and hand.size() > 0:
				if not hud.buttons["bater"].disabled:
					_pitaco_decisao = {"tipo": "bate", "carta": -1}
				elif not hud.buttons["preta"].disabled:
					_pitaco_decisao = {"tipo": "preta", "carta": -1}
				elif four_open and not _melhor_four(0).is_empty():
					_pitaco_decisao = {"tipo": "four", "carta": -1}
				else:
					_pitaco_decisao = {"tipo": "joga", "carta": hand[Rules.best_discard(hand, taken_from_trash)]}
		dec = _pitaco_decisao
		if not dec.is_empty():
			chave = "%s:%d:%s" % [dec.tipo, dec.carta, base]
	elif falando_ok and p >= 1 and phase == Phase.BOT and current == p and _mao_conhecida(p):
		# na vez do robô do lado dele
		var hand: Array = players[p].hand
		if _junim_vez != "%d:%d" % [round_num, _turnos]:
			_junim_vez = "%d:%d" % [round_num, _turnos]
			_junim_tam0 = hand.size()
		var base := "bot:%s:%d" % [_junim_vez, hand.size() - _junim_tam0]
		if base != _pitaco_base:
			_pitaco_base = base
			_pitaco_decisao = {}
			if hand.size() == _junim_tam0:
				var lixo := top >= 0 and not (hunting and round_winner == p) and Rules.should_take_discard(hand, top)
				_pitaco_decisao = {"tipo": "bot_lixo" if lixo else "bot_monte", "carta": top if lixo else -1, "nome": players[p].name}
			elif hand.size() == _junim_tam0 + 1:
				_pitaco_decisao = {"tipo": "bot_joga", "carta": -1, "nome": players[p].name}
		dec = _pitaco_decisao
		if not dec.is_empty():
			chave = "%s:%s" % [dec.tipo, base]
	elif falando_ok and p >= 1 and _my_turn() and phase == Phase.H_DRAW and _mao_conhecida(p):
		# sua vez e ele do lado de outro: às vezes entrega o jogo dele
		var base := "leak:%d:%d" % [round_num, _turnos]
		if base != _pitaco_base:
			_pitaco_base = base
			_pitaco_decisao = _junim_entrega(p) if randf() < 0.45 else {}
		dec = _pitaco_decisao
		if not dec.is_empty():
			chave = "%s:%s" % [dec.tipo, base]
	else:
		_pitaco_base = ""
	if chave != _pitaco_chave:
		_pitaco_chave = chave
		_pitaco_pend = {}
		_apontar_ate = 0.0
		if not dec.is_empty():
			var alvo: Node3D = null
			var alvo_pos := Vector3.INF
			match str(dec.tipo):
				"lixo", "bot_lixo":
					alvo = trash_top
				"monte", "bot_monte":
					alvo = deck_top
					alvo_pos = deck_origin + Vector3(0, 0.05, 0)
				"joga":
					for n in hand_nodes:
						if is_instance_valid(n) and (n as Card3D).card_id == int(dec.carta):
							alvo = n
				_:
					if p >= 1:
						alvo = bot_roots[p]  # as cartas do robô
			_pitaco_pend = {"dec": dec, "alvo": alvo, "pos": alvo_pos}
			_pitaco_em = t + (randf_range(0.15, 0.4) if p >= 1 and phase == Phase.BOT else randf_range(0.6, 1.3))
	if not _pitaco_pend.is_empty() and t >= _pitaco_em:
		var pp := _pitaco_pend
		_pitaco_pend = {}
		_apontar_no = pp.alvo
		_apontar_pos = pp.pos
		_apontar_ate = t + (2.0 if p >= 1 and phase == Phase.BOT else 5.0)
		var d: Dictionary = pp.dec
		var f: Dictionary
		if str(d.tipo).begins_with("bot_") or d.tipo in ["quase", "naipe", "par"]:
			f = conversa.junim(d.tipo, str(d.get("nome", "")), d.get("extra", {}))
		else:
			f = conversa.pitaco(d.tipo, d.carta, _contexto_conversa())
			if modo == "treino" and p == 0:
				var ex := _explicar_treino(d)
				if ex != "":
					hud.balao_em("treino", Vector2(hud.root.size.x * 0.5, hud.root.size.y * 0.3), "Junim explica: " + ex, 9.0)
		_junim_diz(f)
	if t < _apontar_ate:
		if _apontar_no != null and is_instance_valid(_apontar_no):
			menino.apontar = _apontar_no.global_position
		elif _apontar_pos != Vector3.INF:
			menino.apontar = _apontar_pos
		else:
			menino.apontar = Vector3.INF
	else:
		menino.apontar = Vector3.INF
	# sem pitaco ele fica de olho nas cartas de quem ele ajuda
	if p == 0:
		menino.olhar_vez = Vector3(0, 0.95, 0.5) if current == 0 else Vector3(0, TABLE_Y, 0)
		menino.olhar_mesa = Vector3(0, 0.9, 0.45)
	else:
		menino.olhar_vez = (bot_roots[p] as Node3D).global_position
		menino.olhar_mesa = menino.olhar_vez


var modo := "normal"  # normal, campeonato ou treino


## Por que o Junim mandou fazer isso (modo treino).
func _explicar_treino(d: Dictionary) -> String:
	var hand: Array = players[0].hand
	var c := int(d.carta)
	match str(d.tipo):
		"lixo":
			var com := _combina_com(c, hand)
			var txt := "Pega o %s do lixo: ele combina com %s." % [Conversa.carta_texto(c), _lista_cartas(com)] if not com.is_empty() \
				else "Pega o %s do lixo: deixa tua mão mais perto de bater." % Conversa.carta_texto(c)
			return txt + " Lembra: carta do lixo não vale na preta, e no four só vale se a última do monte fizer parte."
		"monte":
			var top: int = discard[-1] if discard.size() > 0 else -1
			if top < 0:
				return "O lixo tá vazio: compra do monte."
			var com := _combina_com(top, hand)
			if com.is_empty():
				return "Compra do monte: o %s do lixo não combina com nada teu." % Conversa.carta_texto(top)
			return "Compra do monte: o %s até combina com %s, mas ajuda pouco. Do monte pode vir coisa melhor, e ainda conta pra preta e pro four." % [Conversa.carta_texto(top), _lista_cartas(com)]
		"joga":
			var resto := hand.duplicate()
			resto.erase(c)
			var com := _combina_com(c, resto)
			var prox: String = players[1].name
			if com.is_empty():
				return "Joga o %s: ele tá sozinho, não forma trinca nem sequência com nenhuma carta tua. E olha o que o %s pega do lixo pra não dar de presente." % [Conversa.carta_texto(c), prox]
			return "Joga o %s: das tuas cartas, é a que menos ajuda a fechar os 3 jogos. As outras já tão mais encaminhadas." % Conversa.carta_texto(c)
		"bate":
			return "Tu já tem os jogos completos! Toca em BATER e leva o milho do Bate."
		"preta":
			return "Tu tem uma sequência de espadas ou paus sem carta do lixo: é a PRETA! Mostra logo antes dos outros."
		"four":
			return "Tu tem as 4 cartas do mesmo valor valendo: toca em FOUR e leva o pote."
	return ""


## Cartas da mão que formam par/sequência com c.
func _combina_com(c: int, hand: Array) -> Array:
	var r: Array = []
	for h in hand:
		if h == c:
			continue
		if Rules.rank(h) == Rules.rank(c) and Rules.suit(h) != Rules.suit(c):
			r.append(h)
		elif Rules.suit(h) == Rules.suit(c) and absi(Rules.rank(h) - Rules.rank(c)) <= 2 and Rules.rank(h) != Rules.rank(c):
			r.append(h)
	return r


func _lista_cartas(l: Array) -> String:
	var n: Array = []
	for c in l.slice(0, 3):
		n.append(Conversa.carta_texto(int(c)))
	if n.size() <= 1:
		return "".join(n)
	return ", ".join(n.slice(0, n.size() - 1)) + " e " + str(n[-1])


# ---------------------------------------------------------------- campeonato

const CAMP_RODADAS := 7
const CAMP_PREMIO := 100


## Pontos da rodada no campeonato: bater 3, preta 2, four 2.
func _camp_pontuar(d: Dictionary) -> Dictionary:
	var pts: Array = perfil.camp.get("pontos", [0, 0, 0, 0])
	var ganho := [0, 0, 0, 0]
	if int(d.win) >= 0:
		ganho[int(d.win)] += 3
	for b in d.rb:
		for w in b[1]:
			ganho[int(w)] += 2
	for i in 4:
		pts[i] = int(pts[i]) + ganho[i]
	perfil.camp.pontos = pts
	perfil.camp.rodada = int(perfil.camp.get("rodada", 0)) + 1
	perfil.salvar()
	var ordem := [0, 1, 2, 3]
	ordem.sort_custom(func(a, b): return int(pts[a]) > int(pts[b]) or (int(pts[a]) == int(pts[b]) and players[a].chips > players[b].chips))
	var linhas: Array = []
	for i in ordem:
		linhas.append("%s %d%s" % [players[i].name, int(pts[i]), (" (+%d)" % ganho[i]) if ganho[i] > 0 else ""])
	return {"title": "CAMPEONATO · RODADA %d DE %d" % [perfil.camp.rodada, CAMP_RODADAS],
		"color": Color(1.0, 0.78, 0.25), "cards": [], "text": "  ·  ".join(linhas), "ordem": ordem}


func _camp_final() -> void:
	var pts: Array = perfil.camp.get("pontos", [0, 0, 0, 0])
	var ordem := [0, 1, 2, 3]
	ordem.sort_custom(func(a, b): return int(pts[a]) > int(pts[b]) or (int(pts[a]) == int(pts[b]) and players[a].chips > players[b].chips))
	var campeao: int = ordem[0]
	var corpo := "[center]"
	var medalhas := ["🥇", "🥈", "🥉", "4º"]
	for k in 4:
		corpo += "%s  [b]%s[/b] — %d pontos\n" % [medalhas[k], players[ordem[k]].name, int(pts[ordem[k]])]
	if campeao == 0:
		players[0].chips += CAMP_PREMIO
		perfil.campeonatos += 1
		_sync_perfil()
		_update_ui()
		corpo += "\n[color=#ffd24d][b]VOCÊ É O CAMPEÃO DO BAR![/b]\nLevou %d grãos e a garrafa de ouro vai pra prateleira do Chico![/color]" % CAMP_PREMIO
		Som.tocar("vitoria")
		_comentario_de("chico", "voce_ganhou")
	else:
		corpo += "\n%s é o campeão do bar! Na próxima tu pega ele." % players[campeao].name
		_comentar("ganhei", campeao)
	corpo += "[/center]"
	perfil.camp = {}
	perfil.salvar()
	_plateia_reage(campeao)
	if enfeites_bar:
		enfeites_bar.aplicar(perfil)
	hud.show_overlay("🏆 Fim do Campeonato", corpo,
		[["camp_novo", "NOVO CAMPEONATO", Color(0.72, 0.5, 0.08)], ["main_menu", "MENU", Color(0.36, 0.3, 0.26)]], 300.0)


var _junim_pede := false
var _resumo_opts: Array = []


func _pedir_milho_depois() -> void:
	var tok := token
	await wait(1.6)
	if tok == token and _junim_pede:
		_junim_diz(conversa.junim("pede_milho"))


## Você deu (ou negou) os dois grãos que o Junim pediu.
func _responder_pedido_milho(deu: bool) -> void:
	if not _junim_pede:
		return
	_junim_pede = false
	voz.parar_fala()
	if deu and players[0].chips >= 2:
		players[0].chips -= 2
		perfil.junim_milho += 2
		_sync_perfil()
		_update_ui()
		Som.tocar("milho")
		if menino:
			menino.comemorar()
	_junim_diz(conversa.junim("ganhou_milho" if deu else "mao_de_vaca"))
	hud.toast("Junim ficou feliz! (−2 grãos)" if deu else "Junim: \"Mão de vaca!\"",
		Color(1.0, 0.8, 0.3) if deu else Color(1.0, 0.5, 0.4))
	var opts := _resumo_opts.filter(func(o): return not str(o[0]).begins_with("milho_"))
	if hud._last_summary.size() == 7:
		var ls: Array = hud._last_summary
		hud.show_summary(ls[0], ls[1], ls[2], ls[3], ls[4], ls[5], opts)


func _junim_diz(f: Dictionary) -> void:
	if f.is_empty():
		return
	if perfil.voz_personagens and not voz.falando() and voz.liberar_microfone():
		_personagem_diz("menino", f.texto, f.partes)
	else:
		menino.falar(1.5)


## As cartas desse lugar são conhecidas aqui? (no online o convidado não vê a mão dos outros)
func _mao_conhecida(p: int) -> bool:
	var h: Array = players[p].hand
	return not h.is_empty() and h.all(func(c): return int(c) >= 0)


## O que o Junim conta da mão do jogador p (o jogo que ele "entrega").
func _junim_entrega(p: int) -> Dictionary:
	var h: Array = players[p].hand
	var nome: String = players[p].name
	if not Conversa.JUNIM_NOMES.has(nome):
		return {}
	var opcoes: Array = []
	if Rules.max_cover(h).cover >= 6:
		opcoes.append({"tipo": "quase", "nome": nome})
	var por_naipe := [0, 0, 0, 0]
	var por_valor := {}
	for c in h:
		por_naipe[Rules.suit(c)] += 1
		por_valor[Rules.rank(c)] = int(por_valor.get(Rules.rank(c), 0)) + 1
	for n in 4:
		if por_naipe[n] >= 4:
			opcoes.append({"tipo": "naipe", "nome": nome, "extra": {"naipe": n}})
	for v in por_valor:
		if por_valor[v] >= 2:
			opcoes.append({"tipo": "par", "nome": nome, "extra": {"valor": v}})
	if opcoes.is_empty():
		return {}
	var o: Dictionary = opcoes[randi() % opcoes.size()]
	o["carta"] = -1
	return o


## Onde o Junim fica do lado do jogador p (do lado mais longe da sua cadeira).
func _junim_pos(p: int) -> Vector3:
	if p == 0:
		return MENINO_POS
	var yaw := _yaw(p)
	var a := Basis(Vector3.UP, yaw) * MENINO_POS
	var b := Basis(Vector3.UP, yaw) * Vector3(-MENINO_POS.x, 0, MENINO_POS.z)
	return a if a.distance_to(CAM_POS) > b.distance_to(CAM_POS) else b


func _junim_olhar(p: int, pos: Vector3) -> float:
	var alvo := Vector3(0.05, 0, 0.42) if p == 0 else (bot_roots[p] as Node3D).global_position
	return atan2(pos.x - alvo.x, pos.z - alvo.z)


## Começo de rodada: escolhe do lado de quem ele vai ficar.
func _junim_rodada_nova() -> void:
	if round_num == _junim_rodada or phase == Phase.MENU or players.size() < 4:
		return
	_junim_rodada = round_num
	if modo == "treino":
		_junim_rodada_ant = round_num
		if junim_lugar != 0 or menino.position.distance_to(_junim_pos(0)) > 0.05:
			_junim_ir(0, true)
		return
	var opcoes: Array = [0, 1, 2, 3]
	if _junim_rodada_ant >= 0:
		opcoes.erase(junim_lugar)  # cada rodada do lado de um jogador diferente
	_junim_rodada_ant = round_num
	_junim_ir(opcoes[randi() % opcoes.size()], true)


## O Junim anda até o lado do jogador p (dando a volta na mesa).
func _junim_ir(p: int, anunciar := false) -> void:
	if menino == null:
		return
	var de := menino.position
	var para := _junim_pos(p)
	junim_lugar = p
	_pitaco_base = ""
	_pitaco_pend = {}
	var a0 := atan2(de.x, de.z)
	var a1 := atan2(para.x, para.z)
	var da := wrapf(a1 - a0, -PI, PI)
	var r0 := Vector2(de.x, de.z).length()
	var r1 := Vector2(para.x, para.z).length()
	var dur := 0.6 + absf(da) * 0.7
	_junim_andando = true
	var tw := create_tween()
	tw.tween_method(func(k: float):
		var ang := a0 + da * k
		var r := lerpf(r0, r1, k) + 0.5 * sin(PI * k)  # dá a volta por fora das cadeiras
		menino.position = Vector3(sin(ang) * r, absf(sin(k * PI * 2.0 * maxf(dur, 1.0) * 1.6)) * 0.03, cos(ang) * r)
		var frente := Vector3(cos(ang), 0, -sin(ang)) * signf(da)
		menino.rotation.y = lerp_angle(menino.rotation.y, atan2(-frente.x, -frente.z) if k < 0.9 else _junim_olhar(p, para), 0.25)
		, 0.0, 1.0, dur).set_trans(Tween.TRANS_SINE)
	tw.tween_callback(func():
		menino.position = para
		menino.rotation.y = _junim_olhar(p, para)
		_junim_andando = false
		if anunciar and perfil.pitaco and _junim_calado != round_num:
			if p == 0:
				_junim_diz(conversa.junim("chega_voce"))
			else:
				_junim_diz(conversa.junim("chega", str(players[p].name))))


## Você respondeu o Junim (pelo botão ou pela voz).
func _responder_junim(id: String) -> void:
	if menino == null or not perfil.pitaco:
		return
	var acao := ""
	for item in Conversa.JUNIM_RESPOSTAS:
		if item[0] == id:
			acao = item[3]
	if perfil.legendas:
		for item in Conversa.JUNIM_RESPOSTAS:
			if item[0] == id:
				hud.mostrar_legenda("Você: " + str(item[1]), 2.5)
	_pitaco_pend = {}
	_apontar_ate = 0.0
	match acao:
		"sai":
			var opcoes: Array = [1, 2, 3]
			opcoes.erase(junim_lugar)
			var nd: int = opcoes[randi() % opcoes.size()]
			var f := conversa.junim("r_" + id, str(players[nd].name))
			if f.is_empty():
				f = conversa.junim("r_sai_sem_nome")
			_junim_diz(f)
			menino.lamentar()
			var tok := token
			get_tree().create_timer(1.2).timeout.connect(func():
				if tok == token:
					_junim_ir(nd))
		"cala":
			_junim_calado = round_num
			_junim_diz(conversa.junim("r_" + id))
		_:
			if id == "desgraca" or id == "cacar":
				menino.comemorar()
			_junim_diz(conversa.junim("r_" + id))


func _mostrar_respostas_junim() -> void:
	var opts: Array = []
	for item in Conversa.JUNIM_RESPOSTAS:
		opts.append(["junim_" + str(item[0]), item[1], Color(0.45, 0.25, 0.1) if item[3] != "fica" or item[0] == "desgraca" else Color(0.2, 0.4, 0.25)])
	opts.append(["junim_fechar", "DEIXA PRA LÁ", Color(0.3, 0.28, 0.26)])
	hud.show_overlay("Responder o Junim Danado", "", opts, 10.0)


## Fim da rodada: a plateia vibra com quem ganhou; o menino comenta a sua.
func _plateia_reage(vencedor: int) -> void:
	for pe in plateia:
		if randf() < 0.5:
			(pe as Pessoa).comemorar()
	if menino == null or not perfil.pitaco:
		return
	if vencedor == 0:
		menino.comemorar()
	elif randf() < 0.6:
		menino.lamentar()
	else:
		return
	if perfil.voz_personagens and not voz.falando() and voz.liberar_microfone():
		var f := conversa.pitaco("ganhou" if vencedor == 0 else "perdeu", -1, _contexto_conversa())
		if not f.is_empty():
			_personagem_diz("menino", f.texto, f.partes)


# =================================================================== lamparinas

var _lamparinas: Array = []  # [OmniLight3D, energia, chama, posição da chama, halo]


## Lamparina de flandre: latinha com pavio e a chama acesa (a luz tremula com o fogo).
## tipo: "pendurada" (no arame em cima da mesa), "balcao" (em cima do balcão), "parede" (no prego).
func _lamparina(chama_pos: Vector3, tipo: String, energia: float, alcance: float) -> OmniLight3D:
	var _n_antes := get_child_count()
	var lata := _mat(Color(0.5, 0.48, 0.44), 0.35, 0.75)
	var fuligem := _mat(Color(0.08, 0.07, 0.06), 0.8)
	var base := chama_pos + Vector3(0, -0.1, 0)  # fundo da latinha
	_cyl(0.042, 0.046, 0.065, base + Vector3(0, 0.0325, 0), lata)       # corpo
	_cyl(0.03, 0.042, 0.012, base + Vector3(0, 0.071, 0), lata)        # tampa
	_cyl(0.008, 0.01, 0.03, base + Vector3(0, 0.09, 0), fuligem)       # bico do pavio
	_cyl(0.003, 0.003, 0.012, base + Vector3(0, 0.108, 0), _mat(Color(0.02, 0.02, 0.02), 1.0))  # pavio
	var arame := _mat(Color(0.12, 0.11, 0.1), 0.6, 0.6)
	match tipo:
		"pendurada":
			# alça de arame e o arame subindo até a viga
			for sx in [-1, 1]:
				_linha(base + Vector3(sx * 0.045, 0.05, 0), base + Vector3(0, 0.2, 0), 0.0025, arame)
			_linha(base + Vector3(0, 0.2, 0), Vector3(base.x, 2.7, base.z), 0.003, arame)
			_cyl(0.07, 0.07, 0.004, base + Vector3(0, -0.004, 0), lata)  # pratinho que apara o pingo
		"balcao":
			_cyl(0.07, 0.075, 0.008, base + Vector3(0, -0.004, 0), lata)
		"parede":
			# suporte de arame saindo da parede
			var parede := Vector3(signf(base.x) * 3.94, base.y, base.z)
			_linha(base + Vector3(0, -0.006, 0), parede + Vector3(0, -0.006, 0), 0.004, arame)
			_linha(parede + Vector3(0, -0.006, 0), parede + Vector3(0, -0.12, 0), 0.004, arame)
			_cyl(0.055, 0.055, 0.005, base + Vector3(0, -0.006, 0), lata)
	# a latinha não faz sombra (a chama fica bem em cima dela: escureceria a mesa toda)
	for i in range(_n_antes, get_child_count()):
		var mi := get_child(i) as GeometryInstance3D
		if mi:
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var chama := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(0.032, 0.07)
	chama.mesh = qm
	chama.material_override = _sh("chama", {"fase": randf() * 50.0})
	chama.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	chama.position = chama_pos + Vector3(0, 0.028, 0)
	add_child(chama)
	var halo := _quad(Vector2(0.34, 0.34), chama_pos + Vector3(0, 0.03, 0), _sh("brilho", {"cor": Color(1.0, 0.62, 0.28), "forca": 0.5}))
	halo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var luz := OmniLight3D.new()
	luz.position = chama_pos + Vector3(0, 0.05, 0)
	luz.light_color = Color(1.0, 0.7, 0.4)
	luz.light_energy = energia
	luz.omni_range = alcance
	luz.omni_attenuation = 1.0
	add_child(luz)
	_lamparinas.append([luz, energia, chama, chama.position, halo, randf() * 10.0])
	return luz


## O fogo mexe: a luz pisca de leve e a chama balança.
func _tremular_lamparinas(t: float) -> void:
	for l in _lamparinas:
		var ph: float = l[5]
		var k := 1.0 + 0.06 * sin(t * 11.0 + ph) * sin(t * 3.3 + ph * 2.0) + 0.04 * sin(t * 23.0 + ph * 3.0) \
				+ 0.03 * sin(t * 1.7 + ph)
		(l[0] as OmniLight3D).light_energy = float(l[1]) * k
		var p: Vector3 = l[3]
		(l[0] as OmniLight3D).position = p + Vector3(sin(t * 5.0 + ph) * 0.006, 0.022, cos(t * 4.0 + ph) * 0.006)
		(l[4] as MeshInstance3D).scale = Vector3.ONE * (0.9 + (k - 1.0) * 2.5)


# =================================================================== o radinho do balcão

const MUSICAS := "res://assets/musica/"
var _radio_no: Node3D
var _radio_faixas: Array = []


## Todas as músicas da pasta do rádio (no APK só ficam os .import, por isso tira o sufixo).
static func listar_musicas() -> Array:
	var r: Array = []
	var dir := DirAccess.open(MUSICAS)
	if dir == null:
		return r
	for f in dir.get_files():
		var nome := f.trim_suffix(".import")
		if nome.get_extension().to_lower() in ["mp3", "ogg", "wav"] and not r.has(MUSICAS + nome):
			r.append(MUSICAS + nome)
	r.sort()
	return r


func _carregar_faixa(caminho: String) -> AudioStream:
	var st = load(caminho) if ResourceLoader.exists(caminho) else null
	if st is AudioStreamMP3:
		(st as AudioStreamMP3).loop = _radio_faixas.size() <= 1
	elif st is AudioStreamOggVorbis:
		(st as AudioStreamOggVorbis).loop = _radio_faixas.size() <= 1
	return st


## Toque no radinho: passa pra próxima música (e liga, se tava desligado).
func _trocar_faixa(avisar := true) -> void:
	if _radio_faixas.is_empty():
		if avisar:
			hud.toast("O rádio tá sem música", Color(1.0, 0.7, 0.4))
		return
	perfil.radio_faixa = (perfil.radio_faixa + (1 if _radio_faixas.size() > 1 or not avisar else 0)) % _radio_faixas.size()
	if avisar and not perfil.radio:
		perfil.radio = true
	perfil.salvar()
	_radio_som.stream = _carregar_faixa(_radio_faixas[perfil.radio_faixa])
	_radio_som.play()
	if avisar:
		Som.tocar("clique")
		var nome := str(_radio_faixas[perfil.radio_faixa]).get_file().get_basename().replace("_", " ")
		hud.toast("📻 Faixa %d de %d: %s" % [perfil.radio_faixa + 1, _radio_faixas.size(), nome], Color(1.0, 0.85, 0.5))


func _toque_no_radio(o: Vector3, d: Vector3) -> bool:
	var c := _radio_no.global_position + Vector3(0, 0.09, 0)
	var t := (c - o).dot(d)
	if t < 0.0:
		return false
	return (o + d * t).distance_to(c) < 0.22
var _radio_som: AudioStreamPlayer3D
var _radio_caixa: StandardMaterial3D
var enfeites_bar: EnfeitesBar
var passeio: Passeio
var _radio_luz: MeshInstance3D


## Radinho de pilha em cima do balcão, tocando a música do jogador sem parar.
func _radio(pos: Vector3) -> void:
	var r := Node3D.new()
	r.position = pos
	r.rotation.y = 0.35
	add_child(r)
	var caixa := _mat(Color(0.45, 0.08, 0.06), 0.45, 0.1)
	_radio_caixa = caixa
	var preto := _mat(Color(0.06, 0.06, 0.06), 0.6)
	var cromo := _mat(Color(0.8, 0.8, 0.82), 0.2, 0.9)
	_box(Vector3(0.27, 0.15, 0.085), Vector3(0, 0.075, 0), caixa, r)
	_box(Vector3(0.24, 0.12, 0.004), Vector3(0, 0.075, 0.043), _mat(Color(0.75, 0.72, 0.65), 0.5, 0.3), r)  # frente
	# alto-falante (grade de furinhos)
	var grade := _cyl(0.048, 0.048, 0.006, Vector3(-0.055, 0.072, 0.045), preto, r)
	grade.rotation.x = PI / 2
	for i in 5:
		_box(Vector3(0.09, 0.004, 0.003), Vector3(-0.055, 0.052 + i * 0.01, 0.0495), _mat(Color(0.3, 0.3, 0.3), 0.5, 0.5), r)
	# mostrador da estação (aceso) e os botões
	var dial := _mat(Color(0.95, 0.78, 0.4), 0.4)
	dial.emission_enabled = true
	dial.emission = Color(1.0, 0.7, 0.3)
	dial.emission_energy_multiplier = 0.8
	_radio_luz = _box(Vector3(0.09, 0.03, 0.004), Vector3(0.065, 0.1, 0.046), dial, r)
	_box(Vector3(0.003, 0.026, 0.002), Vector3(0.07, 0.1, 0.049), _mat(Color(0.8, 0.1, 0.05), 0.5), r)  # ponteiro na 103,9
	for x in [0.04, 0.09]:
		var b := _cyl(0.013, 0.013, 0.014, Vector3(x, 0.05, 0.05), cromo, r)
		b.rotation.x = PI / 2
	# alça e antena
	_box(Vector3(0.2, 0.012, 0.02), Vector3(0, 0.185, 0), preto, r)
	for sx in [-1, 1]:
		_box(Vector3(0.012, 0.04, 0.02), Vector3(sx * 0.094, 0.165, 0), preto, r)
	var ant := _cyl(0.0025, 0.0025, 0.34, Vector3(0.11, 0.3, -0.03), cromo, r)
	ant.rotation.z = -0.45
	_sombra_chao(Vector3(pos.x, 1.052, pos.z), Vector2(0.34, 0.16), 0.5, true, 0.35)
	# o som sai do radinho
	if AudioServer.get_bus_index("Radio") < 0:
		AudioServer.add_bus()
		var bus := AudioServer.bus_count - 1
		AudioServer.set_bus_name(bus, "Radio")
		AudioServer.set_bus_send(bus, "Master")
		var hp := AudioEffectHighPassFilter.new()
		hp.cutoff_hz = 160.0
		AudioServer.add_bus_effect(bus, hp)
		var lp := AudioEffectLowPassFilter.new()
		lp.cutoff_hz = 6500.0
		AudioServer.add_bus_effect(bus, lp)
	_radio_som = AudioStreamPlayer3D.new()
	_radio_no = r
	_radio_faixas = listar_musicas()
	if not _radio_faixas.is_empty():
		_radio_som.stream = _carregar_faixa(_radio_faixas[clampi(perfil.radio_faixa if perfil else 0, 0, _radio_faixas.size() - 1)])
	_radio_som.finished.connect(func():
		if _radio_faixas.size() > 1:
			_trocar_faixa(false)
		elif _radio_som.stream:
			_radio_som.play())
	_radio_som.bus = "Radio"
	_radio_som.unit_size = 2.6
	_radio_som.max_db = 0.0
	_radio_som.volume_db = -6.0
	_radio_som.position = Vector3(0, 0.08, 0.05)
	_radio_som.process_mode = Node.PROCESS_MODE_ALWAYS
	r.add_child(_radio_som)


## Liga/desliga pela configuração e abaixa o volume quando alguém fala ou o microfone escuta.
func _animar_radio(delta: float) -> void:
	if _radio_som == null or _radio_som.stream == null:
		return
	var ligado := perfil != null and perfil.radio
	if ligado and not _radio_som.playing:
		_radio_som.play()
	elif not ligado and _radio_som.playing:
		_radio_som.stop()
	if _radio_luz:
		_radio_luz.visible = ligado
	var baixo := voz != null and (voz.falando() or voz.conversa_ligada)
	var alvo := -17.0 if baixo else -6.0
	_radio_som.volume_db = move_toward(_radio_som.volume_db, alvo, delta * 24.0)
