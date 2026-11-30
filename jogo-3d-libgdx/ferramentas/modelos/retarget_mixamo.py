# Retarget de clipes Mixamo (rig de 65 ossos, com dedos) para o personagem do jogo (22 ossos, sem dedos).
#
# Mesmo método dos outros retargets (direção do osso até o filho ligado, delta nos ossos sem filho, ombros
# só com delta, quadril sem deslocamento horizontal). Diferenças:
#   - os nomes do Mixamo passam pela MESMA troca de lados que o conversor aplicou no rig (trocar_lados=True),
#     então "mixamorig:LeftArm" vira "RightUpperArm" no jogo, como o braço que está do lado certo na malha;
#   - MERGE: só troca os clipes que este script gera; os outros (Idle, Crouch, Jump...) ficam.
#
# Uso (a partir da raiz de jogo-3d-libgdx):
#   python3 -I ferramentas/modelos/retarget_mixamo.py <mixamo_combo.gltf> <sem_limites.g3dj>
import json
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('/', 1)[0])
from retarget_quaternius import FPS, ler_biblioteca, mundos_biblioteca, pais_de, ler_jogo, rot_pura, mat_quat, trs
from retarget_human_soldier import rotacao_entre, suaviza_picos
from personagem_glb_para_g3dj import nome_do_osso

# clipe do jogo -> ação do glTF (nome do FBX sem extensão)
CLIPES = {
    'Walk': 'andando_em_p__sem_arma',
    'Run': 'correndo_sem_arma',
    'WalkArmed': 'andando_em_p__com_arma',
    'RunRifle': 'correndo_segurando_rifles',
    'RunPistol': 'correndo_com_pistolas',
    'CrouchWalk': 'Andar_agachado_sem_arma',
    'CrouchWalkArmed': 'Andar_agachado_com_arma',
    'AimRifle': '451894af-mirando_em_p__rifles',
    'AimPistol': '0d26fa26-mirando_pistola_em_p_',
    'Draw': '88341a5b-Puxar_todas_as_armas',
    'JumpArmed': 'd34f8098-pulando_com_arma',
}
# nomes das ações no glTF combinado (o exportador usa o nome do arquivo FBX)
ACOES = {
    'Walk': '9fdd1943-andando_em_p__sem_arma', 'Run': '2152d7fb-correndo_sem_arma',
    'WalkArmed': '038bbc46-andando_em_p__com_arma', 'RunRifle': 'f6de0f13-correndo_segurando_rifles',
    'RunPistol': 'ae957989-correndo_com_pistolas', 'CrouchWalk': 'abd297ac-Andar_agachado_sem_arma',
    'CrouchWalkArmed': 'abbf1cc7-Andar_agachado_com_arma', 'AimRifle': '451894af-mirando_em_p__rifles',
    'AimPistol': '0d26fa26-mirando_pistola_em_p_', 'Draw': '88341a5b-Puxar_todas_as_armas',
    'JumpArmed': 'd34f8098-pulando_com_arma',
}
BASES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
         'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
         'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
         'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']
# osso do jogo -> osso do Mixamo (com a troca de lados do conversor)
OSSOS = {nome_do_osso('mixamorig:' + b, True): 'mixamorig:' + b for b in BASES}
NO_QUADRIL = 'Hips'
# osso do jogo -> filho do jogo cuja direção define o osso (ombros ficam fora: só delta)
FILHO = {
    'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck',
    'LeftArm': 'LeftForeArm', 'LeftForeArm': 'LeftHand',
    'RightUpperArm': 'RightForeArm', 'RightForeArm': 'RightHand',
    'LeftUpperLeg': 'LeftLowerLeg', 'LeftLowerLeg': 'LeftFoot', 'LeftFoot': 'LeftToeBase',
    'RightUpperLeg': 'RightLowerLeg', 'RightLowerLeg': 'RightFoot', 'RightFoot': 'RightToeBase',
}


