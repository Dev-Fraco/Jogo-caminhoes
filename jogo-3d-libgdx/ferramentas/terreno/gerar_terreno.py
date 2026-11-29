# Gera o relevo do mapa com geometry nodes do Blender (só o terreno: sem casas, árvores ou estradas).
# Elementos: colinas e cristas de ruído; um monte central com topo plano (para uma cidade depois); um canal
# circular de água que isola uma ilha; e uma borda de montanhas.
# Uso: blender -b --factory-startup -P gerar_terreno.py -- saida_dir [tamanho_m] [passo_m] [seed]
# Saída: heightmap.npy (float32, metros; linha = y, coluna = x), heightmap16.png, preview.png.
import sys, os, math
import bpy, numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
SAIDA = argv[0]
TAM = float(argv[1]) if len(argv) > 1 else 3600.0       # lado do mapa (m)
PASSO = float(argv[2]) if len(argv) > 2 else 6.0        # um ponto a cada PASSO metros
SEED = float(argv[3]) if len(argv) > 3 else 1337.0
os.makedirs(SAIDA, exist_ok=True)
N = int(round(TAM / PASSO)) + 1

# parâmetros de forma (metros)
MONTE_ALTURA = 42.0      # altura do topo plano do monte
MONTE_TOPO = 110.0       # raio do topo plano
MONTE_BASE = 300.0       # raio em que o monte encontra o terreno
ILHA_X, ILHA_Z = -950.0, 700.0   # centro da ilha (a leste/norte do monte, longe da borda)
ILHA_R = 430.0           # raio do canal que contorna a ilha
CANAL_LARG = 46.0        # largura do canal (m)
CANAL_FUNDO = 0.0        # o anel circular foi trocado pelo rio traçado (pós-processo)

bpy.ops.wm.read_factory_settings(use_empty=True)
malha = bpy.data.meshes.new('Terreno')
obj = bpy.data.objects.new('Terreno', malha)
bpy.context.scene.collection.objects.link(obj)

grupo = bpy.data.node_groups.new('TerrenoBR', 'GeometryNodeTree')
nos = grupo.nodes
lig = grupo.links

def no(tipo, x, y, **vals):
    n = nos.new(tipo)
    n.location = (x, y)
    for k, v in vals.items():
        setattr(n, k, v)
    return n

def mat(op, x, y, a=None, b=None):
    n = no('ShaderNodeMath', x, y)
    n.operation = op
    if a is not None:
        n.inputs[0].default_value = a
    if b is not None:
        n.inputs[1].default_value = b
    return n

def mapa(x, y, de_min, de_max, para_min, para_max, interp='SMOOTHSTEP'):
    n = no('ShaderNodeMapRange', x, y)
    n.interpolation_type = interp
    n.inputs['From Min'].default_value = de_min
    n.inputs['From Max'].default_value = de_max
    n.inputs['To Min'].default_value = para_min
    n.inputs['To Max'].default_value = para_max
    n.clamp = True
    return n

grupo.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
grupo.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
g_in = no('NodeGroupInput', -1400, 0)
g_out = no('NodeGroupOutput', 1800, 0)

grade = no('GeometryNodeMeshGrid', -1200, 0)
grade.inputs['Size X'].default_value = TAM
grade.inputs['Size Y'].default_value = TAM
grade.inputs['Vertices X'].default_value = N
grade.inputs['Vertices Y'].default_value = N

pos = no('GeometryNodeInputPosition', -1200, -300)
sep = no('ShaderNodeSeparateXYZ', -1000, -300)
lig.new(pos.outputs['Position'], sep.inputs['Vector'])
comb_xy = no('ShaderNodeCombineXYZ', -800, -300)
lig.new(sep.outputs['X'], comb_xy.inputs['X'])
lig.new(sep.outputs['Y'], comb_xy.inputs['Y'])
comb_xy.inputs['Z'].default_value = SEED * 0.01          # a semente desloca o ruído no espaço 3D

def ruido(x, y, escala, detalhe, rugosidade):
    n = no('ShaderNodeTexNoise', x, y)
    n.noise_dimensions = '3D'
    n.inputs['Scale'].default_value = escala
    n.inputs['Detail'].default_value = detalhe
    n.inputs['Roughness'].default_value = rugosidade
    lig.new(comb_xy.outputs['Vector'], n.inputs['Vector'])
    return n

