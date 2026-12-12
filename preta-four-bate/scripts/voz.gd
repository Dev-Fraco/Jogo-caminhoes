class_name Voz
extends Node
## Ouvir e falar, de graça e sem servidor:
##  - ouvir: o reconhecimento de voz do próprio Android (com.flexonix.voz.Fala,
##    embutido no APK pelo android_voz/exportar.sh), chamado pelo JavaClassWrapper;
##  - falar: vozes neurais (Piper) gravadas antes, dentro do jogo (assets/voz/<quem>/),
##    tocadas em pedaços e saindo da cadeira de quem fala; se faltar algum pedaço,
##    o leitor de texto do celular (DisplayServer.tts_*) fala no lugar.

signal ouvindo(nivel: float, parcial: String)  # enquanto escuta
signal entendeu(texto: String)  # frase reconhecida
signal falhou(motivo: String)  # não deu pra ouvir
signal comecou_fala(chave: String, texto: String, com_voz: bool, dur: float)  # um personagem começou a falar
signal conversa_mudou(ligada: bool)
signal terminou_fala(chave: String)

const LINGUA := "pt-BR"
const ERROS := {
	1: "A internet demorou. Tenta de novo.",
	2: "Sem internet pro reconhecimento de voz. Tenta de novo ou digita.",
	3: "Não consegui usar o microfone.",
	4: "O serviço de voz do celular deu erro. Tenta de novo.",
	5: "O reconhecimento de voz se atrapalhou. Tenta de novo.",
	6: "Não ouvi nada. Toca no microfone e fala.",
	7: "Não entendi. Fala de novo, mais devagar.",
	8: "O reconhecimento de voz tá ocupado. Espera um pouquinho.",
	9: "Preciso da permissão do microfone pra te ouvir.",
	12: "O celular não tem reconhecimento de voz em português.",
	13: "O português não está disponível no reconhecimento de voz. Baixe em Configurações > Google > Voz.",
}

var _java: Object = null  # JavaClass da ponte (só no Android)
var ativo := false  # escutando agora
var _tempo := 0.0
var _vozes: Array = []
var _fila: Array = []  # falas esperando: {chave, texto, tom, ritmo}
var _falando := {}  # utterance_id -> chave
var _prox_id := 1
var _fala_sem_tts := 0.0  # sem leitor de voz: finge a duração da fala
var _fala_atual := ""
var falar_ligado := true
var posicao: Callable  # chave -> Vector3 (de onde a voz sai)
var _som: AudioStreamPlayer3D
var _seq: Array = []  # pedaços gravados que faltam tocar
var _cache := {}
## Modo conversa: o microfone fica ligado; depois que o pessoal responde, volta a ouvir sozinho.
var conversa_ligada := false
var _reabrir := 0.0  # espera antes de ouvir de novo
var _erros_seguidos := 0
var _offline := true  # tenta o reconhecimento dentro do celular primeiro (mais rápido)
var _buscas_voz := 0


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		pausar(true)
		if _java != null and conversa_ligada:
			_java.call("silenciar", false)
	elif what == NOTIFICATION_APPLICATION_RESUMED or what == NOTIFICATION_APPLICATION_FOCUS_IN:
		if _java != null and conversa_ligada:
			_java.call("silenciar", true)
		pausar(false)
	elif what == NOTIFICATION_WM_CLOSE_REQUEST or what == NOTIFICATION_PREDELETE:
		if _java != null and conversa_ligada:
			_java.call("silenciar", false)


func _ready() -> void:
	_criar_som()
	if OS.get_name() == "Android" and Engine.has_singleton("JavaClassWrapper"):
		var w: Object = Engine.get_singleton("JavaClassWrapper")
		_java = w.call("wrap", "com/flexonix/voz/Fala")
	if _tem_tts():
		DisplayServer.tts_set_utterance_callback(DisplayServer.TTS_UTTERANCE_STARTED, _ao_comecar)
		DisplayServer.tts_set_utterance_callback(DisplayServer.TTS_UTTERANCE_ENDED, _ao_terminar)
		DisplayServer.tts_set_utterance_callback(DisplayServer.TTS_UTTERANCE_CANCELED, _ao_terminar)
	get_tree().on_request_permissions_result.connect(_permissao)


