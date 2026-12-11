class_name Card3D
extends Node3D
## Carta 3D: frente no +Z local, verso no -Z. Tamanho de carta de baralho real.

const W := 0.063
const H := 0.088

static var _front_mats := {}
static var _back_mats := {}
static var _quad: QuadMesh

var card_id := -1
var unshaded := false
var _front: MeshInstance3D
var _back: MeshInstance3D


static func _make_mat(tex: Texture2D, unshaded: bool) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	if unshaded:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_texture = tex
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
	m.alpha_scissor_threshold = 0.5
	m.roughness = 0.55
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	m.cull_mode = BaseMaterial3D.CULL_BACK
	return m


static func front_material(id: int, unshaded := false) -> StandardMaterial3D:
	var code := Rules.texture_code(id)
	var key := code + ("u" if unshaded else "")
	if not _front_mats.has(key):
		_front_mats[key] = _make_mat(load("res://assets/cards/%s.png" % code), unshaded)
	return _front_mats[key]


static func back_material(unshaded := false) -> StandardMaterial3D:
	if not _back_mats.has(unshaded):
		_back_mats[unshaded] = _make_mat(load("res://assets/cards/verso.png"), unshaded)
	return _back_mats[unshaded]


## unshaded = true para as cartas da sua mão (sempre bem legíveis, sem depender da luz).
func _init(id: int = -1, flat := false) -> void:
	unshaded = flat
	if _quad == null:
		_quad = QuadMesh.new()
		_quad.size = Vector2(W, H)
	_front = MeshInstance3D.new()
	_front.mesh = _quad
	_front.position.z = 0.0004
	add_child(_front)
	_back = MeshInstance3D.new()
	_back.mesh = _quad
	_back.rotation.y = PI
	_back.position.z = -0.0004
	_back.material_override = back_material(unshaded)
	add_child(_back)
	set_card(id)


func set_card(id: int) -> void:
	card_id = id
	if id >= 0:
		_front.material_override = front_material(id, unshaded)
	else:
		_front.material_override = back_material(unshaded)


## Toque (raio da câmera) acerta esta carta? Retorna a distância ou -1.
func ray_hit(origin: Vector3, dir: Vector3, grow := 1.0) -> float:
	if not is_visible_in_tree():
		return -1.0
	var gt := global_transform
	var n := gt.basis.z.normalized()
	var den := dir.dot(n)
	if abs(den) < 0.0001:
		return -1.0
	var t := (gt.origin - origin).dot(n) / den
	if t <= 0.0:
		return -1.0
	var local := gt.affine_inverse() * (origin + dir * t)
	if abs(local.x) <= W * 0.5 * grow and abs(local.y) <= H * 0.5 * grow:
		return t
	return -1.0
