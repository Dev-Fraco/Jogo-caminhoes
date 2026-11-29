# Manequim humano realista (masculino, 1,80 m, pele morena, pose em T) a partir da malha base do MakeHuman.
#
# A malha base e os alvos de forma vêm do MPFB2 (MakeHuman para Blender), cujos assets são CC0:
#   https://github.com/makehumancommunity/mpfb2  (src/mpfb/data)
# O add-on em si pede Blender 4.2; este script usa só os dados (malha, alvos e pesos do esqueleto) e roda no 4.0.
#
# Passos: 1) lê base.obj (só o corpo e os olhos; sem as peças auxiliares); 2) aplica os alvos "macro"
# (sexo, idade, músculo, peso, altura, proporções e etnia); 3) abre os braços em T girando cada vértice
# pelo peso dos ossos do braço (pivô na junta do ombro); 4) escala para 1,80 m com os pés no chão;
# 5) material de pele morena e olhos; 6) salva .blend e .glb e renderiza vistas (Cycles).
#
# Uso: blender -b --factory-startup -P modelar_humano.py -- <pasta data do mpfb> <pasta de saída>
import sys, os, gzip, json, math
import bpy
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
DATA, SAIDA = argv[0], argv[1]
os.makedirs(SAIDA, exist_ok=True)

# ---------- parâmetros do corpo (0..1, como no MakeHuman) ----------
GENERO = 1.0          # 1 = masculino
IDADE = 0.5           # 0,5 = 25 anos
MUSCULO = 1.00        # máximo: braços, ombros e peito fortes (como a referência)
PESO = 0.50           # peso médio
ALTURA_MACRO = 0.60   # pernas um pouco mais longas
PROPORCAO = 1.00      # proporções "ideais" (ombros largos, cintura fina)
ETNIA = {'caucasian': 0.45, 'african': 0.35, 'asian': 0.20}
ALTURA_FINAL = 1.80   # metros (tabela padrão V1)
PELE = (0.20, 0.10, 0.055)   # moreno (cor linear)

# ---------- 1) malha base ----------
V, VT, faces = [], [], []   # faces: (grupo, [(v, vt)])
grupo = None
for linha in open(os.path.join(DATA, '3dobjs', 'base.obj')):
    p = linha.split()
    if not p:
        continue
    if p[0] == 'v':
        V.append([float(x) for x in p[1:4]])
    elif p[0] == 'vt':
        VT.append([float(x) for x in p[1:3]])
    elif p[0] == 'g':
        grupo = p[1]
    elif p[0] == 'f':
        cs = []
        for c in p[1:]:
            s = c.split('/')
            cs.append((int(s[0]) - 1, int(s[1]) - 1 if len(s) > 1 and s[1] else -1))
        faces.append((grupo, cs))
V = np.array(V, float)

def verts_do_grupo(g):
    return sorted({v for gg, cs in faces if gg == g for v, _ in cs})

# ---------- 2) alvos macro ----------
def ler_alvo(rel):
    path = os.path.join(DATA, 'targets', rel)
    d = np.zeros_like(V)
    with gzip.open(path, 'rt') as f:
        for linha in f:
            p = linha.split()
            if len(p) == 4 and not p[0].startswith('#'):
                d[int(p[0])] += [float(p[1]), float(p[2]), float(p[3])]
    return d

def dois(v, baixo, alto, meio=0.5):
    """Peso de cada lado de um controle com valor médio em 'meio' (como os macros do MakeHuman)."""
    if v < meio:
        f = (meio - v) / meio
        return {baixo: f, 'average': 1 - f}
    f = (v - meio) / (1 - meio)
    return {'average': 1 - f, alto: f}

