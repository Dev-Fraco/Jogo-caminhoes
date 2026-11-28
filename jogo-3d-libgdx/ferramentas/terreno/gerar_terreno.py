# Gera o terreno do mapa com geometry nodes do Blender (sem casas, árvores ou estradas: só o relevo).
# Uso: blender -b --factory-startup -P gerar_terreno.py -- saida_dir [tamanho_m] [passo_m] [seed]
# Saída: heightmap.npy (float32, metros, linha = z, coluna = x), heightmap16.png (16 bits), preview.png.
import sys, os, math
import bpy, numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
SAIDA = argv[0]
TAM = float(argv[1]) if len(argv) > 1 else 3600.0      # lado do mapa (m)
PASSO = float(argv[2]) if len(argv) > 2 else 3.0        # um vértice a cada PASSO metros (= passo da amostragem do jogo)
SEED = float(argv[3]) if len(argv) > 3 else 1337.0
os.makedirs(SAIDA, exist_ok=True)

N = int(round(TAM / PASSO)) + 1                          # vértices por lado

# ----- limpa a cena e cria o objeto da grade -----
bpy.ops.wm.read_factory_settings(use_empty=True)
malha = bpy.data.meshes.new('Terreno')
obj = bpy.data.objects.new('Terreno', malha)
bpy.context.scene.collection.objects.link(obj)

# ----- árvore de geometry nodes -----
grupo = bpy.data.node_groups.new('TerrenoBR', 'GeometryNodeTree')
nos = grupo.nodes
lig = grupo.links

def no(tipo, x, y, **vals):
    n = nos.new(tipo)
    n.location = (x, y)
    for k, v in vals.items():
        setattr(n, k, v)
    return n

def entrada(nome, tipo):
    grupo.interface.new_socket(name=nome, in_out='INPUT', socket_type=tipo)
    return None

entrada('Geometry', 'NodeSocketGeometry')
g_in = no('NodeGroupInput', -1200, 0)
g_out = no('NodeGroupOutput', 1400, 0)
grupo.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')

# grade plana no plano XY (depois deslocada em z)
grade = no('GeometryNodeMeshGrid', -900, 0, )
grade.inputs['Size X'].default_value = TAM
grade.inputs['Size Y'].default_value = TAM
grade.inputs['Vertices X'].default_value = N
grade.inputs['Vertices Y'].default_value = N

pos = no('GeometryNodeInputPosition', -900, -300)
sep = no('ShaderNodeSeparateXYZ', -700, -300)
comb_xy = no('ShaderNodeCombineXYZ', -500, -300)   # coordenadas (x,y,0) para o ruído

def ruido(nome, x, y, escala, detalhe, rugosidade, tipo='FBM', lacunaridade=2.0):
    n = no('ShaderNodeTexNoise', x, y)
    n.noise_dimensions = '3D'
    n.inputs['Scale'].default_value = escala
    n.inputs['Detail'].default_value = detalhe
    n.inputs['Roughness'].default_value = rugosidade
    n.inputs['Lacunarity'].default_value = lacunaridade
    return n

# posição em metros, com a semente como uma terceira coordenada
pos_seed = no('ShaderNodeCombineXYZ', -500, -600)
lig.new(pos.outputs['Position'], sep.inputs['Vector'])
lig.new(sep.outputs['X'], comb_xy.inputs['X'])
lig.new(sep.outputs['Y'], comb_xy.inputs['Y'])
comb_xy.inputs['Z'].default_value = SEED * 0.01   # semente: desloca o ruído no espaço 3D

# 1) colinas suaves (comprimento de onda ~900 m)
colinas = ruido('colinas', -250, 300, 1 / 900.0, 4.0, 0.55)
# 2) cristas de montanha (~1200 m): fBM dobrado em cristas, 1 - |2f - 1| (o Blender 4.0 só tem fBM)
cristas = ruido('cristas', -250, 0, 1 / 1200.0, 6.0, 0.5)
# 3) máscara das montanhas: onde há montanha e onde é planície
mascara = ruido('mascara', -250, -300, 1 / 1500.0, 3.0, 0.5)
# 4) detalhe fino (~60 m)
detalhe = ruido('detalhe', -250, -600, 1 / 60.0, 3.0, 0.5)

