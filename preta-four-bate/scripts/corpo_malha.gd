class_name CorpoMalha
extends RefCounted
## Malhas do corpo das pessoas, geradas por código e guardadas em cache:
## membros afinando (braço, perna), tronco esculpido, cabeça com queixo e maçã do rosto,
## cabelo com linha do cabelo, mão com dedos, sapato.
## Peças do mesmo material são juntadas numa malha só (menos chamadas de desenho no celular).

static var _cache := {}


static func _guardar(chave: String, m: Mesh) -> Mesh:
	_cache[chave] = m
	return m


## Superfície tipo esfera (latitude × longitude) onde cada direção vira um ponto via `f(dir) -> Vector3`.
static func esfera(chave: String, f: Callable, seg := 28, aneis := 20) -> Mesh:
	if _cache.has(chave):
		return _cache[chave]
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(0)
	for r in aneis + 1:
		var lat := PI * float(r) / aneis  # 0 = topo
		for s in seg + 1:
			var lon := TAU * float(s) / seg
			var d := Vector3(sin(lat) * sin(lon), cos(lat), sin(lat) * cos(lon))
			st.set_uv(Vector2(float(s) / seg, float(r) / aneis))
			st.add_vertex(f.call(d))
	_indices(st, seg, aneis)
	st.generate_normals()
	return _guardar(chave, st.commit())


static func _indices(st: SurfaceTool, seg: int, aneis: int) -> void:
	for r in aneis:
		for s in seg:
			var a := r * (seg + 1) + s
			var b := a + seg + 1
			st.add_index(a)
			st.add_index(a + 1)
			st.add_index(b)
			st.add_index(a + 1)
			st.add_index(b + 1)
			st.add_index(b)


## Sólido de revolução com seção elíptica. `perfil`: [[y, rx, rz, z_desloc], ...] de baixo pra cima.
## As pontas são fechadas com uma tampa arredondada.
static func torno(chave: String, perfil: Array, seg := 24) -> Mesh:
	if _cache.has(chave):
		return _cache[chave]
	var pts: Array = []
	# tampa de baixo
	var p0: Array = perfil[0]
	var tampa := minf(p0[1], p0[2]) * 0.5
	for k in [0.0, 0.55, 0.85]:
		pts.append([p0[0] - tampa * cos(k * PI / 2), p0[1] * sin(k * PI / 2 + 0.0001), p0[2] * sin(k * PI / 2 + 0.0001), p0[3]])
	pts.append_array(perfil)
	var pn: Array = perfil[perfil.size() - 1]
	tampa = minf(pn[1], pn[2]) * 0.5
	for k in [0.85, 0.55, 0.0]:
		pts.append([pn[0] + tampa * cos(k * PI / 2), pn[1] * sin(k * PI / 2 + 0.0001), pn[2] * sin(k * PI / 2 + 0.0001), pn[3]])
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(0)
	var n := pts.size()
	for r in n:
		var p: Array = pts[n - 1 - r]  # de cima pra baixo (mesma ordem da esfera)
		for s in seg + 1:
			var lon := TAU * float(s) / seg
			st.set_uv(Vector2(float(s) / seg, float(r) / (n - 1)))
			st.add_vertex(Vector3(sin(lon) * p[1], p[0], cos(lon) * p[2] + p[3]))
	_indices(st, seg, n - 1)
	st.generate_normals()
	return _guardar(chave, st.commit())