def clipe(g, canais_todos, ossos, filho, nome_lib, rest_lib, nos, W_jogo, idx_jogo, idx_lib, s_alt):
    """Gera os quadros de um clipe. Devolve {osso_do_jogo: [keyframes]}."""
    canais = canais_todos[nome_lib]
    dur = max(max(par[0][-1] for par in c.values()) for c in canais.values())
    n_quadros = int(round(dur * FPS)) + 1
    pai_lib = pais_de(g['nodes'])
    saida = {}
    for q in range(n_quadros):
        t = min(q / FPS, dur)
        Wl = mundos_biblioteca(g, pai_lib, canais, t)
        rot_des, locais = {}, {}
        for j in range(len(nos)):
            nome = nos[j]['id']
            pai_j = nos[j]['pai']
            rot_pai = rot_des[pai_j] if (pai_j is not None and pai_j in rot_des) else (rot_pura(W_jogo[pai_j]) if pai_j is not None else np.eye(3))
            rest_loc_R = rot_pura(nos[j]['local'])
            if nome in ossos and ossos[nome] in idx_lib:
                ib = idx_lib[ossos[nome]]
                if nome in filho and filho[nome] in idx_jogo and ossos.get(filho[nome]) in idx_lib:
                    cj = idx_jogo[filho[nome]]
                    cb = idx_lib[ossos[filho[nome]]]
                    dir_lib = Wl[cb][:3, 3] - Wl[ib][:3, 3]
                    dir_jogo = W_jogo[cj][:3, 3] - W_jogo[j][:3, 3]
                    rot_w = rotacao_entre(dir_jogo, dir_lib) @ rot_pura(W_jogo[j])
                else:
                    Dw = rot_pura(Wl[ib]) @ np.linalg.inv(rot_pura(rest_lib[ib]))
                    rot_w = Dw @ rot_pura(W_jogo[j])
                loc_R = np.linalg.inv(rot_pai) @ rot_w
                rot_des[j] = rot_w
                t_loc = nos[j]['t'].copy()
                if nome == NO_QUADRIL:
                    dT = np.array([0.0, (Wl[ib][:3, 3] - rest_lib[ib][:3, 3])[1], 0.0]) * s_alt
                    t_loc = t_loc + (np.linalg.inv(rot_pai) @ dT) * 100.0
                locais[nome] = (t_loc, mat_quat(loc_R))
            else:
                rot_des[j] = rot_pai @ rest_loc_R
        for nome, (t_loc, q_loc) in locais.items():
            saida.setdefault(nome, []).append({'keytime': round(t * 1000.0, 3),
                                               'translation': [float(v) for v in t_loc],
                                               'rotation': [float(v) for v in q_loc]})
    return saida, n_quadros


def pulo_sem_arma(caminho_quaternius, caminho_jogo):
    """Pulo sem arma: 'Jump_Loop' da Quaternius (CC0), no mesmo método. O pacote Mixamo não tem pulo sem arma."""
    import retarget_quaternius as Q
    g, clipes = ler_biblioteca(caminho_quaternius)
    d, nos = ler_jogo(caminho_jogo)
    pai = pais_de(g['nodes'])
    idx_lib = {n.get('name'): i for i, n in enumerate(g['nodes']) if n.get('name')}
    idx_jogo = {n['id']: i for i, n in enumerate(nos)}
    rest_lib = mundos_biblioteca(g, pai, {}, 0.0)
    W = [None] * len(nos)

    def wj(i):
        if W[i] is None:
            W[i] = (wj(nos[i]['pai']) if nos[i]['pai'] is not None else np.eye(4)) @ nos[i]['local']
        return W[i]
    for i in range(len(nos)):
        wj(i)
    s_alt = W[idx_jogo['Hips']][1, 3] / rest_lib[idx_lib[Q.OSSOS['Hips']]][1, 3]
    saida, n = clipe(g, clipes, Q.OSSOS, Q.FILHO, 'Jump_Loop', rest_lib, nos, W, idx_jogo, idx_lib, s_alt)
    suaviza_picos(saida)
    d = json.load(open(caminho_jogo))
    d['animations'] = [a for a in d['animations'] if a['id'] != 'JumpSemArma'] + [
        {'id': 'JumpSemArma', 'bones': [{'boneId': k, 'keyframes': v} for k, v in saida.items()]}]
    json.dump(d, open(caminho_jogo, 'w'))
    print('clipe JumpSemArma: %.2f s, %d quadros, %d ossos' % ((n - 1) / FPS, n, len(saida)))


