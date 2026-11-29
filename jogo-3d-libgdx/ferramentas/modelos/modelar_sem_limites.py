# Modelagem do personagem SEM LIMITES no Blender (roda em modo de linha de comando).
# Monta o corpo com as medidas da tabela padrão V1 (1,80 m), com volumes arredondados (subdivisão) e as cores da
# referência: cabelo cinza, máscara preta, jaqueta preta com detalhes vermelhos, calça preta com bolsos, luvas
# pretas com punhos vermelhos e tênis vermelho com sola preta.
# Saída: um JSON no formato do dump_any (malha por material, em metros, Y para cima, pés em y = 0), que o
# gerar_g3dj.py transforma em g3dj com o esqueleto do Jake.
# Uso: blender -b --factory-startup -P modelar_sem_limites.py -- saida_dump.json
import sys, json, math
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
SAIDA = argv[0]

bpy.ops.wm.read_factory_settings(use_empty=True)
COR = {
    'pele': (0.78, 0.58, 0.46),
    'cabelo': (0.74, 0.74, 0.77),
    'mascara': (0.05, 0.05, 0.06),
    'jaqueta': (0.08, 0.08, 0.09),
    'vermelho': (0.72, 0.06, 0.08),
    'calca': (0.06, 0.06, 0.07),
    'bota': (0.09, 0.09, 0.10),
    'luva': (0.07, 0.07, 0.08),
}
MATS = {}
for nome, rgb in COR.items():
    m = bpy.data.materials.new(nome)
    m.use_nodes = False
    m.diffuse_color = (*rgb, 1.0)
    MATS[nome] = m

partes = []   # (objeto, material)

def pronto(obj, mat):
    obj.data.materials.append(MATS[mat])
    partes.append(obj)
    return obj

def caixa(c, t, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c)
    o = bpy.context.active_object
    o.scale = (t[0], t[1], t[2])   # o cubo tem lado 1 (de -0,5 a 0,5): escala pelo tamanho total
    bpy.ops.object.transform_apply(scale=True)
    return pronto(o, mat)

def esfera(c, r, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=1, location=c)
    o = bpy.context.active_object
    o.scale = r
    bpy.ops.object.transform_apply(scale=True)
    return pronto(o, mat)

def cilindro(a, b, ra, rb, mat):
    """Tronco de cone entre os pontos a e b (raios ra em a e rb em b), com as pontas fechadas."""
    a = Vector(a); b = Vector(b)
    eixo = b - a
    L = eixo.length
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=ra, radius2=rb, depth=L, location=(a + b) / 2)
    o = bpy.context.active_object
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(eixo.normalized())
    return pronto(o, mat)

# ---------- medidas (metros), Z para cima, o rosto olha para +Y ----------
PELVE_TOPO = 1.07
PESCOCO_BASE = 1.49
OMBRO_Z = 1.42
OMBRO_X = 0.20
COTOVELO_Z = OMBRO_Z - 0.31
PUNHO_Z = COTOVELO_Z - 0.27
QUADRIL_X = 0.09
JOELHO_Z = 0.44
TORNOZELO_Z = 0.07