## Membro (braço, perna) ao longo do Y, centrado na origem, com `comp` de junta a junta.
## Afina de `ra` (em cima) até `rb` (em baixo); `bojo` engrossa perto de `onde` (0 = em cima).
static func membro(ra: float, rb: float, comp: float, bojo := 0.0, onde := 0.35, boca := 0.0) -> Mesh:
	var chave := "membro:%.3f:%.3f:%.3f:%.3f:%.2f:%.3f" % [ra, rb, comp, bojo, onde, boca]
	if _cache.has(chave):
		return _cache[chave]
	var perfil: Array = []
	var n := 9
	for i in n:
		var t := float(i) / (n - 1)  # 0 = ponta "a" (y negativo: o _osso aponta o +Y pra ponta "b")
		var r := lerpf(ra, rb, t) + bojo * exp(-pow((t - onde) / 0.25, 2.0))
		if boca > 0.0 and i == n - 1:
			r += boca  # manga: barra um pouco mais larga
		perfil.append([lerpf(-comp / 2.0, comp / 2.0, t), r, r * 0.94, 0.0])
	var m := torno(chave, perfil, 14)
	m.set_meta("comp", comp)
	return m


## Junta várias malhas (cada uma com sua transformação) numa só.
static func juntar(chave: String, pecas: Array) -> Mesh:
	if _cache.has(chave):
		return _cache[chave]
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for p in pecas:
		var m: Mesh = p[0]
		var tr: Transform3D = p[1]
		for s in m.get_surface_count():
			st.append_from(m, s, tr)
	return _guardar(chave, st.commit())


static func bola(r: float, esc := Vector3.ONE) -> Mesh:
	return esfera("bola:%.4f:%s" % [r, esc], func(d: Vector3) -> Vector3: return d * r * esc, 14, 10)


# ------------------------------------------------------------------ cabeça

## Crânio + rosto: -Z é a frente. Raio ~0.1. `fem` deixa o queixo mais fino; `crianca`, o rosto mais redondo.
static func cabeca(fem: bool, crianca: bool) -> Mesh:
	var chave := "cabeca:%s:%s" % [fem, crianca]
	if _cache.has(chave):
		return _cache[chave]
	var cranio := esfera(chave + ":cr", func(d: Vector3) -> Vector3: return _ponto_cabeca(d, fem, crianca), 32, 24)
	var pecas: Array = [[cranio, Transform3D.IDENTITY]]
	# nariz: ponte, ponta e asas
	var ponta := 0.0105 if crianca else (0.011 if fem else 0.0128)
	pecas.append([bola(ponta, Vector3(1.0, 0.95, 1.0)), Transform3D(Basis(), Vector3(0, -0.012, -0.1))])
	for sx in [-1, 1]:
		pecas.append([bola(ponta * 0.62, Vector3(1.0, 0.8, 1.0)), Transform3D(Basis(), Vector3(sx * ponta * 0.8, -0.016, -0.092))])
	var ponte := membro(ponta * 0.75, 0.0075, 0.04)
	pecas.append([ponte, Transform3D(Basis.from_euler(Vector3(0.42, 0, 0)), Vector3(0, 0.006, -0.095))])
	# orelhas
	for sx in [-1, 1]:
		var b := Basis.from_euler(Vector3(0, sx * 0.35, 0))
		pecas.append([bola(0.026, Vector3(0.36, 1.0, 0.7)), Transform3D(b, Vector3(sx * 0.083, 0.002, 0.008))])
		pecas.append([bola(0.01, Vector3(0.8, 1.3, 0.8)), Transform3D(b, Vector3(sx * 0.086, -0.018, 0.0))])  # lóbulo
	return juntar(chave, pecas)


