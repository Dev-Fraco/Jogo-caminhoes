extends SceneTree
## ALL IN na preta: divisão em potes (ninguém ganha de outro mais do que apostou).
var game
var f := 0
var falhas := 0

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
	if f == 200:
		# 0 all in com 40, 1 pagou 40, 2 correu (3 parados), 3 pagou com o que tinha (12)
		game.preta_stakes = {0: 40, 1: 40, 2: 3, 3: 12}
		var d: Dictionary = game._dividir_preta([3])
		print("    ganha o 3: ", d)
		checa("quem pagou só 12 leva 12 de cada (12+12+3+12=39)", int(d.get(3, 0)) == 39)
		checa("o resto (28+28) volta pros donos", int(d.get(0, 0)) == 28 and int(d.get(1, 0)) == 28)
		checa("quem correu não recebe nada", not d.has(2))
		d = game._dividir_preta([0])
		checa("all in ganha tudo (95)", int(d.get(0, 0)) == 95 and d.size() == 1)
		d = game._dividir_preta([0, 1])
		checa("empate divide tudo (95)", int(d.get(0, 0)) + int(d.get(1, 0)) == 95 and absi(int(d.get(0, 0)) - int(d.get(1, 0))) <= 1)
		var soma := 0
		for k in d:
			soma += int(d[k])
		checa("nada some", soma == 95)
		# sem all in fica como era: 3 cada
		game.preta_stakes = {0: 3, 1: 3, 2: 3}
		d = game._dividir_preta([2])
		checa("preta normal: 9 pro vencedor", int(d.get(2, 0)) == 9 and d.size() == 1)
		# preta não sai: devolve tudo
		var antes: Array = game.players.map(func(x): return x.chips)
		game.preta_stakes = {0: 40, 2: 3}
		game.preta_bettors = [0]
		game.pot_preta = 43
		game.preta_open = true
		game._settle_preta()
		checa("sem preta: devolve 40 e 3", game.players[0].chips == antes[0] + 40 and game.players[2].chips == antes[2] + 3)
		print("FALHAS: ", falhas)
		return true
	return false
