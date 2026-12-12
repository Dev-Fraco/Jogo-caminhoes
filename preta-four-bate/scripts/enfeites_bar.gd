class_name EnfeitesBar
extends Node3D
## Enfeites que aparecem no Bar do Chico: os das conquistas (bandeirinhas, chapéu de couro,
## quadro, galo de barro, sanfona, filtro, placa, garrafa de ouro, pipa) e os comprados na
## loja (costas das cartas, toalha da mesa, cor do rádio, chapéu do Junim).

const VERSO_CORES := {
	"verso_vermelho": Color(0.5, 0.06, 0.05),
	"verso_verde": Color(0.06, 0.38, 0.14),
	"verso_ouro": Color(0.62, 0.44, 0.06),
}
const RADIO_CORES := {
	"radio_vermelho": Color(0.45, 0.08, 0.06),
	"radio_azul": Color(0.08, 0.2, 0.5),
	"radio_amarelo": Color(0.75, 0.55, 0.08),
}

var g  # game
var _feitos := {}  # nome da conquista/enfeite -> Node3D
var _toalha: Node3D
var _chapeu: Node3D
var _toalha_id := ""
var _chapeu_id := ""
var _bandeiras: Array = []


func setup(game) -> void:
	g = game


func aplicar(perfil) -> void:
	if g == null or perfil == null:
		return
	var montar := {
		"Primeira batida": _bandeirinhas,
		"Batedor": _chapeu_couro,
		"Preta na mão": _quadro,
		"Four!": _galo,
		"Freguês da casa": _sanfona,
		"Veterano": _filtro,
		"Embalado": _placa_fiado,
		"Campeão do bar": _garrafa_ouro,
		"Padrinho do Junim": _pipa,
	}
	for q in perfil.conquistas():
		var nome: String = q[0]
		var tem: bool = q[2]
		if tem and not _feitos.has(nome) and montar.has(nome):
			var n := Node3D.new()
			n.name = "Enfeite_" + str(_feitos.size())
			add_child(n)
			(montar[nome] as Callable).call(n)
			_feitos[nome] = n
		elif not tem and _feitos.has(nome):
			(_feitos[nome] as Node).queue_free()
			_feitos.erase(nome)
	_aplicar_loja(perfil)


func _aplicar_loja(perfil) -> void:
	var v: String = perfil.enfeite("verso")
	CardModels.set_verso(VERSO_CORES.get(v, Color(0, 0, 0, 0)))
	var rc: String = perfil.enfeite("radio")
	if g._radio_caixa:
		(g._radio_caixa as StandardMaterial3D).albedo_color = RADIO_CORES.get(rc, RADIO_CORES.radio_vermelho)
	var t: String = perfil.enfeite("toalha")
	if t != _toalha_id:
		_toalha_id = t
		if _toalha:
			_toalha.queue_free()
			_toalha = null
		if t == "toalha_chita" or t == "toalha_xadrez":
			_toalha = _montar_toalha(0 if t == "toalha_chita" else 1)
	var c: String = perfil.enfeite("chapeu")
	if c != _chapeu_id or (_chapeu == null and c != "chapeu_nenhum"):
		_chapeu_id = c
		if _chapeu:
			_chapeu.queue_free()
			_chapeu = null
		if c != "chapeu_nenhum" and g.menino and g.menino._cabeca:
			_chapeu = _montar_chapeu(c == "chapeu_couro")


# ------------------------------------------------------------------ loja

func _montar_toalha(tipo: int) -> Node3D:
	var n := Node3D.new()
	add_child(n)
	var m: ShaderMaterial = g._sh("toalha", {"tipo": tipo})
	var meia: float = g.TABLE_HALF + 0.035
	var y: float = g.TABLE_Y
	var topo: MeshInstance3D = g._box(Vector3(meia * 2, 0.003, meia * 2), Vector3(0, y + 0.0002, 0), m, n)
	topo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for s in [-1, 1]:
		g._box(Vector3(meia * 2, 0.13, 0.004), Vector3(0, y - 0.065, s * meia), m, n)
		g._box(Vector3(0.004, 0.13, meia * 2), Vector3(s * meia, y - 0.065, 0), m, n)
	return n


