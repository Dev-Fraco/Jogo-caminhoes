# Junta os clipes FBX do pacote "Human Soldier Animations 2.0 FREE" (rig HumanM) num só glTF, para o
# retarget_human_soldier.py ler. O Blender importa cada FBX (cria um Armature + uma Action), guarda só a
# primeira malha/esqueleto e todas as ações, e exporta tudo junto (export_animation_mode='ACTIONS': todas
# as ações viram animações do glTF, mesmo sem estar em uso no momento da exportação).
#
# Uso: blender -b --factory-startup -P export_human_soldier.py -- idle.fbx walk.fbx run.fbx [...] pasta_saida
import os
import sys

import bpy

argv = sys.argv[sys.argv.index('--') + 1:]
clipes, pasta_saida = argv[:-1], argv[-1]
os.makedirs(pasta_saida, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=clipes[0], automatic_bone_orientation=False)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
mesh_objs = [o for o in bpy.data.objects if o.type == 'MESH']
arm.animation_data.action.name = os.path.splitext(os.path.basename(clipes[0]))[0]

for f in clipes[1:]:
    bpy.ops.import_scene.fbx(filepath=f, automatic_bone_orientation=False)
    novos = [o for o in bpy.data.objects if o.type == 'ARMATURE' and o is not arm]
    assert len(novos) == 1, ('esperava 1 armature novo', novos)
    outro = novos[0]
    outro.animation_data.action.name = os.path.splitext(os.path.basename(f))[0]
    # a ação fica guardada em bpy.data.actions; só o objeto duplicado (malha + armature) é descartado
    for o in [outro] + [m for m in bpy.data.objects if m.type == 'MESH' and m.parent == outro]:
        bpy.data.objects.remove(o, do_unlink=True)

print('AÇÕES:', [a.name for a in bpy.data.actions])
print('OSSOS:', len(arm.data.bones))

bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
for m in mesh_objs:
    m.select_set(True)
bpy.context.view_layer.objects.active = arm

# NÃO aplicar a transformação do objeto (rotação/escala) aqui: o exportador do Blender já escreve um
# nó raiz com a conversão de eixos (Z para cima do Blender -> Y para cima do glTF) e os VALORES DOS
# QUADROS-CHAVE (animação) já saem corretos nessa convenção; aplicar a transformação do objeto antes de
# exportar duplica essa conversão num dos ossos (o retarget usa só os quadros-chave, nunca o "repouso
# estático" do nó sem animação, que não é confiável aqui — ver retarget_human_soldier.py).

bpy.ops.export_scene.gltf(
    filepath=os.path.join(pasta_saida, 'combo.gltf'),
    export_format='GLTF_SEPARATE',
    use_selection=True,
    export_skins=True,
    export_animations=True,
    export_animation_mode='ACTIONS',
    export_force_sampling=True,
    export_bake_animation=True,
)
print('OK exportado:', pasta_saida)
