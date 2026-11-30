# Gera um humanoide low poly em faces planas (sem primitivas de caixa/cilindro), com o esqueleto do jogo, e
# grava direto o g3dj do personagem.
#
# Técnica (estudada em github.com/HUNGPHAM789/claude-blender-lowpoly-humanoid, MIT, lpm.py):
#   - TRONCO: uma malha contínua, feita de ANÉIS de seção horizontal (pescoço, ombro, peito, cintura, quadril),
#     ligados anel a anel. Assim a cintura e o quadril saem curvos, sem ConvexHull.
#   - MEMBROS, CABEÇA, MÃOS, PÉS: volumes convexos fechados (ConvexHull de anéis), cada um uma peça à parte.
#   - Faces planas: cada triângulo tem seus próprios vértices e normal (look low poly de verdade).
# Diferença nossa: cada peça recebe peso SÓ dos ossos que lhe pertencem (pelos ossos da própria parte).
# Isso evita o vazamento de peso entre peças (ex.: dedo puxando a calça), que vimos no conversor antigo.
#
# O esqueleto NÃO é mudado: as juntas vêm de esqueleto_completo.json (padrão Mixamo, 65 ossos), e a malha é
# construída em volta delas. O personagem tem 1,80 m, frente +Z, esquerda +X (convenção do jogo).
#
# Uso: python3 -I gerar_personagem_lowpoly.py <esqueleto_completo.json> <saida.g3dj>
import json
import math
import sys

import numpy as np
from scipy.spatial import ConvexHull

NSIDES = 12          # lados dos anéis do tronco e da cabeça (baixa contagem = low poly)
TIPOS = {}


def superelipse(cx, cy, cz, rx, rz, n=NSIDES, p=2.4):
    """Anel horizontal (plano XZ, altura cy) com n pontos; p>2 deixa o contorno mais 'quadrado' (músculo)."""
    pts = []
    for k in range(n):
        t = 2 * math.pi * k / n
        s, c = math.sin(t), math.cos(t)
        x = rx * math.copysign(abs(s) ** (2 / p), s)
        z = rz * math.copysign(abs(c) ** (2 / p), c)
        pts.append((cx + x, cy, cz + z))
    return pts


def hull(pontos):
    """Volume convexo fechado de uma nuvem de pontos (faces planas)."""
    P = np.array(pontos, float)
    h = ConvexHull(P)
    return P, h.simplices


def loft(aneis):
    """Liga anéis de mesmo número de pontos em uma malha; tampa as duas pontas com um ponto central."""
    n = len(aneis[0])
    V, F = [], []
    indices = []
    for anel in aneis:
        i0 = len(V)
        V.extend(anel)
        indices.append(list(range(i0, i0 + n)))
    for a, b in zip(indices[:-1], indices[1:]):
        for k in range(n):
            a0, a1, b0, b1 = a[k], a[(k + 1) % n], b[k], b[(k + 1) % n]
            F.append((a0, b0, a1))
            F.append((a1, b0, b1))
    # tampas
    c0 = np.mean(np.array(aneis[0]), axis=0)
    c1 = np.mean(np.array(aneis[-1]), axis=0)
    i_c0 = len(V); V.append(tuple(c0))
    i_c1 = len(V); V.append(tuple(c1))
    for k in range(n):
        F.append((indices[0][(k + 1) % n], i_c0, indices[0][k]))
        F.append((indices[-1][k], i_c1, indices[-1][(k + 1) % n]))
    return np.array(V, float), np.array(F, int)


def tronco():
    """Tronco: anéis do pescoço ao quadril. Medidas em metros, centradas em z = -0.095 (eixo do personagem)."""
    zc = -0.095
    # (altura y, meia-largura x, meia-profundidade z, deslocamento frontal z do peito/barriga)
    perfil = [
        (1.440, 0.052, 0.050, 0.000),   # base do pescoço
        (1.400, 0.165, 0.080, 0.005),   # ombros (topo)
        (1.360, 0.185, 0.088, 0.000),   # largura máxima dos ombros
        (1.290, 0.170, 0.110, 0.012),   # peitoral (com volume frontal)
        (1.200, 0.150, 0.102, 0.010),   # abaixo do peitoral
        (1.110, 0.128, 0.090, 0.000),   # cintura
        (1.010, 0.150, 0.102, 0.004),   # abdômen / topo do quadril
        (0.920, 0.165, 0.112, -0.002),  # quadril
        (0.845, 0.135, 0.100, -0.010),  # base do tronco (entre as coxas)
    ]
    aneis = [superelipse(0.0, y, zc + dz, rx, rz) for (y, rx, rz, dz) in perfil]
    return loft(aneis)