static func _ponto_cabeca(d: Vector3, fem: bool, crianca: bool) -> Vector3:
	var p := Vector3(d.x * 0.086, d.y * 0.108, d.z * 0.098)
	var baixo := clampf(-d.y, 0.0, 1.0)
	var frente := clampf(-d.z, 0.0, 1.0)
	# mandíbula afinando até o queixo
	var afina := (0.3 if fem else 0.22) * smoothstep(0.0, 0.9, baixo)
	if crianca:
		afina *= 0.6
	p.x *= 1.0 - afina
	# queixo um pouco pra frente, nuca menos funda embaixo
	p.z -= 0.012 * baixo * frente
	if d.z > 0.0:
		p.z *= 1.0 - 0.18 * baixo
	# maçã do rosto
	var maca := exp(-(pow((absf(d.x) - 0.55) / 0.22, 2.0) + pow((d.y + 0.05) / 0.22, 2.0))) * frente
	p += Vector3(signf(d.x) * 0.006, 0.0, -0.004) * maca
	# sobrancelha (testa) e cavidade dos olhos
	var testa := exp(-(pow(d.x / 0.5, 2.0) + pow((d.y - 0.32) / 0.1, 2.0))) * frente
	p.z -= (0.002 if fem or crianca else 0.005) * testa
	var olho := exp(-(pow((absf(d.x) - 0.37) / 0.14, 2.0) + pow((d.y - 0.2) / 0.11, 2.0))) * frente
	p.z += 0.006 * olho
	# testa achatada na frente, topo um pouco mais alto atrás
	p.y += 0.006 * clampf(d.y, 0.0, 1.0) * clampf(d.z, 0.0, 1.0)
	return p


## Cabelo: uma "touca" um pouco maior que o crânio, com a linha do cabelo.
## estilo: curto, cachos, liso, coque, careca (só a franja dos lados), touca (por baixo do chapéu).
static func cabelo(estilo: String, fem: bool, crianca: bool) -> Mesh:
	var chave := "cabelo:%s:%s:%s" % [estilo, fem, crianca]
	if _cache.has(chave):
		return _cache[chave]
	var f := func(d: Vector3) -> Vector3:
		var base := _ponto_cabeca(d, fem, crianca)
		var frente := -d.z
		# altura da linha do cabelo: alta na testa, baixa na nuca; descobre as orelhas
		var linha := lerpf(-0.62, 0.42, smoothstep(-0.5, 0.75, frente))
		if estilo == "cachos" or estilo == "liso":
			linha = lerpf(-0.9, 0.46, smoothstep(-0.2, 0.85, frente))
		var orelha := exp(-(pow((absf(d.x) - 0.95) / 0.25, 2.0) + pow((d.y + 0.02) / 0.3, 2.0) + pow(d.z / 0.45, 2.0)))
		if estilo != "cachos" and estilo != "liso":
			linha = maxf(linha, lerpf(linha, 0.2, orelha))
		var dentro := smoothstep(linha - 0.06, linha + 0.04, d.y)
		var grossura := 0.006
		match estilo:
			"curto":
				grossura = 0.007 + 0.012 * clampf(d.y, 0.0, 1.0) + 0.008 * exp(-pow((d.y - 0.6) / 0.25, 2.0)) * clampf(frente + 0.3, 0.0, 1.0)
			"cachos":
				var onda := sin(d.x * 23.0 + d.y * 7.0) * sin(d.y * 21.0 - d.z * 5.0) * sin(d.z * 19.0 + d.x * 4.0)
				grossura = 0.026 + 0.008 * onda + 0.018 * clampf(d.y + 0.2, 0.0, 1.0)
				if frente > 0.6:
					grossura *= 0.55
			"liso":
				grossura = 0.008 + 0.006 * clampf(d.y, 0.0, 1.0)
			"coque":
				grossura = 0.006 + 0.004 * clampf(d.y, 0.0, 1.0)
			"careca":
				dentro *= smoothstep(0.32, 0.12, d.y) * smoothstep(-0.25, 0.1, d.z)
				grossura = 0.008
			"touca":
				grossura = 0.005
		var n := base.normalized()
		return base + n * lerpf(-0.012, grossura, dentro)
	var pecas: Array = [[esfera(chave + ":t", f, 32, 24), Transform3D.IDENTITY]]
	match estilo:
		"coque":
			pecas.append([bola(0.042, Vector3(1.0, 0.9, 0.9)), Transform3D(Basis(), Vector3(0, 0.07, 0.085))])
		"liso":
			# cortina de cabelo atrás, até os ombros
			var cortina := esfera(chave + ":c", func(d: Vector3) -> Vector3:
				var p := Vector3(d.x * 0.1, d.y * 0.15, d.z * 0.06)
				if d.z < 0.0:
					p.z *= 0.15
				return p, 20, 14)
			pecas.append([cortina, Transform3D(Basis(), Vector3(0, -0.07, 0.055))])
		"cachos":
			# volume atrás e dos lados, caindo até o pescoço
			for i in 7:
				var a := lerpf(-1.9, 1.9, i / 6.0)
				var r := 0.03 + 0.008 * sin(i * 2.3)
				pecas.append([bola(r), Transform3D(Basis(), Vector3(sin(a) * 0.085, -0.075 + 0.01 * cos(i * 1.7), cos(a) * 0.07 + 0.015))])
	return juntar(chave, pecas)


