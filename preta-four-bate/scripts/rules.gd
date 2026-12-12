class_name Rules
extends RefCounted
## Regras do Preta, Four e Bate.
## Carta = inteiro 0..103 (2 baralhos). naipe = (id % 52) / 13, valor = id % 13 + 2 (2..14).
## Naipes: 0 espadas, 1 copas, 2 ouros, 3 paus. J=11, Q=12, K=13, A=14 (e também 1 na sequência A,2,3).

const SUIT_CODES := ["S", "H", "D", "C"]
const SUIT_SYMBOLS := ["♠", "♥", "♦", "♣"]
const SUIT_NAMES := ["espadas", "copas", "ouros", "paus"]
const DECK_SIZE := 104
const HAND_SIZE := 9


static func suit(c: int) -> int:
	return (c % 52) / 13


static func rank(c: int) -> int:
	return c % 13 + 2


static func is_black(c: int) -> bool:
	var s := suit(c)
	return s == 0 or s == 3


static func rank_text(r: int) -> String:
	match r:
		11: return "J"
		12: return "Q"
		13: return "K"
		14, 1: return "A"
	return str(r)


static func card_name(c: int) -> String:
	return rank_text(rank(c)) + SUIT_SYMBOLS[suit(c)]


static func texture_code(c: int) -> String:
	return SUIT_CODES[suit(c)] + str(rank(c))


static var _rng: RandomNumberGenerator
static var last_seed := 0  # semente do último baralho (pra conferir no fim da rodada)


## Baralho justo: Fisher-Yates com gerador aleatório próprio, semeado pelo sistema.
## Ninguém (nem os robôs) sabe a ordem das cartas; nenhuma mão é "arrumada".
static func new_deck() -> Array:
	if _rng == null:
		_rng = RandomNumberGenerator.new()
		_rng.randomize()
	last_seed = _rng.randi() * 4294967296 + _rng.randi()
	return deck_from_seed(last_seed)


## A mesma semente sempre dá o mesmo baralho: dá pra refazer e conferir.
static func deck_from_seed(seed_value: int) -> Array:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var d: Array = []
	for i in DECK_SIZE:
		d.append(i)
	fisher_yates(d, rng)
	return d


static func fisher_yates(d: Array, rng: RandomNumberGenerator) -> void:
	for i in range(d.size() - 1, 0, -1):
		var j := rng.randi_range(0, i)
		var tmp = d[i]
		d[i] = d[j]
		d[j] = tmp


# ------------------------------------------------------------ baralho de verdade
# As 104 cartas são sempre as mesmas (cada uma tem seu número, 0 a 103). Elas não são
# sorteadas na hora: quem dá as cartas recolhe tudo da mesa do jeito que ficou, traça
# (corta) e embaralha. A ordem que sai do embaralho é a ordem do monte, e a carta de
# cima é sempre a próxima a sair.

const EMBARALHADAS := 7  # quantas vezes quem dá as cartas embaralha (intercalando as metades)


## Baralho saído da caixa: 2 baralhos em ordem (ninguém joga com ele assim).
static func baralho_da_caixa() -> Array:
	var d: Array = []
	for i in DECK_SIZE:
		d.append(i)
	return d


## Semente nova pro embaralho (as mãos de quem embaralha).
static func nova_semente() -> int:
	if _rng == null:
		_rng = RandomNumberGenerator.new()
		_rng.randomize()
	last_seed = _rng.randi() * 4294967296 + _rng.randi()
	return last_seed


## Traça e embaralha de verdade a pilha (o fim do array é o topo do monte).
## Traçar: tira um bolo de cima (entre 35% e 65% das cartas) e passa pra baixo.
## Embaralhar: divide em duas metades (perto do meio) e intercala as duas, as cartas
## caindo de uma ou da outra metade ao acaso (como na mão de verdade).
static func embaralhar_fisico(pilha: Array, semente: int, vezes := EMBARALHADAS) -> Array:
	var rng := RandomNumberGenerator.new()
	rng.seed = semente
	var d := pilha.duplicate()
	var n := d.size()
	if n < 2:
		return d
	var k := rng.randi_range(int(n * 0.35), int(n * 0.65))
	d = d.slice(n - k) + d.slice(0, n - k)  # o bolo de cima vai pra baixo
	for r in vezes:
		d = _intercalar(d, rng)
	return d