gen = {'male': GENERO, 'female': 1 - GENERO}
idade = {'young': 1.0}                           # 25 anos
musc = {('averagemuscle' if k == 'average' else k): w for k, w in dois(MUSCULO, 'minmuscle', 'maxmuscle').items()}
peso = {('averageweight' if k == 'average' else k): w for k, w in dois(PESO, 'minweight', 'maxweight').items()}
delta = np.zeros_like(V)
usados = []
for g, wg in gen.items():
    if wg <= 0: continue
    for a, wa in idade.items():
        for m, wm in musc.items():
            for pw, wp in peso.items():
                w = wg * wa * wm * wp
                if w <= 1e-4: continue
                delta += w * ler_alvo(f'macrodetails/universal-{g}-{a}-{m}-{pw}.target.gz'); usados.append((f'universal-{g}-{a}-{m}-{pw}', round(w, 3)))
                if ALTURA_MACRO > 0.5:
                    wh = w * (ALTURA_MACRO - 0.5) / 0.5
                    delta += wh * ler_alvo(f'macrodetails/height/{g}-{a}-{m}-{pw}-maxheight.target.gz')
                if PROPORCAO > 0.5:
                    wpr = w * (PROPORCAO - 0.5) / 0.5
                    delta += wpr * ler_alvo(f'macrodetails/proportions/{g}-{a}-{m}-{pw}-idealproportions.target.gz')
        for raca, wr in ETNIA.items():
            delta += wg * wr * ler_alvo(f'macrodetails/{raca}-{g}-young.target.gz')
V = V + delta
print('alvos:', usados)

# ---------- 3) braços em T ----------
# O giro é dividido como no corpo real: a clavícula sobe uma parte (pivô na clavícula), o braço gira no ombro,
# o antebraço é alinhado no cotovelo e a mão no punho. Cada vértice gira na proporção do peso que os ossos
# do esqueleto do MPFB dão a ele, então as dobras ficam suaves.
pesos = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'weights.default.json')))['weights']

def centro(g):
    return V[verts_do_grupo(g)].mean(0)

def soma_pesos(lado, prefixos, extra=None):
    w = np.zeros(len(V))
    for osso, lista in pesos.items():
        if not osso.endswith('.' + lado):
            continue
        f = 1.0 if any(osso.startswith(c) for c in prefixos) else (extra or {}).get(osso.split('.')[0], 0.0)
        if f:
            for vid, ww in lista:
                w[vid] += f * ww
    return np.clip(w, 0, 1)

def girar(pivo, ang, w):
    rel = V - pivo
    a = ang * w
    c, s_ = np.cos(a), np.sin(a)
    x = rel[:, 0] * c - rel[:, 1] * s_
    y = rel[:, 0] * s_ + rel[:, 1] * c
    m = w > 0
    V[m, 0] = pivo[0] + x[m]
    V[m, 1] = pivo[1] + y[m]

def falta(de, ate, sinal):
    d = ate - de
    atual = math.atan2(d[1], d[0])
    alvo = 0.0 if sinal > 0 else math.pi
    return (alvo - atual + math.pi) % (2 * math.pi) - math.pi

BRACO = ('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')
ANTEBRACO = ('lowerarm', 'wrist', 'finger', 'metacarpal')
MAO = ('wrist', 'finger', 'metacarpal')
for lado, sinal in (('L', 1.0), ('R', -1.0)):
    l = lado.lower()
    total = falta(centro(f'joint-{l}-shoulder'), centro(f'joint-{l}-elbow'), sinal)
    # a) clavícula: 12% do giro
    girar(centro(f'joint-{l}-clavicle'), 0.12 * total,
          soma_pesos(lado, ('clavicle', 'shoulder') + BRACO))
    # b) braço no ombro: o resto, até o braço ficar na horizontal
    girar(centro(f'joint-{l}-shoulder'), falta(centro(f'joint-{l}-shoulder'), centro(f'joint-{l}-elbow'), sinal),
          soma_pesos(lado, BRACO, {'shoulder01': 0.65}))
    # c) antebraço no cotovelo
    girar(centro(f'joint-{l}-elbow'), falta(centro(f'joint-{l}-elbow'), centro(f'joint-{l}-hand'), sinal),
          soma_pesos(lado, ANTEBRACO))
    # d) mão no punho (dedo médio na linha do antebraço)
    girar(centro(f'joint-{l}-hand'), falta(centro(f'joint-{l}-hand'), centro(f'joint-{l}-finger-3-1'), sinal),
          soma_pesos(lado, MAO))
    # e) braço para o lado, não para a frente: gira no plano horizontal (em volta do eixo Y) até a mão ficar
    #    na linha do ombro (a pose original tem os braços um pouco à frente do corpo)
    om = centro(f'joint-{l}-shoulder'); dedo = centro(f'joint-{l}-finger-3-1')
    dx, dz = dedo[0] - om[0], dedo[2] - om[2]
    a = math.atan(dz / dx)
    w = soma_pesos(lado, BRACO, {'shoulder01': 0.5})
    rel = V - om
    ang = a * w
    c, s_ = np.cos(ang), np.sin(ang)
    x = rel[:, 0] * c + rel[:, 2] * s_
    z = -rel[:, 0] * s_ + rel[:, 2] * c
    m = w > 0
    V[m, 0] = om[0] + x[m]
    V[m, 2] = om[2] + z[m]
    print(f'braço {lado}: giro total {math.degrees(total):.1f}°, para trás {math.degrees(a):.1f}°')

