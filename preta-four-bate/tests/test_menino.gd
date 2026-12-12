extends SceneTree
## O menino do pitaco: na sua vez ele fala e aponta a carta (do lixo, do monte ou da mão).
var game
var f := 0
var falhas := 0
var fases := {}
var visto := -1
var em := 0.0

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
	if fases.size() >= 2:
		var fl: Dictionary = game.conversa.pitaco("joga", 5)
		checa("fala do pitaco tem a carta", str(fl.texto).find("sete de ouros") >= 0 or str(fl.texto).find("oh") >= 0)
		var sem_audio := 0
		for tipo in Conversa.PITACOS:
			for c in [-1, 7, 51]:
				var fx: Dictionary = game.conversa.pitaco(tipo, c)
				for p in fx.get("partes", []):
					if not ResourceLoader.exists(Conversa.arquivo("menino", p)):
						sem_audio += 1
						print("    sem áudio: ", p)
		checa("todas as falas do menino têm voz", sem_audio == 0)
		print("FALHAS: ", falhas)
		return true
	return f > 200000
