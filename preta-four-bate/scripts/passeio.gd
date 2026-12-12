class_name Passeio
extends Node3D
## Passeio pelo bar: seu personagem levanta da cadeira e anda pelo Bar do Chico.
## Joystick na esquerda pra andar, arrastar o dedo no resto da tela pra olhar em volta.
## Chegando perto das coisas aparece um botão pra interagir: trocar a música do rádio,
## fazer carinho no cachorro e no gato, pedir um café no balcão, olhar a rua, conversar
## com o pessoal... SENTAR volta pra mesa (o personagem anda sozinho até a cadeira).

const VEL := 1.55  # m/s andando
const RAIO := 0.24  # "tamanho" do corpo pra não atravessar as coisas
const SALA := 3.68
const CADEIRA := Vector3(0, 0, 1.28)  # onde você fica em pé ao levantar da cadeira
const DIST_3P := 1.55

var g  # game
var ativo := false
var corpo: Pessoa
var primeira_pessoa := false
var yaw := 0.0  # pra onde a câmera olha
var pitch := 0.32
var _corpo_yaw := 0.0
var _mover := Vector2.ZERO  # joystick: x direita, y pra frente
var _voltando := false
var _voltando_t := 0.0
var _transicao := 0.0  # 0..1 enquanto a câmera passa da mesa pro passeio (ou volta)
var _cam_de := Transform3D()
var _alvo_int := {}  # interação mais perto
var _aviso_vez := false
var _vez_t := 0.0
var _copo: Node3D
var _olhar_ate := 0.0

# toque
var _joy_idx := -1
var _joy_centro := Vector2.ZERO
var _olhar_idx := -1
var _teclas := Vector2.ZERO

# interface
var ui: CanvasLayer
var _ui_root: Control
var _joy_base: Control
var _joy_bola: Control
var _btn_int: Button
var _btn_sentar: Button
var _btn_cam: Button
var _aviso: Label
var _status: Label


func setup(jogo) -> void:
	g = jogo
	_montar_ui()


# =================================================================== entrar e sair

func pode_levantar() -> bool:
	return not ativo and g.phase != g.Phase.MENU and not g.table_view and not g.get_tree().paused \
		and not g.hud.overlay.visible


func levantar() -> void:
	if not pode_levantar():
		return
	ativo = true
	_voltando = false
	_aviso_vez = false
	primeira_pessoa = false
	corpo = Pessoa.new(clampi(int(g.perfil.avatar), 0, 4), false, "em_pe")
	corpo.position = Vector3(0, 0, 0.95)
	corpo.rotation.y = 0.0
	g.add_child(corpo)
	_corpo_yaw = 0.0
	yaw = 0.0
	pitch = 0.32
	var tw := create_tween()
	tw.tween_property(corpo, "position", CADEIRA, 0.45).set_trans(Tween.TRANS_SINE)
	_cam_de = g.camera.global_transform
	_transicao = 0.0
	g.hand_anchor.visible = false
	g.hud.game_ui.visible = false
	_ui_root.visible = true
	_btn_cam.text = "1ª PESSOA"
	Som.tocar("clique")
	g.hud.toast("Passeando pelo bar. Toque em SENTAR pra voltar pra mesa.", Color(1.0, 0.85, 0.5))


func sentar() -> void:
	if not ativo or _voltando:
		return
	_voltando = true
	_voltando_t = 0.0


func _sentar_agora() -> void:
	ativo = false
	_voltando = false
	_ui_root.visible = false
	if corpo:
		corpo.queue_free()
		corpo = null
	if is_instance_valid(_copo):
		_copo.queue_free()
	_copo = null
	g.hand_anchor.visible = true
	var de: Transform3D = g.camera.global_transform
	g.camera.position = g.CAM_POS
	g.camera.rotation = Vector3(g.base_pitch + g.cam_pitch, g.cam_yaw, 0)
	var para: Transform3D = g.camera.global_transform
	g.camera.global_transform = de
	var tw := create_tween()
	tw.tween_method(func(k: float): g.camera.global_transform = de.interpolate_with(para, k), 0.0, 1.0, 0.5) \
		.set_trans(Tween.TRANS_SINE)
	if not g.hud.overlay.visible:
		g.hud.game_ui.visible = true
	g._update_ui()