# ---------- 4) só corpo e olhos; escala para 1,80 m, pés no chão ----------
GRUPOS = {'body': 'pele', 'helper-l-eye': 'olho', 'helper-r-eye': 'olho'}
fs = [(GRUPOS[g], cs) for g, cs in faces if g in GRUPOS]
corpo_ids = verts_do_grupo('body')
ymin, ymax = V[corpo_ids, 1].min(), V[corpo_ids, 1].max()
esc = ALTURA_FINAL / (ymax - ymin)
V = (V - [0, ymin, 0]) * esc
# MakeHuman: Y para cima, Z para a frente. Blender: Z para cima, frente em -Y.
VB = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)

bpy.ops.wm.read_factory_settings(use_empty=True)
usados_v = sorted({v for _, cs in fs for v, _ in cs})
remap = {v: i for i, v in enumerate(usados_v)}
me = bpy.data.meshes.new('ManequimHumano')
me.from_pydata(VB[usados_v].tolist(), [], [[remap[v] for v, _ in cs] for _, cs in fs])
uv = me.uv_layers.new(name='UVMap')
k = 0
for _, cs in fs:
    for v, t in cs:
        if t >= 0:
            uv.data[k].uv = VT[t]
        k += 1
me.update()
ob = bpy.data.objects.new('ManequimHumano', me)
bpy.context.collection.objects.link(ob)

# ---------- 5) materiais ----------
def principled(nome, cor, rough, sss=0.0):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*cor, 1)
    b.inputs['Roughness'].default_value = rough
    if 'Subsurface Weight' in b.inputs:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.9, 0.45, 0.25)
        b.inputs['Subsurface Scale'].default_value = 0.01
    m.diffuse_color = (*cor, 1)
    return m

pele = principled('pele', PELE, 0.45, 0.15)
olho = bpy.data.materials.new('olho')
olho.use_nodes = True
nt = olho.node_tree
b = nt.nodes['Principled BSDF']
b.inputs['Roughness'].default_value = 0.08
geo = nt.nodes.new('ShaderNodeNewGeometry')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(geo.outputs['Normal'], sep.inputs[0])
ramp = nt.nodes.new('ShaderNodeValToRGB')
# fac = (1 - cos θ) / 0,2, com θ = ângulo a partir da frente do olho: pupila até ~12°, íris até ~30°
cr = ramp.color_ramp
cr.elements[0].position = 0.0; cr.elements[0].color = (0.01, 0.01, 0.01, 1)     # pupila
cr.elements[1].position = 1.0; cr.elements[1].color = (0.85, 0.83, 0.80, 1)     # branco do olho
for pos, cor in ((0.10, (0.01, 0.01, 0.01, 1)), (0.13, (0.12, 0.06, 0.025, 1)),
                 (0.62, (0.09, 0.045, 0.02, 1)), (0.70, (0.85, 0.83, 0.80, 1))):
    e = cr.elements.new(pos); e.color = cor
