extends SceneTree
## Passeio pelo bar: levantar, andar sem atravessar mesa/balcão/paredes, aviso de vez e voltar pra cadeira.
var game
var pa
var f := 0
var falhas := 0
var atravessou := 0
var fora := 0
var passos := 0
var fase := 0
var t_fase := 0
var t_ms := 0

func checa(nome: String, cond: bool) -> void:
	print(("OK  " if cond else "XX  ") + nome)
	if not cond:
		falhas += 1

func _initialize() -> void:
	game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)

func _process(_d: float) -> bool:
	f += 1
	pa = game.passeio
	if f == 5:
		game.menu.modo = "normal"
		game._on_menu_jogar()
	if f == 30:
		game.hud.hide_overlay()
		game._on_action("andar")
		checa("levantou", pa.ativo and pa.corpo != null)
		checa("cartas da mão escondidas", not game.hand_anchor.visible)
		fase = 1
		t_fase = f
		t_ms = Time.get_ticks_msec()
	if pa and pa.ativo and pa.corpo and fase >= 1 and Time.get_ticks_msec() - t_ms > 800:
		var p: Vector3 = pa.corpo.position
		if Vector2(p.x, p.z).length() < 1.08 + pa.RAIO - 0.02:
			atravessou += 1
			print("    na mesa: ", p)
		if p.x > -1.35 and p.x < 1.95 and p.z < -2.98 - pa.RAIO + 0.02:
			atravessou += 1
			print("    no balcão: ", p)
		if absf(p.x) > pa.SALA + 0.001 or absf(p.z) > pa.SALA + 0.001:
			fora += 1
		passos = maxi(passos, int(pa.corpo._fase))
	# anda em várias direções, inclusive contra a mesa e o balcão
	if fase == 1:
		game.hud.hide_overlay()
		var dirs := [Vector2(0, 1), Vector2(1, 0), Vector2(0, 1), Vector2(-1, 0), Vector2(0, -1), Vector2(-1, 1)]
		var k := int((Time.get_ticks_msec() - t_ms) / 1500)
		if k < dirs.size():
			pa.yaw = 0.0
			pa._mover = dirs[k]
		else:
			pa._mover = Vector2.ZERO
			fase = 2
	if fase == 2:
		checa("nunca entrou na mesa nem no balcão", atravessou == 0)
		checa("nunca saiu da sala", fora == 0)
		checa("deu passos (pernas mexendo)", passos > 3)
		# vez do jogador: aparece o aviso
		game.phase = game.Phase.H_DRAW
		game.current = 0
		fase = 3
		t_fase = f
	if fase == 3 and f - t_fase == 5:
		checa("aviso de SUA VEZ", pa._aviso.visible)
		pa.corpo.position = Vector3(1.5, 0, -2.0)
		pa.sentar()
		fase = 4
		t_fase = f
	if fase == 4 and not pa.ativo:
		fase = 5
		t_ms = Time.get_ticks_msec()
	if fase == 5 and Time.get_ticks_msec() - t_ms > 900:
		fase = 6
		checa("voltou andando e sentou", not pa.ativo and pa.corpo == null)
		checa("câmera de volta na cadeira", game.camera.position.distance_to(game.CAM_POS) < 0.01)
		checa("cartas da mão de volta", game.hand_anchor.visible)
		print("FALHAS: %d" % falhas)
		return true
	if f > 5000:
		print("TIMEOUT fase ", fase)
		print("FALHAS: %d" % (falhas + 1))
		return true
	return false