def cabeca():
    """Cabeça: anéis do pescoço ao topo do crânio, sem rosto (low poly faceless)."""
    zc = -0.105
    perfil = [
        (1.455, 0.046, 0.046),
        (1.510, 0.070, 0.074),   # mandíbula
        (1.580, 0.082, 0.090),   # bochechas
        (1.660, 0.088, 0.098),   # têmporas
        (1.730, 0.080, 0.090),   # crânio
        (1.775, 0.050, 0.060),   # topo
    ]
    aneis = [superelipse(0.0, y, zc, rx, rz, n=10) for (y, rx, rz) in perfil]
    return loft(aneis)


def membro(p0, p1, r0, r1, n=8):
    """Volume convexo que liga duas juntas (p0 -> p1) com raios r0, r1: anéis perpendiculares ao eixo."""
    p0, p1 = np.array(p0, float), np.array(p1, float)
    eixo = p1 - p0
    eixo /= np.linalg.norm(eixo)
    ref = np.array([0.0, 0.0, 1.0]) if abs(eixo[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    a = np.cross(ref, eixo)
    a /= np.linalg.norm(a)
    b = np.cross(eixo, a)
    pts = []
    for p, r in ((p0, r0), (p1, r1)):
        for k in range(n):
            t = 2 * math.pi * k / n
            pts.append(p + r * math.cos(t) * a + r * math.sin(t) * b)
    return hull(pts)


def pe(calcanhar, ponta, altura, largura):
    """Pé: volume convexo do calcanhar à ponta, com a sola plana embaixo."""
    x0, y0, z0 = calcanhar
    x1, y1, z1 = ponta
    pts = []
    for dz, dy in ((0.0, 0.0), (0.0, altura), (1.0, 0.0), (1.0, altura)):
        for dx in (-largura, largura):
            pts.append((x0 + dx, y0 + dy * 0.5, z0 + (z1 - z0) * (0.0 if dz == 0.0 else 1.0)))
    # ponta do pé (dedos) mais alta e estreita
    pts.append((x1 - largura * 0.4, y1 + altura * 0.6, z1))
    pts.append((x1 + largura * 0.4, y1 + altura * 0.6, z1))
    return hull(pts)


def mao(pulso, ossos_dedos, pos, lado, antebraco_pos):
    """Mão: punho + palma como volume convexo; cada dedo é um volume à parte (com o próprio osso)."""
    pts = []
    dire = pulso - antebraco_pos
    dire = dire / np.linalg.norm(dire)
    centro = pulso + dire * 0.045          # a palma fica ALÉM do punho, na direção do braço
    for dx in (-0.034, 0.034):
        for dz in (-0.022, 0.022):
            for dy in (-0.014, 0.014):     # dois níveis: a palma tem espessura (senão o casco é plano e falha)
                pts.append((centro[0] + dx * (1 if lado == 'Left' else -1), centro[1] + dy, centro[2] + dz))
    palma = hull(pts)
    dedos = []
    for nome in ossos_dedos:
        p0 = pos[nome + '1'] if nome + '1' in pos else None
        if p0 is None:
            continue
        p1 = pos[nome + '4']
        dedos.append((nome, membro(p0, p1, 0.011, 0.007, n=6)))
    return palma, dedos


def monta(esqueleto):
    pos = {k: np.array(v, float) for k, v in esqueleto['pos'].items()}
    pai = esqueleto['pai']
    partes = []   # (nome_parte, material, V, F, ossos_da_parte)

    V, F = tronco()
    ossos_tronco = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder',
                    'LeftUpperLeg', 'RightUpperLeg']
    partes.append(('tronco', 'roupa', V, F, ossos_tronco))

    V, F = cabeca()
    partes.append(('cabeca', 'pele', V, F, ['Neck', 'Head']))

    for lado in ('Left', 'Right'):
        # ombro: uma peça convexa na junta do ombro, presa à coluna e ao braço (sem ela, o braço solta do tronco
        # quando o ombro gira, como no pulo)
        ombro_c = pos[lado + 'Shoulder']
        ombro_pts = []
        for dx in (-0.045, 0.045):
            for dy in (-0.05, 0.05):
                for dz in (-0.045, 0.045):
                    ombro_pts.append((ombro_c[0] + dx * (1 if lado == 'Left' else -1) * 0.6, ombro_c[1] + dy, ombro_c[2] + dz))
        Vo, Fo = hull(ombro_pts)
        partes.append(('ombro_' + lado, 'roupa', Vo, Fo, ['Spine2', lado + 'Shoulder', lado + 'Arm' if lado + 'Arm' in pos else lado + 'UpperArm']))
        braco_nome = lado + 'Arm' if lado + 'Arm' in pos else lado + 'UpperArm'   # o direito se chama RightUpperArm
        ombro, braco, antebraco, mao_j = pos[lado + 'Shoulder'], pos[braco_nome], pos[lado + 'ForeArm'], pos[lado + 'Hand']
        # braço: ombro -> cotovelo -> punho, em dois volumes (o cotovelo é a junta)
        Vb, Fb = membro(ombro, braco, 0.058, 0.050)
        partes.append(('braco_' + lado, 'roupa', Vb, Fb, [lado + 'Shoulder', braco_nome]))
        Va, Fa = membro(braco, antebraco, 0.050, 0.040)
        partes.append(('antebraco_' + lado, 'roupa', Va, Fa, [braco_nome, lado + 'ForeArm']))
        Vm, Fm = membro(antebraco, mao_j, 0.040, 0.026)
        partes.append(('pulso_' + lado, 'pele', Vm, Fm, [lado + 'ForeArm', lado + 'Hand']))
        palma, dedos = mao(mao_j, [lado + 'HandThumb', lado + 'HandIndex', lado + 'HandMiddle', lado + 'HandRing', lado + 'HandPinky'], pos, lado, antebraco)
        Vp, Fp = palma
        partes.append(('mao_' + lado, 'pele', Vp, Fp, [lado + 'Hand']))
        for nome_dedo, (Vd, Fd) in dedos:
            segmentos = [nome_dedo + str(k) for k in range(1, 5)]
            partes.append(('dedo_' + nome_dedo, 'pele', Vd, Fd, [lado + 'Hand'] + segmentos))

        # perna: quadril -> joelho -> tornozelo
        quadril, joelho, tornozelo = pos[lado + 'UpperLeg'], pos[lado + 'LowerLeg'], pos[lado + 'Foot']
        quadril_alto = quadril + np.array([0.0, 0.07, 0.0])   # a coxa sobe para dentro do tronco: sem vão no quadril
        Vc, Fc = membro(quadril_alto, joelho, 0.095, 0.060)
        partes.append(('coxa_' + lado, 'calca', Vc, Fc, ['Hips', lado + 'UpperLeg']))
        Vs, Fs = membro(joelho, tornozelo, 0.058, 0.040)
        partes.append(('canela_' + lado, 'calca', Vs, Fs, [lado + 'UpperLeg', lado + 'LowerLeg', lado + 'Foot']))

        # pé: calcanhar -> ponta (dedos)
        calc = tornozelo.copy()
        calc[2] -= 0.02
        ponta = pos[lado + 'ToeBase'].copy()
        Vf, Ff = pe(tuple(calc), tuple(ponta), 0.075, 0.048)
        partes.append(('pe_' + lado, 'sapato', Vf, Ff, [lado + 'LowerLeg', lado + 'Foot', lado + 'ToeBase']))

    return partes, pos


def pesos_da_parte(V, ossos, pos, pai):
    """Peso de cada vértice só entre os ossos da própria parte. Cada osso vale o SEGMENTO até o seu FILHO na
    hierarquia (ombro -> braço, braço -> antebraço...). Um segmento igual para dois ossos (o que acontecia
    antes, pelo vizinho mais próximo) divide o peso e solta a peça quando o osso de baixo gira."""
    filhos = {}
    for b, p in pai.items():
        if p is not None:
            filhos.setdefault(p, []).append(b)
    segs = []
    for b in ossos:
        if b not in pos:
            continue
        filho = next((c for c in filhos.get(b, []) if c in pos), None)
        if filho is None:
            filho = next((c for c in filhos.get(b, []) if c in pos), None)
        p0 = pos[b]
        if filho is not None:
            p1 = pos[filho]
        else:
            # osso sem filho (mão, pé): um segmento curto no sentido do próprio osso (a partir do pai)
            pa = pai.get(b)
            d = (pos[b] - pos[pa]) if pa in pos else np.array([0.0, 0.05, 0.0])
            p1 = pos[b] + d / (np.linalg.norm(d) or 1.0) * 0.04
        segs.append((b, p0, p1))
    D = []
    for b, a, c in segs:
        ab = c - a
        t = np.clip(((V - a) @ ab) / (float(ab @ ab) or 1.0), 0.0, 1.0)
        D.append(np.linalg.norm(V - (a + t[:, None] * ab), axis=1))
    D = np.stack(D, axis=1)
    W = np.exp(-(D / 0.05) ** 2)
    melhor = D.argmin(1)
    W[np.arange(len(V)), melhor] = np.maximum(W[np.arange(len(V)), melhor], 1e-6)
    ordem = np.argsort(-W, axis=1)[:, :4]
    Wsel = np.take_along_axis(W, ordem, 1)
    Wsel /= Wsel.sum(1, keepdims=True)
    nomes = [s[0] for s in segs]
    return [[(nomes[j], float(Wsel[i, k])) for k, j in enumerate(ordem[i])] for i in range(len(V))]


def escreve(saida, esqueleto, partes, pos):
    pai = esqueleto['pai']
    nomes = list(pai.keys())
    filhos = {}
    for b, p in pai.items():
        if p is not None:
            filhos.setdefault(p, []).append(b)

    def no_osso(nome):
        p = pai[nome]
        t = (pos[nome] - pos[p]) * 100.0 if p else pos[nome] * 100.0
        n = {'id': nome, 'translation': [float(v) for v in t], 'rotation': [0, 0, 0, 1], 'scale': [1, 1, 1]}
        if nome in filhos:
            n['children'] = [no_osso(c) for c in filhos[nome]]
        return n

    raizes = [n for n in nomes if pai[n] is None]
    armature = {'id': 'Armature', 'translation': [0, 0, 0], 'rotation': [0, 0, 0, 1],
                'scale': [0.01, 0.01, 0.01], 'children': [no_osso(r) for r in raizes]}
    idx_osso = {nome: i for i, nome in enumerate(nomes)}
    ossos_bind = [{'node': n, 'translation': [float(v) for v in pos[n]], 'rotation': [0, 0, 0, 1],
                   'scale': [0.01, 0.01, 0.01]} for n in nomes]

    materiais_cor = {'pele': [0.85, 0.66, 0.52], 'roupa': [0.08, 0.08, 0.09], 'calca': [0.10, 0.10, 0.12],
                     'sapato': [0.92, 0.92, 0.92]}
    verts = []
    partes_mesh = {}
    for nome_parte, material, V, F, ossos in partes:
        pesos = pesos_da_parte(V, [o for o in ossos if o in pos], pos, pai)
        base = len(verts)
        # faces planas: cada triângulo tem os próprios 3 vértices (e a própria normal)
        for tri in F:
            a, b, c = V[tri[0]], V[tri[1]], V[tri[2]]
            n = np.cross(b - a, c - a)
            nn = np.linalg.norm(n)
            n = n / nn if nn > 1e-12 else np.array([0.0, 1.0, 0.0])
            for vid in tri:
                p = V[vid]
                linha = [p[0], p[1], p[2], n[0], n[1], n[2], 0.0, 0.0]
                ws = sorted(pesos[vid], key=lambda x: -x[1])
                tot = sum(w for _, w in ws) or 1.0
                for osso, w in ws:
                    linha += [float(idx_osso[osso]), w / tot]
                for _ in range(4 - len(ws)):
                    linha += [float(idx_osso[ws[0][0]]), 0.0]
                verts.append(linha)
        partes_mesh.setdefault(material, []).extend(range(base, len(verts)))

    mats = []
    mesh_parts = []
    char_parts = []
    k = 0
    for material, idxs in partes_mesh.items():
        pid = 'part_%d' % k
        mesh_parts.append({'id': pid, 'type': 'TRIANGLES', 'indices': idxs})
        char_parts.append({'meshpartid': pid, 'materialid': material, 'bones': ossos_bind})
        mats.append({'id': material, 'diffuse': materiais_cor[material]})
        k += 1
    d = {'version': [0, 1], 'id': 'personagem_lowpoly',
         'meshes': [{'id': 'malha', 'attributes': ['POSITION', 'NORMAL', 'TEXCOORD0', 'BLENDWEIGHT0', 'BLENDWEIGHT1',
                                                  'BLENDWEIGHT2', 'BLENDWEIGHT3'],
                     'vertices': [float(x) for r in verts for x in r], 'parts': mesh_parts}],
         'materials': mats,
         'nodes': [armature, {'id': 'character', 'parts': char_parts}],
         'animations': []}
    json.dump(d, open(saida, 'w'))
    print('vértices %d, triângulos %d, peças %d' % (len(verts), len(verts) // 3, len(partes)))


def main(esqueleto_json, saida):
    esq = json.load(open(esqueleto_json))
    partes, pos = monta(esq)
    escreve(saida, esq, partes, pos)
    print('OK', saida)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