colinas = ruido(-600, 400, 1 / 900.0, 4.0, 0.55)        # colinas suaves
cristas = ruido(-600, 0, 1 / 1200.0, 6.0, 0.5)          # base das cristas
mascara = ruido(-600, -350, 1 / 1500.0, 3.0, 0.5)       # onde há montanha
detalhe = ruido(-600, -700, 1 / 60.0, 3.0, 0.5)         # detalhe fino

# colinas: (fac - 0.5) * 2 * 36 m
c1 = mat('SUBTRACT', -350, 400, b=0.5)
lig.new(colinas.outputs['Fac'], c1.inputs[0])
c2 = mat('MULTIPLY', -200, 400, b=95.0)
lig.new(c1.outputs['Value'], c2.inputs[0])

# cristas: 1 - |2f - 1| elevado, só onde a máscara é alta
r1 = mat('MULTIPLY', -350, 0, b=2.0)
lig.new(cristas.outputs['Fac'], r1.inputs[0])
r2 = mat('SUBTRACT', -200, 0, b=1.0)
lig.new(r1.outputs['Value'], r2.inputs[0])
r3 = mat('ABSOLUTE', -50, 0)
lig.new(r2.outputs['Value'], r3.inputs[0])
r4 = mat('SUBTRACT', 100, 0, a=1.0)
lig.new(r3.outputs['Value'], r4.inputs[1])
mont_alt = mat('MULTIPLY', 250, 0, b=170.0)
lig.new(r4.outputs['Value'], mont_alt.inputs[0])
mm = mapa(-350, -350, 0.45, 0.7, 0.0, 1.0)
lig.new(mascara.outputs['Fac'], mm.inputs['Value'])
mont2 = mat('MULTIPLY', 400, 0)
lig.new(mont_alt.outputs['Value'], mont2.inputs[0])
lig.new(mm.outputs['Result'], mont2.inputs[1])

# detalhe fino: ±2 m
d1 = mat('SUBTRACT', -350, -700, b=0.5)
lig.new(detalhe.outputs['Fac'], d1.inputs[0])
d2 = mat('MULTIPLY', -200, -700, b=4.0)
lig.new(d1.outputs['Value'], d2.inputs[0])

# base: colinas + montanhas + detalhe
b1 = mat('ADD', 560, 150)
lig.new(c2.outputs['Value'], b1.inputs[0])
lig.new(mont2.outputs['Value'], b1.inputs[1])
base = mat('ADD', 720, 50)
lig.new(b1.outputs['Value'], base.inputs[0])
lig.new(d2.outputs['Value'], base.inputs[1])

# distância ao centro do mapa (para o monte e para a borda)
r_centro = no('ShaderNodeVectorMath', 0, -900)
r_centro.operation = 'LENGTH'
lig.new(comb_xy.outputs['Vector'], r_centro.inputs[0])

# monte central com topo plano: m = 1 no topo, 0 fora da base; altura = mistura entre o terreno e o topo
m_monte = mapa(200, -900, MONTE_TOPO, MONTE_BASE, 1.0, 0.0)
lig.new(r_centro.outputs['Value'], m_monte.inputs['Value'])
um_menos = mat('SUBTRACT', 400, -900, a=1.0)
lig.new(m_monte.outputs['Result'], um_menos.inputs[1])
parte_base = mat('MULTIPLY', 560, -900)
lig.new(base.outputs['Value'], parte_base.inputs[0])
lig.new(um_menos.outputs['Value'], parte_base.inputs[1])
parte_topo = mat('MULTIPLY', 560, -1050, b=MONTE_ALTURA)
lig.new(m_monte.outputs['Result'], parte_topo.inputs[0])
com_monte = mat('ADD', 720, -950)
lig.new(parte_base.outputs['Value'], com_monte.inputs[0])
lig.new(parte_topo.outputs['Value'], com_monte.inputs[1])