for n in (colinas, cristas, mascara, detalhe):
    lig.new(comb_xy.outputs['Vector'], n.inputs['Vector'])

def mapa(nome, x, y, **vals):
    n = no('ShaderNodeMapRange', x, y)
    n.interpolation_type = 'SMOOTHSTEP'   # rampa suave, sem quinas (evita anéis)
    for k, v in vals.items():
        n.inputs[k.replace('_', ' ')].default_value = v
    return n

def mat(op, x, y, a=None, b=None):
    n = no('ShaderNodeMath', x, y)
    n.operation = op
    if a is not None:
        n.inputs[0].default_value = a
    if b is not None:
        n.inputs[1].default_value = b
    return n

# altura: colinas (-18..+18 m), montanhas (0..70 m, só onde a máscara é alta), detalhe (±2 m)
c_centro = mat('SUBTRACT', 0, 300, b=0.5)
lig.new(colinas.outputs['Fac'], c_centro.inputs[0])
c_ampl = mat('MULTIPLY', 200, 300, b=36.0)
lig.new(c_centro.outputs['Value'], c_ampl.inputs[0])

m_mask = mapa('mascara', 0, -300, From_Min=0.45, From_Max=0.7, To_Min=0.0, To_Max=1.0)
lig.new(mascara.outputs['Fac'], m_mask.inputs['Value'])
m_mask.clamp = True

r1 = mat('MULTIPLY', 60, 0, a=None, b=2.0)
lig.new(cristas.outputs['Fac'], r1.inputs[0])
r2 = mat('SUBTRACT', 120, 0, b=1.0)
lig.new(r1.outputs['Value'], r2.inputs[0])
r3 = mat('ABSOLUTE', 180, 0)
lig.new(r2.outputs['Value'], r3.inputs[0])
r4 = mat('SUBTRACT', 240, 0, a=1.0)
lig.new(r3.outputs['Value'], r4.inputs[1])
mont = mat('MULTIPLY', 200, 0, b=70.0)
lig.new(r4.outputs['Value'], mont.inputs[0])
mont2 = mat('MULTIPLY', 380, 0)
lig.new(mont.outputs['Value'], mont2.inputs[0])
lig.new(m_mask.outputs['Result'], mont2.inputs[1])

det_c = mat('SUBTRACT', 0, -600, b=0.5)
lig.new(detalhe.outputs['Fac'], det_c.inputs[0])
det_a = mat('MULTIPLY', 200, -600, b=4.0)
lig.new(det_c.outputs['Value'], det_a.inputs[0])

soma1 = mat('ADD', 560, 150)
lig.new(c_ampl.outputs['Value'], soma1.inputs[0])
lig.new(mont2.outputs['Value'], soma1.inputs[1])
soma2 = mat('ADD', 740, 0)
lig.new(soma1.outputs['Value'], soma2.inputs[0])
lig.new(det_a.outputs['Value'], soma2.inputs[1])

# 4b) vale de rio: curva sinuosa em x (z_c = 400·sen(x·2π/1500)); a altura cai perto dela (até -22 m)
xk = mat('MULTIPLY', -300, -1250, b=2 * math.pi / 1500.0)
lig.new(sep.outputs['X'], xk.inputs[0])
sn = no('ShaderNodeMath', -150, -1250)
sn.operation = 'SINE'
lig.new(xk.outputs['Value'], sn.inputs[0])
zc0 = mat('MULTIPLY', 0, -1250, b=400.0)
lig.new(sn.outputs['Value'], zc0.inputs[0])
# o rio serpenteia de forma irregular: a curva senoidal é deslocada pelo ruído de máscara
zc_ru = mat('MULTIPLY', 0, -1400, b=600.0)
lig.new(mascara.outputs['Fac'], zc_ru.inputs[0])
zc_c = mat('SUBTRACT', 140, -1400, b=300.0)
lig.new(zc_ru.outputs['Value'], zc_c.inputs[0])
zc = mat('ADD', 280, -1300)
lig.new(zc0.outputs['Value'], zc.inputs[0])
lig.new(zc_c.outputs['Value'], zc.inputs[1])
dz = mat('SUBTRACT', 150, -1250)
lig.new(sep.outputs['Y'], dz.inputs[0])
lig.new(zc.outputs['Value'], dz.inputs[1])
dabs = mat('ABSOLUTE', 300, -1250)
lig.new(dz.outputs['Value'], dabs.inputs[0])
vale = mapa('vale', 450, -1250, From_Min=0.0, From_Max=160.0, To_Min=-22.0, To_Max=0.0)
lig.new(dabs.outputs['Value'], vale.inputs['Value'])
vale.clamp = True
soma_vale = mat('ADD', 740, 100)
lig.new(soma2.outputs['Value'], soma_vale.inputs[0])
lig.new(vale.outputs['Result'], soma_vale.inputs[1])