# =================================================================== a cada quadro

func _process(delta: float) -> void:
	if not ativo:
		return
	if not g.hud.overlay.visible and g.hud.game_ui.visible:
		g.hud.game_ui.visible = false  # alguma janela fechou e mostrou o jogo de novo
	var dir := Vector2.ZERO
	if _voltando:
		_voltando_t += delta
		var falta := Vector2(CADEIRA.x - corpo.position.x, CADEIRA.z - corpo.position.z)
		if falta.length() < 0.12 or _voltando_t > 7.0:
			_sentar_agora()
			return
		dir = falta.normalized()
		# contorna a mesa: se a mesa está no caminho, anda de lado em volta dela
		var p2 := Vector2(corpo.position.x, corpo.position.z)
		if p2.length() < 1.7 and p2.normalized().dot(Vector2(0, 1)) < 0.9:
			var tang := Vector2(-p2.y, p2.x).normalized()
			if tang.dot(Vector2(0, 1) - p2.normalized()) < 0.0:
				tang = -tang
			dir = (tang + p2.normalized() * 0.35).normalized()
	else:
		var m := _mover + _teclas
		if m.length() > 1.0:
			m = m.normalized()
		if m.length() > 0.08:
			# relativo pra onde a câmera olha
			var fr := Vector2(-sin(yaw), -cos(yaw))
			var di := Vector2(cos(yaw), -sin(yaw))
			dir = fr * m.y + di * m.x
	var vel := dir * VEL * (1.0 if _voltando else 1.0)
	var antes := corpo.position
	if dir.length() > 0.01:
		var novo := corpo.position + Vector3(vel.x, 0, vel.y) * delta
		corpo.position = _colidir(novo)
		var alvo_yaw := atan2(-dir.x, -dir.y)
		_corpo_yaw = lerp_angle(_corpo_yaw, alvo_yaw, minf(delta * 10.0, 1.0))
		corpo.rotation.y = _corpo_yaw
	var andou := Vector2(corpo.position.x - antes.x, corpo.position.z - antes.z).length()
	corpo.andar = move_toward(corpo.andar, clampf(andou / maxf(delta, 0.001) / VEL, 0.0, 1.0), delta * 6.0)
	corpo._fase += andou * 7.5
	if primeira_pessoa and not _voltando:
		_corpo_yaw = yaw
		corpo.rotation.y = yaw
	_atualizar_camera(delta)
	_olhares()
	_interacoes()
	_vez(delta)


## Empurra pra fora da mesa, do balcão, das pessoas e das paredes.
func _colidir(p: Vector3) -> Vector3:
	p.x = clampf(p.x, -SALA, SALA)
	p.z = clampf(p.z, -SALA, SALA)
	for i in 3:
		for c in _circulos():
			var d := Vector2(p.x - c.x, p.z - c.y)
			var r: float = c.z + RAIO
			if d.length() < r:
				var n := d.normalized() if d.length() > 0.001 else Vector2(0, 1)
				p.x = c.x + n.x * r
				p.z = c.y + n.y * r
		for b in _caixas():
			var mn: Vector2 = b[0] - Vector2(RAIO, RAIO)
			var mx: Vector2 = b[1] + Vector2(RAIO, RAIO)
			if p.x > mn.x and p.x < mx.x and p.z > mn.y and p.z < mx.y:
				# sai pelo lado mais perto
				var opc := [[p.x - mn.x, Vector2(mn.x, p.z)], [mx.x - p.x, Vector2(mx.x, p.z)],
					[p.z - mn.y, Vector2(p.x, mn.y)], [mx.y - p.z, Vector2(p.x, mx.y)]]
				opc.sort_custom(func(a, b2): return a[0] < b2[0])
				var q: Vector2 = opc[0][1]
				p.x = q.x
				p.z = q.y
		p.x = clampf(p.x, -SALA, SALA)
		p.z = clampf(p.z, -SALA, SALA)
	return p


