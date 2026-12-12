class_name BarVida
extends Node3D
## A vida do bar em volta da mesa: o cachorro magro, o gato do balcão, a chuva no telhado
## (com relâmpago e goteira), a tarde virando noite, a Dona Maria chamando o Chico, a cachaça
## e o café na mesa e os barulhos (grilo, moto passando, ventilador rangendo).
## O jogo (game.gd) cria este nó e chama setup(); o resto acontece sozinho em _process().

const SONS := "res://assets/sons/"
const BALDE := Vector3(2.3, 0, 1.55)
const GOTA_TETO := 2.82
const GARRAFA_POS := Vector3(1.48, 1.05, -3.04)
const VENTILADOR := Vector3(1.4, 2.6, -0.9)

var g  # o jogo (game.gd)
var t := 0.0

# ---- hora do dia: começa no fim da tarde e vai escurecendo
var hora := 17.2
const MIN_POR_HORA := 5.0  # minutos de verdade pra passar uma hora no bar

# ---- chuva
var chovendo := false
var _chuva := 0.0  # 0..1 (sobe e desce devagar)
var _prox_chuva := 0.0
var _fim_chuva := 0.0
var _prox_raio := 0.0
var _raio := 0.0
var _trovao_em := -1.0
var _prox_gota := 0.0
var _gota: MeshInstance3D
var _som_chuva: AudioStreamPlayer
var _som_trovao: AudioStreamPlayer

# ---- barulhos
var _grilo: AudioStreamPlayer3D
var _moto: AudioStreamPlayer3D
var _prox_moto := 0.0
var _moto_ini := -100.0
var _prox_vent := 0.0
var _un: AudioStreamPlayer3D  # sons curtos posicionados (um por vez basta)
var _un2: AudioStreamPlayer3D

# ---- bichos e gente
var cachorro: Cachorro
var gato: Gato
var maria: Pessoa
var _prox_maria := 0.0
var _maria_fase := 0
var _maria_t := 0.0
var _garrafa: Node3D
var _garrafa_caida := false

# ---- copos na mesa
var copos := {}  # lugar -> Node3D
var _prox_gole := {}
var _bebendo := {}  # lugar -> fim do gole
var _rodada := -1
var _potes := 0


func setup(jogo) -> void:
	g = jogo
	_prox_chuva = randf_range(150.0, 330.0)
	_prox_moto = randf_range(60.0, 150.0)
	_prox_vent = randf_range(10.0, 25.0)
	_prox_maria = randf_range(200.0, 360.0)
	_som_chuva = _tocador(SONS + "amb_chuva.wav", true)
	_som_chuva.volume_db = -60.0
	_som_trovao = _tocador(SONS + "amb_trovao.wav")
	_grilo = _tocador3d(SONS + "amb_grilo.wav", Vector3(-2.7, 1.1, -4.6), true)
	_grilo.volume_db = -60.0
	_grilo.unit_size = 3.0
	_moto = _tocador3d(SONS + "amb_moto.wav", Vector3(-6, 0.8, 4.8))
	_moto.unit_size = 6.0
	_un = _tocador3d("", Vector3.ZERO)
	_un2 = _tocador3d("", Vector3.ZERO)
	_balde()
	cachorro = Cachorro.new()
	cachorro.position = Vector3(-1.45, 0, 1.2)
	cachorro.rotation.y = -2.3
	add_child(cachorro)
	gato = Gato.new()
	gato.position = Vector3(-0.9, 1.05, -3.48)
	add_child(gato)
	_garrafa = _fazer_garrafa()
	maria = Pessoa.new(12, false, "em_pe")
	maria.pose = 2
	maria.position = Vector3(-3.62, 0, -1.4)
	maria.rotation.y = -PI / 2
	maria.visible = false
	add_child(maria)


func _tocador(caminho: String, loop := false) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	p.bus = Som.bus("Chuva")  # só a chuva e o trovão usam o tocador sem posição
	p.stream = _carregar(caminho, loop)
	p.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(p)
	return p


