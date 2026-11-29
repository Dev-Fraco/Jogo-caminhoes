# Desenha as juntas de quadros-chave dos clipes (JSON de poses_clipes.py) lado a lado, em vista de perfil.
# Serve de evidência visual de que os clipes foram retargetados certo (pés no chão, braços alternando, agachar).
# Uso: blender -b --factory-startup -P render_poses.py -- poses.json saida.png
# Convenção: x do jogo -> Y do Blender (lateral); y do jogo -> Z (altura); z do jogo -> X (frente). A câmera
# olha de lado, então a frente do personagem fica à direita.
import json, math, sys
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
ENTRADA, SAIDA = argv[0], argv[1]
dados = json.load(open(ENTRADA))
LIGACOES = dados['ligacoes']
POSES = dados['poses']
PASSO = 1.6   # distância entre as poses (m)

bpy.ops.wm.read_factory_settings(use_empty=True)
cena = bpy.context.scene


def material(nome, cor):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*cor, 1.0)
    return m


MAT_ESQ = material('esq', (0.25, 0.55, 0.95))
MAT_DIR = material('dir', (0.95, 0.5, 0.2))
MAT_TRONCO = material('tronco', (0.35, 0.35, 0.35))
MAT_CHAO = material('chao', (0.8, 0.8, 0.8))


def lado(a, b):
    nomes = a + b
    if 'Left' in nomes:
        return MAT_ESQ
    if 'Right' in nomes:
        return MAT_DIR
    return MAT_TRONCO


def ponto(p, deslocamento):
    # jogo (x, y, z) -> Blender (z + deslocamento, x, y)
    return Vector((p[2] + deslocamento, p[0], p[1]))


def cilindro(a, b, raio, mat):
    direcao = b - a
    comp = direcao.length
    if comp < 1e-6:
        return
    bpy.ops.mesh.primitive_cylinder_add(radius=raio, depth=comp, location=(a + b) / 2)
    obj = bpy.context.active_object
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(direcao.normalized())
    obj.data.materials.append(mat)


def esfera(p, raio, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=raio, location=p, segments=12, ring_count=8)
    bpy.context.active_object.data.materials.append(mat)


def texto(corpo, p):
    bpy.ops.object.text_add(location=p, rotation=(math.radians(90), 0, 0))
    obj = bpy.context.active_object
    obj.data.body = corpo
    obj.data.size = 0.16
    obj.data.align_x = 'CENTER'
    obj.data.materials.append(MAT_TRONCO)


for i, pose in enumerate(POSES):
    off = i * PASSO
    juntas = {n: ponto(p, off) for n, p in pose['juntas'].items()}
    for a, b in LIGACOES:
        if a in juntas and b in juntas:
            cilindro(juntas[a], juntas[b], 0.025, lado(a, b))
    for n, p in juntas.items():
        esfera(p, 0.035, lado(n, n))
    texto(pose['rotulo'], Vector((off, -0.6, 2.25)))

# chão
bpy.ops.mesh.primitive_plane_add(size=PASSO * len(POSES) + 2, location=(len(POSES) * PASSO / 2 - PASSO / 2, 0, 0))
bpy.context.active_object.data.materials.append(MAT_CHAO)

# câmera ortográfica de lado (olha de -Y para +Y)
centro = (len(POSES) - 1) * PASSO / 2
cam_d = bpy.data.cameras.new('cam')
cam_d.type = 'ORTHO'
cam_d.ortho_scale = PASSO * len(POSES) + 0.6
cam = bpy.data.objects.new('cam', cam_d)
cena.collection.objects.link(cam)
cam.location = (centro, -20, 1.1)
cam.rotation_euler = (math.radians(90), 0, 0)
cena.camera = cam

# luz do sol e luz de preenchimento
sol = bpy.data.lights.new('sol', 'SUN')
sol.energy = 3.5
sol_o = bpy.data.objects.new('sol', sol)
cena.collection.objects.link(sol_o)
sol_o.rotation_euler = (math.radians(50), 0, math.radians(-30))

cena.render.engine = 'CYCLES'
cena.cycles.device = 'CPU'
cena.cycles.samples = 24
cena.cycles.use_denoising = False
cena.render.resolution_x = 1800
cena.render.resolution_y = 620
cena.render.image_settings.file_format = 'PNG'
cena.render.filepath = SAIDA
bpy.ops.render.render(write_still=True)
print('RENDER OK', SAIDA)