## Obstáculos redondos: Vector3(x, z, raio).
func _circulos() -> Array:
	var r: Array = [Vector3(0, 0, 1.08)]  # mesa com as cadeiras e o pessoal jogando
	for pe in g.plateia:
		if is_instance_valid(pe) and (pe as Node3D).visible:
			r.append(Vector3(pe.global_position.x, pe.global_position.z, 0.3 if pe.em_pe else 0.38))
	if g.menino and g.menino.visible and Vector2(g.menino.global_position.x, g.menino.global_position.z).length() > 1.25:
		r.append(Vector3(g.menino.global_position.x, g.menino.global_position.z, 0.2))
	if g.bar:
		var c: Node3D = g.bar.cachorro
		r.append(Vector3(c.global_position.x, c.global_position.z, 0.28))
		r.append(Vector3(g.bar.BALDE.x, g.bar.BALDE.z, 0.18))
		if g.bar.maria and g.bar.maria.visible:
			r.append(Vector3(g.bar.maria.global_position.x, g.bar.maria.global_position.z, 0.3))
	if g.enfeites_bar:
		if g.enfeites_bar._feitos.has("Veterano"):
			r.append(Vector3(3.45, 3.35, 0.3))
		if g.enfeites_bar._feitos.has("Freguês da casa"):
			r.append(Vector3(-3.72, 2.25, 0.25))
	return r


## Obstáculos retangulares: [min(x, z), max(x, z)].
func _caixas() -> Array:
	return [
		[Vector2(-1.35, -4.0), Vector2(1.95, -2.98)],  # balcão
		[Vector2(-2.05, -4.0), Vector2(-1.45, -2.75)],  # engradados
		[Vector2(-4.0, -3.3), Vector2(-3.18, -2.1)],  # freezer
		[Vector2(2.95, -4.0), Vector2(4.0, -0.6)],  # rede
	]


func _atualizar_camera(delta: float) -> void:
	var cab := corpo.global_position + Vector3(0, 1.58, 0)
	var t := Transform3D()
	if primeira_pessoa:
		var fr := Vector3(-sin(yaw) * cos(pitch - 0.32), sin(-(pitch - 0.32)), -cos(yaw) * cos(pitch - 0.32))
		var pos := cab + Vector3(-sin(yaw), 0, -cos(yaw)) * 0.12
		t = Transform3D(Basis(), pos).looking_at(pos + fr, Vector3.UP)
		corpo.visible = false
	else:
		corpo.visible = true
		var atras := Vector3(sin(yaw), 0, cos(yaw))
		var pos := cab + atras * cos(pitch) * DIST_3P + Vector3(0, sin(pitch) * DIST_3P, 0)
		pos.x = clampf(pos.x, -3.82, 3.82)
		pos.z = clampf(pos.z, -3.82, 3.82)
		pos.y = clampf(pos.y, 0.4, 2.6)
		var alvo := cab + Vector3(0, -0.15, 0) - atras * 0.35
		t = Transform3D(Basis(), pos).looking_at(alvo, Vector3.UP)
	if _transicao < 1.0:
		_transicao = minf(_transicao + delta * 1.8, 1.0)
		var k := smoothstep(0.0, 1.0, _transicao)
		g.camera.global_transform = _cam_de.interpolate_with(t, k)
	else:
		g.camera.global_transform = g.camera.global_transform.interpolate_with(t, minf(delta * 12.0, 1.0))


## O pessoal olha pra você quando passa perto; seu personagem olha o que está perto.
func _olhares() -> void:
	var cab := corpo.global_position + Vector3(0, 1.55, 0)
	for pe in g.plateia:
		if is_instance_valid(pe):
			var d := Vector2(pe.global_position.x - cab.x, pe.global_position.z - cab.z).length()
			if d < 1.8:
				pe.olhar_vez = cab
				pe.olhar_mesa = cab
	var alvo := corpo.global_position + Vector3(-sin(_corpo_yaw), 1.45, -cos(_corpo_yaw)) * Vector3(2, 1, 2)
	if not _alvo_int.is_empty():
		alvo = _alvo_int.pos
	corpo.olhar_vez = alvo
	corpo.olhar_mesa = alvo


# =================================================================== interações