func _tocador3d(caminho: String, pos: Vector3, loop := false) -> AudioStreamPlayer3D:
	var p := AudioStreamPlayer3D.new()
	p.bus = Som.bus("Ambiente")
	if caminho != "":
		p.stream = _carregar(caminho, loop)
	p.position = pos
	p.unit_size = 2.0
	add_child(p)
	return p


func _carregar(caminho: String, loop := false) -> AudioStream:
	if not ResourceLoader.exists(caminho):
		return null
	var s = load(caminho)
	if loop and s is AudioStreamWAV:
		s = (s as AudioStreamWAV).duplicate()
		s.loop_mode = AudioStreamWAV.LOOP_FORWARD
		s.loop_begin = 0
		s.loop_end = int(s.get_length() * s.mix_rate)
	return s


## Toca um som curto num ponto da sala.
func som(nome: String, pos: Vector3, vol := 0.0) -> void:
	if not Som.ligado:
		return
	var p := _un if not _un.playing else _un2
	p.stream = _carregar(SONS + nome + ".wav")
	p.bus = Som.bus("Chuva" if nome == "amb_goteira" else "Ambiente")
	p.position = pos
	p.volume_db = vol
	p.pitch_scale = randf_range(0.94, 1.06)
	p.play()


func _process(delta: float) -> void:
	if g == null:
		return
	t += delta
	_hora(delta)
	_tempo_chuva(delta)
	_barulhos(delta)
	_rodada_e_copos(delta)
	_dona_maria(delta)
	_gato_garrafa()
	# o milho caindo no pote acorda o cachorro
	var potes: int = int(g.pot_bate) + int(g.pot_preta) + int(g.pot_four)
	if potes > _potes and t > 3.0:
		cachorro.levantar(4.0)
	_potes = potes


# =================================================================== hora do dia

func _hora(delta: float) -> void:
	if g.phase != g.Phase.MENU:
		hora = minf(hora + delta / (MIN_POR_HORA * 60.0), 23.9)
	var tarde := clampf((18.7 - hora) / 1.4, 0.0, 1.0)
	if g.ceu_mat:
		g.ceu_mat.set_shader_parameter("tarde", tarde)
		g.ceu_mat.set_shader_parameter("chuva", _chuva)
		g.ceu_mat.set_shader_parameter("relampago", _raio)
	if g.lua_luz:
		var cor := Color(0.45, 0.55, 0.9).lerp(Color(1.0, 0.6, 0.32), tarde)
		g.lua_luz.light_color = cor.lerp(Color(0.8, 0.85, 1.0), clampf(_raio, 0.0, 1.0))
		g.lua_luz.light_energy = lerpf(0.35, 0.9, tarde) * (1.0 - _chuva * 0.6) + _raio * 3.5
		g.lua_luz.omni_range = lerpf(2.2, 3.4, tarde) + _raio * 3.0
	if g.ambiente:
		g.ambiente.ambient_light_energy = lerpf(0.42, 0.5, tarde) - _chuva * 0.05 + _raio * 0.35
	# grilo cantando de noite (some quando chove)
	var grilo_alvo := -14.0 if tarde < 0.3 and _chuva < 0.3 else -60.0
	_grilo.volume_db = move_toward(_grilo.volume_db, grilo_alvo, delta * 10.0)
	if _grilo.volume_db > -55.0 and not _grilo.playing and _grilo.stream:
		_grilo.play()


# =================================================================== chuva