# cabeça (23 cm de altura, 16,5 de largura, 20 de profundidade)
esfera((0, 0.005, 1.68), (0.083, 0.098, 0.112), 'pele')
esfera((0, 0.0, 1.745), (0.090, 0.100, 0.060), 'cabelo')          # cabelo em volta do topo
caixa((0, -0.02, 1.70), (0.16, 0.14, 0.05), 'cabelo')             # nuca
caixa((0, 0.088, 1.628), (0.13, 0.03, 0.085), 'mascara')          # máscara cobrindo a boca
esfera((0, 0.072, 1.642), (0.060, 0.030, 0.042), 'mascara')       # volume da máscara
# pescoço (8 cm)
cilindro((0, 0, 1.49), (0, 0, 1.58), 0.046, 0.042, 'pele')
# tronco
caixa((0, 0, 0.99), (0.36, 0.21, 0.20), 'calca')                  # pelve (20 cm)
caixa((0, 0, 1.11), (0.31, 0.20, 0.08), 'calca')                  # cintura (8 cm)
caixa((0, 0, 1.22), (0.31, 0.21, 0.14), 'jaqueta')                # abdômen (15 cm)
caixa((0, 0, 1.38), (0.39, 0.23, 0.22), 'jaqueta')                # peitoral (20 cm)
caixa((0, 0.12, 1.36), (0.10, 0.02, 0.10), 'vermelho')            # logo do peito
caixa((0, 0.0, 1.07), (0.30, 0.22, 0.03), 'vermelho')             # faixa vermelha da cintura
# ombros e braços
for s in (-1, 1):
    x = s * OMBRO_X
    esfera((x, 0, OMBRO_Z), (0.072, 0.072, 0.072), 'jaqueta')
    cilindro((x, 0, OMBRO_Z), (x, 0, COTOVELO_Z), 0.062, 0.050, 'jaqueta')           # manga
    cilindro((x, 0, COTOVELO_Z), (x, 0, PUNHO_Z), 0.046, 0.034, 'pele')                # antebraço
    cilindro((x, 0, PUNHO_Z + 0.02), (x, 0, PUNHO_Z), 0.040, 0.040, 'vermelho')       # punho vermelho
    esfera((x, 0, PUNHO_Z - 0.095), (0.045, 0.095, 0.022), 'luva')                    # mão com luva
    esfera((x, 0, PUNHO_Z - 0.04), (0.046, 0.046, 0.045), 'luva')
# pernas (coxa 46 cm, panturrilha 41 cm)
for s in (-1, 1):
    x = s * QUADRIL_X
    cilindro((x, 0, PELVE_TOPO - 0.03), (x, 0, JOELHO_Z), 0.088, 0.062, 'calca')       # coxa
    cilindro((x, 0, JOELHO_Z), (x, 0, TORNOZELO_Z), 0.060, 0.042, 'calca')             # canela
    caixa((x + s * 0.085, 0, 0.62), (0.04, 0.12, 0.16), 'calca')                      # bolso cargo
    caixa((x + s * 0.09, 0, 0.62), (0.012, 0.13, 0.06), 'vermelho')                   # faixa
    caixa((x, 0.045, 0.06), (0.11, 0.29, 0.10), 'bota')                               # tênis (27 cm)
    caixa((x, 0.045, 0.02), (0.11, 0.29, 0.03), 'bota')                               # sola
    caixa((x, 0.04, 0.10), (0.095, 0.25, 0.04), 'vermelho')                           # cabedal vermelho

# ---------- junta tudo, suaviza e prepara ----------
bpy.ops.object.select_all(action='DESELECT')
for o in partes:
    o.select_set(True)
bpy.context.view_layer.objects.active = partes[0]
bpy.ops.object.join()
corpo = bpy.context.active_object
corpo.name = 'SemLimites'
bpy.ops.object.modifier_add(type='SUBSURF')
corpo.modifiers['Subdivision'].levels = 2
corpo.modifiers['Subdivision'].render_levels = 2
bpy.ops.object.modifier_apply(modifier='Subdivision')
bpy.ops.object.shade_smooth()

# ---------- exporta o dump: Y para cima (Blender Z vira Y; a frente, Blender +Y, vira +Z) ----------
me = corpo.data
me.calc_loop_triangles()
verts = [[v.co.x, v.co.z, v.co.y] for v in me.vertices]
nomes = [m.name for m in me.materials]
tris = {}
for tri in me.loop_triangles:
    mat = nomes[tri.material_index] if me.materials else 'jaqueta'
    cantos = []
    for li in tri.loops:
        lp = me.loops[li]
        n = lp.normal
        cantos.append([lp.vertex_index, 0.0, 0.0, n.x, n.z, n.y])
    tris.setdefault(mat, []).append(cantos)
dump = {
    'objects': [{'verts': verts, 'tris': [[c, mat] for mat, lista in tris.items() for c in lista]}],
    'textures': {},
    'materials': {k: list(v) for k, v in COR.items()},
}
json.dump(dump, open(SAIDA, 'w'))
print('OK', SAIDA, 'vertices', len(verts), 'triangulos', sum(len(v) for v in tris.values()))