def separa_pernas_pulo(caminho_jogo, folga=0.07):
    """
    Pulo armado: em alguns quadros o Mixamo cruza uma perna na outra (o joelho esquerdo passa para o lado
    direito do corpo). Testado: girar a coxa em Z ou em X/Y não tira o joelho do lado (a perna está dobrada
    para cima, e esses eixos deformam o membro). O que funciona: misturar a rotação da coxa com a do repouso,
    pelo MAIOR valor de mistura que ainda deixa o joelho a `folga` metros do centro, lado a lado. Por quadro e
    por lado. Só mexe no clipe JumpArmed.
    """
    from scipy.spatial.transform import Rotation as Rot, Slerp
    d = json.load(open(caminho_jogo))
    nos = []

    def v(n, p):
        i = len(nos)
        nos.append({'id': n['id'], 'pai': p, 't': np.array(n.get('translation', [0, 0, 0]), float),
                    'r': np.array(n.get('rotation', [0, 0, 0, 1]), float), 's': np.array(n.get('scale', [1, 1, 1]), float)})
        for c in n.get('children', []):
            v(c, i)
    for n in d['nodes']:
        v(n, None)
    idx = {n['id']: i for i, n in enumerate(nos)}
    cl = next(a for a in d['animations'] if a['id'] == 'JumpArmed')
    mapa = {b['boneId']: b for b in cl['bones']}
    if 'LeftUpperLeg' not in mapa or 'RightUpperLeg' not in mapa:
        return
    rest = {lado: np.array(nos[idx[lado]]['r']) for lado in ('LeftUpperLeg', 'RightUpperLeg')}

    def joelho_x(over, lado_coxa, rot_coxa):
        W = [None] * len(nos)

        def w(i):
            if W[i] is None:
                n = nos[i]
                k = over.get(n['id'])
                t = np.array(k['translation'], float) if k and 'translation' in k else n['t']
                r = np.array(k['rotation'], float) if k else n['r']
                if n['id'] == lado_coxa:
                    r = rot_coxa
                W[i] = (w(n['pai']) if n['pai'] is not None else np.eye(4)) @ trs(t, r, n['s'])
            return W[i]
        for i in range(len(nos)):
            w(i)
        return W[idx['LeftLowerLeg' if lado_coxa == 'LeftUpperLeg' else 'RightLowerLeg']][:3, 3][0]

    n_frames = len(mapa['LeftUpperLeg']['keyframes'])
    corrigidos = {'LeftUpperLeg': 0, 'RightUpperLeg': 0}
    for q in range(n_frames):
        over = {b: mapa[b]['keyframes'][q] for b in mapa}
        for lado, lado_joelho, lado_sinal in (('LeftUpperLeg', 'LeftLowerLeg', 1.0), ('RightUpperLeg', 'RightLowerLeg', -1.0)):
            clip_r = np.array(over[lado]['rotation'])
            x_atual = joelho_x(over, lado, clip_r)
            ok = (x_atual >= folga) if lado_sinal > 0 else (x_atual <= -folga)
            if ok:
                continue
            melhor = None
            for sm in np.linspace(1.0, 0.0, 41):
                rot = Slerp([0, 1], Rot.from_quat([rest[lado], clip_r]))(sm).as_quat()
                x_t = joelho_x(over, lado, rot)
                if (x_t >= folga) if lado_sinal > 0 else (x_t <= -folga):
                    melhor = rot
                    break
            if melhor is None:
                melhor = rest[lado]
            mapa[lado]['keyframes'][q]['rotation'] = [float(x) for x in melhor]
            corrigidos[lado] += 1
    json.dump(d, open(caminho_jogo, 'w'))
    print('JumpArmed: coxa esquerda corrigida em %d quadros, direita em %d (de %d)' % (corrigidos['LeftUpperLeg'], corrigidos['RightUpperLeg'], n_frames))


