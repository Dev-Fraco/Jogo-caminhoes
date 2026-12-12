class_name CardModels
extends RefCounted
## Carrega o baralho 3D (assets/models/card.fbx + atlas assets/cards/baralho_atlas.png).
##
## O FBX traz vários modelos de carta, mas só 27 têm UVs de cartas diferentes (os outros
## apontam todos pro A de paus). Todos têm a mesma geometria, então um deles é usado como
## molde e as 52 cartas são geradas mudando as UVs da face para a célula certa do atlas.
## Atlas: 13 colunas (A, 2..10, J, Q, K) e 5 linhas (paus, ouros, copas, espadas, verso).
##
## Cada malha é normalizada: frente virada pro +Z, topo da carta no +Y, centro na origem,
## altura Card3D.H. Assim a carta funciona igual em qualquer lugar do jogo.

const FBX_PATH := "res://assets/models/card.fbx"
const ATLAS_PATH := "res://assets/cards/baralho_atlas.png"
## Malhas já prontas (geradas por tools/assar_cartas.gd a partir do FBX). Se existir, o jogo
## usa direto — mais rápido e não depende de ler a malha de volta da GPU no celular.
const BAKED_PATH := "res://assets/models/baralho_cartas.res"
const BACK_ITEM := 52
const COLS := 13
const ROWS := 5
## linha do atlas -> nosso naipe (0 espadas, 1 copas, 2 ouros, 3 paus)
const ROW_TO_SUIT := [3, 2, 1, 0]

static var _meshes := {}  # (naipe*13 + valor-2) -> ArrayMesh
static var _back_mesh: ArrayMesh
static var _mats := {}
static var _loaded := false
static var card_size := Vector2.ZERO
static var force_fbx := false  # usado pela ferramenta que gera o arquivo pronto


