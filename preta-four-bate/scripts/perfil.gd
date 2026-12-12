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
var avatar := 0
var bots := {}  # nome -> {partidas, ganhas}: pro ranking da mesa
var roleta_dia := ""  # último dia em que girou a roleta
var presentes := {}  # id da mensagem -> true quando já resgatou
var lidas := {}  # id da mensagem -> true quando já abriu
# configurações
var bot_rapido := false
var vibrar := true
var tela_acesa := true
var sons := true
var legendas := false  # balão com o texto da conversa
var pitaco := true  # o menino do lado dá pitaco nas jogadas
var radio := true  # o radinho do balcão tocando
var voz_personagens := true  # os personagens falam em voz alta (leitor de voz do celular)
var graficos_bonitos := not OS.has_feature("mobile")  # celular: leve (sem sombra e sem MSAA) pra não dar tela preta

const AVATARES := [
	"res://assets/ui/avatar_0.png", "res://assets/ui/avatar_1.png", "res://assets/ui/avatar_2.png",
	"res://assets/ui/avatar_3.png", "res://assets/ui/avatar_4.png",
]
const AVATAR_BOT := {"Chico": 1, "Zé Bigode": 3, "Raimundo": 4}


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
		p.avatar = cfg.get_value("perfil", "avatar", 0)
		p.bots = cfg.get_value("stats", "bots", {})
		p.roleta_dia = cfg.get_value("extras", "roleta_dia", "")
		p.presentes = cfg.get_value("extras", "presentes", {})
		p.lidas = cfg.get_value("extras", "lidas", {})
		p.bot_rapido = cfg.get_value("config", "bot_rapido", false)
		p.vibrar = cfg.get_value("config", "vibrar", true)
		p.tela_acesa = cfg.get_value("config", "tela_acesa", true)
		p.sons = cfg.get_value("config", "sons", true)
		p.voz_personagens = cfg.get_value("config", "voz_personagens", true)
		p.legendas = cfg.get_value("config", "legendas", false)
		p.pitaco = cfg.get_value("config", "pitaco", true)
		p.radio = cfg.get_value("config", "radio", true)
		p.graficos_bonitos = cfg.get_value("config", "graficos_bonitos2", p.graficos_bonitos)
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
	cfg.set_value("perfil", "avatar", avatar)
	cfg.set_value("stats", "bots", bots)
	cfg.set_value("extras", "roleta_dia", roleta_dia)
	cfg.set_value("extras", "presentes", presentes)
	cfg.set_value("extras", "lidas", lidas)
	cfg.set_value("config", "bot_rapido", bot_rapido)
	cfg.set_value("config", "vibrar", vibrar)
	cfg.set_value("config", "tela_acesa", tela_acesa)
	cfg.set_value("config", "sons", sons)
	cfg.set_value("config", "voz_personagens", voz_personagens)
	cfg.set_value("config", "legendas", legendas)
	cfg.set_value("config", "pitaco", pitaco)
	cfg.set_value("config", "radio", radio)
	cfg.set_value("config", "graficos_bonitos2", graficos_bonitos)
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


## Experiência: cada partida jogada dá 10, ganhar dá mais 40, preta e four 20 cada.
func xp() -> int:
	return partidas * 10 + ganhas * 40 + pretas * 20 + fours * 20


func nivel() -> int:
	return 1 + xp() / 100


func xp_no_nivel() -> int:
	return xp() % 100


static func avatar_tex(i: int) -> Texture2D:
	return load(AVATARES[clampi(i, 0, AVATARES.size() - 1)])


func conquistas() -> Array:
	return [
		["Primeira batida", "Bata uma vez", ganhas >= 1],
		["Batedor", "Bata 10 vezes", ganhas >= 10],
		["Preta na mão", "Ganhe uma preta", pretas >= 1],
		["Four!", "Ganhe um four", fours >= 1],
		["Freguês da casa", "Jogue 50 partidas", partidas >= 50],
		["Veterano", "Chegue ao nível 5", nivel() >= 5],
	]


func registrar_bot(nome: String, ganhou: bool, av := -1) -> void:
	var b: Dictionary = bots.get(nome, {"partidas": 0, "ganhas": 0})
	if av >= 0:
		b["av"] = av
	b.partidas = int(b.partidas) + 1
	if ganhou:
		b.ganhas = int(b.ganhas) + 1
	bots[nome] = b


static func hoje() -> String:
	return Time.get_date_string_from_system()


func pode_girar() -> bool:
	return roleta_dia != hoje()


## Apaga tudo e começa do zero (ID novo).
func apagar() -> void:
	nick = ""
	id = novo_id()
	partidas = 0
	ganhas = 0
	pretas = 0
	fours = 0
	milho = MILHO_INICIAL
	criado_em = ""
	avatar = 0
	bots = {}
	roleta_dia = ""
	presentes = {}
	lidas = {}
	salvar()