func _tempo_chuva(delta: float) -> void:
	if g.phase == g.Phase.MENU:
		return
	if not chovendo and t > _prox_chuva:
		comecar_chuva()
	elif chovendo and t > _fim_chuva:
		chovendo = false
		_prox_chuva = t + randf_range(240.0, 480.0)
	_chuva = move_toward(_chuva, 1.0 if chovendo else 0.0, delta / 8.0)
	if _som_chuva.stream:
		_som_chuva.volume_db = linear_to_db(maxf(_chuva, 0.0001)) - 12.0
		if _chuva > 0.0 and not _som_chuva.playing and Som.ligado:
			_som_chuva.play()
		elif (_chuva <= 0.0 or not Som.ligado) and _som_chuva.playing:
			_som_chuva.stop()
	# relâmpago e trovão
	_raio = maxf(_raio - delta * 5.0, 0.0)
	if chovendo and _chuva > 0.6 and t > _prox_raio:
		_prox_raio = t + randf_range(9.0, 22.0)
		_raio = 1.0
		get_tree().create_timer(0.12).timeout.connect(func(): _raio = 0.7)
		_trovao_em = t + randf_range(0.7, 2.6)
	if _trovao_em > 0.0 and t > _trovao_em:
		_trovao_em = -1.0
		if Som.ligado and _som_trovao.stream:
			_som_trovao.volume_db = randf_range(-10.0, -4.0)
			_som_trovao.play()
		cachorro.assustar()
	# goteira caindo no balde
	if _chuva > 0.5 and t > _prox_gota:
		_prox_gota = t + randf_range(0.9, 1.6)
		_pingar()


func comecar_chuva() -> void:
	chovendo = true
	_fim_chuva = t + randf_range(70.0, 140.0)
	_prox_raio = t + randf_range(6.0, 12.0)
	get_tree().create_timer(4.0).timeout.connect(func():
		if randf() < 0.5:
			g._comentario_de("tonho", "chuva")
		else:
			g._comentario_de(["chico", "ze", "raimundo"][randi() % 3], "chuva"))


func _balde() -> void:
	var lata: Material = g._mat(Color(0.55, 0.55, 0.52), 0.3, 0.8)
	var b: MeshInstance3D = g._cyl(0.15, 0.12, 0.26, BALDE + Vector3(0, 0.13, 0), lata, self)
	(b.mesh as CylinderMesh).cap_top = false
	var dentro: Material = g._mat(Color(0.2, 0.25, 0.3), 0.1, 0.2)
	g._cyl(0.135, 0.135, 0.01, BALDE + Vector3(0, 0.12, 0), dentro, self)
	g._linha(BALDE + Vector3(-0.15, 0.26, 0), BALDE + Vector3(0, 0.4, 0), 0.004, lata, self)
	g._linha(BALDE + Vector3(0, 0.4, 0), BALDE + Vector3(0.15, 0.26, 0), 0.004, lata, self)
	# mancha de umidade no teto em cima do balde
	_gota = MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.008
	sm.height = 0.022
	_gota.mesh = sm
	var agua := StandardMaterial3D.new()
	agua.albedo_color = Color(0.7, 0.8, 0.9, 0.7)
	agua.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	agua.metallic = 0.3
	agua.roughness = 0.05
	_gota.material_override = agua
	_gota.visible = false
	add_child(_gota)


func _pingar() -> void:
	_gota.position = Vector3(BALDE.x, GOTA_TETO, BALDE.z)
	_gota.visible = true
	var tw := create_tween()
	tw.tween_property(_gota, "position:y", 0.14, 0.75).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	tw.tween_callback(func():
		_gota.visible = false
		som("amb_goteira", BALDE + Vector3(0, 0.15, 0), -6.0))


# =================================================================== barulhos

func _barulhos(_delta: float) -> void:
	if g.phase == g.Phase.MENU:
		return
	if t > _prox_moto and _moto.stream and Som.ligado:
		_prox_moto = t + randf_range(110.0, 260.0)
		_moto_ini = t
		_moto.play()
	if t - _moto_ini < 5.0:
		var k := (t - _moto_ini) / 5.0
		_moto.position = Vector3(lerpf(-7.0, 7.0, k), 0.8, 4.8)
	if t > _prox_vent:
		_prox_vent = t + randf_range(18.0, 45.0)
		som("amb_ventilador", VENTILADOR, -10.0)


# =================================================================== cachaça e café

