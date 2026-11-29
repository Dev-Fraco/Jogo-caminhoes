# Cria o esqueleto do manequim humano no Blender e amarra a malha (skinning).
# Entrada: manequim_humano.blend + esqueleto.json (gerado por modelar_humano.py: juntas, pais e pesos).
# Os nomes dos ossos são os do jogo (Hips, Spine, Spine1, Spine2, Neck, Head, LeftArm, LeftForeArm, LeftHand,
# RightUpperLeg...), para o código das poses funcionar com o mesmo nome.
# Saídas: manequim_com_esqueleto.blend e manequim_com_esqueleto.glb (com skin, na pose de repouso).
# Uso: blender -b --factory-startup -P criar_esqueleto.py -- <pasta com manequim_humano.blend e esqueleto.json>
import sys, os, json, math
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
PASTA = argv[0]
dados = json.load(open(os.path.join(PASTA, 'esqueleto.json')))
juntas, pai, pesos = dados['juntas'], dados['pai'], dados['pesos']

bpy.ops.wm.open_mainfile(filepath=os.path.join(PASTA, 'manequim_humano.blend'))
ob = bpy.data.objects['ManequimHumano']

# ---------- armature com os ossos (pai antes do filho) ----------
bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
arm = bpy.context.active_object
arm.name = 'Esqueleto'
arm.data.name = 'Esqueleto'
eb_padrao = arm.data.edit_bones[0]
arm.data.edit_bones.remove(eb_padrao)

filhos = {}
for osso, p in pai.items():
    filhos.setdefault(p, []).append(osso)

def ponta(osso):
    """Ponta do osso = cabeça do primeiro filho; sem filho, um osso curto na direção do pai."""
    h = Vector(juntas[osso])
    if osso in filhos:
        t = Vector(juntas[filhos[osso][0]])
        if (t - h).length > 0.02:
            return t
    if osso.endswith('Foot'):
        return h + Vector((0, -0.12, 0))
    if osso == 'Head':
        return h + Vector((0, 0, 0.15))
    return h + Vector((0, 0, 0.06))

ordem = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
         'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
         'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
         'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot']
for osso in ordem:
    eb = arm.data.edit_bones.new(osso)
    eb.head = Vector(juntas[osso])
    eb.tail = ponta(osso)
    if osso in pai:
        eb.parent = arm.data.edit_bones[pai[osso]]
        eb.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')

# ---------- grupos de vértices com os pesos (normalizados por vértice) ----------
soma = {}
for osso, lista in pesos.items():
    for i, w in lista:
        soma[i] = soma.get(i, 0.0) + w
for osso, lista in pesos.items():
    if not lista:
        continue
    vg = ob.vertex_groups.new(name=osso)
    for i, w in lista:
        vg.add([i], w / soma[i], 'REPLACE')

mod = ob.modifiers.new('Esqueleto', 'ARMATURE')
mod.object = arm
ob.modifiers.move(len(ob.modifiers) - 1, 0)   # o esqueleto antes da suavização
ob.parent = arm
ob.matrix_parent_inverse = arm.matrix_world.inverted()

# pose de repouso (T): nenhum osso girado no arquivo entregue
# ---------- salva e exporta ----------
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PASTA, 'manequim_com_esqueleto.blend'))
bpy.ops.object.select_all(action='DESELECT')
ob.select_set(True); arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(filepath=os.path.join(PASTA, 'manequim_com_esqueleto.glb'), export_format='GLB',
                          use_selection=True, export_skins=True, export_animations=False)
print('OK esqueleto:', len(arm.data.bones), 'ossos;', len(ob.vertex_groups), 'grupos de vértices')
