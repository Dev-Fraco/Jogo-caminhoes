extends SceneTree
## Conversa com a mesa: manda frases e confere quem responde e o quê.
var game
var f := 0
var falhas := 0
const FRASES := [
	["Oi pessoal, boa noite!", "saudacao"],
	["Chico, tudo bem com você?", "tudo_bem"],
	["Zé, qual é o seu nome?", "nome"],
	["Raimundo, quantos anos você tem?", "idade"],
	["Seu Zé, de onde o senhor é?", "origem"],
	["Quem está ganhando?", "placar"],
	["Quanto milho eu tenho?", "meu_milho"],
	["Me dá uma dica, qual carta eu descarto?", "dica"],
	["De quem é a vez?", "vez"],
	["O que é preta?", "regra_preta"],
	["Como funciona o four?", "regra_four"],
	["Como se joga isso?", "regras"],
	["Chico, conta uma piada", "piada"],
	["Zé, conta um causo do seu tempo", "causo"],
	["Raimundo, vou te ganhar hoje", "provocar"],
	["Chico, tem cerveja gelada?", "bebida"],
	["Tô com fome, tem tapioca?", "comida"],
	["Raimundo, qual o seu time?", "futebol"],
	["Zé, o senhor gosta de forró?", "musica"],
	["Que calor hein", "tempo"],
	["Ô Tonho, acorda!", "rede"],
	["Você é um robô?", "robo"],
	["Meu nome é Juninho", "meu_nome_e"],
	["Qual é o meu nome?", "qual_meu_nome"],
	["kkkkkk", "rindo"],
	["Obrigado, valeu", "obrigado"],
	["Tchau, vou embora", "tchau"],
	["Que horas são?", "horas"],
	["Boa jogada, Zé!", "elogio"],
	["xablau batata voadora", "desconhecido"],
]

func _initialize() -> void:
	game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)

func _process(_d: float) -> bool:
	f += 1
	if f == 5:
		game._on_menu_jogar()
	if f == 400:
		for par in FRASES:
			var it: Dictionary = Conversa.intencao(Conversa.normalizar(par[0]))
			var r: Array = game.conversa.responder(par[0], game._contexto_conversa())
			var ok: bool = it.nome == par[1] and not r.is_empty()
			for x in r:
				if str(x.texto).find("{") >= 0:
					ok = false
			if not ok:
				falhas += 1
			print("%s [%s] %s" % ["OK " if ok else "XX ", it.nome, par[0]])
			for x in r:
				print("     %s: %s" % [x.quem, x.texto])
		# sim/não depois de oferta
		var r1: Array = game.conversa.responder("Chico, tem cachaça?", game._contexto_conversa())
		print("     ", r1)
		print("     sim -> ", game.conversa.responder("quero sim", game._contexto_conversa()))
		# fluxo completo pela tela (balão + fala sem leitor de voz)
		game._ouvir_frase("Chico, conta uma piada")
	if f == 700:
		print("falando agora: ", game.voz.falando())
		print("FALHAS: ", falhas)
		return true
	return false
