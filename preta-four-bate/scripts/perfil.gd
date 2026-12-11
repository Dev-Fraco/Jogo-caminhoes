class_name Perfil
extends RefCounted
## Perfil do jogador, salvo no aparelho (user://perfil.cfg).

const PATH := "user://perfil.cfg"
const MILHO_INICIAL := 50
const NICK_MIN := 3
const NICK_MAX := 16

var nick := ""
var id := ""
var partidas := 0  # rodadas jogadas até o fim
var ganhas := 0  # rodadas em que você bateu
var pretas := 0
var fours := 0
var milho := MILHO_INICIAL
var criado_em := ""


static func carregar() -> Perfil:
	var p := Perfil.new()
	var cfg := ConfigFile.new()
	if cfg.load(PATH) == OK:
		p.nick = cfg.get_value("perfil", "nick", "")
		p.id = cfg.get_value("perfil", "id", "")
		p.partidas = cfg.get_value("stats", "partidas", 0)
		p.ganhas = cfg.get_value("stats", "ganhas", 0)
		p.pretas = cfg.get_value("stats", "pretas", 0)
		p.fours = cfg.get_value("stats", "fours", 0)
		p.milho = cfg.get_value("carteira", "milho", MILHO_INICIAL)
		p.criado_em = cfg.get_value("perfil", "criado_em", "")
	if p.id == "":
		p.id = novo_id()
	return p


func tem_nick() -> bool:
	return nick != ""


func salvar() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("perfil", "nick", nick)
	cfg.set_value("perfil", "id", id)
	cfg.set_value("perfil", "criado_em", criado_em)
	cfg.set_value("stats", "partidas", partidas)
	cfg.set_value("stats", "ganhas", ganhas)
	cfg.set_value("stats", "pretas", pretas)
	cfg.set_value("stats", "fours", fours)
	cfg.set_value("carteira", "milho", milho)
	cfg.save(PATH)


## ID aleatório tipo "4821-7730-1956".
static func novo_id() -> String:
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	return "%04d-%04d-%04d" % [rng.randi_range(1000, 9999), rng.randi_range(0, 9999), rng.randi_range(0, 9999)]


## Valida e limpa o nickname. Retorna "" se não serve.
static func limpar_nick(t: String) -> String:
	t = t.strip_edges()
	while t.contains("  "):
		t = t.replace("  ", " ")
	if t.length() < NICK_MIN or t.length() > NICK_MAX:
		return ""
	return t


func taxa_vitorias() -> float:
	return 0.0 if partidas == 0 else 100.0 * ganhas / partidas
