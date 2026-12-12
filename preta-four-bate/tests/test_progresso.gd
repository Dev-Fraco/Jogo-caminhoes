extends SceneTree
## v3.1: personalidade dos robôs, campeonato, conquistas, loja, estatísticas e falas novas.
var game
var f := 0
var falhas := 0

func checa(nome: String, cond: bool) -> void:
	print(("OK  " if cond else "XX  ") + nome)
	if not cond:
		falhas += 1

func c(r: int, naipe: int) -> int:  # naipe: 0 espadas, 1 copas, 2 ouros, 3 paus; r 2..14
	return naipe * 13 + (r - 2)

func _initialize() -> void:
	game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)

func _process(_d: float) -> bool:
	f += 1
	if f == 5:
		_regras()
		_perfil()
		_falas()
		game.menu.modo = "campeonato"
		game.perfil.camp = {}
		game.perfil.milho = 200
		game._on_menu_jogar()
	if f == 60:
		_campeonato()
		print("FALHAS: %d" % falhas)
		return true
	return false


func _regras() -> void:
	# o próximo pegou o 9 de copas do lixo: o 9 de ouros (mesmo valor) e o 10 de copas são perigosos
	var pegou := [c(9, 1)]
	checa("mesmo valor do que ele pegou é perigoso", Rules.perigo_carta(c(9, 2), pegou, []) >= 3.0)
	checa("vizinho de naipe do que ele pegou é perigoso", Rules.perigo_carta(c(10, 1), pegou, []) > 0.0)
	checa("carta sem nada a ver não é perigosa", Rules.perigo_carta(c(3, 3), pegou, []) == 0.0)
	checa("carta que encaixa no jogo baixado é perigosa", Rules.perigo_carta(c(5, 0), [], [[c(5, 1), c(5, 2), c(5, 3)]]) >= 4.0)
	# mão com duas cartas soltas iguais em valor de jogo: sem perigo joga uma, com perigo segura a perigosa
	var mao := [c(2, 0), c(3, 0), c(4, 0), c(8, 1), c(8, 2), c(8, 3), c(11, 1), c(12, 1), c(13, 1), c(9, 2)]
	var solta := mao.find(c(9, 2))
	var perigo := {c(9, 2): 30.0}
	var i := Rules.best_discard(mao, -1, perigo)
	checa("robô defensivo não solta a carta que o próximo quer", i != solta)
	checa("margem menor pega mais do lixo", Rules.should_take_discard([c(2, 0), c(5, 1), c(9, 2), c(12, 3), c(7, 0), c(10, 1), c(13, 2), c(3, 3), c(6, 1)], c(6, 0), -100.0))
	checa("personalidades: Raimundo arrisca mais que o Zé",
		float(game.PERSONALIDADE.raimundo.margem) < float(game.PERSONALIDADE.ze.margem))
	checa("Zé é o mais defensivo", float(game.PERSONALIDADE.ze.defesa) > float(game.PERSONALIDADE.chico.defesa))


func _perfil() -> void:
	var p := Perfil.new()
	checa("9 conquistas, cada uma com enfeite", p.conquistas().size() == 9 and p.conquistas().all(func(q): return q.size() == 4))
	checa("enfeite padrão é o de graça", p.enfeite("verso") == "verso_azul" and p.enfeite("toalha") == "toalha_nenhuma")
	checa("enfeite pago não vem de graça", not p.tem_enfeite("toalha_chita"))
	p.comprados["toalha_chita"] = true
	p.usando["toalha"] = "toalha_chita"
	checa("comprou e usa", p.tem_enfeite("toalha_chita") and p.enfeite("toalha") == "toalha_chita")
	p.registrar_bot("Chico", false, 1, true)
	p.registrar_bot("Chico", true, 1, false)
	checa("placar contra o robô", int(p.bots.Chico.voce) == 1 and int(p.bots.Chico.ganhas) == 1)


func _falas() -> void:
	var cv = game.conversa
	for t in ["pede_milho", "ganhou_milho", "mao_de_vaca"]:
		checa("Junim tem fala '%s'" % t, not cv.junim(t).is_empty())
	for ev in ["pegou_teu", "pegou_lixo", "levou_meu"]:
		for q in ["chico", "ze", "raimundo"]:
			checa("provocação %s de %s" % [ev, q], not cv.comentario(ev, q, {}).is_empty())


func _campeonato() -> void:
	checa("campeonato começou", game.modo == "campeonato" and not game.perfil.camp.is_empty())
	game.perfil.camp = {"rodada": 0, "pontos": [0, 0, 0, 0]}
	var fx: Dictionary = game._camp_pontuar({"win": 2, "rb": [["preta", [2], [], 10], ["four", [0, 1], [], 4]]})
	var pts: Array = game.perfil.camp.pontos
	checa("bater 3 + preta 2 = 5 pro Zé", int(pts[2]) == 5)
	checa("four dividido dá 2 pra cada", int(pts[0]) == 2 and int(pts[1]) == 2 and int(pts[3]) == 0)
	checa("rodada contada", int(game.perfil.camp.rodada) == 1)
	checa("líder na frente da tabela", int(fx.ordem[0]) == 2)
	var milho0: int = game.players[0].chips
	var titulos: int = game.perfil.campeonatos
	game.perfil.camp = {"rodada": 7, "pontos": [21, 3, 5, 9]}
	game._camp_final()
	checa("campeão leva 100 grãos", game.players[0].chips == milho0 + game.CAMP_PREMIO)
	checa("título contado e campeonato fechado", game.perfil.campeonatos == titulos + 1 and game.perfil.camp.is_empty())
	checa("conquista Campeão do bar", game.perfil.tem_conquista("Campeão do bar"))
	checa("garrafa de ouro no bar", game.enfeites_bar._feitos.has("Campeão do bar"))
	# modo treino: explicação
	game.modo = "treino"
	game.players[0].hand = [c(2, 0), c(3, 0), c(9, 1)]
	var ex: String = game._explicar_treino({"tipo": "joga", "carta": c(9, 1)})
	checa("treino explica o descarte", ex.find("Joga o") >= 0)
	game.modo = "normal"