# rio raso que contorna a ilha, de forma irregular (não é um círculo): o raio da curva varia com o ângulo ao
# redor do centro da ilha, por ruído suave em (cos θ, sen θ) (periódico, sem emenda). A profundidade é pequena.
nd = no('ShaderNodeVectorMath', -400, -1300)
nd.operation = 'SUBTRACT'
lig.new(comb_xy.outputs['Vector'], nd.inputs[0])
ilha_c = no('ShaderNodeCombineXYZ', -600, -1450)
ilha_c.inputs['X'].default_value = ILHA_X
ilha_c.inputs['Y'].default_value = ILHA_Z
ilha_c.inputs['Z'].default_value = 0.0
lig.new(ilha_c.outputs['Vector'], nd.inputs[1])
sep_nd = no('ShaderNodeSeparateXYZ', -250, -1300)
lig.new(nd.outputs['Vector'], sep_nd.inputs['Vector'])
ang = mat('ARCTAN2', -100, -1300)
lig.new(sep_nd.outputs['Y'], ang.inputs[0])
lig.new(sep_nd.outputs['X'], ang.inputs[1])
ccos = mat('COSINE', 50, -1300)
lig.new(ang.outputs['Value'], ccos.inputs[0])
csin = mat('SINE', 50, -1400)
lig.new(ang.outputs['Value'], csin.inputs[0])
circ = no('ShaderNodeCombineXYZ', 200, -1350)
lig.new(ccos.outputs['Value'], circ.inputs['X'])
lig.new(csin.outputs['Value'], circ.inputs['Y'])
circ.inputs['Z'].default_value = 0.0
ruido_rio = no('ShaderNodeTexNoise', 350, -1350)
ruido_rio.noise_dimensions = '3D'
ruido_rio.inputs['Scale'].default_value = 0.9    # ondas largas em torno da ilha
ruido_rio.inputs['Detail'].default_value = 2.0
ruido_rio.inputs['Roughness'].default_value = 0.5
lig.new(circ.outputs['Vector'], ruido_rio.inputs['Vector'])
# raio da curva: ILHA_R ± 80 m, conforme o ruído
var_r = mat('SUBTRACT', 500, -1350, b=0.5)
lig.new(ruido_rio.outputs['Fac'], var_r.inputs[0])
var_m = mat('MULTIPLY', 650, -1350, b=300.0)
lig.new(var_r.outputs['Value'], var_m.inputs[0])
raio_rio = mat('ADD', 800, -1350, b=ILHA_R)
lig.new(var_m.outputs['Value'], raio_rio.inputs[0])
dist_ilha = no('ShaderNodeVectorMath', -100, -1500)
dist_ilha.operation = 'LENGTH'
lig.new(nd.outputs['Vector'], dist_ilha.inputs[0])
desv = mat('SUBTRACT', 950, -1350)
lig.new(dist_ilha.outputs['Value'], desv.inputs[0])
lig.new(raio_rio.outputs['Value'], desv.inputs[1])
desv_abs = mat('ABSOLUTE', 1080, -1350)
lig.new(desv.outputs['Value'], desv_abs.inputs[0])
# leito raso: profundidade máxima CANAL_FUNDO (poucos metros), bordas suaves até CANAL_LARG/2
canal = mapa(1200, -1350, 0.0, CANAL_LARG / 2.0, 1.0, 0.0)
lig.new(desv_abs.outputs['Value'], canal.inputs['Value'])
fundo = mat('MULTIPLY', 1350, -1350, b=CANAL_FUNDO)
lig.new(canal.outputs['Result'], fundo.inputs[0])
com_canal = mat('ADD', 880, -1150)
lig.new(com_monte.outputs['Value'], com_canal.inputs[0])
lig.new(fundo.outputs['Value'], com_canal.inputs[1])

# borda de montanhas que fecha o mapa
borda = mapa(200, -1500, TAM * 0.40, TAM * 0.52, 0.0, 60.0)
lig.new(r_centro.outputs['Value'], borda.inputs['Value'])
com_borda = mat('ADD', 1040, -1150)
lig.new(com_canal.outputs['Value'], com_borda.inputs[0])
lig.new(borda.outputs['Result'], com_borda.inputs[1])

