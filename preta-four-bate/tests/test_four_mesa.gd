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
		# o caso da 1ª foto: mesa 2♣ 3♣ 4♣ 5♣, mão A♣ 6♣ J♦, 5♣ do lixo, última compra do monte
		pl.melds = [[c(2, 3), c(3, 3), c(4, 3), c(5, 3)]]
		pl.hand = [c(14, 3), c(6, 3), c(11, 2)]
		pl.from_trash = {c(5, 3): true}
		pl.ult_lixo = false
		pl.ult_carta = c(14, 3)  # o A♣ comprado do monte fecha o four
		var b: Dictionary = game._melhor_four(0)
		checa("jogo de 4 da mesa (com 1 do lixo) + compra do monte = four", not b.is_empty() and b.has("meld"))
		if not b.is_empty():
			print("    four: ", game._cards_text(b.cards), " mão: ", game._cards_text(b.mao))
		# o caso da 2ª foto: Q♣ Q♦ do lixo, Q♥ Q♠ novas
		pl.melds = []
		pl.hand = [c(12, 3), c(12, 2), c(12, 1), c(12, 0), c(3, 0)]
		pl.from_trash = {c(12, 3): true, c(12, 2): true}
		pl.ult_lixo = false
		pl.ult_carta = c(12, 0)
		checa("QQQQ com 2 do lixo, última compra do monte: vale", not game._melhor_four(0).is_empty())
		pl.ult_lixo = true
		checa("QQQQ com 2 do lixo, última compra do lixo: não vale", game._melhor_four(0).is_empty())
		print("    motivo: ", game._four_motivo(0, game._melhor_four(0, true).cards))
		pl.from_trash = {c(12, 3): true, c(12, 2): true, c(12, 1): true}
		pl.ult_lixo = false
		checa("3 do lixo + última do monte: vale", not game._melhor_four(0).is_empty())
		pl.from_trash = {c(12, 3): true, c(12, 2): true, c(12, 1): true, c(12, 0): true}
		checa("as 4 do lixo: não vale", game._melhor_four(0).is_empty())
		pl.from_trash = {}
		pl.ult_lixo = true
		checa("4 cartas novas: vale mesmo se a última foi do lixo", not game._melhor_four(0).is_empty())
		# jogo de 3 + carta da mão
		pl.melds = [[c(9, 1), c(9, 2), c(9, 3)]]
		pl.hand = [c(9, 0), c(2, 2)]
		pl.ult_lixo = false
		b = game._melhor_four(0)
		checa("trinca de 9 na mesa + 9♠ = four", not b.is_empty() and b.mao == [c(9, 0)])
		# usar o four: as cartas da mão vão pro jogo da mesa
		pl.melds = [[c(2, 3), c(3, 3), c(4, 3), c(5, 3)]]
		pl.hand = [c(14, 3), c(6, 3), c(11, 2)]
		pl.from_trash = {c(5, 3): true}
		pl.ult_carta = c(14, 3)
		b = game._melhor_four(0)
		game._usar_four(0, b)
		print("    mesa depois: ", game._cards_text(pl.melds[0]), " mão: ", game._cards_text(pl.hand))
		checa("depois do four: as cartas da mão foram pra mesa", pl.melds[0].size() >= 5)
		# o exemplo do jogador: 7♥ 7♠ 7♦ na mão, pega 7♣ do lixo -> não vale;
		# compra K♦ do monte -> ainda não; compra outro 7♥ do monte -> vale
		pl.melds = []
		pl.hand = [c(7, 1), c(7, 0), c(7, 2), c(7, 3), c(3, 2)]
		pl.from_trash = {c(7, 3): true}
		pl.ult_lixo = true
		pl.ult_carta = c(7, 3)
		checa("7♥ 7♠ 7♦ + 7♣ do lixo: não vale", game._melhor_four(0).is_empty())
		pl.hand.append(c(13, 2))
		pl.ult_lixo = false
		pl.ult_carta = c(13, 2)
		checa("comprou K♦ do monte (não fecha o four): ainda não vale", game._melhor_four(0).is_empty())
		print("    motivo: ", game._four_motivo(0, game._melhor_four(0, true).cards))
		pl.hand.append(c(7, 1) + 52)
		pl.ult_carta = c(7, 1) + 52
		b = game._melhor_four(0)
		checa("comprou outro 7♥ do monte: agora vale", not b.is_empty() and b.cards.has(c(7, 1) + 52))
		print("FALHAS: ", falhas)
		return true
	return false