func _rodada_e_copos(delta: float) -> void:
	if g.round_num != _rodada and g.phase != g.Phase.MENU:
		_rodada = g.round_num
		_servir()
		_levantar_garrafa()
	for p in copos.keys():
		var c: Node3D = copos[p]
		var pe = g.pessoas[p]
		if pe == null:
			continue
		if _bebendo.has(p):
			if t > float(_bebendo[p]):
				_bebendo.erase(p)
				c.position = c.get_meta("lugar")
				c.rotation = Vector3.ZERO
			elif (pe as Pessoa).segurando_copo():
				c.global_position = (pe as Pessoa).mao_global() + Vector3(0, -0.03, 0)
			else:
				c.position = c.get_meta("lugar")
			continue
		var minha_vez: bool = g.current == p and g.phase == g.Phase.BOT
		if not minha_vez and t > float(_prox_gole.get(p, 0.0)) and g.phase in [g.Phase.BOT, g.Phase.H_DRAW, g.Phase.H_DISCARD]:
			_prox_gole[p] = t + randf_range(25.0, 60.0)
			(pe as Pessoa).beber(c.global_position)
			_bebendo[p] = t + 2.6
			get_tree().create_timer(1.1).timeout.connect(func(): som("amb_gole", (pe as Node3D).global_position + Vector3(0, 1.15, 0), -8.0))


## Começo de rodada: cada um ganha sua dose de cachaça ou cafezinho na mesa.
func _servir() -> void:
	for p in copos:
		(copos[p] as Node3D).queue_free()
	copos = {}
	for p in range(1, 4):
		var d: Vector3 = g.SEAT_DIRS[p]
		var lado := Vector3(d.z, 0, -d.x)
		var pos: Vector3 = d * 0.36 + lado * 0.3 + Vector3(0, g.TABLE_Y, 0)
		var c := _copo(randf() < 0.55)
		c.position = pos
		c.set_meta("lugar", pos)
		add_child(c)
		copos[p] = c
		_prox_gole[p] = t + randf_range(8.0, 30.0)
	get_tree().create_timer(0.4).timeout.connect(func(): som("amb_copo", Vector3(0, g.TABLE_Y, 0), -8.0))


