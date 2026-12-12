class_name Pessoa
extends Node3D
## Pessoa sentada na cadeira, jogando. Montada com formas simples e animada por código:
## respira, pisca, olha pra quem está jogando, segura o leque de cartas com as duas mãos,
## estica o braço pra comprar/descartar (o tronco acompanha), fala e comemora.
##
## Espaço local = o da cadeira: chão em y = 0, a pessoa olha pro -Z (pra mesa), direita no +X.
## O visual de cada uma segue o avatar (0..4) dos retratos do jogo.

const BRACO := 0.29    # braço (ombro -> cotovelo)
const ANTEBRACO := 0.29  # antebraço (cotovelo -> pulso)

## Onde o leque de cartas fica (mesmo lugar do bot_root do jogo, em coordenadas da cadeira).
const LEQUE := Vector3(0, 0.9, -0.18)

var avatar := 0
var n_cartas := 0           # sem cartas na mão: as mãos descansam na mesa
var minha_vez := false
var olhar_vez := Vector3.ZERO  # pra onde olhar quando é a vez de outro (global)
var olhar_mesa := Vector3(0, 0.74, 0)

var _t := 0.0
var _tronco: Node3D
var _cabeca: Node3D
var _olhos: Array = []
var _boca: MeshInstance3D
var _ombro := [Vector3(-0.175, 0.415, -0.02), Vector3(0.175, 0.415, -0.02)]  # no tronco
var _segs := []   # [braço, antebraço, mão] por lado
var _alvo_cabeca := Vector3.ZERO
var _olhar_extra := Vector3.ZERO
var _prox_olhada := 2.0
var _olhada_ate := 0.0
var _prox_piscada := 1.5
var _falar_ate := 0.0
var _festa_ate := 0.0
var _triste_ate := 0.0
var _inclina := 0.0
# gesto (uma mão vai até um ponto da mesa e volta)
var _g_lado := 1
var _g_alvo := Vector3.ZERO   # local
var _g_peso := 0.0
var _g_tw: Tween
var _mao_atual := [Vector3.ZERO, Vector3.ZERO]
var _pele: ShaderMaterial

# deitado na rede
const COXA := 0.42
const CANELA := 0.42
var na_rede := false
var parede_pe := Vector3.ZERO   # onde o pé empurra a parede (global)
var _pe_na_parede := false
var _d_antes := 9.0
var _pernas := []               # [coxa, canela, pé] por lado
var _pe_atual := [Vector3.ZERO, Vector3.ZERO]
const QUADRIL := [Vector3(-0.095, 0.53, 0.04), Vector3(0.095, 0.53, 0.04)]


## Plateia: quem está só assistindo (em pé ou sentado num banco, longe da mesa).
var plateia := false
var em_pe := false
var crianca := false
var pose := 0  # em pé: 0 braços soltos, 1 braços cruzados, 2 mão na cintura
var apontar := Vector3.INF  # (global) a mão direita aponta pra cá; INF = não aponta
var _alt := 0.0  # quanto o quadril sobe quando a pessoa está em pé
var _beber_t := -1.0  # tomando um gole (segundos desde que começou)
var _copo := Vector3.ZERO  # onde está o copo (coordenadas da cadeira)
## Andando (seu personagem no passeio): 0 parado .. 1 andando ligeiro.
var andar := 0.0
var _fase := 0.0
var _pernas_pe: Array = []  # em pé: [coxa, canela, sapato] por lado


## Pega o copo na mesa, leva à boca, toma um gole e devolve (uns 2,6 s).
func beber(copo_global: Vector3) -> void:
	_copo = global_transform.affine_inverse() * copo_global + Vector3(0, 0.03, 0.02)
	_beber_t = 0.0


func segurando_copo() -> bool:
	return _beber_t >= 0.45 and _beber_t < 2.2


func _init(av: int, rede := false, modo := "") -> void:
	avatar = av
	na_rede = rede
	plateia = modo != ""
	em_pe = modo in ["em_pe", "crianca"]
	crianca = modo == "crianca"
	if em_pe:
		_alt = 0.4


func _ready() -> void:
	_montar()
	_t = randf() * 10.0
	for i in 2:
		_mao_atual[i] = _mao_descanso(i)


# =================================================================== montagem