mapa = nt.nodes.new('ShaderNodeMapRange')
mapa.inputs['From Min'].default_value = -1.0; mapa.inputs['From Max'].default_value = -0.80
mapa.inputs['To Min'].default_value = 0.0; mapa.inputs['To Max'].default_value = 1.0
nt.links.new(sep.outputs['Y'], mapa.inputs['Value'])
nt.links.new(mapa.outputs['Result'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
olho.diffuse_color = (0.8, 0.8, 0.8, 1)
ob.data.materials.append(pele)
ob.data.materials.append(olho)
for poly, (mat, _) in zip(me.polygons, fs):
    poly.material_index = 0 if mat == 'pele' else 1
for poly in me.polygons:
    poly.use_smooth = True
ob.modifiers.new('Subdivisao', 'SUBSURF').levels = 1
ob.modifiers['Subdivisao'].render_levels = 2

# ---------- medidas do resultado ----------
P = np.array([v.co[:] for v in me.vertices])
print(f'MEDIDAS altura {P[:,2].max()-P[:,2].min():.3f} m | envergadura {P[:,0].max()-P[:,0].min():.3f} m | '
      f'faces {len(me.polygons)} | vertices {len(me.vertices)}')
juntas = {}
for nome in ('joint-l-shoulder', 'joint-r-shoulder', 'joint-head', 'joint-neck', 'joint-l-knee', 'joint-l-ankle', 'joint-pelvis'):
    c = V[verts_do_grupo(nome)].mean(0)
    juntas[nome] = [round(float(c[0]), 3), round(float(c[1]), 3), round(float(c[2]), 3)]
print('JUNTAS (m, Y para cima)', json.dumps(juntas))

# ---------- 5b) juntas e pesos para o esqueleto (ver criar_esqueleto.py) ----------
# Ossos do jogo (nomes que o código usa) -> ossos do rig padrão do MPFB. Um osso do jogo pode juntar mais de um.
MAPA_OSSOS = {
    'Hips': ['spine05', 'pelvis.L', 'pelvis.R'],
    'Spine': ['spine04'], 'Spine1': ['spine03'], 'Spine2': ['spine02', 'spine01'],
    'Neck': ['neck01', 'neck02', 'neck03'], 'Head': ['head'],
    'LeftShoulder': ['clavicle.L', 'shoulder01.L'], 'LeftArm': ['upperarm01.L', 'upperarm02.L'],
    'LeftForeArm': ['lowerarm01.L', 'lowerarm02.L'], 'LeftHand': ['wrist.L', 'metacarpal1.L', 'metacarpal2.L', 'metacarpal3.L', 'metacarpal4.L'],
    'RightShoulder': ['clavicle.R', 'shoulder01.R'], 'RightArm': ['upperarm01.R', 'upperarm02.R'],
    'RightForeArm': ['lowerarm01.R', 'lowerarm02.R'], 'RightHand': ['wrist.R', 'metacarpal1.R', 'metacarpal2.R', 'metacarpal3.R', 'metacarpal4.R'],
    'LeftUpperLeg': ['upperleg01.L', 'upperleg02.L'], 'LeftLowerLeg': ['lowerleg01.L', 'lowerleg02.L'], 'LeftFoot': ['foot.L'],
    'RightUpperLeg': ['upperleg01.R', 'upperleg02.R'], 'RightLowerLeg': ['lowerleg01.R', 'lowerleg02.R'], 'RightFoot': ['foot.R'],
}
# Cabeça de cada osso = centro do grupo de juntas (cube_name) do rig; a ponta vai até a cabeça do filho.
PAI_OSSO = {'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck',
            'LeftShoulder': 'Spine2', 'LeftArm': 'LeftShoulder', 'LeftForeArm': 'LeftArm', 'LeftHand': 'LeftForeArm',
            'RightShoulder': 'Spine2', 'RightArm': 'RightShoulder', 'RightForeArm': 'RightArm', 'RightHand': 'RightForeArm',
            'LeftUpperLeg': 'Hips', 'LeftLowerLeg': 'LeftUpperLeg', 'LeftFoot': 'LeftLowerLeg',
            'RightUpperLeg': 'Hips', 'RightLowerLeg': 'RightUpperLeg', 'RightFoot': 'RightLowerLeg'}
RIG = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'rig.default.json')))
JUNTA_OSSO = {
    'Hips': 'joint-pelvis', 'Spine': 'joint-spine-4', 'Spine1': 'joint-spine-3', 'Spine2': 'joint-spine-1',
    'Neck': 'joint-neck', 'Head': 'joint-head',
    'LeftShoulder': 'joint-l-clavicle', 'LeftArm': 'joint-l-shoulder', 'LeftForeArm': 'joint-l-elbow', 'LeftHand': 'joint-l-hand',
    'RightShoulder': 'joint-r-clavicle', 'RightArm': 'joint-r-shoulder', 'RightForeArm': 'joint-r-elbow', 'RightHand': 'joint-r-hand',
    'LeftUpperLeg': 'joint-l-upper-leg', 'LeftLowerLeg': 'joint-l-knee', 'LeftFoot': 'joint-l-ankle',
    'RightUpperLeg': 'joint-r-upper-leg', 'RightLowerLeg': 'joint-r-knee', 'RightFoot': 'joint-r-ankle',
}
pesos_rig = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'weights.default.json')))['weights']
def para_blender(p):
    return [float(p[0]), float(-p[2]), float(p[1])]