func _copo(cachaca: bool) -> Node3D:
	var n := Node3D.new()
	if cachaca:
		var vidro := StandardMaterial3D.new()
		vidro.albedo_color = Color(0.85, 0.9, 0.9, 0.35)
		vidro.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		vidro.roughness = 0.05
		vidro.metallic = 0.2
		var v: MeshInstance3D = g._cyl(0.022, 0.017, 0.06, Vector3(0, 0.03, 0), vidro, n)
		(v.mesh as CylinderMesh).cap_top = false
		g._cyl(0.019, 0.016, 0.035, Vector3(0, 0.019, 0), g._mat(Color(0.85, 0.68, 0.3), 0.1, 0.1), n)
	else:
		var louca: Material = g._mat(Color(0.95, 0.94, 0.9), 0.25)
		g._cyl(0.045, 0.045, 0.005, Vector3(0, 0.0025, 0), louca, n)  # pires
		var x: MeshInstance3D = g._cyl(0.026, 0.02, 0.04, Vector3(0, 0.025, 0), louca, n)
		(x.mesh as CylinderMesh).cap_top = false
		g._cyl(0.024, 0.024, 0.004, Vector3(0, 0.04, 0), g._mat(Color(0.12, 0.06, 0.02), 0.15), n)  # café
		var asa: MeshInstance3D = g._cyl(0.012, 0.012, 0.006, Vector3(0.03, 0.028, 0), louca, n)
		asa.rotation.x = PI / 2
	for c in n.get_children():
		(c as GeometryInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return n


# =================================================================== Dona Maria

func _dona_maria(_delta: float) -> void:
	if g.phase == g.Phase.MENU or g.porta_pivo == null:
		return
	match _maria_fase:
		0:
			if t > _prox_maria and g._lugar_da_chave("chico") > 0 and not g.voz.falando():
				_maria_fase = 1
				_maria_t = t
				var tw := create_tween()
				tw.tween_property(g.porta_pivo, "rotation:y", 1.35, 1.0).set_trans(Tween.TRANS_SINE)
				maria.visible = true
				maria.olhar_vez = (g.pessoas[g._lugar_da_chave("chico")] as Node3D).global_position + Vector3(0, 1.15, 0)
				maria.olhar_mesa = maria.olhar_vez
		1:
			if t - _maria_t > 1.3:
				_maria_fase = 2
				var f: Dictionary = g.conversa.fala("maria", Conversa.MARIA_CHAMA[randi() % Conversa.MARIA_CHAMA.size()])
				g._personagem_diz("maria", f.texto, f.partes)
				_maria_falou()
		3:
			if t - _maria_t > 3.5:
				_maria_fase = 4
				var tw := create_tween()
				tw.tween_property(g.porta_pivo, "rotation:y", 0.0, 1.1).set_trans(Tween.TRANS_SINE)
				tw.tween_callback(func(): maria.visible = false)
				_prox_maria = t + randf_range(300.0, 520.0)
				_maria_fase = 0


func _maria_falou() -> void:
	# a fala dela ganha as partes de áudio dentro do _personagem_diz; o Chico responde depois
	var espera := 2.6
	get_tree().create_timer(espera).timeout.connect(func():
		g._comentario_de("chico", "maria")
		_maria_t = t
		_maria_fase = 3)


# =================================================================== o gato e a garrafa

func _fazer_garrafa() -> Node3D:
	var n := Node3D.new()
	n.position = GARRAFA_POS
	var vidro := StandardMaterial3D.new()
	vidro.albedo_color = Color(0.25, 0.45, 0.2, 0.75)
	vidro.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	vidro.roughness = 0.1
	vidro.metallic = 0.3
	g._cyl(0.033, 0.033, 0.18, Vector3(0, 0.09, 0), vidro, n)
	g._cyl(0.012, 0.03, 0.06, Vector3(0, 0.21, 0), vidro, n)
	g._cyl(0.013, 0.013, 0.02, Vector3(0, 0.25, 0), g._mat(Color(0.7, 0.6, 0.2), 0.3, 0.8), n)
	g._cyl(0.034, 0.034, 0.07, Vector3(0, 0.08, 0), g._mat(Color(0.9, 0.85, 0.7), 0.6), n)  # rótulo
	add_child(n)
	return n


func _gato_garrafa() -> void:
	if gato.quer_derrubar and not _garrafa_caida and gato.chegou_na_garrafa():
		gato.quer_derrubar = false
		_garrafa_caida = true
		var tw := create_tween()
		tw.tween_property(_garrafa, "rotation:x", PI / 2, 0.35).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
		tw.parallel().tween_property(_garrafa, "position:z", GARRAFA_POS.z + 0.45, 0.35)
		tw.tween_property(_garrafa, "position:y", 0.04, 0.38).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
		tw.parallel().tween_property(_garrafa, "position:z", GARRAFA_POS.z + 0.75, 0.38)
		tw.tween_callback(func():
			som("amb_garrafa", _garrafa.global_position, -2.0)
			cachorro.levantar(3.0))
		get_tree().create_timer(1.4).timeout.connect(func():
			g._comentario_de("chico", "gato")
			gato.miar())


func _levantar_garrafa() -> void:
	if _garrafa_caida:
		_garrafa_caida = false
		_garrafa.position = GARRAFA_POS
		_garrafa.rotation = Vector3.ZERO


## Fim da rodada: o cachorro late pra quem bateu.
func fim_rodada(_vencedor: int) -> void:
	cachorro.latir()
	get_tree().create_timer(0.1).timeout.connect(func(): som("amb_latido", cachorro.global_position + Vector3(0, 0.4, 0), -3.0))


## Onde fica a cabeça de quem fala (pro som e pro balão).
func cabeca(chave: String) -> Vector3:
	if chave == "maria":
		return maria.global_position + Vector3(0, 1.6, 0)
	return Vector3.INF


func pessoa_de(chave: String) -> Pessoa:
	return maria if chave == "maria" else null


# =================================================================== bichos

## Cachorro magro, amarelo, deitado no chão. Levanta quando cai milho, late quando alguém bate.
class Cachorro:
	extends Node3D
	var _t := 0.0
	var _em_pe_ate := 0.0
	var _altura := 0.0  # 0 deitado, 1 em pé
	var _latido := 0.0
	var _susto := 0.0
	var corpo: Node3D
	var cabeca: Node3D
	var rabo: Node3D
	var pernas: Array = []
	var orelhas: Array = []

	func _ready() -> void:
		var pelo := _m(Color(0.72, 0.52, 0.28))
		var escuro := _m(Color(0.42, 0.28, 0.15))
		corpo = Node3D.new()
		add_child(corpo)
		_cap(0.075, 0.42, Vector3(0, 0, 0), Vector3(PI / 2, 0, 0), pelo, corpo, Vector3(1, 1, 0.9))
		_cap(0.07, 0.2, Vector3(0, 0.0, -0.13), Vector3(PI / 2, 0, 0), pelo, corpo, Vector3(1.05, 1, 1))  # peito
		cabeca = Node3D.new()
		cabeca.position = Vector3(0, 0.08, -0.25)
		corpo.add_child(cabeca)
		_esf(0.065, Vector3.ZERO, Vector3(1, 0.95, 1.1), pelo, cabeca)
		_cap(0.032, 0.11, Vector3(0, -0.02, -0.08), Vector3(PI / 2, 0, 0), pelo, cabeca)  # focinho
		_esf(0.016, Vector3(0, -0.005, -0.135), Vector3(1, 0.8, 1), _m(Color(0.05, 0.04, 0.04)), cabeca)  # nariz
		for sx in [-1, 1]:
			_esf(0.009, Vector3(sx * 0.03, 0.02, -0.055), Vector3.ONE, _m(Color(0.04, 0.03, 0.02)), cabeca)
			var o := Node3D.new()
			o.position = Vector3(sx * 0.045, 0.045, 0.0)
			cabeca.add_child(o)
			var orelha := _esf(0.03, Vector3(sx * 0.01, -0.025, 0), Vector3(0.45, 1.3, 0.9), escuro, o)
			orelha.rotation.z = sx * 0.4
			orelhas.append(o)
		rabo = Node3D.new()
		rabo.position = Vector3(0, 0.03, 0.27)
		corpo.add_child(rabo)
		_cap(0.016, 0.22, Vector3(0, 0, 0.1), Vector3(PI / 2, 0, 0), pelo, rabo)
		for p in [Vector3(-0.05, 0, -0.17), Vector3(0.05, 0, -0.17), Vector3(-0.05, 0, 0.17), Vector3(0.05, 0, 0.17)]:
			var perna := Node3D.new()
			perna.position = p
			corpo.add_child(perna)
			_cap(0.022, 0.24, Vector3(0, -0.1, 0), Vector3.ZERO, pelo, perna)
			pernas.append(perna)
		_t = randf() * 10.0

	func _m(c: Color) -> StandardMaterial3D:
		var m := StandardMaterial3D.new()
		m.albedo_color = c
		m.roughness = 0.85
		return m

	func _esf(r: float, pos: Vector3, esc: Vector3, mat: Material, pai: Node) -> MeshInstance3D:
		var mi := MeshInstance3D.new()
		var s := SphereMesh.new()
		s.radius = r
		s.height = r * 2.0
		s.radial_segments = 12
		s.rings = 6
		mi.mesh = s
		mi.material_override = mat
		mi.position = pos
		mi.scale = esc
		pai.add_child(mi)
		return mi

	func _cap(r: float, h: float, pos: Vector3, rot: Vector3, mat: Material, pai: Node, esc := Vector3.ONE) -> MeshInstance3D:
		var mi := MeshInstance3D.new()
		var c := CapsuleMesh.new()
		c.radius = r
		c.height = maxf(h, r * 2.0)
		c.radial_segments = 10
		c.rings = 4
		mi.mesh = c
		mi.material_override = mat
		mi.position = pos
		mi.rotation = rot
		mi.scale = esc
		pai.add_child(mi)
		return mi

	func levantar(seg: float) -> void:
		_em_pe_ate = maxf(_em_pe_ate, _t + seg)

	func latir() -> void:
		levantar(3.5)
		_latido = 1.0

	func assustar() -> void:
		_susto = 1.0
		levantar(2.0)

	func _process(delta: float) -> void:
		_t += delta
		var em_pe := _t < _em_pe_ate
		_altura = move_toward(_altura, 1.0 if em_pe else 0.0, delta * 2.5)
		_latido = maxf(_latido - delta * 1.2, 0.0)
		_susto = maxf(_susto - delta, 0.0)
		var resp := sin(_t * 2.2) * 0.006
		# deitado: barriga no chão, pernas recolhidas; em pé: pernas esticadas
		corpo.position.y = lerpf(0.075, 0.27, _altura) + resp
		for i in pernas.size():
			var pn: Node3D = pernas[i]
			pn.rotation.x = lerpf(PI / 2 if i < 2 else -PI / 2, 0.0, _altura) * 0.95
		cabeca.rotation.x = lerpf(0.15 + sin(_t * 0.3) * 0.08, -0.25, _altura) + sin(_t * 30.0) * 0.12 * _latido
		cabeca.rotation.y = sin(_t * 0.4) * 0.35 * (1.0 - _altura)
		for i in orelhas.size():
			(orelhas[i] as Node3D).rotation.x = sin(_t * 0.7 + i) * 0.1 - _susto * 0.6
		var abana := 6.0 if em_pe else 1.5
		rabo.rotation.y = sin(_t * abana) * (0.7 if em_pe else 0.2)
		rabo.rotation.x = lerpf(0.25, -0.5, _altura)


## Gato rajado andando em cima do balcão. Às vezes senta, às vezes derruba a garrafa.
class Gato:
	extends Node3D
	var _t := 0.0
	var _alvo_x := 0.0
	var _parado_ate := 0.0
	var _prox_maldade := 0.0
	var quer_derrubar := false
	var _miado := 0.0
	var corpo: Node3D
	var cabeca: Node3D
	var rabo: Node3D
	var pernas: Array = []
	const X_MIN := -1.15
	const X_MAX := 1.75
	const Z_ANDA := -3.48

	func _ready() -> void:
		var pelo := StandardMaterial3D.new()
		pelo.albedo_color = Color(0.26, 0.24, 0.22)
		pelo.roughness = 0.9
		var escuro := StandardMaterial3D.new()
		escuro.albedo_color = Color(0.08, 0.07, 0.06)
		corpo = Node3D.new()
		corpo.position.y = 0.12
		add_child(corpo)
		_cap(0.045, 0.24, Vector3.ZERO, Vector3(PI / 2, 0, 0), pelo, corpo)
		cabeca = Node3D.new()
		cabeca.position = Vector3(0, 0.05, -0.14)
		corpo.add_child(cabeca)
		_esf(0.04, Vector3.ZERO, Vector3(1.1, 1, 1), pelo, cabeca)
		for sx in [-1, 1]:
			var o := _esf(0.016, Vector3(sx * 0.025, 0.035, 0.005), Vector3(0.7, 1.4, 0.4), escuro, cabeca)
			o.rotation.z = -sx * 0.3
			var olho := StandardMaterial3D.new()
			olho.albedo_color = Color(0.75, 0.8, 0.2)
			olho.emission_enabled = true
			olho.emission = Color(0.6, 0.7, 0.1)
			olho.emission_energy_multiplier = 0.4
			_esf(0.007, Vector3(sx * 0.016, 0.008, -0.034), Vector3.ONE, olho, cabeca)
		rabo = Node3D.new()
		rabo.position = Vector3(0, 0.02, 0.12)
		corpo.add_child(rabo)
		_cap(0.011, 0.2, Vector3(0, 0.09, 0.02), Vector3(0.3, 0, 0), pelo, rabo)
		for p in [Vector3(-0.025, -0.02, -0.08), Vector3(0.025, -0.02, -0.08), Vector3(-0.025, -0.02, 0.08), Vector3(0.025, -0.02, 0.08)]:
			var pn := Node3D.new()
			pn.position = p
			corpo.add_child(pn)
			_cap(0.014, 0.11, Vector3(0, -0.05, 0), Vector3.ZERO, pelo, pn)
			pernas.append(pn)
		_alvo_x = position.x
		_prox_maldade = randf_range(120.0, 240.0)

	func _esf(r: float, pos: Vector3, esc: Vector3, mat: Material, pai: Node) -> MeshInstance3D:
		var mi := MeshInstance3D.new()
		var s := SphereMesh.new()
		s.radius = r
		s.height = r * 2.0
		s.radial_segments = 10
		s.rings = 5
		mi.mesh = s
		mi.material_override = mat
		mi.position = pos
		mi.scale = esc
		pai.add_child(mi)
		return mi

	func _cap(r: float, h: float, pos: Vector3, rot: Vector3, mat: Material, pai: Node) -> MeshInstance3D:
		var mi := MeshInstance3D.new()
		var c := CapsuleMesh.new()
		c.radius = r
		c.height = maxf(h, r * 2.0)
		c.radial_segments = 8
		c.rings = 3
		mi.mesh = c
		mi.material_override = mat
		mi.position = pos
		mi.rotation = rot
		pai.add_child(mi)
		return mi

	func chegou_na_garrafa() -> bool:
		return absf(position.x - BarVida.GARRAFA_POS.x) < 0.06 and absf(position.z - (BarVida.GARRAFA_POS.z - 0.12)) < 0.05

	func miar() -> void:
		_miado = 1.0
		var bar := get_parent() as BarVida
		if bar:
			bar.som("amb_miado", global_position + Vector3(0, 0.15, 0), -6.0)

	func _process(delta: float) -> void:
		_t += delta
		_miado = maxf(_miado - delta, 0.0)
		if not quer_derrubar and _t > _prox_maldade:
			quer_derrubar = true
			_prox_maldade = _t + randf_range(200.0, 360.0)
		var alvo := Vector3(_alvo_x, position.y, Z_ANDA)
		if quer_derrubar:
			alvo = Vector3(BarVida.GARRAFA_POS.x, position.y, BarVida.GARRAFA_POS.z - 0.12)
		elif _t > _parado_ate and absf(position.x - _alvo_x) < 0.02:
			_parado_ate = _t + randf_range(4.0, 14.0)
			_alvo_x = randf_range(X_MIN, X_MAX)
			if randf() < 0.25:
				miar()
		var andando := _t > _parado_ate or quer_derrubar
		var d := alvo - position
		d.y = 0.0
		if andando and d.length() > 0.02:
			var passo := minf(d.length(), delta * 0.18)
			position += d.normalized() * passo
			rotation.y = lerp_angle(rotation.y, atan2(-d.x, -d.z), minf(delta * 6.0, 1.0))
			for i in pernas.size():
				(pernas[i] as Node3D).rotation.x = sin(_t * 9.0 + (PI if i % 3 == 0 else 0.0)) * 0.45
			corpo.position.y = 0.12 + absf(sin(_t * 9.0)) * 0.006
			corpo.rotation.x = 0.0
		else:
			# sentado: traseira no balcão, peito pra cima
			for pn in pernas:
				(pn as Node3D).rotation.x = lerpf((pn as Node3D).rotation.x, 0.0, minf(delta * 4.0, 1.0))
			corpo.rotation.x = lerpf(corpo.rotation.x, -0.5, minf(delta * 3.0, 1.0))
			corpo.position.y = lerpf(corpo.position.y, 0.1, minf(delta * 3.0, 1.0))
		cabeca.rotation.y = sin(_t * 0.5) * 0.5
		cabeca.rotation.x = 0.25 * corpo.rotation.x + sin(_t * 20.0) * 0.08 * _miado
		rabo.rotation.z = sin(_t * 1.3) * 0.5