func _interacoes() -> void:
	var melhor := {}
	if not _voltando:
		var p := Vector2(corpo.position.x, corpo.position.z)
		var fr := Vector2(-sin(_corpo_yaw), -cos(_corpo_yaw))
		var melhor_d := INF
		for it in _lista():
			var q := Vector2(it.pos.x, it.pos.z)
			var d := p.distance_to(q)
			if d > float(it.raio):
				continue
			# prefere o que está na frente
			var custo := d - maxf(fr.dot((q - p).normalized()), 0.0) * 0.35 - float(it.get("prio", 0.0))
			if custo < melhor_d:
				melhor_d = custo
				melhor = it
	_alvo_int = melhor
	_btn_int.visible = not melhor.is_empty()
	if not melhor.is_empty():
		_btn_int.text = melhor.texto


func _lista() -> Array:
	var r: Array = []
	var b = g.bar
	if g._radio_no:
		r.append({"pos": g._radio_no.global_position + Vector3(0, 0.1, 0), "raio": 1.15, "texto": "TROCAR A MÚSICA", "prio": 0.4,
			"acao": func(): _gesto_para(g._radio_no.global_position + Vector3(0, 0.1, 0)); g._trocar_faixa()})
	if b:
		var gato: Node3D = b.gato
		r.append({"pos": gato.global_position + Vector3(0, 0.15, 0), "raio": 1.1, "texto": "CARINHO NO GATO",
			"acao": _carinho_gato})
		var cao: Node3D = b.cachorro
		r.append({"pos": cao.global_position + Vector3(0, 0.3, 0), "raio": 1.05, "texto": "CARINHO NO CACHORRO",
			"acao": _carinho_cachorro})
		# balcão: pedir um café ou uma cachaça (o ponto mais perto do balcão)
		var x := clampf(corpo.position.x, -1.2, 1.8)
		r.append({"pos": Vector3(x, 1.05, -3.1), "raio": 0.75, "texto": "PEDIR UM CAFÉ", "acao": _cafe})
	r.append({"pos": Vector3(-2.7, 1.5, -3.95), "raio": 1.3, "texto": "OLHAR A RUA", "acao": _olhar_rua})
	if g._na_rede:
		r.append({"pos": g._na_rede.global_position + Vector3(0, 0.7, 0), "raio": 1.35, "texto": "CONVERSAR COM O TONHO",
			"acao": func(): _falar("Tonho, " + ["conta um causo", "conta uma piada", "como é que tá aí na rede?"][randi() % 3])})
	if g.menino and g.menino.visible:
		r.append({"pos": g.menino.global_position + Vector3(0, 1.0, 0), "raio": 0.95, "texto": "FALAR COM O JUNIM",
			"acao": func(): g._mostrar_respostas_junim()})
	var nomes := {1: "CHICO", 2: "ZÉ BIGODE", 3: "RAIMUNDO"}
	for i in range(1, 4):
		var pe = g.pessoas[i]
		if pe == null or g._chave_lugar(i) == "":
			continue
		var nome: String = g.players[i].name
		r.append({"pos": (pe as Node3D).global_position + Vector3(0, 1.15, 0), "raio": 1.05,
			"texto": "CONVERSAR COM %s" % str(nomes.get(i, nome.to_upper())),
			"acao": func(): _falar(nome.split(" ")[0] + ", " + ["conta uma piada", "conta um causo", "quem tá ganhando?", "fala de futebol"][randi() % 4])})
	for k in g.plateia.size():
		var pe: Pessoa = g.plateia[k]
		if is_instance_valid(pe):
			r.append({"pos": pe.global_position + Vector3(0, 1.4 if pe.em_pe else 1.0, 0), "raio": 0.95,
				"texto": "PUXAR CONVERSA", "acao": func(): _prosa(pe)})
	var e = g.enfeites_bar
	if e:
		if e._feitos.has("Freguês da casa"):
			r.append({"pos": Vector3(-3.72, 0.3, 2.25), "raio": 1.0, "texto": "TOCAR A SANFONA", "acao": _sanfona})
		if e._feitos.has("Veterano"):
			r.append({"pos": Vector3(3.45, 1.0, 3.35), "raio": 1.0, "texto": "BEBER ÁGUA DO FILTRO", "acao": _agua})
		if e._feitos.has("Preta na mão"):
			r.append({"pos": Vector3(3.92, 1.78, 2.05), "raio": 1.2, "texto": "OLHAR O QUADRO",
				"acao": func(): g.hud.toast("O quadro do Padim, presente da tua primeira preta.", Color(1.0, 0.85, 0.5))})
	r.append({"pos": CADEIRA + Vector3(0, 0.9, -0.4), "raio": 0.6, "texto": "SENTAR NA MESA", "acao": sentar})
	return r