static func _intercalar(d: Array, rng: RandomNumberGenerator) -> Array:
	var n := d.size()
	var c := 0
	for i in n:  # onde a mão divide: perto do meio, nunca exato
		if rng.randf() < 0.5:
			c += 1
	var a := d.slice(0, c)
	var b := d.slice(c)
	var out: Array = []
	var i := 0
	var j := 0
	while i < a.size() or j < b.size():
		var ra := a.size() - i
		var rb := b.size() - j
		if rng.randf() * (ra + rb) < ra:
			out.append(a[i])
			i += 1
		else:
			out.append(b[j])
			j += 1
	return out


## "Impressão digital" do baralho: muda se qualquer carta trocar de lugar.
static func deck_code(seed_value: int, d: Array) -> String:
	var txt := "%d:" % seed_value
	for c in d:
		txt += "%d," % c
	return txt.sha256_text().substr(0, 12).to_upper()


# ---------------------------------------------------------------- grupos

## Trinca/quadra de mesmo valor com naipes diferentes.
static func is_set(cards: Array) -> bool:
	if cards.size() < 3 or cards.size() > 4:
		return false
	var r := rank(cards[0])
	var suits := {}
	for c in cards:
		if rank(c) != r or suits.has(suit(c)):
			return false
		suits[suit(c)] = true
	return true


## Retorna o valor da carta mais alta da sequência (A baixo conta 1), ou -1 se não for sequência.
static func seq_top(cards: Array) -> int:
	if cards.size() < 3 or cards.size() > 4:
		return -1
	var s := suit(cards[0])
	var ranks: Array = []
	for c in cards:
		if suit(c) != s:
			return -1
		ranks.append(rank(c))
	ranks.sort()
	if _consecutive(ranks):
		return ranks[-1]
	if ranks.has(14):
		var low: Array = []
		for r in ranks:
			low.append(1 if r == 14 else r)
		low.sort()
		if _consecutive(low):
			return low[-1]
	return -1


static func _consecutive(sorted_ranks: Array) -> bool:
	for i in range(1, sorted_ranks.size()):
		if sorted_ranks[i] != sorted_ranks[i - 1] + 1:
			return false
	return true


static func is_seq(cards: Array) -> bool:
	return seq_top(cards) != -1


static func is_group(cards: Array) -> bool:
	return is_set(cards) or is_seq(cards)


## Jogo de preta: sequência toda de espadas ou toda de paus.
static func is_preta(cards: Array) -> bool:
	return is_seq(cards) and is_black(cards[0])


static func group_top(cards: Array) -> int:
	if is_set(cards):
		return rank(cards[0])
	return seq_top(cards)


## Todos os grupos válidos (3 ou 4 cartas) que dá pra formar com a mão.
## Cada item: {idx: Array[int], mask: int, size: int, top: int, preta: bool}
static func all_groups(hand: Array) -> Array:
	var out: Array = []
	var n := hand.size()
	for a in n:
		for b in range(a + 1, n):
			for c in range(b + 1, n):
				var g3 := [hand[a], hand[b], hand[c]]
				if is_group(g3):
					out.append(_mk_group([a, b, c], g3))
				for d in range(c + 1, n):
					var g4 := [hand[a], hand[b], hand[c], hand[d]]
					if is_group(g4):
						out.append(_mk_group([a, b, c, d], g4))
	return out


static func _mk_group(idx: Array, cards: Array) -> Dictionary:
	var mask := 0
	for i in idx:
		mask |= 1 << i
	return {"idx": idx, "mask": mask, "size": idx.size(), "top": group_top(cards), "preta": is_preta(cards)}


static func idx_to_cards(hand: Array, idx: Array) -> Array:
	var out: Array = []
	for i in idx:
		out.append(hand[i])
	return out