## Bus "Vozes" com um eco curto de sala (o bar), e o tocador 3D.
func _criar_som() -> void:
	if AudioServer.get_bus_index("Vozes") < 0:
		AudioServer.add_bus()
		var i := AudioServer.bus_count - 1
		AudioServer.set_bus_name(i, "Vozes")
		AudioServer.set_bus_send(i, "Master")
		var rv := AudioEffectReverb.new()
		rv.room_size = 0.28
		rv.damping = 0.7
		rv.wet = 0.1
		rv.dry = 1.0
		rv.spread = 0.6
		AudioServer.add_bus_effect(i, rv)
	_som = AudioStreamPlayer3D.new()
	_som.bus = "Vozes"
	_som.unit_size = 5.0
	_som.volume_db = 3.0
	_som.max_db = 6.0
	_som.attenuation_filter_cutoff_hz = 20500.0
	_som.finished.connect(_proximo_pedaco)
	add_child(_som)


func _clipes(chave: String, partes: Array) -> Array:
	var l := []
	for p in partes:
		var f := Conversa.arquivo(chave, str(p))
		if not _cache.has(f):
			_cache[f] = load(f) if ResourceLoader.exists(f) else null
		if _cache[f] == null:
			return []
		l.append(_cache[f])
	return l


func _proximo_pedaco() -> void:
	if _seq.is_empty():
		if _fala_atual != "":
			var c := _fala_atual
			_fala_atual = ""
			terminou_fala.emit(c)
			_proxima()
		return
	_som.stream = _seq.pop_front()
	_som.play()


## Dá pra ouvir neste aparelho?
func pode_ouvir() -> bool:
	return _java != null


func _tem_tts() -> bool:
	return DisplayServer.get_name() != "headless" and ProjectSettings.get_setting("audio/general/text_to_speech", false)


# ------------------------------------------------------------------ ouvir

func ligar_conversa() -> void:
	if _java == null:
		falhou.emit("Reconhecimento de voz só funciona no celular. Digite a frase.")
		return
	if not OS.request_permission("android.permission.RECORD_AUDIO"):
		_esperando_permissao = true
		return  # pede a permissão; quando o jogador aceitar, começa a ouvir
	_ligar()


func desligar_conversa() -> void:
	if not conversa_ligada and not ativo:
		return
	conversa_ligada = false
	cancelar()
	if _java != null:
		_java.call("silenciar", false)
	conversa_mudou.emit(false)


func _ligar() -> void:
	if not bool(_java.call("disponivel")):
		falhou.emit("Esse celular não tem reconhecimento de voz. Instale o app Google e tente de novo.")
		return
	conversa_ligada = true
	_erros_seguidos = 0
	_java.call("silenciar", true)
	conversa_mudou.emit(true)
	parar_fala()
	_comecar()


## Pausa sem desligar (menu aberto, app em segundo plano).
var pausada := false


func pausar(sim: bool) -> void:
	if sim == pausada:
		return
	pausada = sim
	if sim and ativo:
		cancelar()
	if not sim and conversa_ligada:
		_reabrir = 0.4


var _esperando_permissao := false


func _permissao(perm: String, ok: bool) -> void:
	if not _esperando_permissao or not perm.ends_with("RECORD_AUDIO"):
		return
	_esperando_permissao = false
	if ok:
		_ligar()
	else:
		falhou.emit(ERROS[9])


func _comecar() -> void:
	if _java == null or pausada:
		return
	_java.call("ouvirModo", LINGUA, _offline)
	ativo = true
	_tempo = 0.0