func _montar_chapeu(couro: bool) -> Node3D:
	var cab: Node3D = g.menino._cabeca
	var ch := Node3D.new()
	ch.position = Vector3(0, 0.185, 0.005)
	ch.rotation.x = 0.1
	cab.add_child(ch)
	var mat: Material
	if couro:
		mat = g._mat(Color(0.36, 0.2, 0.09), 0.75)
	else:
		mat = g._sh("palha")
	var aba: MeshInstance3D = g._cyl(0.17 if couro else 0.19, 0.17 if couro else 0.19, 0.008, Vector3.ZERO, mat, ch)
	if couro:
		aba.scale = Vector3(1.0, 1.0, 0.8)
		aba.rotation.x = 0.0
		# aba virada pra cima na frente (estilo vaqueiro); a frente da cabeça é o -Z
		var frente: MeshInstance3D = g._box(Vector3(0.22, 0.05, 0.006), Vector3(0, 0.03, -0.13), mat, ch)
		frente.rotation.x = 0.6
	g._cyl(0.07, 0.088, 0.085, Vector3(0, 0.043, 0), mat, ch)
	g._cyl(0.089, 0.089, 0.016, Vector3(0, 0.012, 0), g._mat(Color(0.15, 0.08, 0.04) if couro else Color(0.6, 0.12, 0.08), 0.7), ch)
	return ch


# ------------------------------------------------------------------ conquistas

func _bandeirinhas(n: Node3D) -> void:
	var cores := [Color(0.85, 0.12, 0.1), Color(0.95, 0.78, 0.1), Color(0.1, 0.45, 0.8),
		Color(0.15, 0.6, 0.25), Color(0.95, 0.5, 0.1), Color(0.75, 0.2, 0.6)]
	var mats: Array = []
	for c in cores:
		var m: StandardMaterial3D = g._mat(c, 0.85)
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
		mats.append(m)
	var cordao: StandardMaterial3D = g._mat(Color(0.85, 0.82, 0.72), 0.9)
	for linha in [[Vector3(-3.9, 2.62, -2.7), Vector3(3.9, 2.62, -2.2)], [Vector3(-3.9, 2.6, -0.2), Vector3(3.9, 2.6, -0.9)]]:
		var a: Vector3 = linha[0]
		var b: Vector3 = linha[1]
		var pts: Array = []
		var seg := 16
		for i in seg + 1:
			var k := float(i) / seg
			var p := a.lerp(b, k)
			p.y -= sin(PI * k) * 0.28  # barriga do cordão
			pts.append(p)
		for i in seg:
			var cm: MeshInstance3D = g._linha(pts[i], pts[i + 1], 0.003, cordao, n)
			cm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var qtd := 26
		for i in qtd:
			var k := (i + 0.5) / qtd
			var fi := k * seg
			var i0 := int(fi)
			var p: Vector3 = (pts[i0] as Vector3).lerp(pts[mini(i0 + 1, seg)], fi - i0)
			var dir: Vector3 = ((pts[mini(i0 + 1, seg)] as Vector3) - (pts[i0] as Vector3)).normalized()
			var piv := Node3D.new()
			piv.position = p
			piv.rotation = Vector3(0, -atan2(dir.z, dir.x), 0)
			n.add_child(piv)
			var band := MeshInstance3D.new()
			var pm := PrismMesh.new()
			pm.size = Vector3(0.13, 0.15, 0.002)
			band.mesh = pm
			band.material_override = mats[i % mats.size()]
			band.rotation.z = PI  # ponta pra baixo
			band.position = Vector3(0, -0.075, 0)
			band.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			piv.add_child(band)
			_bandeiras.append([piv, randf() * TAU])


func _chapeu_couro(n: Node3D) -> void:
	var couro: StandardMaterial3D = g._mat(Color(0.38, 0.21, 0.09), 0.7)
	var ch := Node3D.new()
	ch.position = Vector3(-3.9, 1.95, 1.55)
	ch.rotation = Vector3(0, 0, -PI / 2 + 0.12)  # pendurado no prego, de frente pra sala
	n.add_child(ch)
	var aba: MeshInstance3D = g._cyl(0.21, 0.21, 0.01, Vector3.ZERO, couro, ch)
	aba.scale = Vector3(1, 1, 0.85)
	g._cyl(0.085, 0.105, 0.11, Vector3(0, 0.055, 0), couro, ch)
	g._cyl(0.106, 0.106, 0.02, Vector3(0, 0.015, 0), g._mat(Color(0.14, 0.07, 0.03), 0.7), ch)
	for k in 6:
		var a := k * TAU / 6.0
		g._cyl(0.008, 0.008, 0.004, Vector3(cos(a) * 0.15, 0.007, sin(a) * 0.13), g._mat(Color(0.85, 0.75, 0.4), 0.3, 0.8), ch)
	g._cyl(0.004, 0.004, 0.05, Vector3(-3.93, 2.06, 1.55), g._mat(Color(0.3, 0.3, 0.3), 0.4, 0.8), n).rotation.z = PI / 2