## Bigode: três gomos achatados, as pontas caindo.
static func bigode(grosso: bool) -> Mesh:
	var chave := "bigode:%s" % grosso
	if _cache.has(chave):
		return _cache[chave]
	var r := 0.011 if grosso else 0.0085
	var pecas: Array = [[bola(r, Vector3(1.6, 0.85, 0.75)), Transform3D(Basis(), Vector3(0, 0, 0))]]
	for sx in [-1, 1]:
		pecas.append([bola(r, Vector3(1.5, 0.9, 0.7)), Transform3D(Basis.from_euler(Vector3(0, -sx * 0.3, sx * 0.4)), Vector3(sx * 0.013, -0.003, 0.002))])
		pecas.append([bola(r * 0.8, Vector3(1.3, 0.85, 0.7)), Transform3D(Basis.from_euler(Vector3(0, -sx * 0.6, sx * 0.85)), Vector3(sx * 0.024, -0.009, 0.006))])
	return juntar(chave, pecas)


# ------------------------------------------------------------------ tronco

## Perfil do tronco: [[y, rx, rz, z_desloc], ...] (y no nó `_tronco`).
static func perfil_tronco(fem: bool, barriga := 0.0) -> Array:
	if fem:
		return [[-0.02, 0.135, 0.092, 0.0], [0.08, 0.128, 0.088, 0.0], [0.18, 0.112, 0.08, 0.0],
			[0.25, 0.126, 0.096, -0.008], [0.3, 0.14, 0.104, -0.012], [0.35, 0.148, 0.094, -0.006],
			[0.39, 0.158, 0.082, 0.0], [0.425, 0.136, 0.07, 0.0], [0.455, 0.085, 0.056, 0.0], [0.472, 0.048, 0.043, 0.0]]
	var b := barriga
	return [[-0.02, 0.138 + b * 0.3, 0.094 + b * 0.4, -b * 0.4], [0.08, 0.14 + b * 0.5, 0.098 + b, -b * 0.9],
		[0.18, 0.142 + b * 0.35, 0.1 + b * 0.7, -b * 0.6], [0.26, 0.152, 0.104, -0.004], [0.32, 0.165, 0.106, -0.006],
		[0.37, 0.176, 0.098, -0.002], [0.41, 0.172, 0.086, 0.0], [0.44, 0.145, 0.074, 0.0], [0.468, 0.092, 0.06, 0.0],
		[0.485, 0.054, 0.047, 0.0]]


## Quanto a frente do peito/barriga está à frente do eixo, na altura y (pra pôr botão e suspensório).
static func frente_tronco(fem: bool, barriga: float, y: float) -> float:
	var p := perfil_tronco(fem, barriga)
	for i in p.size() - 1:
		var a: Array = p[i]
		var b: Array = p[i + 1]
		if y >= a[0] and y <= b[0]:
			var t: float = (y - a[0]) / (b[0] - a[0])
			return lerpf(a[2] - a[3], b[2] - b[3], t)
	return 0.09


## Tronco (camisa), do quadril (y=0) até a base do pescoço. Local do nó `_tronco`.
static func tronco(fem: bool, crianca: bool, barriga := 0.0) -> Mesh:
	return torno("tronco:%s:%s:%.2f" % [fem, crianca, barriga], perfil_tronco(fem, barriga), 28)