## Um robô quer comentar: fecha o microfone se você não estiver no meio de uma frase
## (senão o microfone ouviria a fala dele). Devolve false se você está falando.
func liberar_microfone() -> bool:
	if not ativo:
		return true
	if str(_java.call("parcial")) != "" or str(_java.call("estado")) == "processando":
		return false
	cancelar()
	return true


func parar() -> void:
	if _java != null and ativo:
		_java.call("parar")


func cancelar() -> void:
	if _java != null:
		_java.call("cancelar")
	ativo = false


func _process(delta: float) -> void:
	if ativo and _java != null:
		_tempo += delta
		var st := str(_java.call("estado"))
		if st == "pronto":
			ativo = false
			_erros_seguidos = 0
			var alts := str(_java.call("resultado")).split("|", false)
			_reabrir = 0.25
			if not alts.is_empty():
				entendeu.emit(alts[0])  # o jogo já põe a resposta na fila de fala
		elif st.begins_with("erro:"):
			ativo = false
			_java.call("cancelar")
			_erro(st.substr(5).to_int())
		else:
			ouvindo.emit(float(int(_java.call("nivel"))) / 100.0, str(_java.call("parcial")))
			if _tempo > 15.0:
				ativo = false
				_java.call("cancelar")
				_reabrir = 0.3
	elif conversa_ligada and not pausada and not falando():
		_reabrir -= delta
		if _reabrir <= 0.0:
			_comecar()
	if _fala_sem_tts > 0.0:
		_fala_sem_tts -= delta
		if _fala_sem_tts <= 0.0:
			terminou_fala.emit(_fala_atual)
			_fala_atual = ""
			_proxima()


func _erro(cod: int) -> void:
	if not conversa_ligada:
		falhou.emit(ERROS.get(cod, "Não deu pra ouvir (%d). Tenta de novo." % cod))
		return
	match cod:
		6, 7:  # ninguém falou / não entendeu: só volta a ouvir, sem aviso
			_reabrir = 0.3
			return
		12, 13:  # sem pacote offline: usa o normal
			if _offline:
				_offline = false
				_reabrir = 0.2
				return
		5, 8:  # se atrapalhou ou ocupado: espera um pouco
			_erros_seguidos += 1
			_reabrir = 0.8
			if _offline and _erros_seguidos >= 2:
				_offline = false
			if _erros_seguidos < 6:
				return
		1, 2, 4:  # internet
			_erros_seguidos += 1
			_reabrir = 2.0
			if _offline:
				_offline = false  # alguns celulares erram com "preferir offline"
			if _erros_seguidos < 4:
				return
	desligar_conversa()
	falhou.emit(ERROS.get(cod, "Não deu pra ouvir (%d)." % cod))


# ------------------------------------------------------------------ falar

## Põe uma fala na fila. chave identifica quem fala (ex.: "chico").
func falar(chave: String, texto: String, tom := 1.0, ritmo := 1.0, partes: Array = []) -> void:
	_fila.append({"chave": chave, "texto": texto, "tom": tom, "ritmo": ritmo, "partes": partes})
	if _fala_atual == "" and _falando.is_empty():
		_proxima()


func falando() -> bool:
	return _fala_atual != "" or not _falando.is_empty() or not _fila.is_empty()


func parar_fala() -> void:
	_fila.clear()
	if _tem_tts():
		DisplayServer.tts_stop()
	_falando.clear()
	_seq.clear()
	if _som:
		_som.stop()
	if _fala_atual != "":
		terminou_fala.emit(_fala_atual)
	_fala_atual = ""
	_fala_sem_tts = 0.0


## Duração aproximada da fala (pra boca e balão quando não há leitor de voz).
static func duracao(texto: String, ritmo := 1.0) -> float:
	return clampf(texto.length() * 0.062 / maxf(ritmo, 0.3) + 0.5, 1.2, 14.0)


