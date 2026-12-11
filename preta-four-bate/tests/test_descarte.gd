extends SceneTree
## Os robôs jogam no lixo as cartas que VOCÊ precisa mais do que o acaso?
## Simula milhares de voltas com a mesma IA do jogo. Pra cada descarte de um robô, vê se a carta
## serve pra mão do jogador 0 (o mesmo critério que faria ele pegar do lixo) e compara com:
##   - uma carta qualquer da mão daquele robô (descarte às cegas)
##   - uma carta qualquer do monte (puxar no escuro)
## Se os robôs estivessem "entregando" cartas pra você, o primeiro número seria bem maior.
## Rodar: godot --headless --path . -s tests/test_descarte.gd

const JOGOS := 60
const VOLTAS := 6

func _serve(h0: Array, c: int) -> bool:
	return Rules.should_take_discard(h0, c)

func _initialize() -> void:
	var desc := 0
	var desc_serve := 0
	var mao_serve := 0.0
	var monte_serve := 0.0
	for g in JOGOS:
		var deck := Rules.new_deck()
		var hands := [[], [], [], []]
		for k in Rules.HAND_SIZE:
			for j in 4:
				hands[j].append(deck.pop_back())
		var lixo: Array = [deck.pop_back()]
		for v in VOLTAS:
			for p in 4:
				if deck.size() < 5:
					break
				var h: Array = hands[p]
				var took := -1
				if Rules.should_take_discard(h, lixo[-1]):
					took = lixo.pop_back()
					h.append(took)
				else:
					h.append(deck.pop_back())
				var i := Rules.best_discard(h, took)
				var c: int = h[i]
				h.remove_at(i)
				lixo.append(c)
				if p != 0:
					desc += 1
					var h0: Array = hands[0]
					if _serve(h0, c):
						desc_serve += 1
					# referência 1: uma carta qualquer da mão do robô
					var n := 0
					for x in h:
						if _serve(h0, x):
							n += 1
					mao_serve += float(n + (1 if _serve(h0, c) else 0)) / (h.size() + 1)
					# referência 2: uma carta qualquer do monte
					var m := 0
					var amostra := mini(deck.size(), 6)
					for t in amostra:
						if _serve(h0, deck[deck.size() - 1 - t]):
							m += 1
					monte_serve += float(m) / maxi(amostra, 1)
	var r_desc := 100.0 * desc_serve / desc
	var r_mao := 100.0 * mao_serve / desc
	var r_monte := 100.0 * monte_serve / desc
	print("Descartes dos robôs analisados: ", desc)
	print("Descarte do robô serve pra você:     %5.2f%%" % r_desc)
	print("Carta qualquer da mão do robô serve: %5.2f%%" % r_mao)
	print("Carta qualquer do monte serve:       %5.2f%%" % r_monte)
	var ok := r_desc <= r_mao * 1.25 + 1.0 and r_desc <= r_monte * 1.25 + 1.0
	print("RESULTADO: ", "sem favorecimento" if ok else "SUSPEITO")
	print("FALHAS: ", 0 if ok else 1)
	quit(0 if ok else 1)
