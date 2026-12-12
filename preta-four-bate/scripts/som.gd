extends Node
## Sons do jogo (autoload "Som"). Os efeitos estão em assets/sons/ e foram gerados por
## síntese: carta deslizando, batendo na mesa, embaralhada, grãos de milho, sanfoninha...
## Uso: Som.tocar("carta_pousa")

const NOMES := ["carta_desliza", "carta_pousa", "carta_vira", "carta_toque", "descarte", "tracar",
	"embaralhar", "recolher", "monte_mesa", "milho", "milho_muito", "clique", "pop", "negado", "tick",
	"sua_vez", "bateu", "preta", "four", "avancou", "caca", "vitoria", "fim_rodada", "aviso",
	"roleta_tique", "premio"]
const VOZES := 12
## Canais de volume (painel de volume): bus, nome na tela, volume padrão 0..1.
const CANAIS := [
	["Master", "Volume geral", 1.0],
	["Efeitos", "Cartas, milho e efeitos", 1.0],
	["Vozes", "Vozes do pessoal", 1.0],
	["Radio", "Rádio do balcão", 0.8],
	["Ambiente", "Bar: gato, cachorro, grilo", 0.8],
	["Chuva", "Chuva e trovão", 0.5],
]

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
		p.bus = bus("Efeitos")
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


## Garante que o canal de áudio existe (manda pro Master) e devolve o nome.
static func bus(nome: String) -> String:
	if AudioServer.get_bus_index(nome) < 0:
		AudioServer.add_bus()
		var i := AudioServer.bus_count - 1
		AudioServer.set_bus_name(i, nome)
		AudioServer.set_bus_send(i, "Master")
	return nome


static func volume_padrao(canal: String) -> float:
	for c in CANAIS:
		if c[0] == canal:
			return float(c[2])
	return 1.0


## Aplica o volume (0..1) de cada canal. 0 = mudo.
static func aplicar_volumes(vols: Dictionary) -> void:
	for c in CANAIS:
		var nome: String = c[0]
		var v := clampf(float(vols.get(nome, c[2])), 0.0, 1.0)
		var i := AudioServer.get_bus_index(nome)
		if i < 0:
			continue
		AudioServer.set_bus_mute(i, v <= 0.001)
		AudioServer.set_bus_volume_db(i, linear_to_db(maxf(v, 0.001)))