func _proxima() -> void:
	if _fila.is_empty():
		return
	var f: Dictionary = _fila.pop_front()
	_fala_atual = f.chave
	var clipes := _clipes(f.chave, f.partes) if falar_ligado else []
	if not clipes.is_empty():
		var dur := 0.0
		for c in clipes:
			dur += (c as AudioStream).get_length()
		if posicao.is_valid():
			_som.global_position = posicao.call(f.chave)
		_seq = clipes
		comecou_fala.emit(f.chave, f.texto, true, dur)
		_proximo_pedaco()
		return
	var voz := _voz_para(f.chave)
	if falar_ligado and _tem_tts() and voz != "":
		var id := _prox_id
		_prox_id += 1
		_falando[id] = f.chave
		comecou_fala.emit(f.chave, f.texto, true, 0.0)
		DisplayServer.tts_speak(_pra_falar(f.texto), voz, 100, clampf(f.tom, 0.0, 2.0), clampf(f.ritmo, 0.1, 10.0), id)
		# segurança: se o leitor não avisar o fim, segue a fila mesmo assim
		_fala_sem_tts = duracao(f.texto, f.ritmo) + 4.0
	else:
		comecou_fala.emit(f.chave, f.texto, false, 0.0)
		_fala_sem_tts = duracao(f.texto, f.ritmo)


func _ao_comecar(_id: int) -> void:
	pass


func _ao_terminar(id: int) -> void:
	call_deferred("_fim_fala", id)


func _fim_fala(id: int) -> void:
	if not _falando.has(id):
		return
	var chave: String = _falando[id]
	_falando.erase(id)
	_fala_sem_tts = 0.0
	terminou_fala.emit(chave)
	_fala_atual = ""
	_proxima()


const ORDEM_VOZ := ["chico", "ze", "raimundo", "tonho"]


## Vozes em português, da mais natural pra menos: as "network" do Google são
## neurais (precisam de internet; sem internet o Google usa a do aparelho).
func _vozes_pt() -> Array:
	if not _tem_tts():
		return []
	if _vozes.is_empty():
		if _buscas_voz > 30:
			return []  # o aparelho não tem leitor de voz: fica só no balão
		_buscas_voz += 1
		_vozes = DisplayServer.tts_get_voices()
	var l := []
	for v in _vozes:
		var lang := str(v.get("language", "")).to_lower()
		var id := str(v.get("id", ""))
		if not lang.begins_with("pt"):
			continue
		var p := 0
		if lang.find("br") >= 0:
			p += 4
		if id.to_lower().find("network") >= 0:
			p += 2
		elif id.to_lower().find("local") >= 0:
			p += 1
		l.append([p, id])
	if l.is_empty() and not _vozes.is_empty():
		_vozes = []  # no Android as vozes carregam depois: tenta de novo na próxima
	l.sort_custom(func(a, b): return a[0] > b[0])
	return l.map(func(x): return x[1])


## Uma voz pra cada personagem, quando o celular tiver várias do Brasil.
func _voz_para(chave: String) -> String:
	var l := _vozes_pt()
	if l.is_empty():
		return ""
	var melhores := []
	var tipo := "network" if str(l[0]).to_lower().find("network") >= 0 else ""
	for id in l:
		if tipo == "" or str(id).to_lower().find(tipo) >= 0:
			melhores.append(id)
	var i := maxi(ORDEM_VOZ.find(chave), 0)
	return melhores[i % melhores.size()]


## Ajustes pro leitor não falar besteira (risadas, símbolos de naipe).
static func _pra_falar(t: String) -> String:
	var r := RegEx.new()
	r.compile("[kK]{3,}")
	t = r.sub(t, "rá rá rá", true)
	t = t.replace("♠", " de espadas").replace("♥", " de copas").replace("♦", " de ouros").replace("♣", " de paus")
	return t
