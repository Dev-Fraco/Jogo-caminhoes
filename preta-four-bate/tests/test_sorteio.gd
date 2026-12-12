extends SceneTree
## O monte não tem ordem pronta: cada carta é sorteada na hora em que sai.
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
	if f < 3:
		return false
	# o sorteio de 0 a 9 sai por igual
	var cont := []
	cont.resize(10)
	cont.fill(0)
	var N := 50000
	for i in N:
		cont[game._aleatorio(10)] += 1
	var ok := true
	for c in cont:
		if absf(c - N / 10.0) > N / 10.0 * 0.06:
			ok = false
	print("    0..9: ", cont)
	checa("sorteio sem viés (cada número ~10%)", ok)
	# o mesmo monte, na mesma ordem, dá cartas diferentes a cada vez: a ordem do array não decide nada
	var iguais := 0
	var primeira := {}
	for k in 2000:
		game.deck = Rules.baralho_da_caixa()
		game.deck_order = []
		var a: int = game._tirar_do_monte()
		primeira[a] = true
		var b: int = game._tirar_do_monte()
		if a == 103 and b == 102:
			iguais += 1
	checa("a carta de cima do monte não é a que sai (%d vezes saiu a de cima)" % iguais, iguais < 5)
	checa("a primeira carta varia por todo o baralho (%d cartas diferentes)" % primeira.size(), primeira.size() > 95)
	# tirar tudo: as 104, cada uma uma vez
	game.deck = Rules.baralho_da_caixa()
	var todas := []
	for k in 104:
		todas.append(game._tirar_do_monte())
	todas.sort()
	checa("tirando o monte todo saem as 104 cartas, uma vez cada", todas == Rules.baralho_da_caixa() and game.deck.is_empty())
	checa("monte vazio devolve -1", game._tirar_do_monte() == -1)
	print("FALHAS: ", falhas)
	return true