func _quadro(n: Node3D) -> void:
	var pos := Vector3(3.92, 1.78, 2.05)
	var moldura: StandardMaterial3D = g._mat(Color(0.55, 0.38, 0.12), 0.4, 0.4)
	g._box(Vector3(0.03, 0.56, 0.44), pos, moldura, n)
	var img := Image.create(64, 80, false, Image.FORMAT_RGB8)
	for y in 80:
		for x in 64:
			var c := Color(0.62, 0.52, 0.36).lerp(Color(0.85, 0.75, 0.55), float(y) / 80.0)
			# figura: chapéu preto, rosto, barba branca, batina preta
			var dx := x - 32.0
			if y > 46 and absf(dx) < 10 + (y - 46) * 0.5:
				c = Color(0.08, 0.07, 0.07)
			elif y > 30 and y <= 46 and absf(dx) < 9 - (y - 30) * 0.15:
				c = Color(0.92, 0.9, 0.86) if y > 36 else Color(0.82, 0.62, 0.48)
			elif y > 22 and y <= 30 and absf(dx) < 8:
				c = Color(0.82, 0.62, 0.48)
			elif y > 12 and y <= 22 and absf(dx) < 7:
				c = Color(0.06, 0.06, 0.06)
			elif y > 19 and y <= 22 and absf(dx) < 14:
				c = Color(0.06, 0.06, 0.06)
			if Vector2(dx, y - 26).length() > 24 and Vector2(dx, y - 26).length() < 26:
				c = Color(0.95, 0.8, 0.3)  # auréola
			img.set_pixel(x, y, c)
	var tela := StandardMaterial3D.new()
	tela.albedo_texture = ImageTexture.create_from_image(img)
	tela.roughness = 0.8
	var q := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(0.36, 0.46)
	q.mesh = qm
	q.material_override = tela
	q.position = pos + Vector3(-0.017, 0.02, 0)
	q.rotation.y = -PI / 2
	n.add_child(q)
	var l := Label3D.new()
	l.text = "MEU PADIM"
	l.font_size = 28
	l.pixel_size = 0.0017
	l.modulate = Color(0.25, 0.15, 0.05)
	l.outline_size = 0
	l.position = pos + Vector3(-0.02, -0.33, 0)
	l.rotation.y = -PI / 2
	n.add_child(l)


func _galo(n: Node3D) -> void:
	var barro: StandardMaterial3D = g._mat(Color(0.7, 0.36, 0.18), 0.85)
	var c := Node3D.new()
	c.position = Vector3(0.12, 1.05, -3.18)
	c.rotation.y = 0.6
	n.add_child(c)
	g._cyl(0.035, 0.045, 0.03, Vector3(0, 0.015, 0), barro, c)  # base
	var corpo: MeshInstance3D = _esf(0.05, Vector3(0, 0.07, 0), Vector3(1.3, 1.0, 0.85), barro, c)
	corpo.name = "corpo"
	_esf(0.028, Vector3(0.045, 0.125, 0), Vector3.ONE, barro, c)  # cabeça
	_esf(0.012, Vector3(0.05, 0.158, 0), Vector3(1.4, 1.0, 0.5), g._mat(Color(0.8, 0.08, 0.06), 0.6), c)  # crista
	_esf(0.008, Vector3(0.07, 0.112, 0), Vector3(0.8, 1.4, 0.6), g._mat(Color(0.8, 0.08, 0.06), 0.6), c)  # barbela
	var bico: MeshInstance3D = g._cyl(0.0, 0.008, 0.02, Vector3(0.077, 0.127, 0), g._mat(Color(0.95, 0.75, 0.2), 0.6), c)
	bico.rotation.z = -PI / 2
	for k in 4:
		var rabo: MeshInstance3D = g._box(Vector3(0.012, 0.09, 0.03), Vector3(-0.06 - k * 0.006, 0.11 + k * 0.006, 0), g._mat([Color(0.1, 0.3, 0.6), Color(0.85, 0.7, 0.15), Color(0.6, 0.12, 0.1), Color(0.1, 0.45, 0.2)][k], 0.7), c)
		rabo.rotation.z = 0.35 + k * 0.18
	for s in [-1, 1]:
		_esf(0.006, Vector3(0.062, 0.132, s * 0.02), Vector3.ONE, g._mat(Color(0.02, 0.02, 0.02), 0.3), c)


