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


## flat = true para as cartas da sua mão (sempre legíveis, sem depender da luz).
func _init(id: int = -1, flat := false) -> void:
	unshaded = flat
	_mi = MeshInstance3D.new()
	_mi.material_override = CardModels.material(unshaded)
	add_child(_mi)
	set_card(id)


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