func interagir() -> void:
	if _alvo_int.is_empty():
		return
	Som.tocar("clique")
	(_alvo_int.acao as Callable).call()


func _gesto_para(alvo: Vector3) -> void:
	if corpo:
		corpo.gesto(alvo, 0.5)


func _falar(frase: String) -> void:
	if g.voz.falando():
		g.hud.toast("Espera, tem gente falando!", Color(1.0, 0.7, 0.4))
		return
	g._ouvir_frase(frase)


const PROSA := [
	"Rapaz, tu tá jogando bem hoje, viu?",
	"O Zé Bigode é liso que só, cuidado com ele!",
	"Esse Raimundo pega tudo do lixo, oxe!",
	"Quando a chuva aperta, o telhado do Chico vira peneira.",
	"Tu viu o jogo do Ceará domingo? Que sofrimento!",
	"Eu só tô olhando, ainda não tenho milho pra apostar.",
	"Ô calor da peste! Liga esse ventilador direito, Chico!",
	"Já tô aqui desde as quatro da tarde, a mulher vai me matar.",
	"Bate logo essa rodada que eu quero jogar a próxima!",
	"Vai uma cachacinha aí? É por conta do Chico, hehe.",
]


func _prosa(pe: Pessoa) -> void:
	pe.falar(3.0)
	var frase: String = PROSA[randi() % PROSA.size()]
	var cab := pe.global_position + Vector3(0, 1.85 if pe.em_pe else 1.45, 0)
	var pos: Vector2 = g.camera.unproject_position(cab) - Vector2(0, 40)
	if g.camera.is_position_behind(cab):
		pos = g.hud.root.size * Vector2(0.5, 0.3)
	pos.x = clampf(pos.x, 160.0, g.hud.root.size.x - 160.0)
	g.hud.balao_em("prosa", pos, frase, 3.6)


func _carinho_gato() -> void:
	var gato: Node3D = g.bar.gato
	_gesto_para(gato.global_position + Vector3(0, 0.15, 0))
	gato.miar()
	gato._parado_ate = gato._t + 4.0
	g.hud.toast("Rrrrrr... o gato gostou do carinho.", Color(1.0, 0.85, 0.5))


func _carinho_cachorro() -> void:
	var cao: Node3D = g.bar.cachorro
	_gesto_para(cao.global_position + Vector3(0, 0.35, 0))
	cao.levantar(4.0)
	if randf() < 0.5:
		g.bar.som("amb_latido", cao.global_position + Vector3(0, 0.4, 0), -12.0)
	g.hud.toast("O cachorro balançou o rabo todo feliz!", Color(1.0, 0.85, 0.5))


func _cafe() -> void:
	if is_instance_valid(_copo):
		_copo.queue_free()
	var cachaca := randf() < 0.4
	var pos := Vector3(clampf(corpo.position.x, -1.2, 1.8), 1.05, -3.1)
	_copo = g.bar._copo(cachaca)
	if _copo.get_parent():
		_copo.get_parent().remove_child(_copo)
	g.add_child(_copo)
	_copo.global_position = pos
	g.bar.som("amb_copo", pos, -8.0)
	corpo.beber(pos + Vector3(0, 0.05, 0))
	get_tree().create_timer(1.1).timeout.connect(func(): g.bar.som("amb_gole", corpo.global_position + Vector3(0, 1.5, 0) if corpo else pos, -6.0))
	g.hud.toast("Uma lapada de cachaça pra dar sorte!" if cachaca else "Cafezinho passado na hora!", Color(1.0, 0.85, 0.5))
	var c := _copo
	get_tree().create_timer(6.0).timeout.connect(func():
		if is_instance_valid(c):
			c.queue_free())


