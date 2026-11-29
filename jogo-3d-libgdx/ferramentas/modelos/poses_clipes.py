# Posições das juntas do manequim em quadros-chave dos clipes (cinemática direta do g3dj), em metros.
# Usado para a evidência visual dos clipes (render_poses.py). Não altera nenhum arquivo.
# Uso: python3 -I poses_clipes.py <manequim_base.g3dj> <saida.json>
import json, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from retarget_quaternius import trs

# juntas desenhadas e a ligação pai -> filho (nomes do jogo)
LIGACOES = [
    ('Hips', 'Spine'), ('Spine', 'Spine1'), ('Spine1', 'Spine2'), ('Spine2', 'Neck'), ('Neck', 'Head'),
    ('Spine2', 'LeftShoulder'), ('LeftShoulder', 'LeftArm'), ('LeftArm', 'LeftForeArm'), ('LeftForeArm', 'LeftHand'),
    ('Spine2', 'RightShoulder'), ('RightShoulder', 'RightUpperArm'), ('RightUpperArm', 'RightForeArm'), ('RightForeArm', 'RightHand'),
    ('Hips', 'LeftUpperLeg'), ('LeftUpperLeg', 'LeftLowerLeg'), ('LeftLowerLeg', 'LeftFoot'),
    ('Hips', 'RightUpperLeg'), ('RightUpperLeg', 'RightLowerLeg'), ('RightLowerLeg', 'RightFoot'),
]
JUNTAS = sorted({a for a, _ in LIGACOES} | {b for _, b in LIGACOES})

# quadros desenhados: (clipe, tempo em segundos, rótulo)
QUADROS = [
    ('Idle', 0.0, 'Idle 0,00 s'), ('Idle', 1.20, 'Idle 1,20 s'),
    ('Walk', 0.0, 'Andar 0,00 s'), ('Walk', 0.33, 'Andar 0,33 s'), ('Walk', 0.67, 'Andar 0,67 s'),
    ('Run', 0.0, 'Correr 0,00 s'), ('Run', 0.46, 'Correr 0,46 s'),
    ('Crouch', 0.0, 'Agachar 0,00 s'),
]


def quadro(d, nome, t):
    """Pose do clipe no quadro mais próximo do tempo t (segundos)."""
    clip = [c for c in d['animations'] if c['id'] == nome][0]
    ms = t * 1000.0
    pose = {}
    for b in clip['bones']:
        ks = b['keyframes']
        k = min(ks, key=lambda x: abs(x['keytime'] - ms))
        pose[b['boneId']] = k
    return pose


def juntas_em(d, pose):
    nos = []

    def visita(n, pai):
        i = len(nos)
        k = pose.get(n['id'])
        t = np.array(k['translation'] if k and 'translation' in k else n.get('translation', [0, 0, 0]), float)
        r = np.array(k['rotation'] if k else n.get('rotation', [0, 0, 0, 1]), float)
        s = np.array(n.get('scale', [1, 1, 1]), float)
        nos.append({'id': n['id'], 'pai': pai, 'M': trs(t, r, s)})
        for c in n.get('children', []):
            visita(c, i)
    for n in d['nodes']:
        visita(n, None)
    W = [None] * len(nos)

    def w(i):
        if W[i] is None:
            W[i] = (w(nos[i]['pai']) if nos[i]['pai'] is not None else np.eye(4)) @ nos[i]['M']
        return W[i]
    for i in range(len(nos)):
        w(i)
    return {nos[i]['id']: [float(v) for v in W[i][:3, 3]] for i in range(len(nos)) if nos[i]['id'] in JUNTAS}


def main(caminho, saida):
    d = json.load(open(caminho))
    poses = []
    for nome, t, rotulo in QUADROS:
        pose = quadro(d, nome, t)
        poses.append({'rotulo': rotulo, 'juntas': juntas_em(d, pose)})
    json.dump({'ligacoes': LIGACOES, 'poses': poses}, open(saida, 'w'))
    print('OK', saida, len(poses), 'poses')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
