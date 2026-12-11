extends Node
## Sons do jogo (autoload "Som"). Os efeitos estão em assets/sons/ e foram gerados por
## síntese: carta deslizando, batendo na mesa, embaralhada, grãos de milho, sanfoninha...
## Uso: Som.tocar("carta_pousa")

const NOMES := ["carta_desliza", "carta_pousa", "carta_vira", "carta_toque", "descarte", "tracar",
	"embaralhar", "recolher", "monte_mesa", "milho", "milho_muito", "clique", "pop", "negado", "tick",
	"sua_vez", "bateu", "preta", "four", "avancou", "caca", "vitoria", "fim_rodada", "aviso",
	"roleta_tique", "premio"]
const VOZES := 12

var ligado := true
var volume := 1.0  # 0..1
var _sons := {}
var _players: Array = []
var _prox := 0
var _ultimo := {}  # nome -> ms: não repete o mesmo som colado demais


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	for n in NOMES:
		var path := "res://assets/sons/%s.wav" % n
		if ResourceLoader.exists(path):
			_sons[n] = load(path)
	for i in VOZES:
		var p := AudioStreamPlayer.new()
		add_child(p)
		_players.append(p)


## Toca um efeito. vol em dB (0 = normal); variar = muda um pouco o tom pra não ficar repetitivo.
func tocar(nome: String, vol := 0.0, variar := 0.06, intervalo_ms := 25) -> void:
	if not ligado or volume <= 0.0 or not _sons.has(nome):
		return
	var agora := Time.get_ticks_msec()
	if agora - int(_ultimo.get(nome, -100000)) < intervalo_ms:
		return
	_ultimo[nome] = agora
	var p: AudioStreamPlayer = _players[_prox]
	_prox = (_prox + 1) % VOZES
	p.stream = _sons[nome]
	p.volume_db = vol + linear_to_db(volume)
	p.pitch_scale = 1.0 + randf_range(-variar, variar)
	p.play()
