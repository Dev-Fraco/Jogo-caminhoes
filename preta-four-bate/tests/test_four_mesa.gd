extends SceneTree
## Four usando jogo já baixado na mesa (o bug da caça: jogo de 4 com carta do lixo
## + carta nova na mão não era visto como four).
var game
var f := 0
var falhas := 0

func c(r: int, naipe: int) -> int:  # naipe: 0 espadas, 1 copas, 2 ouros, 3 paus; r 2..14
	return naipe * 13 + (r - 2)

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
		game._on_menu_jogar()
	if f == 300:
		var pl: Dictionary = game.players[0]
		# o caso da foto: mesa 2♣ 3♣ 4♣ 5♣, mão A♣ 6♣ J♦
		pl.melds = [[c(2, 3), c(3, 3), c(4, 3), c(5, 3)]]
		pl.hand = [c(14, 3), c(6, 3), c(11, 2)]
		pl.from_trash = {c(5, 3): true}
		var b: Dictionary = game._melhor_four(0)
		checa("5♣ do lixo: A♣ 2♣ 3♣ 4♣ é four", not b.is_empty() and b.has("meld"))
		if not b.is_empty():
			print("    four: ", game._cards_text(b.cards), " mão: ", game._cards_text(b.mao))
		pl.from_trash = {c(3, 3): true}
		checa("3♣ do lixo: não tem 4 novas seguidas, sem four", game._melhor_four(0).is_empty())
		checa("3♣ do lixo: mas existe four se ignorar o lixo (pra explicar)", not game._melhor_four(0, true).is_empty())
		pl.from_trash = {}
		b = game._melhor_four(0)
		checa("sem lixo: acha o four mais alto (3♣ 4♣ 5♣ 6♣)", not b.is_empty() and int(b.valor) == 6)
		# jogo de 3 + carta da mão continua valendo
		pl.melds = [[c(9, 1), c(9, 2), c(9, 3)]]
		pl.hand = [c(9, 0), c(2, 2)]
		b = game._melhor_four(0)
		checa("trinca de 9 + 9♠ = four", not b.is_empty() and b.mao == [c(9, 0)])
		# quadra com carta do lixo + uma nova do mesmo valor (dois baralhos)
		pl.melds = [[c(7, 0), c(7, 1), c(7, 2), c(7, 3)]]
		pl.hand = [c(7, 3) + 52]
		pl.from_trash = {c(7, 3): true}
		checa("7 7 7 7(lixo) + 7♣ novo = four", not game._melhor_four(0).is_empty())
		# usar o four: as cartas da mão vão pro jogo da mesa
		pl.melds = [[c(2, 3), c(3, 3), c(4, 3), c(5, 3)]]
		pl.hand = [c(14, 3), c(6, 3), c(11, 2)]
		pl.from_trash = {c(5, 3): true}
		b = game._melhor_four(0)
		game._usar_four(0, b)
		print("    mesa depois: ", game._cards_text(pl.melds[0]), " mão: ", game._cards_text(pl.hand))
		checa("depois do four: A♣ foi pra mesa", pl.melds[0].size() == 5 and not pl.hand.has(c(14, 3)))
		print("FALHAS: ", falhas)
		return true
	return false