func _sanfona(n: Node3D) -> void:
	var c := Node3D.new()
	c.position = Vector3(-3.72, 0.0, 2.25)
	c.rotation = Vector3(0, PI / 2, 0.12)
	n.add_child(c)
	var vermelho: StandardMaterial3D = g._mat(Color(0.65, 0.07, 0.07), 0.35, 0.1)
	var fole_a: StandardMaterial3D = g._mat(Color(0.1, 0.1, 0.1), 0.7)
	var fole_b: StandardMaterial3D = g._mat(Color(0.92, 0.9, 0.85), 0.7)
	g._box(Vector3(0.36, 0.4, 0.09), Vector3(-0.17, 0.25, 0), vermelho, c)
	g._box(Vector3(0.36, 0.4, 0.09), Vector3(0.17, 0.25, 0), vermelho, c)
	for k in 9:
		g._box(Vector3(0.36, 0.42, 0.012), Vector3(0, 0.25, -0.05 + k * 0.0125), fole_a if k % 2 == 0 else fole_b, c)
	var teclado: StandardMaterial3D = g._mat(Color(0.95, 0.94, 0.9), 0.3)
	g._box(Vector3(0.06, 0.4, 0.02), Vector3(-0.32, 0.25, 0.05), teclado, c)
	for k in 8:
		g._box(Vector3(0.062, 0.006, 0.022), Vector3(-0.32, 0.07 + k * 0.05, 0.051), g._mat(Color(0.1, 0.1, 0.1), 0.4), c)
	for k in 12:
		g._cyl(0.008, 0.008, 0.01, Vector3(0.28 + (k % 2) * 0.03, 0.1 + (k / 2) * 0.05, 0.05), teclado, c).rotation.x = PI / 2
	g._sombra_chao(Vector3(-3.7, 0, 2.25), Vector2(0.25, 0.5), 0.5)


func _filtro(n: Node3D) -> void:
	var c := Vector3(3.45, 0, 3.35)
	var madeira: StandardMaterial3D = g._mat(Color(0.35, 0.2, 0.1), 0.8)
	var barro: StandardMaterial3D = g._mat(Color(0.68, 0.32, 0.18), 0.9)
	for s in [Vector2(-1, -1), Vector2(1, -1), Vector2(-1, 1), Vector2(1, 1)]:
		g._box(Vector3(0.04, 0.7, 0.04), c + Vector3(s.x * 0.16, 0.35, s.y * 0.16), madeira, n)
	g._box(Vector3(0.4, 0.03, 0.4), c + Vector3(0, 0.71, 0), madeira, n)
	g._cyl(0.15, 0.13, 0.3, c + Vector3(0, 0.875, 0), barro, n)
	g._cyl(0.13, 0.15, 0.26, c + Vector3(0, 1.155, 0), barro, n)
	g._cyl(0.11, 0.13, 0.03, c + Vector3(0, 1.3, 0), barro, n)
	g._cyl(0.02, 0.02, 0.03, c + Vector3(0, 1.33, 0), barro, n)
	var torneira: MeshInstance3D = g._cyl(0.01, 0.01, 0.06, c + Vector3(-0.14, 0.8, -0.04), g._mat(Color(0.75, 0.75, 0.75), 0.3, 0.9), n)
	torneira.rotation.z = PI / 2
	g._cyl(0.04, 0.035, 0.08, c + Vector3(-0.12, 0.765, 0.12), g._mat(Color(0.85, 0.85, 0.8), 0.2, 0.3), n)  # copo de alumínio
	g._sombra_chao(c, Vector2(0.5, 0.5), 0.6, true)


func _placa_fiado(n: Node3D) -> void:
	var pos := Vector3(-3.925, 1.62, 0.55)
	g._box(Vector3(0.015, 0.26, 0.6), pos, g._mat(Color(0.88, 0.82, 0.62), 0.9), n)
	var l := Label3D.new()
	l.text = "FIADO SÓ\nAMANHÃ"
	l.font_size = 44
	l.pixel_size = 0.0019
	l.modulate = Color(0.6, 0.06, 0.05)
	l.outline_size = 0
	l.position = pos + Vector3(0.01, 0, 0)
	l.rotation.y = PI / 2
	n.add_child(l)
	g._cyl(0.003, 0.003, 0.4, pos + Vector3(0.005, 0.25, 0), g._mat(Color(0.3, 0.25, 0.2), 0.8), n).rotation.x = 0.0