def main(caminho_lib, caminho_jogo):
    g, clipes_lib = ler_biblioteca(caminho_lib)
    d = json.load(open(caminho_jogo))
    from retarget_quaternius import ler_jogo as _lj
    _, nos = _lj(caminho_jogo)
    pai_lib = pais_de(g['nodes'])
    idx_lib = {n.get('name'): i for i, n in enumerate(g['nodes']) if n.get('name')}
    idx_jogo = {n['id']: i for i, n in enumerate(nos)}
    primeiro = clipes_lib[ACOES['Walk']]
    rest_lib = mundos_biblioteca(g, pai_lib, primeiro, 0.0)
    W_jogo = [None] * len(nos)

    def wj(i):
        if W_jogo[i] is None:
            W_jogo[i] = (wj(nos[i]['pai']) if nos[i]['pai'] is not None else np.eye(4)) @ nos[i]['local']
        return W_jogo[i]
    for i in range(len(nos)):
        wj(i)
    s_alt = W_jogo[idx_jogo['Hips']][1, 3] / rest_lib[idx_lib[OSSOS['Hips']]][1, 3]
    print('escala de altura:', round(float(s_alt), 4))
    faltam = [j for j in OSSOS if j not in idx_jogo or OSSOS[j] not in idx_lib]
    if faltam:
        print('AVISO: ossos sem par:', faltam)

    novos = {}
    for nome_jogo, acao in ACOES.items():
        if acao not in clipes_lib:
            print('FALTA ação', acao)
            continue
        saida, n = clipe(g, clipes_lib, OSSOS, FILHO, acao, rest_lib, nos, W_jogo, idx_jogo, idx_lib, s_alt)
        suaviza_picos(saida)
        novos[nome_jogo] = {'id': nome_jogo, 'bones': [{'boneId': k, 'keyframes': v} for k, v in saida.items()]}
        dur = (n - 1) / FPS
        print('clipe %-16s %.2f s, %d quadros, %d ossos' % (nome_jogo, dur, n, len(saida)))

    # Mira em pé: só o tronco e os braços seguem o clipe. As pernas ficam na pose parada do Idle, porque o
    # arquivo de origem dá passo (pé até 26 cm) dentro do que é para ser uma mira parada.
    PERNAS = ('UpperLeg', 'LowerLeg', 'Foot', 'ToeBase')
    idle = {b['boneId']: b['keyframes'][0] for b in next(a for a in d['animations'] if a['id'] == 'Idle')['bones']}
    for nome in ('AimRifle', 'AimPistol'):
        if nome not in novos:
            continue
        for b in novos[nome]['bones']:
            if any(b['boneId'].endswith(k) for k in PERNAS) and b['boneId'] in idle:
                pose = idle[b['boneId']]
                for k in b['keyframes']:
                    k['translation'] = list(pose['translation']) if 'translation' in pose else k['translation']
                    k['rotation'] = list(pose['rotation'])
        print('%s: pernas travadas na pose do Idle' % nome)

    # Pulo armado: o clipe do Mixamo sobe e desce o corpo inteiro (quadril 26 cm). No jogo o pulo já faz esse
    # movimento pela física: se o clipe também subir, o corpo sobe duas vezes e o pé flutua. Por isso o
    # quadril do pulo fica na altura do primeiro quadro (o movimento vertical fica só na física).
    if 'JumpArmed' in novos:
        for b in novos['JumpArmed']['bones']:
            if b['boneId'] == 'Hips':
                y0 = b['keyframes'][0]['translation'][1]
                for k in b['keyframes']:
                    k['translation'][1] = y0
        print('JumpArmed: quadril travado na altura vertical do primeiro quadro (sem subir duas vezes)')

    existentes = {a['id']: a for a in d.get('animations', [])}
    existentes.update(novos)
    d['animations'] = list(existentes.values())
    json.dump(d, open(caminho_jogo, 'w'))
    print('clipes no arquivo final:', [a['id'] for a in d['animations']])
    print('OK', caminho_jogo)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
    separa_pernas_pulo(sys.argv[2])   # pulo armado: as pernas não cruzam
    if len(sys.argv) > 3:   # opcional: caminho do glTF da Quaternius, para o pulo sem arma
        pulo_sem_arma(sys.argv[3], sys.argv[2])
