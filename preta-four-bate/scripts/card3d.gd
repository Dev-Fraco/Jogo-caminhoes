class_name Card3D
extends Node3D
## Carta 3D do baralho (modelo card.fbx + atlas). Frente no +Z local, topo no +Y.
## card_id: 0..103 (valor/naipe em Rules). -1 = carta virada que você não pode ver.

const W := 0.063
const H := 0.088

var card_id := -1
var unshaded := false
var face_down := false  # virada pra baixo (mostra o verso mesmo sendo carta conhecida)
var _mi: MeshInstance3D
var _sombra: MeshInstance3D
var _sombra_mat: ShaderMaterial
var _sombra_a := -1.0

## Mesa (pra sombra da carta): altura do tampo e meia largura.
const MESA_Y := 0.74
const MESA_MEIA := 0.45
static var _sombra_shader: Shader


## flat = true para as cartas da sua mão (sempre legíveis, sem depender da luz).
func _init(id: int = -1, flat := false) -> void:
	unshaded = flat
	_mi = MeshInstance3D.new()
	_mi.material_override = CardModels.material(unshaded)
	add_child(_mi)
	set_card(id)
	_criar_sombra()


## Sombra suave que a carta faz na mesa (a lâmpada fica bem em cima).
## Fica mais fraca e espalhada quanto mais alto a carta estiver.
func _criar_sombra() -> void:
	if _sombra_shader == null:
		_sombra_shader = load("res://assets/shaders/sombra.gdshader")
	_sombra_mat = ShaderMaterial.new()
	_sombra_mat.shader = _sombra_shader
	_sombra_mat.set_shader_parameter("quadrada", true)
	_sombra_mat.set_shader_parameter("inicio", 0.6)
	_sombra = MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(1, 1)
	_sombra.mesh = pm
	_sombra.material_override = _sombra_mat
	_sombra.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_sombra.top_level = true
	_sombra.visible = false
	add_child(_sombra)


func _process(_d: float) -> void:
	if _sombra == null:
		return
	var gt := global_transform
	var o := gt.origin
	var h := o.y - MESA_Y
	var vis := is_visible_in_tree() and h > -0.002 and h < 0.14 \
			and absf(o.x) < MESA_MEIA + 0.02 and absf(o.z) < MESA_MEIA + 0.02
	_sombra.visible = vis
	if not vis:
		return
	# projeta a carta no tampo: eixos da carta achatados no plano da mesa
	var bx := gt.basis.x * W
	var by := gt.basis.y * H
	bx.y = 0.0
	by.y = 0.0
	var cresce := 1.18 + h * 3.0
	if bx.length() < 0.004:
		bx = by.cross(Vector3.UP).normalized() * 0.004
	if by.length() < 0.004:
		by = Vector3.UP.cross(bx).normalized() * 0.004
	var desloca := Vector3(o.x, 0.0, o.z) * h * 0.25
	_sombra.global_transform = Transform3D(Basis(bx * cresce, Vector3.UP, by * cresce),
			Vector3(o.x, MESA_Y + 0.0004, o.z) + desloca)
	var a := clampf(0.55 * (1.0 - h / 0.14), 0.0, 0.55)
	if absf(a - _sombra_a) > 0.02:
		_sombra_a = a
		_sombra_mat.set_shader_parameter("forca", a)


func set_card(id: int) -> void:
	card_id = id
	_mi.mesh = CardModels.mesh_for(id)


func value_text() -> String:
	return Rules.card_name(card_id) if card_id >= 0 else "?"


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
