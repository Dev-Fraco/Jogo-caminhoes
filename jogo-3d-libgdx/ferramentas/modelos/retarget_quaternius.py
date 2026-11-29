# Retarget de animações da Quaternius Universal Animation Library (CC0) para o manequim do jogo.
#
# Origem: glTF da biblioteca (rig DEF-*, metros, Y para cima, frente +Z).
# Destino: g3dj do manequim (nós em centímetros; o Armature tem escala 0,01; frente +Z).
#
# Para cada osso ligado (ver OSSOS), a direção do osso (até o filho ligado, FILHO) segue a direção da biblioteca
# naquele quadro: a rotação leva a direção do repouso do jogo para a direção da biblioteca (swing). O giro em torno
# do próprio osso fica o do repouso do jogo. Ossos sem filho ligado (mão, cabeça, dedos do pé) usam o delta da
# rotação da biblioteca sobre o repouso. Não basta o delta em todos: o repouso do jogo é em A (braço caído ~30°)
# e o da biblioteca é em T; com o delta, o braço ficaria 75° fora do lugar e entraria no corpo.
# O quadril desce e sobe com o clipe, escalado à altura do manequim. O deslocamento horizontal do quadril é zerado:
# o personagem anda no lugar (o jogo move o personagem; o clipe só mexe as pernas e o corpo).
#
# Uso (a partir da raiz de jogo-3d-libgdx):
#   python3 -I ferramentas/modelos/retarget_quaternius.py <AnimationLibrary_Godot_Standard.gltf> <manequim_base.g3dj>
# O script grava as animações no campo "animations" do g3dj. Depois rode o ModelPack para gerar o .mdl.
import json, os, sys
import numpy as np

FPS = 30.0
CLIPES = [('Idle', 'Idle_Loop'), ('Walk', 'Walk_Loop'), ('Run', 'Jog_Fwd_Loop'), ('Crouch', 'Crouch_Idle_Loop')]
# osso do jogo -> osso da biblioteca (DEF-*). Lado: .L fica em +X, como LeftArm do jogo (conferido no rest).
OSSOS = {
    'Hips': 'DEF-hips', 'Spine': 'DEF-spine.001', 'Spine1': 'DEF-spine.002', 'Spine2': 'DEF-spine.003',
    'Neck': 'DEF-neck', 'Head': 'DEF-head',
    'LeftShoulder': 'DEF-shoulder.L', 'LeftArm': 'DEF-upper_arm.L', 'LeftForeArm': 'DEF-forearm.L', 'LeftHand': 'DEF-hand.L',
    'RightShoulder': 'DEF-shoulder.R', 'RightUpperArm': 'DEF-upper_arm.R', 'RightForeArm': 'DEF-forearm.R', 'RightHand': 'DEF-hand.R',
    'LeftUpperLeg': 'DEF-thigh.L', 'LeftLowerLeg': 'DEF-shin.L', 'LeftFoot': 'DEF-foot.L', 'LeftToeBase': 'DEF-toe.L',
    'RightUpperLeg': 'DEF-thigh.R', 'RightLowerLeg': 'DEF-shin.R', 'RightFoot': 'DEF-foot.R', 'RightToeBase': 'DEF-toe.R',
}
NO_QUADRIL = 'Hips'
IN_PLACE = True   # zera o deslocamento horizontal do quadril (o andar do jogo move o personagem)
# osso do jogo -> filho do jogo cuja direção define o osso (swing). Ossos fora daqui usam o delta.
FILHO = {
    'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck',
    'LeftShoulder': 'LeftArm', 'LeftArm': 'LeftForeArm', 'LeftForeArm': 'LeftHand',
    'RightShoulder': 'RightUpperArm', 'RightUpperArm': 'RightForeArm', 'RightForeArm': 'RightHand',
    'LeftUpperLeg': 'LeftLowerLeg', 'LeftLowerLeg': 'LeftFoot', 'LeftFoot': 'LeftToeBase',
    'RightUpperLeg': 'RightLowerLeg', 'RightLowerLeg': 'RightFoot', 'RightFoot': 'RightToeBase',
}


def rotacao_entre(a, b):
    """Matriz 3x3 que leva o vetor a na direção do vetor b (o menor giro)."""
    a = np.asarray(a, float) / np.linalg.norm(a)
    b = np.asarray(b, float) / np.linalg.norm(b)
    v = np.cross(a, b)
    c = float(np.dot(a, b))
    if np.linalg.norm(v) < 1e-9:
        if c > 0:
            return np.eye(3)
        p = np.cross(a, [1.0, 0.0, 0.0])
        if np.linalg.norm(p) < 1e-6:
            p = np.cross(a, [0.0, 1.0, 0.0])
        p = p / np.linalg.norm(p)
        return 2 * np.outer(p, p) - np.eye(3)
    k = v / np.linalg.norm(v)
    ang = np.arccos(np.clip(c, -1.0, 1.0))
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * (K @ K)


