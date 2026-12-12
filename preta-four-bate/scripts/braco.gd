class_name BracoJogador
extends Node3D
## O seu braço (primeira pessoa): aparece quando você mexe no milho da mesa.
## O ombro fica embaixo à direita da câmera e se inclina pra frente quando precisa alcançar longe.
## Mesmas cores (pele e camisa) do seu avatar.

const BRACO := 0.31
const ANTEBRACO := 0.31
const OMBRO := Vector3(0.21, 0.86, 0.66)   # ombro direito, sentado (global)
const DESCANSO := Vector3(0.26, 0.55, 0.62)  # mão parada, fora da tela

var mao_alvo := DESCANSO
var _mao := DESCANSO
var _seg: Array = []
var _mao_no: Node3D
var _avatar := -1


func montar(avatar: int) -> void:
	if avatar == _avatar:
		return
	_avatar = avatar
	for c in get_children():
		c.queue_free()
	var p := Pessoa.new(avatar)
	var v: Dictionary = p._visual()
	p.free()
	var pele := ShaderMaterial.new()
	pele.shader = load("res://assets/shaders/pele.gdshader")
	pele.set_shader_parameter("cor", v.pele)
	var camisa := ShaderMaterial.new()
	camisa.shader = load("res://assets/shaders/tecido.gdshader")
	camisa.set_shader_parameter("cor", v.camisa)
	var manga_curta: bool = v.get("manga_curta", false)
	_seg = [_cap(0.05, camisa), _cap(0.038, pele if manga_curta else camisa)]
	_mao_no = Node3D.new()
	add_child(_mao_no)
	var palma := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.034
	sm.height = 0.068
	palma.mesh = sm
	palma.material_override = pele
	palma.position = Vector3(0, 0, -0.03)
	palma.scale = Vector3(1.05, 0.5, 1.45)
	_mao_no.add_child(palma)
	var dedao := _cap(0.011, pele, _mao_no)
	dedao.transform = Transform3D(Basis.from_euler(Vector3(PI / 2, 0, 0.6)), Vector3(-0.03, 0.004, -0.03))
	(dedao.mesh as CapsuleMesh).height = 0.055
	visible = false


func _cap(r: float, mat: Material, pai: Node = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = r
	cm.height = r * 2.0
	cm.radial_segments = 14
	cm.rings = 4
	mi.mesh = cm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pai.add_child(mi)
	return mi


## Onde a mão está agora (pra levar os grãos junto).
func mao() -> Vector3:
	return _mao


func _process(delta: float) -> void:
	if _seg.is_empty():
		return
	_mao = _mao.lerp(mao_alvo, minf(delta * 12.0, 1.0))
	visible = _mao.distance_to(DESCANSO) > 0.04
	if not visible:
		return
	# inclina o corpo: o ombro vai pra frente quanto mais longe estiver a mão
	var plano := Vector3(_mao.x - OMBRO.x, 0, _mao.z - OMBRO.z)
	var inclina := clampf(plano.length() - 0.42, 0.0, 0.26)
	var ombro := OMBRO + plano.normalized() * inclina + Vector3(0, -inclina * 0.4, 0)
	var d := _mao - ombro
	var l := clampf(d.length(), 0.05, BRACO + ANTEBRACO - 0.005)
	var mao_p := ombro + d.normalized() * l
	var dir := d.normalized()
	var x := (BRACO * BRACO - ANTEBRACO * ANTEBRACO + l * l) / (2.0 * l)
	var r := sqrt(maxf(BRACO * BRACO - x * x, 0.0))
	var polo := Vector3(1.0, -0.8, 0.3)
	var pp := (polo - dir * polo.dot(dir)).normalized()
	var cot := ombro + dir * x + pp * r
	_osso(_seg[0], ombro, cot, 0.05)
	_osso(_seg[1], cot, mao_p, 0.038)
	var fd := (mao_p - cot).normalized()
	var lado := fd.cross(Vector3.UP).normalized()
	var cima := lado.cross(fd).normalized()
	_mao_no.global_transform = Transform3D(Basis(lado, cima, -fd), mao_p)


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
	mi.global_transform = Transform3D(Basis(x, y, z), (a + b) * 0.5)