func _garrafa_ouro(n: Node3D) -> void:
	var ouro := StandardMaterial3D.new()
	ouro.albedo_color = Color(1.0, 0.78, 0.25)
	ouro.metallic = 1.0
	ouro.roughness = 0.22
	ouro.emission_enabled = true
	ouro.emission = Color(0.9, 0.6, 0.15)
	ouro.emission_energy_multiplier = 0.35
	var x := 1.74
	var sh := 1.85
	g._cyl(0.045, 0.045, 0.24, Vector3(x, sh + 0.14, -3.82), ouro, n)
	g._cyl(0.014, 0.04, 0.09, Vector3(x, sh + 0.305, -3.82), ouro, n)
	g._cyl(0.017, 0.017, 0.02, Vector3(x, sh + 0.36, -3.82), g._mat(Color(0.6, 0.1, 0.08), 0.5), n)
	var l := Label3D.new()
	l.text = "CAMPEÃO"
	l.font_size = 18
	l.pixel_size = 0.0014
	l.modulate = Color(0.35, 0.18, 0.02)
	l.outline_size = 0
	l.position = Vector3(x, sh + 0.14, -3.774)
	n.add_child(l)
	var luz := OmniLight3D.new()
	luz.light_color = Color(1.0, 0.8, 0.4)
	luz.light_energy = 0.25
	luz.omni_range = 0.5
	luz.position = Vector3(x, sh + 0.2, -3.7)
	n.add_child(luz)


func _pipa(n: Node3D) -> void:
	var c := Vector3(3.92, 2.1, 3.0)
	var papel := StandardMaterial3D.new()
	papel.albedo_color = Color(0.95, 0.85, 0.15)
	papel.cull_mode = BaseMaterial3D.CULL_DISABLED
	papel.roughness = 0.9
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var cima := c + Vector3(-0.01, 0.3, 0)
	var baixo := c + Vector3(-0.01, -0.32, 0)
	var esq := c + Vector3(-0.01, 0.06, -0.24)
	var dir := c + Vector3(-0.01, 0.06, 0.24)
	var meio := c + Vector3(-0.01, 0.06, 0)
	var tri := [[cima, esq, meio, Color(0.95, 0.85, 0.15)], [cima, meio, dir, Color(0.85, 0.12, 0.1)],
		[baixo, meio, esq, Color(0.15, 0.4, 0.8)], [baixo, dir, meio, Color(0.95, 0.85, 0.15)]]
	for t in tri:
		for k in 3:
			st.set_color(t[3])
			st.set_normal(Vector3(-1, 0, 0))
			st.add_vertex(t[k])
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	papel.vertex_color_use_as_albedo = true
	papel.albedo_color = Color.WHITE
	mi.material_override = papel
	n.add_child(mi)
	var vareta: StandardMaterial3D = g._mat(Color(0.55, 0.4, 0.2), 0.8)
	g._linha(cima + Vector3(-0.005, 0, 0), baixo + Vector3(-0.005, 0, 0), 0.004, vareta, n)
	g._linha(esq + Vector3(-0.005, 0, 0), dir + Vector3(-0.005, 0, 0), 0.004, vareta, n)
	# rabiola com laços de papel
	var p := baixo
	for k in 7:
		var q := p + Vector3(0, -0.09, sin(k * 1.3) * 0.04)
		g._linha(p, q, 0.0015, vareta, n)
		g._box(Vector3(0.004, 0.02, 0.06), q, g._mat([Color(0.85, 0.12, 0.1), Color(0.15, 0.4, 0.8)][k % 2], 0.9), n)
		p = q


func _esf(r: float, pos: Vector3, esc: Vector3, mat: Material, pai: Node) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = r
	sm.height = r * 2.0
	sm.radial_segments = 16
	sm.rings = 8
	mi.mesh = sm
	mi.material_override = mat
	mi.position = pos
	mi.scale = esc
	pai.add_child(mi)
	return mi


func _process(_d: float) -> void:
	if _bandeiras.is_empty() or g == null:
		return
	var t: float = g._t_cena
	for b in _bandeiras:
		var band: Node3D = b[0]
		if is_instance_valid(band):
			band.rotation.x = 0.08 * sin(t * 1.6 + float(b[1]))  # balançando com o vento do ventilador
