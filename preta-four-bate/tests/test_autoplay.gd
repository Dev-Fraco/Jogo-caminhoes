extends SceneTree
## Partida automática (todos robôs, tempo acelerado) para achar travamentos e erros.
## Rodar: godot --headless --path . -s tests/test_autoplay.gd

var game
var rodadas := 0
var frames := 0
var total_inicial := 0
var rebuys := 0
var avancos := 0
var cacas := 0
var _msg_antes := ""
var _caca_antes := false
var cartas_ok := true
var four_quem_bateu := 0
var caca_embaralhou := 0
var caca_com_four := 0
var caca_sem_four := 0
var _emb_antes := 0

func _initialize() -> void:
	game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)

func _process(_dt: float) -> bool:
	frames += 1
	if frames == 5:
		Engine.time_scale = 40.0
		game.players[0].bot = true
		game._on_action("start")
	var m: String = game.hud.msg_label.text
	if m != _msg_antes and m.contains("avançou e pegou"):
		avancos += 1
		print("  >> ", m)
	_msg_antes = m
	if game.hunting and not _caca_antes:
		cacas += 1
		print("  >> caça ao four começou (", game.players[game.round_winner].name, " bateu)")
	if game.hunting and not _caca_antes:
		_emb_antes = 0
	if game.caca_embaralhos > _emb_antes:
		caca_embaralhou += 1
		print("  >> monte acabou na caça: lixo embaralhado de novo (", game.caca_embaralhos, "ª vez)")
	_emb_antes = game.caca_embaralhos
	_caca_antes = game.hunting
	if frames > 5 and game.phase == game.Phase.DEAL_WAIT:
		game._on_action("deck")
	if frames > 5 and game.phase == game.Phase.ROUND_END and game.hud.overlay.visible:
		rodadas += 1
		var total: int = game.pot_bate + game.pot_preta + game.pot_four
		for p in game.players:
			total += p.chips
		print("rodada ", game.round_num, " fim. fichas: ", game.players.map(func(p): return p.chips),
			" potes: ", [game.pot_bate, game.pot_preta, game.pot_four], " total=", total,
			" monte=", game.deck.size(), " lixo=", game.discard.size(),
			" jogos baixados=", game.players.map(func(p): return p.melds.size()),
			" four: '", game.four_text, "'")
		# As 104 cartas continuam todas na mesa (monte, lixo, mãos e jogos), cada uma uma vez
		var todas: Array = game.deck + game.discard
		for p in game.players:
			todas.append_array(p.hand)
			for g in p.melds:
				todas.append_array(g)
		todas.sort()
		if todas != Rules.baralho_da_caixa():
			print("ERRO: cartas na mesa = ", todas.size(), " (deviam ser as 104)")
			cartas_ok = false
		if game.four_text.begins_with(game.players[maxi(game.round_winner, 0)].name + " fez o four"):
			four_quem_bateu += 1
		if _emb_antes > 0 or game.four_text.contains("fez o four"):
			if game.four_text.contains("fez o four"):
				caca_com_four += 1
			else:
				caca_sem_four += 1
		if rodadas >= 20:
			print("OK: ", rodadas, " rodadas, avanços=", avancos, " caças ao four=", cacas,
				" four feito por quem bateu=", four_quem_bateu, " caças que acabaram com four=", caca_com_four,
				" embaralhou o lixo na caça=", caca_embaralhou, " caça sem four (trava)=", caca_sem_four,
				" cartas sempre 104: ", cartas_ok)
			return true
		game._on_action("next_round")
	if frames > 200000:
		print("TIMEOUT fase=", game.phase)
		return true
	return false