## Melhor jogo de preta da mão (quadra de preta vale mais que trinca; depois a carta mais alta).
## A preta só vale com cartas "de dentro" (distribuídas ou compradas do monte): cartas
## pegas do lixo ficam em `from_trash` e não podem entrar na preta.
## Retorna {} se não tiver. Campos: cards, valor.
static func best_preta(hand: Array, from_trash: Dictionary = {}) -> Dictionary:
	var best := {}
	for g in all_groups(hand):
		if not g.preta:
			continue
		if uses_trash(idx_to_cards(hand, g.idx), from_trash):
			continue
		var valor: int = g.size * 100 + g.top
		if best.is_empty() or valor > best.valor:
			best = {"cards": idx_to_cards(hand, g.idx), "valor": valor}
	return best


static func uses_trash(cards: Array, from_trash: Dictionary) -> bool:
	for c in cards:
		if from_trash.has(c):
			return true
	return false


## Preta válida pra aposta: sequência preta sem nenhuma carta pega do lixo.
static func is_valid_preta(cards: Array, from_trash: Dictionary = {}) -> bool:
	return is_preta(cards) and not uses_trash(cards, from_trash)


## Melhor four (4 cartas: quadra de mesmo valor com 4 naipes ou sequência de 4 do mesmo naipe).
static func best_four(hand: Array) -> Dictionary:
	var best := {}
	for g in all_groups(hand):
		if g.size != 4:
			continue
		var valor: int = g.top
		if best.is_empty() or valor > best.valor:
			best = {"cards": idx_to_cards(hand, g.idx), "valor": valor}
	return best


## Máximo de cartas cobertas por grupos disjuntos.
## Retorna {cover: int, groups: Array (de arrays de índices), leftover: Array (índices)}
static func max_cover(hand: Array) -> Dictionary:
	var n := hand.size()
	var groups := all_groups(hand)
	var by_first: Array = []
	for i in n:
		by_first.append([])
	for g in groups:
		by_first[g.idx[0]].append(g)
	var memo := {}
	var res: Array = _cover(0, 0, n, by_first, memo)
	var chosen: Array = res[1]
	var used := 0
	var gidx: Array = []
	for g in chosen:
		used |= g.mask
		gidx.append(g.idx)
	var left: Array = []
	for i in n:
		if not (used & (1 << i)):
			left.append(i)
	return {"cover": res[0], "groups": gidx, "leftover": left}


static func _cover(i: int, used: int, n: int, by_first: Array, memo: Dictionary) -> Array:
	if i >= n:
		return [0, []]
	if used & (1 << i):
		return _cover(i + 1, used, n, by_first, memo)
	var key := used * 16 + i
	if memo.has(key):
		return memo[key]
	var best: Array = _cover(i + 1, used, n, by_first, memo)  # deixa a carta i sobrando
	for g in by_first[i]:
		if g.mask & used:
			continue
		var r: Array = _cover(i + 1, used | g.mask, n, by_first, memo)
		var total: int = r[0] + g.size
		if total > best[0]:
			var lst: Array = [g]
			lst.append_array(r[1])
			best = [total, lst]
	memo[key] = best
	return best


## Pode bater? Chamado depois de comprar. `need` = quantos jogos ainda faltam na mão
## (3 menos os jogos já baixados na mesa). A mão precisa fechar esses jogos usando todas
## as cartas (ex.: four + 2 trincas com 10 cartas) ou sobrando só 1 pra descartar.
## Retorna {} ou {groups: Array de arrays de cartas, discard: carta ou -1}
static func can_bater(hand: Array, need: int = 3) -> Dictionary:
	var n := hand.size()
	if need < 0 or need > 3:
		return {}
	var mc := max_cover(hand)
	if mc.groups.size() != need:
		return {}
	if mc.cover == n or mc.cover == n - 1:
		var gs: Array = []
		for idx in mc.groups:
			gs.append(idx_to_cards(hand, idx))
		var disc := -1
		if mc.cover == n - 1:
			disc = hand[mc.leftover[0]]
		return {"groups": gs, "discard": disc}
	return {}