func _olhar_rua() -> void:
	primeira_pessoa = true
	_btn_cam.text = "3ª PESSOA"
	var d := Vector3(-2.7, 0, -3.95) - corpo.position
	yaw = atan2(-d.x, -d.z)
	pitch = 0.32
	var b = g.bar
	var txt := "Lá fora tá tudo calmo."
	if b and b._chuva > 0.2:
		txt = "Tá chovendo que só lá fora!"
	elif b and b.hora < 18.3:
		txt = "O sol tá se pondo atrás do mandacaru."
	elif b:
		txt = "A lua já saiu. Noite bonita no sertão."
	g.hud.toast(txt, Color(1.0, 0.85, 0.5))


func _sanfona() -> void:
	Som.tocar("bateu")
	g.hud.toast("Fuen fuen! Tocou um forrozinho na sanfona.", Color(1.0, 0.85, 0.5))
	for pe in g.plateia:
		if is_instance_valid(pe) and randf() < 0.6:
			pe.comemorar()


func _agua() -> void:
	g.bar.som("amb_gole", corpo.global_position + Vector3(0, 1.5, 0), -6.0)
	g.hud.toast("Água fresquinha do filtro de barro.", Color(0.7, 0.9, 1.0))


# =================================================================== sua vez

func _precisa_de_voce() -> bool:
	return g._my_turn() or (g.phase == g.Phase.DEAL_WAIT and g.current == 0)


func _vez(delta: float) -> void:
	var precisa := _precisa_de_voce()
	if precisa and not _aviso_vez:
		_aviso_vez = true
		_vez_t = 0.0
		Som.tocar("sua_vez")
		if g.perfil.vibrar:
			Input.vibrate_handheld(80)
	elif not precisa:
		_aviso_vez = false
	_aviso.visible = _aviso_vez
	if _aviso_vez:
		_vez_t += delta
		_aviso.modulate.a = 0.65 + 0.35 * sin(_vez_t * 6.0)
		if g.online and _vez_t > 15.0 and not _voltando:
			sentar()  # online os outros estão esperando
	var nomes := ""
	if g.current >= 0 and g.current < g.players.size():
		nomes = "Vez de %s" % ("você" if g.current == 0 else str(g.players[g.current].name))
	_status.text = nomes


# =================================================================== toque, teclado e interface

func _input(event: InputEvent) -> void:
	if not ativo:
		return
	if event is InputEventKey:
		_teclas = Vector2(
			float(Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT)) - float(Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT)),
			float(Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP)) - float(Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN)))
		if event.pressed and not event.echo and event.keycode in [KEY_E, KEY_SPACE]:
			interagir()
		return
	if g.hud.overlay.visible or (g.hud.volumes_painel != null):
		_soltar_tudo()
		return
	if event is InputEventScreenTouch:
		if event.pressed:
			if _em_botao(event.position):
				return
			var tam: Vector2 = _ui_root.size
			if _joy_idx == -1 and event.position.x < tam.x * 0.42 and event.position.y > tam.y * 0.35:
				_joy_idx = event.index
				_joy_centro = event.position
				_joy_base.position = event.position - _joy_base.size * 0.5
				_joy_bola.position = _joy_base.size * 0.5 - _joy_bola.size * 0.5
				_joy_base.modulate.a = 1.0
				get_viewport().set_input_as_handled()
			elif _olhar_idx == -1:
				_olhar_idx = event.index
				get_viewport().set_input_as_handled()
		else:
			if event.index == _joy_idx:
				_joy_idx = -1
				_mover = Vector2.ZERO
				_joy_bola.position = _joy_base.size * 0.5 - _joy_bola.size * 0.5
				_joy_base.modulate.a = 0.55
				get_viewport().set_input_as_handled()
			elif event.index == _olhar_idx:
				_olhar_idx = -1
				get_viewport().set_input_as_handled()
	elif event is InputEventScreenDrag:
		if event.index == _joy_idx:
			var d: Vector2 = event.position - _joy_centro
			var raio := _joy_base.size.x * 0.42
			if d.length() > raio:
				d = d.normalized() * raio
			_joy_bola.position = _joy_base.size * 0.5 - _joy_bola.size * 0.5 + d
			_mover = Vector2(d.x, -d.y) / raio
			get_viewport().set_input_as_handled()
		elif event.index == _olhar_idx:
			yaw -= event.relative.x * 0.006
			pitch = clampf(pitch + event.relative.y * 0.004, -0.6 if primeira_pessoa else -0.15, 1.05)
			get_viewport().set_input_as_handled()