# ---------- matemática (quaternions no formato xyzw, como o g3dj) ----------
def qmat(q):
    x, y, z, w = np.asarray(q, float) / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mat_quat(R):
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1.0) * 2; w = 0.25 * s; x = (R[2, 1] - R[1, 2]) / s; y = (R[0, 2] - R[2, 0]) / s; z = (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2; w = (R[2, 1] - R[1, 2]) / s; x = 0.25 * s; y = (R[0, 1] + R[1, 0]) / s; z = (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = np.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2; w = (R[0, 2] - R[2, 0]) / s; x = (R[0, 1] + R[1, 0]) / s; y = 0.25 * s; z = (R[1, 2] + R[2, 1]) / s
    else:
        s = np.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2; w = (R[1, 0] - R[0, 1]) / s; x = (R[0, 2] + R[2, 0]) / s; y = (R[1, 2] + R[2, 1]) / s; z = 0.25 * s
    q = np.array([x, y, z, w]); return q / np.linalg.norm(q)


def trs(t, r, s):
    M = np.eye(4)
    M[:3, :3] = qmat(r) @ np.diag(s)
    M[:3, 3] = t
    return M


def rot_pura(M):
    """Parte de rotação de uma matriz com escala (colunas normalizadas)."""
    R = M[:3, :3]
    return R / np.linalg.norm(R, axis=0)


# ---------- biblioteca (glTF) ----------
def ler_biblioteca(caminho):
    g = json.load(open(caminho))
    pasta = os.path.dirname(caminho)
    bufs = [open(os.path.join(pasta, b['uri']), 'rb').read() for b in g['buffers']]

    def acessor(i):
        a = g['accessors'][i]
        bv = g['bufferViews'][a['bufferView']]
        assert a['componentType'] == 5126 and not bv.get('byteStride'), 'formato inesperado'
        nc = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(bufs[bv.get('buffer', 0)], dtype='<f4', count=a['count'] * nc, offset=off).reshape(a['count'], nc).astype(float)

    clipes = {}
    for anim in g['animations']:
        canais = {}
        for ch in anim['channels']:
            alvo = ch['target']
            if 'node' not in alvo:
                continue
            s = anim['samplers'][ch['sampler']]
            canais.setdefault(alvo['node'], {})[alvo['path']] = (acessor(s['input'])[:, 0], acessor(s['output']))
        clipes[anim['name']] = canais
    return g, clipes


def amostra(par, t):
    tempos, valores = par
    if t <= tempos[0]:
        return valores[0]
    if t >= tempos[-1]:
        return valores[-1]
    i = int(np.searchsorted(tempos, t, side='right')) - 1
    a = (t - tempos[i]) / (tempos[i + 1] - tempos[i])
    return (1 - a) * valores[i] + a * valores[i + 1]


def pais_de(nos):
    pai = {}
    for i, n in enumerate(nos):
        for c in n.get('children', []):
            pai[c] = i
    return pai


def mundos_biblioteca(g, pai, canais, t):
    nos = g['nodes']
    locais = []
    for i, n in enumerate(nos):
        assert 'matrix' not in n, 'nó com matriz não suportado'
        T = np.array(n.get('translation', [0, 0, 0]), float)
        R = np.array(n.get('rotation', [0, 0, 0, 1]), float)
        S = np.array(n.get('scale', [1, 1, 1]), float)
        c = canais.get(i, {})
        if 'translation' in c: T = amostra(c['translation'], t)
        if 'rotation' in c: R = amostra(c['rotation'], t)
        if 'scale' in c: S = amostra(c['scale'], t)
        locais.append(trs(T, R, S))
    W = [None] * len(nos)

    def w(i):
        if W[i] is None:
            W[i] = (w(pai[i]) if i in pai else np.eye(4)) @ locais[i]
        return W[i]
    return [w(i) for i in range(len(nos))]


# ---------- jogo (g3dj) ----------
def ler_jogo(caminho):
    d = json.load(open(caminho))
    nos = []

    def visita(n, pai):
        idx = len(nos)
        t = np.array(n.get('translation', [0, 0, 0]), float)
        r = np.array(n.get('rotation', [0, 0, 0, 1]), float)
        s = np.array(n.get('scale', [1, 1, 1]), float)
        nos.append({'id': n['id'], 'pai': pai, 'local': trs(t, r, s), 't': t, 'r': r})
        for c in n.get('children', []):
            visita(c, idx)
    for n in d['nodes']:
        visita(n, None)
    return d, nos


def main(caminho_lib, caminho_jogo):
    g, clipes_lib = ler_biblioteca(caminho_lib)
    d, nos = ler_jogo(caminho_jogo)
    pai_lib = pais_de(g['nodes'])
    idx_lib = {n.get('name'): i for i, n in enumerate(g['nodes']) if n.get('name')}
    idx_jogo = {n['id']: i for i, n in enumerate(nos)}

    # mundo de repouso (ambos)
    rest_lib = mundos_biblioteca(g, pai_lib, {}, 0.0)
    W_jogo = [None] * len(nos)

    def wj(i):
        if W_jogo[i] is None:
            W_jogo[i] = (wj(nos[i]['pai']) if nos[i]['pai'] is not None else np.eye(4)) @ nos[i]['local']
        return W_jogo[i]
    for i in range(len(nos)):
        wj(i)

    # Diferença de altura: o jogo (cm) e a biblioteca (m) dão a mesma altura de quadril com este fator
    s_alt = W_jogo[idx_jogo['Hips']][1, 3] / rest_lib[idx_lib[OSSOS['Hips']]][1, 3]
    print('escala de altura (jogo / biblioteca):', round(float(s_alt), 4))

    # ossos ligados do jogo que existem no g3dj
    ligados = [(j, lib) for j, lib in OSSOS.items() if j in idx_jogo and lib in idx_lib]
    faltam = [j for j in OSSOS if j not in idx_jogo or OSSOS[j] not in idx_lib]
    if faltam:
        print('AVISO: ossos sem par (ficam no repouso):', faltam)
    print('ossos ligados:', len(ligados))

    animacoes = []
    resumo = []
    for nome_jogo, nome_lib in CLIPES:
        canais = clipes_lib[nome_lib]
        dur = max(max(par[0][-1] for par in c.values()) for c in canais.values())
        n_quadros = int(round(dur * FPS)) + 1
        ossos_saida = {}
        for q in range(n_quadros):
            t = min(q / FPS, dur)
            Wl = mundos_biblioteca(g, pai_lib, canais, t)
            # rotação do jogo em mundo, por osso ligado
            rot_des = {}
            locais_des = {}
            for j in range(len(nos)):
                nome = nos[j]['id']
                pai_j = nos[j]['pai']
                rot_pai = rot_des[pai_j] if (pai_j is not None and pai_j in rot_des) else (rot_pura(W_jogo[pai_j]) if pai_j is not None else np.eye(3))
                rest_loc_R = rot_pura(nos[j]['local'])
                if nome in OSSOS and OSSOS[nome] in idx_lib:
                    ib = idx_lib[OSSOS[nome]]
                    if nome in FILHO and FILHO[nome] in idx_jogo and OSSOS.get(FILHO[nome]) in idx_lib:
                        # direção osso -> filho: a do jogo em repouso leva à direção da biblioteca neste quadro
                        cj = idx_jogo[FILHO[nome]]
                        cb = idx_lib[OSSOS[FILHO[nome]]]
                        dir_lib = Wl[cb][:3, 3] - Wl[ib][:3, 3]
                        dir_jogo = W_jogo[cj][:3, 3] - W_jogo[j][:3, 3]
                        rot_w = rotacao_entre(dir_jogo, dir_lib) @ rot_pura(W_jogo[j])
                    else:
                        Dw = rot_pura(Wl[ib]) @ np.linalg.inv(rot_pura(rest_lib[ib]))   # delta no mundo (biblioteca)
                        rot_w = Dw @ rot_pura(W_jogo[j])                                # aplicado sobre o repouso do jogo
                    loc_R = np.linalg.inv(rot_pai) @ rot_w
                    rot_des[j] = rot_w
                    t_loc = nos[j]['t'].copy()   # translação de repouso (só o quadril se move)
                    if nome == NO_QUADRIL:
                        dT = Wl[ib][:3, 3] - rest_lib[ib][:3, 3]
                        if IN_PLACE:
                            dT = np.array([0.0, dT[1], 0.0])
                        dT = dT * s_alt
                        # desloca em centímetros locais do jogo (o pai do quadril tem a rotação rot_pai)
                        t_loc = t_loc + (np.linalg.inv(rot_pai) @ dT) * 100.0
                    locais_des[nome] = (t_loc, mat_quat(loc_R))
                else:
                    rot_des[j] = rot_pai @ rest_loc_R
            for nome, (t_loc, q_loc) in locais_des.items():
                # o g3dj guarda o tempo em milissegundos (o loader do libGDX divide por 1000)
                ossos_saida.setdefault(nome, []).append({'keytime': round(t * 1000.0, 3),
                                                         'translation': [float(v) for v in t_loc],
                                                         'rotation': [float(v) for v in q_loc]})
        animacoes.append({'id': nome_jogo, 'bones': [{'boneId': k, 'keyframes': v} for k, v in ossos_saida.items()]})
        resumo.append((nome_jogo, dur, n_quadros, len(ossos_saida)))

    d['animations'] = animacoes
    json.dump(d, open(caminho_jogo, 'w'))
    for r in resumo:
        print('clipe %-7s duração %.2f s, %d quadros, %d ossos' % r)
    print('OK', caminho_jogo)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