## Sobrancelhas arqueadas (a ponta de dentro um pouco mais alta: cara tranquila).
static func sobrancelhas(grossa: bool, fem: bool) -> Mesh:
	var chave := "sobr:%s:%s" % [grossa, fem]
	if _cache.has(chave):
		return _cache[chave]
	var h := 0.36 if grossa else (0.2 if fem else 0.27)
	var pecas: Array = []
	for sx in [-1, 1]:
		pecas.append([bola(0.0115, Vector3(1.0, h, 0.4)), Transform3D(Basis.from_euler(Vector3(0, -sx * 0.25, sx * 0.05)), Vector3(sx * 0.024, 0.045, -0.09))])
		pecas.append([bola(0.0105, Vector3(1.0, h * 0.85, 0.4)), Transform3D(Basis.from_euler(Vector3(0, -sx * 0.6, -sx * 0.3)), Vector3(sx * 0.043, 0.043, -0.081))])
	return juntar(chave, pecas)


## Quadril (calça), em coordenadas da pessoa; `alt` sobe tudo quando está em pé.
static func quadril(fem: bool, alt: float) -> Mesh:
	var l := 0.148 if fem else 0.14
	return torno("quadril:%s:%.2f" % [fem, alt], [
		[0.46 + alt, l * 0.85, 0.08, 0.035], [0.5 + alt, l * 0.98, 0.092, 0.04], [0.57 + alt, l, 0.096, 0.045],
		[0.63 + alt, l * 0.98, 0.095, 0.05], [0.66 + alt, l * 0.97, 0.094, 0.05]], 24)


## Pescoço com o trapézio descendo pros ombros.
static func pescoco() -> Mesh:
	return torno("pescoco", [[0.42, 0.062, 0.052, 0.008], [0.46, 0.05, 0.047, 0.0], [0.51, 0.046, 0.044, 0.0], [0.57, 0.044, 0.042, 0.0]], 16)


# ------------------------------------------------------------------ mãos e pés

## Mão: palma, quatro dedos meio dobrados e o polegar. Os dedos apontam pro -Z; `lado` -1 esquerda, 1 direita.
static func mao(lado: int, crianca: bool) -> Mesh:
	var chave := "mao:%d:%s" % [lado, crianca]
	if _cache.has(chave):
		return _cache[chave]
	var pecas: Array = [[bola(0.033, Vector3(1.05, 0.5, 1.15)), Transform3D(Basis(), Vector3(0, 0, -0.03))]]
	for i in 4:
		var x := lerpf(-0.022, 0.022, i / 3.0) * lado
		var comp: float = [0.044, 0.048, 0.045, 0.036][i]
		var dobra := 0.45 + i * 0.05
		var ax := Vector3(0, -sin(dobra), -cos(dobra))
		var base := Vector3(x, -0.002, -0.06)
		var dedo := membro(0.0085, 0.0072, comp)
		pecas.append([dedo, Transform3D(Basis.from_euler(Vector3(PI / 2 - dobra, 0, 0)), base + ax * comp * 0.45)])
	var b := Basis.from_euler(Vector3(PI / 2 - 0.2, 0, -lado * 0.75))
	pecas.append([membro(0.011, 0.0085, 0.05), Transform3D(b, Vector3(-lado * 0.03, -0.004, -0.038))])
	var m := juntar(chave, pecas)
	return m


## Sapato fechado: bico arredondado, calcanhar e sola. O tornozelo fica na origem; frente no -Z.
static func sapato() -> Mesh:
	return esfera("sapato", func(d: Vector3) -> Vector3:
		var p := Vector3(d.x * 0.05, d.y * 0.042, d.z * 0.125)
		p.y = maxf(p.y, -0.03)  # sola reta
		if d.z < 0.0:
			p.y -= 0.012 * -d.z * clampf(d.y, 0.0, 1.0)  # bico mais baixo
		else:
			p.y += 0.008 * d.z
		return p + Vector3(0, 0.035, -0.07), 20, 14)