func _sh(nome: String, params := {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://assets/shaders/" + nome + ".gdshader")
	for k in params:
		m.set_shader_parameter(k, params[k])
	return m


func _mat(c: Color, rough := 0.6, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	return m


func _esf(r: float, pos: Vector3, esc: Vector3, mat: Material, pai: Node) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = r
	sm.height = r * 2.0
	sm.radial_segments = 20
	sm.rings = 12
	mi.mesh = sm
	mi.material_override = mat
	mi.position = pos
	mi.scale = esc
	pai.add_child(mi)
	return mi


func _cap(r: float, h: float, pos: Vector3, rot: Vector3, mat: Material, pai: Node, esc := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = r
	cm.height = maxf(h, r * 2.0)
	cm.radial_segments = 16
	cm.rings = 6
	mi.mesh = cm
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	mi.scale = esc
	pai.add_child(mi)
	return mi


func _cil(r1: float, r2: float, h: float, pos: Vector3, mat: Material, pai: Node) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = r1
	cm.bottom_radius = r2
	cm.height = h
	cm.radial_segments = 24
	mi.mesh = cm
	mi.material_override = mat
	mi.position = pos
	pai.add_child(mi)
	return mi


func _caixa(s: Vector3, pos: Vector3, mat: Material, pai: Node) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = s
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	pai.add_child(mi)
	return mi


## Aparência de cada avatar: pele, camisa, calça, cabelo.
func _visual() -> Dictionary:
	match avatar:
		1:  # Chico: moreno, chapéu de palha, bigode, camisa azul
			return {"pele": Color(0.4, 0.27, 0.2), "camisa": Color(0.24, 0.42, 0.66), "calca": Color(0.2, 0.2, 0.18),
				"cabelo": Color(0.08, 0.06, 0.05), "chapeu": true, "bigode": Color(0.07, 0.05, 0.04), "manga_curta": true}
		2:  # mulher de cabelo cacheado, blusa laranja
			return {"pele": Color(0.56, 0.39, 0.3), "camisa": Color(0.92, 0.5, 0.16), "calca": Color(0.16, 0.2, 0.3),
				"cabelo": Color(0.1, 0.06, 0.04), "cachos": true, "mulher": true, "manga_curta": true}
		3:  # Zé Bigode: senhor careca, cabelo branco dos lados, bigodão, suspensório
			return {"pele": Color(0.84, 0.67, 0.57), "camisa": Color(0.68, 0.66, 0.6), "calca": Color(0.32, 0.24, 0.16),
				"cabelo": Color(0.86, 0.85, 0.82), "careca": true, "bigode": Color(0.72, 0.71, 0.68),
				"suspensorio": Color(0.22, 0.3, 0.18), "sobrancelha_grossa": true}
		4:  # Raimundo: rapaz, cabelo castanho, camisa vermelha
			return {"pele": Color(0.86, 0.68, 0.58), "camisa": Color(0.72, 0.12, 0.1), "calca": Color(0.18, 0.22, 0.32),
				"cabelo": Color(0.32, 0.18, 0.09), "manga_curta": true}
		5:  # o morador da rede: regata, bermuda e chinelo
			return {"pele": Color(0.55, 0.38, 0.28), "camisa": Color(0.82, 0.8, 0.74), "calca": Color(0.28, 0.33, 0.22),
				"cabelo": Color(0.06, 0.05, 0.04), "bigode": Color(0.06, 0.05, 0.04), "regata": true,
				"bermuda": true, "manga_curta": true}
		6:  # o menino: camisa amarela, bermuda, cabelo preto curtinho
			return {"pele": Color(0.5, 0.34, 0.24), "camisa": Color(0.95, 0.78, 0.12), "calca": Color(0.15, 0.3, 0.62),
				"cabelo": Color(0.05, 0.04, 0.03), "bermuda": true, "manga_curta": true}
		7:  # senhora de cabelo grisalho, blusa verde
			return {"pele": Color(0.62, 0.45, 0.35), "camisa": Color(0.2, 0.5, 0.35), "calca": Color(0.25, 0.2, 0.3),
				"cabelo": Color(0.62, 0.6, 0.58), "cachos": true, "mulher": true, "manga_curta": true}
		8:  # vaqueiro de chapéu, camisa xadrez marrom
			return {"pele": Color(0.47, 0.31, 0.22), "camisa": Color(0.82, 0.78, 0.66), "calca": Color(0.16, 0.18, 0.26),
				"cabelo": Color(0.06, 0.05, 0.04), "chapeu": true, "bigode": Color(0.06, 0.05, 0.04)}
		9:  # rapaz com a camisa preta do time
			return {"pele": Color(0.36, 0.24, 0.17), "camisa": Color(0.08, 0.08, 0.09), "calca": Color(0.3, 0.32, 0.36),
				"cabelo": Color(0.04, 0.03, 0.03), "bermuda": true, "manga_curta": true}
		10:  # moça de blusa rosa, cabelo preto
			return {"pele": Color(0.8, 0.6, 0.48), "camisa": Color(0.88, 0.42, 0.58), "calca": Color(0.18, 0.22, 0.38),
				"cabelo": Color(0.05, 0.04, 0.04), "mulher": true, "manga_curta": true}
		11:  # senhor de regata, careca, bigode branco
			return {"pele": Color(0.7, 0.52, 0.4), "camisa": Color(0.92, 0.92, 0.88), "calca": Color(0.3, 0.26, 0.2),
				"cabelo": Color(0.85, 0.84, 0.8), "careca": true, "bigode": Color(0.85, 0.84, 0.8), "regata": true,
				"manga_curta": true}
		12:  # Dona Maria, mulher do Chico: vestido azul, cabelo preto preso
			return {"pele": Color(0.55, 0.38, 0.28), "camisa": Color(0.28, 0.42, 0.68), "calca": Color(0.28, 0.42, 0.68),
				"cabelo": Color(0.08, 0.06, 0.05), "mulher": true, "cachos": true, "manga_curta": true}
		_:  # rapaz de cabelo castanho, camisa azul clara
			return {"pele": Color(0.87, 0.7, 0.6), "camisa": Color(0.45, 0.62, 0.82), "calca": Color(0.18, 0.22, 0.32),
				"cabelo": Color(0.3, 0.17, 0.08), "manga_curta": false}


func _montar() -> void:
	var v := _visual()
	_pele = _sh("pele", {"cor": v.pele})
	var rosto := _sh("pele", {"cor": v.pele, "rubor": 0.12})
	var camisa := _sh("tecido", {"cor": v.camisa})
	var calca := _sh("tecido", {"cor": v.calca, "trama": 1400.0})
	var sapato := _mat(Color(0.1, 0.07, 0.05), 0.45)
	var mulher: bool = v.get("mulher", false)

	# ---- pernas: na rede são calculadas todo quadro; sentado ficam fixas
	if na_rede:
		var canela_mat: Material = _pele if v.get("bermuda", false) else calca
		var chinelo := _mat(Color(0.15, 0.3, 0.65), 0.5)
		for i in 2:
			var cx := _cap(0.07, 0.0, Vector3.ZERO, Vector3.ZERO, calca, self)
			var cn := _cap(0.052, 0.0, Vector3.ZERO, Vector3.ZERO, canela_mat, self)
			var pe := Node3D.new()
			add_child(pe)
			_caixa(Vector3(0.09, 0.015, 0.25), Vector3(0, -0.035, -0.07), chinelo, pe)
			_cap(0.035, 0.2, Vector3(0, 0, -0.06), Vector3(PI / 2, 0, 0), _pele, pe, Vector3(1.2, 1, 0.8))
			_pernas.append([cx, cn, pe])
	if em_pe:
		var canela_mat: Material = _pele if v.get("bermuda", false) else calca
		for sx in [-1, 1]:
			var quadril := Vector3(sx * 0.095, 0.93, 0.04)
			var joelho := Vector3(sx * 0.105, 0.5, 0.0)
			var tornozelo := Vector3(sx * 0.11, 0.09, 0.03)
			var coxa := _cap(0.072, 0.0, Vector3.ZERO, Vector3.ZERO, calca, self)
			var canela := _cap(0.058, 0.0, Vector3.ZERO, Vector3.ZERO, canela_mat, self)
			_osso(coxa, quadril, joelho, 0.072)
			_osso(canela, joelho, tornozelo, 0.058)
			var pe := Node3D.new()
			pe.position = Vector3(sx * 0.11, 0.0, 0.03)
			add_child(pe)
			_caixa(Vector3(0.095, 0.07, 0.24), Vector3(0, 0.035, -0.07), sapato, pe)
			_pernas_pe.append([coxa, canela, pe])
	for sx in ([] if na_rede or em_pe else [-1, 1]):
		var quadril := Vector3(sx * 0.095, 0.53, 0.04)
		var joelho := Vector3(sx * 0.11, 0.54, -0.36)
		var tornozelo := Vector3(sx * 0.12, 0.09, -0.4)
		_osso(_cap(0.072, 0.0, Vector3.ZERO, Vector3.ZERO, calca, self), quadril, joelho, 0.072)
		_osso(_cap(0.058, 0.0, Vector3.ZERO, Vector3.ZERO, calca, self), joelho, tornozelo, 0.058)
		_caixa(Vector3(0.095, 0.07, 0.24), Vector3(sx * 0.12, 0.035, -0.46), sapato, self)
	_cap(0.12, 0.34, Vector3(0, 0.55 + _alt, 0.04), Vector3(0, 0, PI / 2), calca, self, Vector3(1, 1, 0.85))

	# ---- tronco (gira, inclina e respira)
	_tronco = Node3D.new()
	_tronco.position = Vector3(0, 0.55 + _alt, 0.05)
	add_child(_tronco)
	var larg := 0.88 if mulher else 1.0
	_cap(0.15, 0.5, Vector3(0, 0.2, 0), Vector3.ZERO, camisa, _tronco, Vector3(larg, 1, 0.68))
	_cap(0.065, 0.36 * larg, Vector3(0, 0.4, -0.02), Vector3(0, 0, PI / 2), camisa, _tronco, Vector3(1, 1, 0.9))
	if mulher:
		_ombro = [Vector3(-0.155, 0.405, -0.02), Vector3(0.155, 0.405, -0.02)]
	if v.has("suspensorio"):
		var sus := _mat(v.suspensorio, 0.7)
		for sx in [-1, 1]:
			var s := _caixa(Vector3(0.025, 0.42, 0.006), Vector3(sx * 0.06, 0.2, -0.103), sus, _tronco)
			s.rotation.x = 0.06
	# gola
	_cil(0.05, 0.065, 0.03, Vector3(0, 0.455, -0.02), camisa, _tronco)
	_cil(0.042, 0.045, 0.09, Vector3(0, 0.49, -0.025), _pele, _tronco)

	# ---- cabeça
	_cabeca = Node3D.new()
	_cabeca.position = Vector3(0, 0.52, -0.03)
	_tronco.add_child(_cabeca)
	if crianca:
		_cabeca.scale = Vector3.ONE * 1.3  # criança tem a cabeça grande pro corpo
	var c := Vector3(0, 0.1, 0)
	_esf(0.1, c, Vector3(0.86, 1.08, 0.95), rosto, _cabeca)
	_esf(0.07, c + Vector3(0, -0.055, -0.025), Vector3(1.0, 0.8, 0.95), rosto, _cabeca)  # queixo/mandíbula
	_esf(0.016, c + Vector3(0, -0.008, -0.097), Vector3(0.78, 1.3, 1.05), rosto, _cabeca)  # nariz
	_esf(0.008, c + Vector3(0, 0.012, -0.096), Vector3(0.9, 2.2, 1.0), rosto, _cabeca)  # ponte do nariz
	for sx in [-1, 1]:
		_esf(0.024, c + Vector3(sx * 0.085, 0.0, 0.005), Vector3(0.45, 1.0, 0.8), _pele, _cabeca)  # orelhas
	# olhos
	var branco := _mat(Color(0.93, 0.92, 0.88), 0.25)
	var iris := _mat(Color(0.2, 0.12, 0.06), 0.2)
	var pupila := _mat(Color(0.02, 0.02, 0.02), 0.1)
	for sx in [-1, 1]:
		var o := Node3D.new()
		o.position = c + Vector3(sx * 0.034, 0.022, -0.082)
		_cabeca.add_child(o)
		_esf(0.0105, Vector3.ZERO, Vector3(1.2, 0.72, 0.6), branco, o)
		_esf(0.0062, Vector3(0, -0.0005, -0.0052), Vector3(1, 1, 0.5), iris, o)
		_esf(0.003, Vector3(0, -0.0005, -0.0072), Vector3(1, 1, 0.5), pupila, o)
		_esf(0.0118, Vector3(0, 0.0042, 0.0005), Vector3(1.22, 0.5, 0.68), rosto, o)  # pálpebra
		_olhos.append(o)
		var grossa: bool = v.get("sobrancelha_grossa", false)
		var cor_sob: Color = (v.cabelo as Color).darkened(0.15) if grossa else (v.cabelo as Color).darkened(0.3)
		var sob := _cap(0.0065 if grossa else 0.0042, 0.034, c + Vector3(sx * 0.034, 0.041, -0.088),
				Vector3(0, 0, PI / 2 + sx * 0.15), _mat(cor_sob, 0.9), _cabeca)
		sob.scale = Vector3(1, 1, 0.6)
	# boca
	var labio := Color(0.55, 0.2, 0.18) if mulher else (v.pele as Color).darkened(0.45)
	_boca = _cap(0.0045, 0.034, c + Vector3(0, -0.044, -0.088), Vector3(0, 0, PI / 2), _mat(labio, 0.4), _cabeca)
	_boca.scale = Vector3(1, 1, 0.6)
	if v.has("bigode"):
		var big := _mat(v.bigode, 0.95)
		for sx in [-1, 1]:
			var b := _cap(0.0085, 0.045, c + Vector3(sx * 0.016, -0.031, -0.094), Vector3(0, 0, PI / 2 + sx * 0.35), big, _cabeca)
			b.scale = Vector3(1, 1, 0.7)
	# cabelo / chapéu
	var cab := _mat(v.cabelo, 0.85)
	if v.get("careca", false):
		for i in 9:
			var a := lerpf(-2.2, 2.2, i / 8.0)
			_esf(0.03, c + Vector3(sin(a) * 0.082, -0.0 + absf(a) * 0.004, cos(a) * 0.075 + 0.01), Vector3(0.7, 1.0, 1.0), cab, _cabeca)
	elif v.get("cachos", false):
		var rng := RandomNumberGenerator.new()
		rng.seed = 7
		for i in 46:
			var a := rng.randf_range(-2.3, 2.3)
			var y := rng.randf_range(-0.14, 0.11)
			var r := 0.1 + (0.02 if y < 0.0 else 0.0)
			var pos := c + Vector3(sin(a) * r, y, cos(a) * r * 0.9 + 0.02)
			if y > 0.05:
				pos = c + Vector3(rng.randf_range(-0.07, 0.07), 0.085 + rng.randf() * 0.025, rng.randf_range(-0.06, 0.06))
			_esf(rng.randf_range(0.03, 0.045), pos, Vector3.ONE, cab, _cabeca)
		for sx in [-1, 1]:
			_esf(0.007, c + Vector3(sx * 0.088, -0.032, 0.0), Vector3.ONE, _mat(Color(0.95, 0.75, 0.25), 0.2, 1.0), _cabeca)
	elif not v.get("chapeu", false):
		_esf(0.103, c + Vector3(0, 0.026, 0.014), Vector3(0.9, 0.88, 1.0), cab, _cabeca)
		_esf(0.045, c + Vector3(0, 0.08, -0.05), Vector3(1.4, 0.55, 1.0), cab, _cabeca)  # topete
	if v.get("chapeu", false):
		var palha := _sh("palha")
		var ch := Node3D.new()
		ch.position = c + Vector3(0, 0.075, 0.005)
		ch.rotation.x = 0.08
		_cabeca.add_child(ch)
		var aba := _cil(0.2, 0.2, 0.008, Vector3.ZERO, palha, ch)
		aba.scale = Vector3(1, 1, 0.95)
		_cil(0.078, 0.095, 0.09, Vector3(0, 0.045, 0), palha, ch)
		_cil(0.096, 0.096, 0.018, Vector3(0, 0.012, 0), _mat(Color(0.25, 0.12, 0.06), 0.7), ch)
		_esf(0.09, c + Vector3(0, 0.02, 0.025), Vector3(0.98, 0.75, 0.98), cab, _cabeca)
		for sx in [-1, 1]:
			_esf(0.014, c + Vector3(sx * 0.08, 0.005, -0.012), Vector3(0.6, 1.6, 1.0), cab, _cabeca)  # costeletas

	# ---- braços (posição calculada todo quadro)
	var manga: Material = _pele if v.get("regata", false) else camisa
	var ante := _pele if v.get("manga_curta", false) else camisa
	for i in 2:
		var b := _cap(0.046, 0.0, Vector3.ZERO, Vector3.ZERO, manga, self)
		var a := _cap(0.036, 0.0, Vector3.ZERO, Vector3.ZERO, ante, self)
		var m := Node3D.new()
		add_child(m)
		_esf(0.032, Vector3(0, 0, -0.025), Vector3(1.0, 0.55, 1.45), _pele, m)
		_cap(0.0105, 0.05, Vector3(-0.02 if i == 1 else 0.02, 0.004, -0.03), Vector3(PI / 2, 0, 0.5 if i == 1 else -0.5), _pele, m)
		if not v.get("manga_curta", false):
			_cil(0.04, 0.04, 0.02, Vector3(0, 0, 0.0), camisa, m).rotation.x = PI / 2
		_segs.append([b, a, m])


## Põe uma cápsula entre dois pontos (coordenadas da cadeira).
func _osso(mi: MeshInstance3D, a: Vector3, b: Vector3, r: float) -> void:
	var d := b - a
	var l := d.length()
	(mi.mesh as CapsuleMesh).height = maxf(l + r * 2.0, r * 2.0)
	var y := d / maxf(l, 0.0001)
	var x := y.cross(Vector3.FORWARD)
	if x.length() < 0.01:
		x = y.cross(Vector3.RIGHT)
	x = x.normalized()
	var z := x.cross(y).normalized()
	mi.transform = Transform3D(Basis(x, y, z), (a + b) * 0.5)


# =================================================================== animação

## A mão (0 esquerda, 1 direita) parada: segurando o leque ou apoiada na mesa.
func _mao_descanso(i: int) -> Vector3:
	var sx := -1.0 if i == 0 else 1.0
	if plateia:
		if not em_pe:
			return Vector3(sx * 0.13, 0.62, -0.28)  # mãos nas coxas
		match pose:
			1:
				return Vector3(-sx * 0.07, 0.82 + _alt, -0.17)  # braços cruzados
			2:
				return Vector3(sx * 0.2, 0.58 + _alt, 0.0)  # mão na cintura
		return Vector3(sx * 0.21, 0.4 + _alt, 0.02)  # braços soltos
	if n_cartas > 0:
		return LEQUE + Vector3(sx * 0.032, -0.05, 0.032)
	return Vector3(sx * 0.15, 0.765, -0.3)


## Estica o braço até um ponto da mesa (global). modo: "pegar" vai rápido e volta com a carta,
## "por" acompanha a carta indo, "dar" é o movimento curto de quem distribui.
func gesto(alvo_global: Vector3, dur: float, modo := "pegar") -> void:
	var alvo := global_transform.affine_inverse() * alvo_global
	alvo.y = maxf(alvo.y, 0.765)
	_g_lado = 1 if alvo.x >= -0.05 else 0
	_g_alvo = alvo + Vector3(0, 0.02, 0.03)
	if _g_tw:
		_g_tw.kill()
	_g_tw = create_tween()
	match modo:
		"dar":
			_g_tw.tween_property(self, "_g_peso", 0.55, 0.12).set_trans(Tween.TRANS_SINE)
			_g_tw.tween_property(self, "_g_peso", 0.0, 0.25).set_trans(Tween.TRANS_SINE)
		"por":
			_g_tw.tween_property(self, "_g_peso", 1.0, maxf(dur, 0.2)).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
			_g_tw.tween_property(self, "_g_peso", 0.0, 0.45).set_trans(Tween.TRANS_SINE)
		_:
			_g_tw.tween_property(self, "_g_peso", 1.0, 0.22).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
			_g_tw.tween_property(self, "_g_peso", 0.0, maxf(dur, 0.3) + 0.15).set_trans(Tween.TRANS_SINE)


## Onde está a mão que faz o gesto (pra levar o milho junto).
func mao_global() -> Vector3:
	return global_transform * (_mao_atual[_g_lado] as Vector3)


func falar(seg := 2.0) -> void:
	_falar_ate = _t + seg


func comemorar() -> void:
	_festa_ate = _t + 2.2


func lamentar() -> void:
	_triste_ate = _t + 2.0


func _process(delta: float) -> void:
	_t += delta
	var t := _t
	var festa := t < _festa_ate
	var triste := t < _triste_ate

	# respiração e inclinação (pra frente quando estica o braço ou é a vez)
	var alcance := 0.0
	if _g_peso > 0.0:
		alcance = clampf((-_g_alvo.z - 0.3) / 0.45, 0.0, 1.0) * _g_peso
	var inclina_alvo := 0.12 + alcance * 0.42 + (0.06 if minha_vez else 0.0) + (0.15 if triste else 0.0)
	if em_pe:
		inclina_alvo -= 0.1
	if apontar != Vector3.INF:
		inclina_alvo = 0.3
	if festa:
		inclina_alvo = -0.08
	if na_rede:
		inclina_alvo = -1.12
	_inclina = lerpf(_inclina, inclina_alvo, minf(delta * 6.0, 1.0))
	var resp := sin(t * 1.7)
	_tronco.rotation = Vector3(-_inclina + resp * 0.008, sin(t * 0.37) * 0.03 + _cabeca.rotation.y * 0.15, 0)
	_tronco.scale = Vector3(1.0 + resp * 0.006, 1.0 + resp * 0.004, 1.0 + resp * 0.012)
	if festa:
		_tronco.position.y = 0.55 + _alt + absf(sin(t * 9.0)) * 0.025
	else:
		_tronco.position.y = 0.55 + _alt

	# pra onde olhar
	if t > _prox_olhada:
		_prox_olhada = t + randf_range(2.0, 5.5)
		_olhada_ate = t + randf_range(0.6, 1.4)
		var escolhas := [olhar_mesa, global_transform * (LEQUE + Vector3(0, -0.02, 0))]
		if plateia:
			escolhas = [olhar_mesa, olhar_vez]
		if na_rede:
			escolhas = [olhar_mesa, global_transform * Vector3(0.6, 1.4, -0.9), global_transform * Vector3(0, 1.6, 0.8)]
		if not minha_vez:
			escolhas.append(global_transform * Vector3(randf_range(-0.6, 0.6), 1.2, -1.2))
		_olhar_extra = escolhas[randi() % escolhas.size()]
	var alvo: Vector3
	if apontar != Vector3.INF:
		alvo = apontar
	elif _g_peso > 0.05:
		alvo = global_transform * _g_alvo
	elif festa:
		alvo = global_transform * Vector3(0, 1.6, -1.5)
	elif triste:
		alvo = olhar_mesa
	elif t < _olhada_ate:
		alvo = _olhar_extra
	elif minha_vez:
		alvo = global_transform * (LEQUE + Vector3(sin(t * 0.8) * 0.06, -0.03, 0))
	else:
		alvo = olhar_vez
	_alvo_cabeca = _alvo_cabeca.lerp(alvo, minf(delta * 4.0, 1.0)) if _alvo_cabeca != Vector3.ZERO else alvo
	var tl := _tronco.global_transform.affine_inverse() * _alvo_cabeca - _cabeca.position - Vector3(0, 0.1, 0)
	var yaw := clampf(atan2(-tl.x, -tl.z), -1.1, 1.1)
	var pitch := clampf(atan2(tl.y, Vector2(tl.x, tl.z).length()), -0.75, 0.35)
	if na_rede:
		# deitado: o pescoço levanta a cabeça pra olhar a sala
		pitch = clampf(pitch, -1.3, -0.35)
	if triste:
		yaw = sin(t * 7.0) * 0.35 * (_triste_ate - t) / 2.0
	_cabeca.rotation = Vector3(pitch, yaw + sin(t * 0.9) * 0.02, sin(t * 0.5) * 0.03)

	# piscar
	if t > _prox_piscada:
		_prox_piscada = t + randf_range(2.0, 5.0)
	var fechado := _prox_piscada - t > 0.0 and _prox_piscada - t < 0.12
	for o in _olhos:
		(o as Node3D).scale = Vector3(1, 0.12 if fechado else 1.0, 1)
	# falar: boca abre e fecha
	if t < _falar_ate or festa:
		_boca.scale = Vector3(1.0 + 2.2 * absf(sin(t * 13.0) * sin(t * 5.3)), 1.0, 0.6)
	else:
		_boca.scale = Vector3(1, 1, 0.6)

	if _beber_t >= 0.0:
		_beber_t += delta
		if _beber_t >= 1.0 and _beber_t < 1.7:
			_cabeca.rotation.x -= 0.35  # cabeça pra trás no gole
		if _beber_t > 2.6:
			_beber_t = -1.0
	# braços (IK de dois ossos)
	for i in 2:
		var sx := -1.0 if i == 0 else 1.0
		var alvo_mao := _mao_descanso(i)
		if plateia and i == 1 and t < _falar_ate and not festa:
			# quem conversa mexe a mão
			alvo_mao = Vector3(0.16, 0.78 + _alt + sin(t * 3.1) * 0.05, -0.25 + sin(t * 2.3) * 0.04)
		if festa:
			alvo_mao = Vector3(sx * 0.3, 1.35 + _alt + absf(sin(t * 9.0 + i)) * 0.08, -0.12)
		elif triste:
			alvo_mao = Vector3(sx * 0.1, 0.77, -0.33)
		if i == _g_lado and _g_peso > 0.0:
			alvo_mao = alvo_mao.lerp(_g_alvo, _g_peso)
		if i == 1 and _beber_t >= 0.0:
			var boca: Vector3 = _tronco.transform * (_cabeca.position + Vector3(0.02, 0.06, -0.13))
			var k := _beber_t
			if k < 0.45:
				alvo_mao = alvo_mao.lerp(_copo, k / 0.45)
			elif k < 1.0:
				alvo_mao = _copo.lerp(boca, (k - 0.45) / 0.55)
			elif k < 1.7:
				alvo_mao = boca
			elif k < 2.2:
				alvo_mao = boca.lerp(_copo, (k - 1.7) / 0.5)
			else:
				alvo_mao = _copo.lerp(alvo_mao, (k - 2.2) / 0.4)
		if em_pe and andar > 0.01 and _g_peso <= 0.0 and _beber_t < 0.0:
			# andando: braço balança ao contrário da perna
			alvo_mao = Vector3(sx * 0.2, 0.42 + _alt, 0.02 + sin(_fase + i * PI) * 0.2 * andar)
		if i == 1 and apontar != Vector3.INF:
			alvo_mao = global_transform.affine_inverse() * apontar  # o braço estica na direção da carta
		if na_rede:
			# mãos cruzadas atrás da cabeça
			alvo_mao = _tronco.transform * (_cabeca.position + Vector3(sx * 0.075, 0.1, 0.07))
		_mao_atual[i] = _mao_atual[i].lerp(alvo_mao, minf(delta * 14.0, 1.0))
		var ombro: Vector3 = _tronco.transform * _ombro[i]
		var mao: Vector3 = _mao_atual[i]
		var d := mao - ombro
		var l := clampf(d.length(), 0.05, BRACO + ANTEBRACO - 0.005)
		mao = ombro + d.normalized() * l
		var polo := Vector3(sx * 0.9, -1.0, 0.45)
		if plateia and pose == 1 and _g_peso <= 0.0 and apontar == Vector3.INF:
			polo = Vector3(sx * 1.0, -0.4, -0.3)
		if na_rede:
			polo = _tronco.transform.basis * Vector3(sx * 1.0, 0.6, -0.3)
		var cot := _cotovelo(ombro, mao, polo)
		var s: Array = _segs[i]
		_osso(s[0], ombro, cot, 0.046)
		_osso(s[1], cot, mao, 0.036)
		var mn: Node3D = s[2]
		var dir := (mao - cot).normalized()
		var lado := dir.cross(Vector3.UP)
		if lado.length() < 0.01:
			lado = Vector3.RIGHT
		lado = lado.normalized()
		var cima := lado.cross(dir).normalized()
		mn.transform = Transform3D(Basis(lado, cima, -dir), mao)
	if na_rede:
		_animar_pernas(delta)
	if em_pe and not _pernas_pe.is_empty():
		_animar_passos(delta)


## Em pé: pernas dando passo quando `andar` > 0 (o jogo avança a fase pela distância andada).
func _animar_passos(_delta: float) -> void:
	var a := clampf(andar, 0.0, 1.0)
	for i in 2:
		var sx := -1.0 if i == 0 else 1.0
		var ph := _fase + (0.0 if i == 0 else PI)
		var quadril := Vector3(sx * 0.095, 0.93, 0.04)
		var frente := -sin(ph) * 0.2 * a  # -Z é a frente
		var sobe := maxf(cos(ph), 0.0) * 0.09 * a
		var pe := Vector3(sx * 0.11, 0.09 + sobe, 0.03 + frente)
		var d := pe - quadril
		var l := clampf(d.length(), 0.1, COXA + CANELA - 0.01)
		pe = quadril + d.normalized() * l
		var joelho := _cotovelo(quadril, pe, Vector3(sx * 0.1, 0.5, -1.0), COXA, CANELA)
		var s: Array = _pernas_pe[i]
		_osso(s[0], quadril, joelho, 0.072)
		_osso(s[1], joelho, pe, 0.058)
		var n: Node3D = s[2]
		n.position = pe - Vector3(0, 0.09, 0)
		n.rotation.x = -sin(ph) * 0.35 * a * (1.0 if sobe > 0.0 else 0.4)
	if a > 0.01:
		_tronco.position.y += absf(sin(_fase)) * 0.025 * a


## Na rede: a perna de dentro descansa no pano; a do lado da parede fica pendurada e,
## quando a rede chega perto da parede, o pé encosta, o joelho dobra e a perna estica
## empurrando a rede de volta. O pé larga a parede quando a perna fica esticada.
func _animar_pernas(delta: float) -> void:
	var w := global_transform.affine_inverse() * parede_pe
	var q: Vector3 = QUADRIL[1]
	var d := q.distance_to(w)
	var chegando := d < _d_antes
	_d_antes = d
	if _pe_na_parede:
		if d > (COXA + CANELA) * 0.95:
			_pe_na_parede = false
	elif chegando and d < (COXA + CANELA) * 0.84:
		_pe_na_parede = true
	for i in 2:
		var quad: Vector3 = QUADRIL[i]
		var alvo: Vector3
		var polo := Vector3(0, 1.0, -0.6)
		if i == 0:
			alvo = Vector3(-0.15, 0.7, -0.76)  # deitada no pano
			polo = Vector3(-0.3, 1.0, -0.2)
		elif _pe_na_parede:
			alvo = w
			polo = Vector3(0.2, 1.0, -0.5)
		else:
			alvo = Vector3(0.38, 0.12, -0.22 + sin(_t * 1.3) * 0.04)  # pendurada pra fora da rede
			polo = Vector3(0.4, 0.6, -1.0)
		_pe_atual[i] = _pe_atual[i].lerp(alvo, minf(delta * (16.0 if _pe_na_parede else 7.0), 1.0))
		var pe: Vector3 = _pe_atual[i]
		var dd := pe - quad
		var l := clampf(dd.length(), 0.05, COXA + CANELA - 0.005)
		pe = quad + dd.normalized() * l
		var joelho := _cotovelo(quad, pe, polo, COXA, CANELA)
		var s: Array = _pernas[i]
		_osso(s[0], quad, joelho, 0.07)
		_osso(s[1], joelho, pe, 0.052)
		var canela := (pe - joelho).normalized()
		var dedo := Vector3.RIGHT.cross(canela)
		if i == 1 and _pe_na_parede:
			dedo = (global_transform.affine_inverse().basis * Vector3.UP).normalized()  # sola na parede
		if dedo.length() < 0.01:
			dedo = Vector3.FORWARD
		dedo = dedo.normalized()
		var lado := canela.cross(dedo).normalized()
		var cima := dedo.cross(lado).normalized()
		(s[2] as Node3D).transform = Transform3D(Basis(lado, cima, -dedo), pe)


func _cotovelo(s: Vector3, h: Vector3, polo: Vector3, la := BRACO, lb := ANTEBRACO) -> Vector3:
	var d := h - s
	var l := d.length()
	var dir := d / l
	var x := (la * la - lb * lb + l * l) / (2.0 * l)
	var r := sqrt(maxf(la * la - x * x, 0.0))
	var p := (polo - dir * polo.dot(dir)).normalized()
	return s + dir * x + p * r