# 5) borda que sobe: montanhas nas bordas (fecha o mapa, como o anel de montanhas dos battle royales)
dist = no('ShaderNodeVectorMath', 0, -900)
dist.operation = 'LENGTH'
lig.new(comb_xy.outputs['Vector'], dist.inputs[0])
# a distância é deformada por ruído: a borda vira um anel irregular, não um círculo perfeito
dist_def = mat('ADD', 120, -900)
lig.new(dist.outputs['Value'], dist_def.inputs[0])
ruido_borda = mat('MULTIPLY', 60, -1050, b=500.0)
lig.new(colinas.outputs['Fac'], ruido_borda.inputs[0])
lig.new(ruido_borda.outputs['Value'], dist_def.inputs[1])
borda = mapa('borda', 260, -900, From_Min=TAM * 0.40, From_Max=TAM * 0.52, To_Min=0.0, To_Max=60.0)
lig.new(dist_def.outputs['Value'], borda.inputs['Value'])
borda.clamp = True
soma3 = mat('ADD', 920, 0)
lig.new(soma_vale.outputs['Value'], soma3.inputs[0])
lig.new(borda.outputs['Result'], soma3.inputs[1])

# 6) aplica a altura à grade (só em z)
deslocar = no('GeometryNodeSetPosition', 1100, 0)
comb_z = no('ShaderNodeCombineXYZ', 1000, -200)
lig.new(soma3.outputs['Value'], comb_z.inputs['Z'])
lig.new(grade.outputs['Mesh'], deslocar.inputs['Geometry'])
lig.new(comb_z.outputs['Vector'], deslocar.inputs['Offset'])
lig.new(deslocar.outputs['Geometry'], g_out.inputs['Geometry'])

# ----- modificador e avaliação -----
mod = obj.modifiers.new('Terreno', 'NODES')
mod.node_group = grupo
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
avaliado = obj.evaluated_get(dg)
me = avaliado.to_mesh()
co = np.empty((len(me.vertices), 3), dtype=np.float64)
me.vertices.foreach_get('co', co.reshape(-1))
avaliado.to_mesh_clear()

# grade regular: converte para matriz de altura (linha = y, coluna = x)
ix = np.clip(np.round((co[:, 0] + TAM / 2) / PASSO).astype(int), 0, N - 1)
iy = np.clip(np.round((co[:, 1] + TAM / 2) / PASSO).astype(int), 0, N - 1)
H = np.zeros((N, N), dtype=np.float32)
H[iy, ix] = co[:, 2].astype(np.float32)

np.save(os.path.join(SAIDA, 'heightmap.npy'), H)
lo, hi = float(H.min()), float(H.max())
print(f'OK {N}x{N} px, altura {lo:.1f} .. {hi:.1f} m, passo {PASSO} m, lado {TAM} m')

# PNG de 16 bits (para importar na engine) e prévia de 8 bits
from PIL import Image
norm = np.clip((H - lo) / max(hi - lo, 1e-6), 0, 1)
Image.fromarray((norm * 65535).astype(np.uint16)).save(os.path.join(SAIDA, 'heightmap16.png'))
Image.fromarray((norm * 255).astype(np.uint8)).save(os.path.join(SAIDA, 'preview.png'))
print('gravado em', SAIDA)
