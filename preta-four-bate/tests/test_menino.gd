extends SceneTree
## O menino do pitaco: na sua vez ele fala e aponta a carta (do lixo, do monte ou da mão).
var game
var f := 0
var falhas := 0
var fases := {}
var visto := -1
var em := 0.0
var saiu_em := 0

func checa(nome: String, cond: bool) -> void:
	print(("OK  " if cond else "XX  ") + nome)
	if not cond:
		falhas += 1

func _initialize() -> void:
	game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)

func _process(_d: float) -> bool:
	f += 1
	if f == 5:
		game.perfil.pitaco = true
		Engine.time_scale = 4.0
		game._on_menu_jogar()
	if game.phase == game.Phase.DEAL_WAIT:
		game._on_action("deck")
	if f > 5 and fases.size() < 2:
		# a primeira parte testa o Junim do seu lado
		game._junim_rodada = game.round_num
		game.junim_lugar = 0
		game._junim_rodada_ant = 0
	if game._my_turn() and visto != game.phase and f > 100:
		visto = game.phase
		em = game._t_cena
	if em > 0.0 and game._t_cena > em + 2.2:
		var m: Pessoa = game.menino
		var chave: String = game._pitaco_chave
		print("    fase ", visto, " pitaco ", chave, " aponta ", m.apontar)
		checa("tem pitaco na fase %d" % visto, chave != "")
		checa("está apontando na fase %d" % visto, m.apontar != Vector3.INF)
		if visto == game.Phase.H_DISCARD and chave.begins_with("joga"):
			var id := int(chave.split(":")[1])
			var no: Node3D = null
			for n in game.hand_nodes:
				if n.card_id == id:
					no = n
			checa("aponta pra carta sugerida", no != null and no.global_position.distance_to(m.apontar) < 0.01)
			checa("a carta sugerida está na mão", game.players[0].hand.has(id))
		fases[visto] = true
		em = 0.0
		if visto == game.Phase.H_DRAW:
			game._on_action("deck")
	if fases.size() == 2:
		var fl: Dictionary = game.conversa.pitaco("joga", 5)
		checa("fala do pitaco tem a carta", str(fl.texto).find(game.conversa.carta_texto(5)) >= 0 or str(fl.texto).find("oh") >= 0)
		var sem_audio := 0
		for tipo in Conversa.PITACOS:
			for c in [-1, 7, 51]:
				var fx: Dictionary = game.conversa.pitaco(tipo, c)
				for p in fx.get("partes", []):
					if not ResourceLoader.exists(Conversa.arquivo("menino", p)):
						sem_audio += 1
						print("    sem áudio: ", p)
		checa("todas as falas do menino têm voz", sem_audio == 0)
		var falta := 0
		for l in Conversa._junim_todas():
			for p in Conversa.partes(l, "menino"):
				if not ResourceLoader.exists(Conversa.arquivo("menino", p)):
					falta += 1
					print("    sem áudio: ", p)
		checa("todas as falas do Junim (com os nomes) têm voz", falta == 0)
		for par in [["Vai pra lá, peste!", "peste"], ["Vai entregar o jogo de outro, abençoado", "entrega"],
				["Ô menino danado da desgraça", "desgraca"], ["te aquieta menino buliçoso", "aquieta"],
				["sai daqui xexelento", "xexelento"], ["valeu Junim", "valeu"], ["Chico, conta uma piada", ""],
				["qual carta eu descarto?", ""]]:
			checa("'%s' -> '%s'" % par, Conversa.junim_resposta(par[0]) == par[1])
		# entregando o jogo: mão do Chico com 4 copas e par de reis
		game.players[1].hand = [13 + 0, 13 + 3, 13 + 5, 13 + 9, 11, 37, 2, 28, 46]
		var e: Dictionary = game._junim_entrega(1)
		print("    entrega: ", e)
		checa("Junim entrega alguma coisa do Chico", not e.is_empty())
		var fe: Dictionary = game.conversa.junim(e.tipo, "Chico", e.get("extra", {}))
		print("    ", fe.get("texto", ""))
		checa("fala da entrega tem o Chico", str(fe.get("texto", "")).find("Chico") >= 0)
		for q in range(1, 4):
			var pos: Vector3 = game._junim_pos(q)
			var longe := true
			for c in range(1, 4):
				if Vector2(pos.x, pos.z).distance_to(Vector2(game.SEAT_DIRS[c].x, game.SEAT_DIRS[c].z) * 0.8) < 0.33:
					longe = false
			checa("lugar do Junim do lado do %d não bate nas cadeiras %s" % [q, pos], longe and Vector2(pos.x, pos.z).length() > 0.6)
		game._responder_junim("peste")
		saiu_em = f
		fases[99] = true
	if saiu_em > 0 and f == saiu_em + 1:
		pass
	if saiu_em > 0 and game._t_cena > 0 and f > saiu_em + 10 and not game._junim_andando and game.junim_lugar != 0:
		checa("depois do 'vai pra lá, peste' ele foi pro lado de outro (%d)" % game.junim_lugar, game.junim_lugar >= 1)
		checa("e chegou lá", game.menino.position.distance_to(game._junim_pos(game.junim_lugar)) < 0.01)
		print("FALHAS: ", falhas)
		return true
	return f > 200000