# aplica a altura à grade (só z)
deslocar = no('GeometryNodeSetPosition', 1200, 0)
comb_z = no('ShaderNodeCombineXYZ', 1100, -200)
lig.new(com_borda.outputs['Value'], comb_z.inputs['Z'])
lig.new(grade.outputs['Mesh'], deslocar.inputs['Geometry'])
lig.new(comb_z.outputs['Vector'], deslocar.inputs['Offset'])
lig.new(deslocar.outputs['Geometry'], g_out.inputs['Geometry'])

mod = obj.modifiers.new('Terreno', 'NODES')
mod.node_group = grupo
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
avaliado = obj.evaluated_get(dg)
me = avaliado.to_mesh()
co = np.empty((len(me.vertices), 3), dtype=np.float64)
me.vertices.foreach_get('co', co.reshape(-1))
avaliado.to_mesh_clear()

ix = np.clip(np.round((co[:, 0] + TAM / 2) / PASSO).astype(int), 0, N - 1)
iy = np.clip(np.round((co[:, 1] + TAM / 2) / PASSO).astype(int), 0, N - 1)
H = np.zeros((N, N), dtype=np.float32)
H[iy, ix] = co[:, 2].astype(np.float32)
# ----- pós-processo: rio traçado até o mar e o mar (o traçado é desenhado em coordenadas da imagem 900×900) -----
def para_m(pts):
    return [(px / 900.0 * TAM - TAM / 2, py / 900.0 * TAM - TAM / 2) for px, py in pts]

RIO = para_m([(20, 585), (90, 570), (150, 590), (200, 625), (260, 640), (282, 690), (290, 740), (305, 800), (322, 872)])
# mar só no canto inferior esquerdo: a costa vai da borda esquerda até a borda de baixo; fora dela é terra
COSTA = para_m([(0, 600), (120, 650), (230, 740), (300, 820), (335, 900)])
X = np.arange(N) * PASSO - TAM / 2          # coluna = x
Z = np.arange(N) * PASSO - TAM / 2          # linha = z
XX, ZZ = np.meshgrid(X, Z)

def dist_polilinha(pts):
    d = np.full(XX.shape, np.inf)
    for (x0, z0), (x1, z1) in zip(pts[:-1], pts[1:]):
        vx, vz = x1 - x0, z1 - z0
        t = np.clip(((XX - x0) * vx + (ZZ - z0) * vz) / (vx * vx + vz * vz), 0, 1)
        d = np.minimum(d, np.hypot(XX - (x0 + t * vx), ZZ - (z0 + t * vz)))
    return d

# rio: leito raso (2,5 m), largura de ~30 m, bordas suaves até 45 m
d_rio = dist_polilinha(RIO)
s_rio = np.clip((45.0 - d_rio) / 30.0, 0, 1)
s_rio = s_rio * s_rio * (3 - 2 * s_rio)
# o relevo base tem depressões abaixo de zero; elevo a terra para que só o mar fique abaixo do nível 0
H = H - H.min() + 4.0
H = H - 2.5 * s_rio.astype(np.float32)   # o rio é raso e seco: continua acima do nível do mar

# mar: região entre a costa e a borda do canto inferior esquerdo; fundo a -10 m, praia suave de 40 m
costa_z = np.interp(X, [p[0] for p in COSTA], [p[1] for p in COSTA])
costa_z = np.where(X > COSTA[-1][0], np.inf, costa_z)   # à direita do fim da costa não há mar
para_baixo = ZZ - costa_z[None, :]                 # > 0: dentro do mar
f_fundo = np.clip(para_baixo / 40.0, 0, 1)        # 0 na linha da costa, 1 (fundo) a 40 m para dentro do mar
mar = para_baixo > 0
H = np.where(mar, -10.0 * f_fundo, H).astype(np.float32)

np.save(os.path.join(SAIDA, 'heightmap.npy'), H)
lo, hi = float(H.min()), float(H.max())
print(f'OK {N}x{N} px, altura {lo:.1f} .. {hi:.1f} m, passo {PASSO} m, lado {TAM} m')

from PIL import Image
norm = np.clip((H - lo) / max(hi - lo, 1e-6), 0, 1)
Image.fromarray((norm * 65535).astype(np.uint16)).save(os.path.join(SAIDA, 'heightmap16.png'))
Image.fromarray((norm * 255).astype(np.uint8)).save(os.path.join(SAIDA, 'preview.png'))
print('gravado em', SAIDA)