static func ensure_loaded() -> void:
	if _loaded:
		return
	_loaded = true
	if not force_fbx and ResourceLoader.exists(BAKED_PATH):
		var lib: MeshLibrary = load(BAKED_PATH)
		if lib != null and lib.get_item_list().size() == 53:
			for id in 52:
				_meshes[id] = lib.get_item_mesh(id)
			_back_mesh = lib.get_item_mesh(BACK_ITEM)
			var aabb := _back_mesh.get_aabb()
			card_size = Vector2(aabb.size.x, aabb.size.y)
			return
	var scene: PackedScene = load(FBX_PATH)
	var root := scene.instantiate()
	var template: MeshInstance3D = null
	for child in root.get_children():
		var mi := child as MeshInstance3D
		if mi == null or mi.mesh == null or mi.mesh.get_surface_count() == 0:
			continue
		var arr := mi.mesh.surface_get_arrays(0)
		if (arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() < 100:
			continue  # plano/curva de cena, não é carta
		if template == null or mi.name == "1_clubs":
			template = mi
	if template == null:
		push_error("Baralho: nenhuma carta encontrada em " + FBX_PATH)
	else:
		_build_from_template(template)
	root.free()


## Salva as 52 cartas + verso prontos num MeshLibrary (rodar tools/assar_cartas.gd).
static func bake() -> Error:
	force_fbx = true
	_loaded = false
	_meshes.clear()
	ensure_loaded()
	var lib := MeshLibrary.new()
	for id in 52:
		lib.create_item(id)
		lib.set_item_name(id, Rules.card_name(id))
		lib.set_item_mesh(id, _meshes[id])
	lib.create_item(BACK_ITEM)
	lib.set_item_name(BACK_ITEM, "verso")
	lib.set_item_mesh(BACK_ITEM, _back_mesh)
	return ResourceSaver.save(lib, BAKED_PATH, ResourceSaver.FLAG_COMPRESS)


static func mesh_for(id: int) -> Mesh:
	ensure_loaded()
	if id < 0:
		return _back_mesh
	return _meshes.get(id % 52, _back_mesh)


static func loaded_cards() -> Array:
	ensure_loaded()
	return _meshes.keys()


static func material(unshaded := false) -> ShaderMaterial:
	if not _mats.has(unshaded):
		var m := ShaderMaterial.new()
		m.shader = load("res://assets/shaders/carta_flat.gdshader" if unshaded else "res://assets/shaders/carta.gdshader")
		m.set_shader_parameter("atlas", load(ATLAS_PATH))
		_mats[unshaded] = m
		_aplicar_verso(m)
	return _mats[unshaded]


## Cor das costas das cartas (enfeite da loja). Vazio = azul original.
static var _verso_cor := Color(0, 0, 0, 0)


static func set_verso(cor: Color) -> void:
	_verso_cor = cor
	for k in _mats:
		_aplicar_verso(_mats[k])


static func _aplicar_verso(m: ShaderMaterial) -> void:
	m.set_shader_parameter("trocar", 1.0 if _verso_cor.a > 0.0 else 0.0)
	m.set_shader_parameter("verso_cor", Vector3(_verso_cor.r, _verso_cor.g, _verso_cor.b))


## Ajuste linear uv = a*s + b*t + c pelos mínimos quadrados.
static func _fit(st: PackedVector2Array, vals: PackedFloat32Array) -> Vector3:
	var sss := 0.0; var sst := 0.0; var ss := 0.0; var stt := 0.0; var st1 := 0.0; var n := float(st.size())
	var sv := 0.0; var tv := 0.0; var v1 := 0.0
	for i in st.size():
		var s := st[i].x
		var t := st[i].y
		sss += s * s; sst += s * t; ss += s; stt += t * t; st1 += t
		sv += s * vals[i]; tv += t * vals[i]; v1 += vals[i]
	var m := Basis(Vector3(sss, sst, ss), Vector3(sst, stt, st1), Vector3(ss, st1, n))
	return m.inverse() * Vector3(sv, tv, v1)


## Linhas da grade do atlas (centro das bordas pretas), em UV. Medidas na imagem original.
const GRID_X := [0.010143, 0.085202, 0.160901, 0.2366, 0.312407, 0.388106, 0.463805, 0.539611, 0.615311, 0.69101, 0.766816, 0.842515, 0.918215, 0.993167]
const GRID_Y := [0.019945, 0.212875, 0.407188, 0.601501, 0.795616, 0.988744]
const BACK_CELL := Vector2i(2, 4)  # coluna, linha do verso


static func _cell_of(front_uv_center: Vector2) -> Vector2i:
	var col := -1
	var row := -1
	for i in COLS:
		if front_uv_center.x >= GRID_X[i] and front_uv_center.x < GRID_X[i + 1]:
			col = i
	for j in ROWS:
		if front_uv_center.y >= GRID_Y[j] and front_uv_center.y < GRID_Y[j + 1]:
			row = j
	return Vector2i(col, row)


static func _cell_rect(cell: Vector2i) -> Rect2:
	var p := Vector2(GRID_X[cell.x], GRID_Y[cell.y])
	return Rect2(p, Vector2(GRID_X[cell.x + 1], GRID_Y[cell.y + 1]) - p)


## Leva uma UV da célula `from` pra mesma posição relativa na célula `to`.
static func remap_uv(uv: Vector2, from: Rect2, to: Rect2) -> Vector2:
	return to.position + (uv - from.position) / from.size * to.size


static func cell_for_card(id: int) -> Vector2i:
	var s := Rules.suit(id)
	var r := Rules.rank(id)
	return Vector2i(0 if r == 14 else r - 1, ROW_TO_SUIT.find(s))


static func _front_back(norms: PackedVector3Array) -> Array:
	# Espessura é o eixo Y local. Face com normal -Y = frente, +Y = verso.
	var front := PackedInt32Array()
	var back := PackedInt32Array()
	for i in norms.size():
		if norms[i].y < -0.9:
			front.append(i)
		elif norms[i].y > 0.9:
			back.append(i)
	return [front, back]


static func front_uv_center(mi: MeshInstance3D) -> Vector2:
	var arr := mi.mesh.surface_get_arrays(0)
	var uvs: PackedVector2Array = arr[Mesh.ARRAY_TEX_UV]
	var fb := _front_back(arr[Mesh.ARRAY_NORMAL])
	var c := Vector2.ZERO
	for i in fb[0]:
		c += uvs[i]
	return c / max(1, fb[0].size())


## Usa o modelo de uma carta do FBX como molde (geometria + UVs) e gera as 52 cartas,
## mudando só as UVs da face da frente pra célula certa do atlas.
static func _build_from_template(mi: MeshInstance3D) -> void:
	var arr := mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var norms: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]
	var uvs: PackedVector2Array = arr[Mesh.ARRAY_TEX_UV]
	var fb := _front_back(norms)
	var front: PackedInt32Array = fb[0]
	var back: PackedInt32Array = fb[1]
	var c := Vector2.ZERO
	for i in front:
		c += uvs[i]
	var src_cell := _cell_of(c / front.size())

	# Posições no espaço da cena (escala do objeto aplicada)
	var B := mi.transform.basis
	var P := PackedVector3Array()
	P.resize(verts.size())
	for i in verts.size():
		P[i] = B * verts[i]
	var e1 := (B * Vector3(1, 0, 0)).normalized()
	var e2 := (B * Vector3(0, 0, 1))
	e2 = (e2 - e1 * e2.dot(e1)).normalized()
	var o := P[front[0]]
	# Direções "direita" (u cresce) e "baixo" (v cresce) da arte, ajustadas na face da frente
	var st := PackedVector2Array()
	var vu := PackedFloat32Array()
	var vv := PackedFloat32Array()
	for i in front:
		var d := P[i] - o
		st.append(Vector2(d.dot(e1), d.dot(e2)))
		vu.append(uvs[i].x)
		vv.append(uvs[i].y)
	var gu := _fit(st, vu)
	var gv := _fit(st, vv)
	var right := (e1 * gu.x + e2 * gu.y).normalized()
	var up := -(e1 * gv.x + e2 * gv.y).normalized()
	up = (up - right * up.dot(right)).normalized()
	var R := Basis(right, up, right.cross(up))
	var Rt := R.transposed()
	var mn := Vector3(INF, INF, INF)
	var mx := Vector3(-INF, -INF, -INF)
	for i in P.size():
		var q := Rt * P[i]
		mn = mn.min(q)
		mx = mx.max(q)
	var center := (mn + mx) * 0.5
	var k: float = Card3D.H / (mx.y - mn.y)
	card_size = Vector2(mx.x - mn.x, mx.y - mn.y) * k
	var front_z := 0.0
	for i in front:
		front_z += (Rt * P[i] - center).z
	var mirror := front_z < 0.0  # frente ficou pra trás: espelha o Z
	var out_v := PackedVector3Array()
	var out_n := PackedVector3Array()
	out_v.resize(P.size())
	out_n.resize(P.size())
	var nb := B.inverse().transposed()
	for i in P.size():
		var q := (Rt * P[i] - center) * k
		var n := Rt * (nb * norms[i]).normalized()
		if mirror:
			q.z = -q.z
			n.z = -n.z
		out_v[i] = q
		out_n[i] = n.normalized()
	var idx := PackedInt32Array()
	if arr[Mesh.ARRAY_INDEX] != null:
		idx = arr[Mesh.ARRAY_INDEX]
	# Se a transformação inverteu a orientação, inverte a ordem dos triângulos
	if B.determinant() * (-1.0 if mirror else 1.0) < 0.0:
		for t in range(0, idx.size(), 3):
			var tmp := idx[t + 1]
			idx[t + 1] = idx[t + 2]
			idx[t + 2] = tmp

	var src_rect := _cell_rect(src_cell)
	for suit in 4:
		for r in range(2, 15):
			var id := suit * 13 + r - 2
			var dst := _cell_rect(cell_for_card(id))
			var uv2 := uvs.duplicate()
			for i in front:
				uv2[i] = remap_uv(uvs[i], src_rect, dst)
			_meshes[id] = _build(out_v, out_n, uv2, idx)

	# Versão "só verso": a face da frente recebe a arte do verso (cartas que você não pode ver)
	var back_rect := _cell_rect(BACK_CELL)
	var bmin := Vector2(INF, INF)
	var bmax := Vector2(-INF, -INF)
	for i in back:
		bmin = bmin.min(uvs[i])
		bmax = bmax.max(uvs[i])
	var fmin := Vector2(INF, INF)
	var fmax := Vector2(-INF, -INF)
	for i in front:
		fmin = fmin.min(uvs[i])
		fmax = fmax.max(uvs[i])
	var uvb := uvs.duplicate()
	for i in front:
		uvb[i] = remap_uv(uvs[i], Rect2(fmin, fmax - fmin), Rect2(bmin, bmax - bmin))
	_back_mesh = _build(out_v, out_n, uvb, idx)


static func _build(v: PackedVector3Array, n: PackedVector3Array, uv: PackedVector2Array, idx: PackedInt32Array) -> ArrayMesh:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = v
	a[Mesh.ARRAY_NORMAL] = n
	a[Mesh.ARRAY_TEX_UV] = uv
	if idx.size() > 0:
		a[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m