## Jogos diferentes que dá pra baixar (sem repetir o mesmo desenho de cartas).
static func meld_options(hand: Array, limit := 8) -> Array:
	var seen := {}
	var out: Array = []
	var gs := all_groups(hand)
	gs.sort_custom(func(a, b): return a.size * 100 + a.top > b.size * 100 + b.top)
	for g in gs:
		var cards := idx_to_cards(hand, g.idx)
		cards.sort_custom(func(x, y):
			if rank(x) != rank(y):
				return rank(x) < rank(y)
			return suit(x) < suit(y))
		var key := ""
		for c in cards:
			key += card_name(c) + " "
		if seen.has(key):
			continue
		seen[key] = true
		out.append(cards)
		if out.size() >= limit:
			break
	return out


## Ordena: primeiro os jogos prontos, depois o resto por naipe e valor.
static func sort_hand(hand: Array) -> Array:
	var mc := max_cover(hand)
	var out: Array = []
	for idx in mc.groups:
		var cards := idx_to_cards(hand, idx)
		cards.sort_custom(func(a, b): return rank(a) < rank(b))
		out.append_array(cards)
	var rest := idx_to_cards(hand, mc.leftover)
	rest.sort_custom(func(a, b):
		if suit(a) != suit(b):
			return suit(a) < suit(b)
		return rank(a) < rank(b))
	out.append_array(rest)
	return out


# ---------------------------------------------------------------- IA

## Pontuação de uma mão para os robôs: cartas em jogos valem muito,
## pares que podem virar jogo valem um pouco.
static func hand_score(hand: Array) -> float:
	var mc := max_cover(hand)
	var score: float = mc.cover * 10.0
	var left: Array = idx_to_cards(hand, mc.leftover)
	for a in left.size():
		for b in range(a + 1, left.size()):
			var ca: int = left[a]
			var cb: int = left[b]
			var ra := rank(ca)
			var rb := rank(cb)
			if ra == rb:
				if suit(ca) != suit(cb):
					score += 2.0
			elif suit(ca) == suit(cb):
				var dif: int = abs(ra - rb)
				if (ra == 14 or rb == 14) and dif > 2:
					dif = abs((1 if ra == 14 else ra) - (1 if rb == 14 else rb))
				if dif == 1:
					score += 2.5
				elif dif == 2:
					score += 1.2
			# preta em formação vale um pouco mais
			if suit(ca) == suit(cb) and is_black(ca) and abs(ra - rb) <= 2 and ra != rb:
				score += 0.5
	return score


## Índice da carta que o robô deve descartar (de uma mão com 10 cartas).
## `perigo`: carta -> o quanto custa entregar ela pro próximo (robô defensivo).
static func best_discard(hand: Array, forbidden: int = -1, perigo: Dictionary = {}) -> int:
	var best_i := 0
	var best_s := -INF
	for i in hand.size():
		if hand[i] == forbidden:
			continue
		var h := hand.duplicate()
		h.remove_at(i)
		var s := hand_score(h) + randf() * 0.1 - float(perigo.get(hand[i], 0.0))
		if s > best_s:
			best_s = s
			best_i = i
	return best_i


## O robô deve pegar a carta do lixo?
## `margem`: quanto a mão precisa melhorar (robô arriscado pega com menos).
static func should_take_discard(hand: Array, top: int, margem := 4.0) -> bool:
	if top < 0:
		return false
	var now := hand_score(hand)
	var h := hand.duplicate()
	h.append(top)
	var i := best_discard(h, top)
	h.remove_at(i)
	return hand_score(h) >= now + margem


## Quanto uma carta ajuda quem já mostrou o que quer (cartas que pegou do lixo
## e jogos baixados). Usado pelo robô defensivo pra segurar a carta.
static func perigo_carta(c: int, pegou: Array, jogos: Array) -> float:
	var p := 0.0
	for t in pegou:
		if t == c:
			continue
		if rank(t) == rank(c):
			p += 3.0
		elif suit(t) == suit(c):
			var d: int = abs(rank(t) - rank(c))
			if d == 1:
				p += 2.5
			elif d == 2:
				p += 1.2
	for g in jogos:
		var gg: Array = g.duplicate()
		gg.append(c)
		if is_group(gg):
			p += 4.0
	return p
