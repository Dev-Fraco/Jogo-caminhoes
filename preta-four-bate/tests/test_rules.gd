extends SceneTree
## Testes das regras. Rodar: godot --headless --path . -s tests/test_rules.gd

var falhas := 0

# carta pelo naipe (0 espadas,1 copas,2 ouros,3 paus) e valor (2..14), baralho 0 ou 1
func c(s: int, r: int, deck: int = 0) -> int:
	return deck * 52 + s * 13 + (r - 2)

func ok(cond: bool, nome: String) -> void:
	if cond:
		print("  ok  ", nome)
	else:
		falhas += 1
		print("  FALHOU  ", nome)

func _init() -> void:
	ok(Rules.rank(c(1, 14)) == 14 and Rules.suit(c(3, 5, 1)) == 3, "codificação das cartas")
	ok(Rules.is_set([c(0, 8), c(1, 8), c(2, 8)]), "trinca 8 8 8 naipes diferentes")
	ok(not Rules.is_set([c(0, 8), c(0, 8, 1), c(2, 8)]), "trinca com naipe repetido não vale")
	ok(Rules.is_set([c(0, 8), c(1, 8), c(2, 8), c(3, 8)]), "four 8 8 8 8")
	ok(Rules.is_seq([c(1, 7), c(1, 8), c(1, 9)]), "sequência 7 8 9")
	ok(Rules.is_seq([c(1, 9), c(1, 10), c(1, 11)]), "sequência 9 10 J")
	ok(Rules.is_seq([c(1, 12), c(1, 13), c(1, 14)]), "sequência Q K A")
	ok(Rules.is_seq([c(1, 14), c(1, 2), c(1, 3)]), "sequência A 2 3")
	ok(not Rules.is_seq([c(1, 13), c(1, 14), c(1, 2)]), "K A 2 não vale")
	ok(not Rules.is_seq([c(1, 7), c(2, 8), c(1, 9)]), "sequência de naipes diferentes não vale")
	ok(Rules.is_seq([c(0, 10), c(0, 11), c(0, 12), c(0, 13)]), "four 10 J Q K")
	ok(Rules.seq_top([c(1, 14), c(1, 2), c(1, 3)]) == 3, "A 2 3 vale até 3")
	ok(Rules.seq_top([c(1, 12), c(1, 13), c(1, 14)]) == 14, "Q K A vale até 14")
	ok(Rules.is_preta([c(0, 3), c(0, 4), c(0, 5)]), "preta 3 4 5 de espadas")
	ok(Rules.is_preta([c(3, 3), c(3, 4), c(3, 5)]), "preta 3 4 5 de paus")
	ok(not Rules.is_preta([c(1, 3), c(1, 4), c(1, 5)]), "copas não é preta")

	var baralho := Rules.new_deck()
	var vezes := {}
	for carta in baralho:
		var k := Rules.texture_code(carta)
		vezes[k] = vezes.get(k, 0) + 1
	var todas_duas := vezes.size() == 52
	for k in vezes:
		todas_duas = todas_duas and vezes[k] == 2
	ok(baralho.size() == 104 and todas_duas, "2 baralhos: 104 cartas, cada uma das 52 aparece 2 vezes")

	var mao := [c(0, 3), c(0, 4), c(0, 5), c(1, 9), c(2, 9), c(3, 9), c(1, 12), c(1, 13), c(1, 14), c(2, 2)]
	var b := Rules.can_bater(mao)
	ok(not b.is_empty() and b.discard == c(2, 2), "bate com 3 jogos e descarta o 2 de ouros")
	var p := Rules.best_preta(mao)
	ok(not p.is_empty() and p.valor == 305, "acha a preta 3 4 5")
	ok(Rules.best_four(mao).is_empty(), "sem four")
	ok(Rules.best_preta(mao, {c(0, 4): true}).is_empty(), "preta com carta pega do lixo não vale")
	ok(not Rules.best_preta(mao, {c(1, 9): true}).is_empty(), "carta do lixo fora da preta não atrapalha")

	var mao4 := [c(0, 10), c(0, 11), c(0, 12), c(0, 13), c(1, 9), c(2, 9), c(3, 9), c(1, 5), c(1, 6), c(1, 7)]
	ok(not Rules.can_bater(mao4).is_empty() and Rules.can_bater(mao4).discard == -1, "bate com four + 2 trincas (10 cartas)")
	ok(Rules.best_four(mao4).valor == 13, "four até o K")
	ok(Rules.best_preta(mao4).valor == 413, "preta de 4 cartas")

	var ruim := [c(0, 2), c(1, 5), c(2, 8), c(3, 11), c(0, 13), c(1, 3), c(2, 6), c(3, 9), c(0, 12), c(1, 14)]
	ok(Rules.can_bater(ruim).is_empty(), "mão sem jogo não bate")

	# baralho conferível: mesma semente = mesmo baralho; trocar uma carta muda o código
	var d1 := Rules.new_deck()
	var sd := Rules.last_seed
	ok(Rules.deck_from_seed(sd) == d1, "mesma semente refaz o mesmo baralho")
	var cod := Rules.deck_code(sd, d1)
	var d2 := d1.duplicate()
	var tmp = d2[0]
	d2[0] = d2[50]
	d2[50] = tmp
	ok(Rules.deck_code(sd, d2) != cod, "trocar duas cartas muda o código do baralho")
	ok(Rules.new_deck() != d1, "baralhos seguidos são diferentes")

	# baralho de verdade: recolhe, traça e embaralha (nenhuma carta é criada na hora)
	var caixa := Rules.baralho_da_caixa()
	var e1 := Rules.embaralhar_fisico(caixa, 12345)
	ok(Rules.embaralhar_fisico(caixa, 12345) == e1, "mesma pilha + mesma semente = mesmo embaralho")
	ok(Rules.embaralhar_fisico(caixa, 999) != e1, "outra semente, outro embaralho")
	var ord := e1.duplicate()
	ord.sort()
	ok(ord == caixa, "embaralhar não cria nem some carta (104, cada uma uma vez)")
	# Quão bem embaralha: pares que continuam colados (n, n+1) depois de 7 embaralhadas
	var colados := 0.0
	var topo := {}
	for k in 400:
		var e := Rules.embaralhar_fisico(caixa, 1000 + k)
		for i in e.size() - 1:
			if e[i + 1] == e[i] + 1:
				colados += 1
		topo[e[-1]] = topo.get(e[-1], 0) + 1
	colados /= 400.0
	print("  pares que continuam juntos depois de embaralhar: %.2f (baralho em ordem: 103; ao acaso: ~1)" % colados)
	ok(colados < 12.0, "embaralha de verdade (quase nenhum par continua junto)")
	ok(topo.size() > 90, "qualquer carta pode sair em cima (%d de 104 apareceram)" % topo.size())

	# desempenho da IA
	var t := Time.get_ticks_msec()
	for k in 20:
		var d := Rules.new_deck()
		var h := d.slice(0, 10)
		Rules.best_discard(h)
		Rules.should_take_discard(d.slice(0, 9), d[20])
	print("  IA: 20 jogadas em ", Time.get_ticks_msec() - t, " ms")

	print("FALHAS: ", falhas)
	quit(1 if falhas > 0 else 0)
