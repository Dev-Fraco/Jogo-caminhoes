# Calcula as posições do esqueleto completo (padrão Mixamo, com os ossos dos dedos) para o personagem,
# a partir das posições dos ossos do corpo que já existem no sem_limites.g3dj e das proporções do
# esqueleto Mixamo de referência (mixamo_template.json: hierarquia e posição de repouso de um export
# Mixamo real de 65 ossos, com dedos de 4 segmentos cada).
#
# Os 25 ossos do corpo (Hips...RightToe_End) são copiados como já estão (já corretos e testados: braço no
# ângulo certo, pés no chão). Só os 40 ossos de dedo são novos: a posição de cada um vem da proporção do
# Mixamo (direção e distância ao osso da mão, no referencial da própria mão), escalada pela altura do
# personagem e reorientada para a direção real do antebraço->mão dele (que não é a mesma do template).
#
# Saída: esqueleto_completo.json = {"pos": {osso: [x,y,z] em metros}, "pai": {osso: osso_pai ou null}}
#
# Uso: python3 -I calcular_esqueleto_mixamo.py <sem_limites.g3dj> <mixamo_template.json> <saida.json>
import json
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('/', 1)[0])
from retarget_quaternius import trs

ALTURA_PERSONAGEM = 1.80   # m (o personagem é escalado para essa altura na conversão)

PAI_CORPO = {
    'Hips': None, 'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck', 'HeadTop_End': 'Head',
    'RightShoulder': 'Spine2', 'RightUpperArm': 'RightShoulder', 'RightForeArm': 'RightUpperArm', 'RightHand': 'RightForeArm',
    'LeftShoulder': 'Spine2', 'LeftArm': 'LeftShoulder', 'LeftForeArm': 'LeftArm', 'LeftHand': 'LeftForeArm',
    'RightUpperLeg': 'Hips', 'RightLowerLeg': 'RightUpperLeg', 'RightFoot': 'RightLowerLeg', 'RightToeBase': 'RightFoot', 'RightToe_End': 'RightToeBase',
    'LeftUpperLeg': 'Hips', 'LeftLowerLeg': 'LeftUpperLeg', 'LeftFoot': 'LeftLowerLeg', 'LeftToeBase': 'LeftFoot', 'LeftToe_End': 'LeftToeBase',
}
DEDOS = ['Thumb1', 'Thumb2', 'Thumb3', 'Thumb4', 'Index1', 'Index2', 'Index3', 'Index4',
         'Middle1', 'Middle2', 'Middle3', 'Middle4', 'Ring1', 'Ring2', 'Ring3', 'Ring4',
         'Pinky1', 'Pinky2', 'Pinky3', 'Pinky4']


def bones_do_jogo(caminho_g3dj):
    """Posição (mundo, metros) de cada osso do corpo que já existe no g3dj."""
    d = json.load(open(caminho_g3dj))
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
    W = [None] * len(nos)

    def w(i):
        if W[i] is None:
            n = nos[i]
            W[i] = (w(n['pai']) if n['pai'] is not None else np.eye(4)) @ trs(n['t'], n['r'], n['s'])
        return W[i]
    for i in range(len(nos)):
        w(i)
    return {k: w(idx[k])[:3, 3] for k in PAI_CORPO if k in idx}


def frame(fwd):
    """Referencial local (X=frente, Y=normal da palma, Z=lateral) para uma direção 'frente' qualquer."""
    fwd = fwd / np.linalg.norm(fwd)
    up = np.array([0.0, 1.0, 0.0])
    lateral = np.cross(up, fwd)
    if np.linalg.norm(lateral) < 1e-6:
        lateral = np.array([1.0, 0.0, 0.0])
    lateral /= np.linalg.norm(lateral)
    perp = np.cross(fwd, lateral)
    return np.stack([fwd, perp, lateral], axis=1)


def main(caminho_g3dj, caminho_template, saida):
    corpo = bones_do_jogo(caminho_g3dj)
    tpl = json.load(open(caminho_template))
    altura_template = np.array(tpl['mixamorig:HeadTop_End']['head'])[1] / 100.0
    escala = ALTURA_PERSONAGEM / altura_template
    print('escala (altura do personagem / altura do template):', round(float(escala), 4))

    pos = {k: v.tolist() for k, v in corpo.items()}
    pai = dict(PAI_CORPO)
    for lado_tpl, lado_jogo in (('Right', 'Right'), ('Left', 'Left')):
        hand_tpl = np.array(tpl['mixamorig:%sHand' % lado_tpl]['head']) / 100.0
        forearm_tpl = np.array(tpl['mixamorig:%sForeArm' % lado_tpl]['head']) / 100.0
        F_tpl = frame(hand_tpl - forearm_tpl)
        chave_hand = 'RightHand' if lado_jogo == 'Right' else 'LeftHand'
        chave_forearm = 'RightForeArm' if lado_jogo == 'Right' else 'LeftForeArm'
        hand_jogo = corpo[chave_hand]
        forearm_jogo = corpo[chave_forearm]
        F_jogo = frame(hand_jogo - forearm_jogo)
        for nome in DEDOS:
            tb = tpl['mixamorig:%sHand%s' % (lado_tpl, nome)]
            head_tpl = np.array(tb['head']) / 100.0
            local = F_tpl.T @ (head_tpl - hand_tpl)
            head_jogo = hand_jogo + F_jogo @ local * escala
            nome_final = '%sHand%s' % (lado_jogo, nome)
            pos[nome_final] = head_jogo.tolist()
            num = int(nome[-1])
            pai[nome_final] = chave_hand if num == 1 else '%sHand%s%d' % (lado_jogo, nome[:-1], num - 1)

    faltam = [k for k in pai if k not in pos]
    if faltam:
        print('AVISO: ossos sem posição (não estavam no g3dj):', faltam)
    json.dump({'pos': pos, 'pai': pai}, open(saida, 'w'))
    print('ossos no esqueleto completo:', len(pai))
    print('OK', saida)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3])