ids_corpo = {v: i for i, v in enumerate(usados_v)}
juntas = {}
for osso, grupo in JUNTA_OSSO.items():
    juntas[osso] = para_blender(V[verts_do_grupo(grupo)].mean(0))
pesos_ossos = {}
for osso, lista_rig in MAPA_OSSOS.items():
    acc = {}
    for ob_rig in lista_rig:
        for vid, w in pesos_rig.get(ob_rig, []):
            if vid in ids_corpo and w > 0:
                acc[ids_corpo[vid]] = acc.get(ids_corpo[vid], 0.0) + w
    pesos_ossos[osso] = [[i, round(w, 5)] for i, w in acc.items()]
with open(os.path.join(SAIDA, 'esqueleto.json'), 'w') as f:
    json.dump({'juntas': juntas, 'pai': PAI_OSSO, 'pesos': pesos_ossos}, f)
print('ossos', len(juntas), 'com pesos', sum(1 for v in pesos_ossos.values() if v))

# ---------- 6) salva e renderiza ----------
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SAIDA, 'manequim_humano.blend'))
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
bpy.context.view_layer.objects.active = ob
bpy.ops.export_scene.gltf(filepath=os.path.join(SAIDA, 'manequim_humano.glb'), export_format='GLB',
                          use_selection=True, export_apply=False)

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 48
sc.cycles.use_denoising = False
sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
sc.render.resolution_x, sc.render.resolution_y = 900, 1100
sc.world = bpy.data.worlds.new('fundo'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.02, 0.02, 1)
sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6

def luz(nome, tipo, energia, loc, alvo=(0, 0, 1.1), tam=1.5):
    l = bpy.data.lights.new(nome, tipo); l.energy = energia
    if tipo == 'AREA': l.size = tam
    o = bpy.data.objects.new(nome, l); bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(alvo) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
luz('chave', 'AREA', 260, (-2.0, -3.0, 2.6))
luz('preenche', 'AREA', 90, (2.6, -2.2, 1.6))
luz('recorte', 'AREA', 220, (0.5, 3.0, 2.8))

cam = bpy.data.cameras.new('cam'); cam.lens = 50
co = bpy.data.objects.new('cam', cam); bpy.context.collection.objects.link(co); sc.camera = co
alvo = Vector((0, 0, 0.98))
for nome, ang in (('frente', 0), ('tres_quartos', 35), ('lado', 90)):
    r = 3.9
    a = math.radians(ang)
    co.location = (r * math.sin(a), -r * math.cos(a), 1.05)
    co.rotation_euler = (alvo - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(SAIDA, f'manequim_{nome}.png')
    bpy.ops.render.render(write_still=True)
    print('RENDER', nome)
