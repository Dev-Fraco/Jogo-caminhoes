class_name Voz
extends Node
## Ouvir e falar, de graça e sem servidor:
##  - ouvir: o reconhecimento de voz do próprio Android (com.flexonix.voz.Fala,
##    embutido no APK pelo android_voz/exportar.sh), chamado pelo JavaClassWrapper;
##  - falar: o leitor de texto do celular (DisplayServer.tts_*), em português,
##    com tom e ritmo diferentes pra cada personagem.

signal ouvindo(nivel: float, parcial: String)  # enquanto escuta
signal entendeu(texto: String)  # frase reconhecida
signal falhou(motivo: String)  # não deu pra ouvir
signal comecou_fala(chave: String, texto: String)  # um personagem começou a falar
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
var _buscas_voz := 0


func _ready() -> void:
	if OS.get_name() == "Android" and Engine.has_singleton("JavaClassWrapper"):
		var w: Object = Engine.get_singleton("JavaClassWrapper")
		_java = w.call("wrap", "com/flexonix/voz/Fala")
	if _tem_tts():
		DisplayServer.tts_set_utterance_callback(DisplayServer.TTS_UTTERANCE_STARTED, _ao_comecar)
		DisplayServer.tts_set_utterance_callback(DisplayServer.TTS_UTTERANCE_ENDED, _ao_terminar)
		DisplayServer.tts_set_utterance_callback(DisplayServer.TTS_UTTERANCE_CANCELED, _ao_terminar)
	get_tree().on_request_permissions_result.connect(_permissao)


## Dá pra ouvir neste aparelho?
func pode_ouvir() -> bool:
	return _java != null


func _tem_tts() -> bool:
	return DisplayServer.get_name() != "headless" and ProjectSettings.get_setting("audio/general/text_to_speech", false)


# ------------------------------------------------------------------ ouvir

func ouvir() -> void:
	if _java == null:
		falhou.emit("Reconhecimento de voz só funciona no celular. Digite a frase.")
		return
	if not OS.request_permission("android.permission.RECORD_AUDIO"):
		_esperando_permissao = true
		return  # pede a permissão; quando o jogador aceitar, começa a ouvir
	_comecar()


var _esperando_permissao := false


func _permissao(perm: String, ok: bool) -> void:
	if not _esperando_permissao or not perm.ends_with("RECORD_AUDIO"):
		return
	_esperando_permissao = false
	if ok:
		_comecar()
	else:
		falhou.emit(ERROS[9])


func _comecar() -> void:
	parar_fala()  # o personagem cala a boca pra te ouvir
	if not bool(_java.call("disponivel")):
		falhou.emit("Esse celular não tem reconhecimento de voz. Instale o app Google e tente de novo.")
		return
	_java.call("ouvir", LINGUA)
	ativo = true
	_tempo = 0.0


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
			var alts := str(_java.call("resultado")).split("|", false)
			if alts.is_empty():
				falhou.emit(ERROS[7])
			else:
				entendeu.emit(alts[0])
		elif st.begins_with("erro:"):
			ativo = false
			_java.call("cancelar")
			var cod := st.substr(5).to_int()
			falhou.emit(ERROS.get(cod, "Não deu pra ouvir (%s). Tenta de novo." % st.substr(5)))
		else:
			ouvindo.emit(float(int(_java.call("nivel"))) / 100.0, str(_java.call("parcial")))
			if _tempo > 15.0:
				ativo = false
				_java.call("cancelar")
				falhou.emit(ERROS[6])
	if _fala_sem_tts > 0.0:
		_fala_sem_tts -= delta
		if _fala_sem_tts <= 0.0:
			terminou_fala.emit(_fala_atual)
			_fala_atual = ""
			_proxima()


# ------------------------------------------------------------------ falar

## Põe uma fala na fila. chave identifica quem fala (ex.: "chico").
func falar(chave: String, texto: String, tom := 1.0, ritmo := 1.0) -> void:
	_fila.append({"chave": chave, "texto": texto, "tom": tom, "ritmo": ritmo})
	if _fala_atual == "" and _falando.is_empty():
		_proxima()


func falando() -> bool:
	return _fala_atual != "" or not _falando.is_empty() or not _fila.is_empty()


func parar_fala() -> void:
	_fila.clear()
	if _tem_tts():
		DisplayServer.tts_stop()
	_falando.clear()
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
	var voz := _voz_pt()
	if falar_ligado and _tem_tts() and voz != "":
		var id := _prox_id
		_prox_id += 1
		_falando[id] = f.chave
		comecou_fala.emit(f.chave, f.texto)
		DisplayServer.tts_speak(_pra_falar(f.texto), voz, 100, clampf(f.tom, 0.0, 2.0), clampf(f.ritmo, 0.1, 10.0), id)
		# segurança: se o leitor não avisar o fim, segue a fila mesmo assim
		_fala_sem_tts = duracao(f.texto, f.ritmo) + 4.0
	else:
		comecou_fala.emit(f.chave, f.texto)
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


## Escolhe uma voz em português (de preferência do Brasil).
func _voz_pt() -> String:
	if not _tem_tts():
		return ""
	if _vozes.is_empty():
		if _buscas_voz > 30:
			return ""  # o aparelho não tem leitor de voz: fica só no balão
		_buscas_voz += 1
		_vozes = DisplayServer.tts_get_voices()
	var melhor := ""
	var pontos := -1
	for v in _vozes:
		var lang := str(v.get("language", "")).to_lower()
		var id := str(v.get("id", ""))
		if not lang.begins_with("pt"):
			continue
		var p := 1
		if lang.find("br") >= 0:
			p += 2
		if id.to_lower().find("local") >= 0:
			p += 1  # funciona sem internet
		if p > pontos:
			pontos = p
			melhor = id
	if melhor == "" and not _vozes.is_empty():
		_vozes = []  # no Android as vozes carregam depois: tenta de novo na próxima
	return melhor


## Ajustes pro leitor não falar besteira (risadas, símbolos de naipe).
static func _pra_falar(t: String) -> String:
	var r := RegEx.new()
	r.compile("[kK]{3,}")
	t = r.sub(t, "rá rá rá", true)
	t = t.replace("♠", " de espadas").replace("♥", " de copas").replace("♦", " de ouros").replace("♣", " de paus")
	return t
