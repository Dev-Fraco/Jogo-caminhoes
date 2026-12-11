extends SceneTree
## Teste de justiça: o embaralhamento não favorece nenhum lugar da mesa.
## Distribui milhares de rodadas do jeito do jogo (9 cartas pra cada, uma por vez, em sentido horário)
## e compara, por lugar: chance de vir com preta, com four, jogos prontos e cartas altas.
## Rodar: godot --headless --path . -s tests/test_justica.gd

const N := 4000

func _initialize() -> void:
	var preta := [0, 0, 0, 0]
	var four := [0, 0, 0, 0]
	var cobertura := [0.0, 0.0, 0.0, 0.0]
	var altas := [0.0, 0.0, 0.0, 0.0]
	var pos_carta := {}  # quantas vezes a carta 0 caiu em cada lugar
	for k in N:
		var deck := Rules.new_deck()
		var hands := [[], [], [], []]
		for c in Rules.HAND_SIZE:
			for j in 4:
				hands[j].append(deck.pop_back())
		for j in 4:
			var h: Array = hands[j]
			if not Rules.best_preta(h).is_empty():
				preta[j] += 1
			if not Rules.best_four(h).is_empty():
				four[j] += 1
			cobertura[j] += Rules.max_cover(h).cover
			for id in h:
				if Rules.rank(id) >= 11:
					altas[j] += 1
				if id % 52 == 12:
					pos_carta[j] = pos_carta.get(j, 0) + 1
	var falhas := 0
	print("Lugar | preta% | four% | cartas em jogos | cartas altas (J-A) | ás de espadas")
	for j in 4:
		print("  %d   | %5.2f  | %5.2f | %5.3f           | %5.3f              | %d" % [j,
			100.0 * preta[j] / N, 100.0 * four[j] / N, cobertura[j] / N, altas[j] / N, pos_carta.get(j, 0)])
	# Cartas altas: média esperada 9 * 16/52 = 2.769
	for j in 4:
		if absf(altas[j] / N - 9.0 * 16.0 / 52.0) > 0.08:
			print("FALHA: lugar %d com cartas altas fora do esperado" % j)
			falhas += 1
	var pm: float = (preta[0] + preta[1] + preta[2] + preta[3]) / 4.0
	var fm: float = (four[0] + four[1] + four[2] + four[3]) / 4.0
	var cm: float = (cobertura[0] + cobertura[1] + cobertura[2] + cobertura[3]) / 4.0
	for j in 4:
		# tolerância de ~4 desvios padrão
		if absf(preta[j] - pm) > 4.0 * sqrt(pm) + 5:
			print("FALHA: preta desigual no lugar %d" % j)
			falhas += 1
		if absf(four[j] - fm) > 4.0 * sqrt(fm) + 5:
			print("FALHA: four desigual no lugar %d" % j)
			falhas += 1
		if absf(cobertura[j] - cm) / N > 0.12:
			print("FALHA: jogos prontos desiguais no lugar %d" % j)
			falhas += 1
	print("FALHAS: ", falhas)
	quit(1 if falhas > 0 else 0)
