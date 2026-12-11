extends SceneTree
## Partida automática (todos robôs, tempo acelerado) para achar travamentos e erros.
## Rodar: godot --headless --path . -s tests/test_autoplay.gd

var game
var rodadas := 0
var frames := 0
var total_inicial := 0
var rebuys := 0

func _initialize() -> void:
	game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)

func _process(_dt: float) -> bool:
	frames += 1
	if frames == 5:
		Engine.time_scale = 40.0
		game.players[0].bot = true
		game._on_action("start")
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
			" jogos baixados=", game.players.map(func(p): return p.melds.size()))
		if rodadas >= 6:
			print("OK: ", rodadas, " rodadas")
			return true
		game._on_action("next_round")
	if frames > 60000:
		print("TIMEOUT fase=", game.phase)
		return true
	return false