func _soltar_tudo() -> void:
	_joy_idx = -1
	_olhar_idx = -1
	_mover = Vector2.ZERO


func _em_botao(p: Vector2) -> bool:
	for b in [_btn_int, _btn_sentar, _btn_cam]:
		if (b as Control).visible and (b as Control).get_global_rect().grow(6).has_point(p):
			return true
	return false


func _montar_ui() -> void:
	var h = g.hud
	ui = CanvasLayer.new()
	ui.layer = 9  # abaixo das janelas do jogo (hud = 10)
	add_child(ui)
	_ui_root = Control.new()
	_ui_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ui_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui_root.theme = h.root.theme
	_ui_root.visible = false
	ui.add_child(_ui_root)

	# joystick (aparece onde o dedo encosta, na metade esquerda)
	_joy_base = Panel.new()
	_joy_base.size = Vector2(190, 190)
	_joy_base.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_joy_base.add_theme_stylebox_override("panel", h._box(Color(0, 0, 0, 0.28), 95, Color(1, 0.9, 0.6, 0.6), 3))
	_joy_base.modulate.a = 0.55
	_ui_root.add_child(_joy_base)
	_joy_bola = Panel.new()
	_joy_bola.size = Vector2(84, 84)
	_joy_bola.position = _joy_base.size * 0.5 - _joy_bola.size * 0.5
	_joy_bola.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_joy_bola.add_theme_stylebox_override("panel", h._box(Color(1.0, 0.85, 0.45, 0.85), 42, Color(0.45, 0.25, 0.08), 3))
	_joy_base.add_child(_joy_bola)
	_ui_root.resized.connect(_posicionar)

	_btn_sentar = _botao("SENTAR", Color(0.15, 0.55, 0.28), Vector2(190, 70), 26, sentar)
	_btn_cam = _botao("1ª PESSOA", Color(0.3, 0.26, 0.2), Vector2(170, 56), 20, func():
		primeira_pessoa = not primeira_pessoa
		pitch = 0.32
		_btn_cam.text = "3ª PESSOA" if primeira_pessoa else "1ª PESSOA")
	_btn_int = _botao("INTERAGIR", Color(0.72, 0.5, 0.08), Vector2(330, 84), 24, interagir)
	_btn_int.visible = false

	_aviso = h._label("SUA VEZ! Toque em SENTAR", 30, Color(1.0, 0.85, 0.3), 8)
	_aviso.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_aviso.position.y = 90
	_aviso.visible = false
	_ui_root.add_child(_aviso)
	_status = h._label("", 18, Color(0.98, 0.93, 0.82), 4)
	_ui_root.add_child(_status)
	var dica: Label = h._label("Joystick: arraste na esquerda · Olhar: arraste na direita", 15, Color(0.9, 0.85, 0.75, 0.8), 3)
	dica.name = "dica"
	_ui_root.add_child(dica)
	_posicionar()


func _botao(txt: String, cor: Color, tam: Vector2, fonte: int, acao: Callable) -> Button:
	var b := Button.new()
	b.text = txt
	b.custom_minimum_size = tam
	b.size = tam
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", fonte)
	g.hud._style_button(b, cor)
	b.pressed.connect(acao)
	b.button_down.connect(func(): g.hud._bump(b))
	_ui_root.add_child(b)
	return b


func _posicionar() -> void:
	var tam: Vector2 = _ui_root.size
	if tam.x < 10:
		return
	_joy_base.position = Vector2(90, tam.y - 260)
	_btn_sentar.position = Vector2(tam.x - 210, 18)
	_btn_cam.position = Vector2(tam.x - 400, 25)
	_btn_int.position = Vector2(tam.x - 350, tam.y - 120)
	_aviso.position = Vector2(tam.x * 0.5 - 220, 96)
	_aviso.size = Vector2(440, 40)
	_status.position = Vector2(22, 26)
	var dica: Control = _ui_root.get_node("dica")
	dica.position = Vector2(22, tam.y - 36)
