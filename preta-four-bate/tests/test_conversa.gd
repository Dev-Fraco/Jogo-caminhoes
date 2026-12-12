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
			for x in r:
				if (x.partes as Array).is_empty():
					print("     (sem áudio gravado: voz do celular) ", x.texto)
				elif game.voz._clipes(x.quem, x.partes).is_empty():
					ok = false
					print("     FALTA ÁUDIO: ", x.quem, " ", x.partes)
			if not ok:
				falhas += 1
			print("%s [%s] %s" % ["OK " if ok else "XX ", it.nome, par[0]])
			for x in r:
				print("     %s: %s" % [x.quem, x.texto])
		# cobertura: muitas respostas e comentários, com números e cartas variados
		var faltas := 0
		var ctx: Dictionary = game._contexto_conversa()
		for i in 400:
			ctx.meu_milho = randi() % 3000
			ctx.lider_milho = randi() % 1200
			ctx.horas = "%d:%d" % [randi() % 24, randi() % 60]
			ctx.dica = Conversa.montar_dica(["descartar", "lixo", "monte", "espera", "bateu", "menu"][i % 6], "Raimundo", randi() % 52, [0, 3, 6][i % 3])
			var fr: String = FRASES[i % FRASES.size()][0]
			for x in game.conversa.responder(fr, ctx):
				if not (x.partes as Array).is_empty() and game.voz._clipes(x.quem, x.partes).is_empty():
					faltas += 1
					print("     FALTA: ", x.quem, " ", x.partes)
			for ev in ["ganhei", "perdi", "voce_ganhou", "caca"]:
				for q in ["chico", "ze", "raimundo"]:
					var c: Dictionary = game.conversa.comentario(ev, q, ctx)
					if not c.is_empty() and game.voz._clipes(q, c.partes).is_empty():
						faltas += 1
		print("faltas de áudio: ", faltas)
		falhas += faltas
		print("     ", Conversa.numero_palavras(289), Conversa.numero_palavras(1005), Conversa.numero_palavras(2340), Conversa.numero_palavras(100))
		# sim/não depois de oferta
		var r1: Array = game.conversa.responder("Chico, tem cachaça?", game._contexto_conversa())
		print("     ", r1.map(func(x): return x.texto))
		print("     sim -> ", game.conversa.responder("quero sim", game._contexto_conversa()))
		# fluxo completo pela tela (balão + fala sem leitor de voz)
		game._ouvir_frase("Chico, conta uma piada")
	if f == 700:
		print("falando agora: ", game.voz.falando())
		print("FALHAS: ", falhas)
		return true
	return false
