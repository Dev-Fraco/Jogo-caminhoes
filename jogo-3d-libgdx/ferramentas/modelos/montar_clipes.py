# Monta os clipes do personagem a partir dos retargets do Mixamo (retarget_agachar.py) e grava um g3dj com eles.
# Uso: python3 montar_clipes.py jake_entrada.g3dj saida.g3dj clipe=arquivo.json [clipe=arquivo.json ...]
# Clipe "AndarAgachado" é derivado: andar (Walk) + a diferença entre a pose agachada segurada e o repouso.
import json, sys
import numpy as np

def qmul(a, b):   # quaternions [x, y, z, w]
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw*bx + ax*bw + ay*bz - az*by, aw*by - ax*bz + ay*bw + az*bx,
                     aw*bz + ax*by - ay*bx + az*bw, aw*bw - ax*bx - ay*by - az*bz])

def qinv(q):
    x, y, z, w = q; n = x*x + y*y + z*z + w*w
    return np.array([-x, -y, -z, w]) / n

def normalizar(q):
    return q / np.linalg.norm(q)

CROUCH_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'LeftUpperLeg', 'RightUpperLeg', 'LeftLowerLeg', 'RightLowerLeg']

def clipe_de_retarget(caminho):
    d = json.load(open(caminho))
    return {b['boneId']: b['keyframes'] for b in d['bones']}

def repousos(jake):
    rest = {}
    def walk(n):
        rest[n['id']] = (np.array(n.get('rotation', [0, 0, 0, 1]), float), np.array(n.get('translation', [0, 0, 0]), float))
        for c in n.get('children', []): walk(c)
    for n in jake['nodes']: walk(n)
    return rest

# Agachar por código do jogo (Character.applyPoses): deslocamento em torno do eixo X de cada osso, em graus.
# Usado como base do andar agachado: mesmo sentido e mesmos valores, aplicados sobre o clipe de andar.
POSE_AGACHADA = {'Hips': -25.0, 'Spine': 10.0, 'LeftUpperLeg': 62.0, 'RightUpperLeg': 62.0,
                 'LeftLowerLeg': -70.0, 'RightLowerLeg': -70.0}

HIP_DESCIDA_CM = -25.0

def quat_eixo_x(graus):
    a = np.radians(graus) / 2.0
    return np.array([np.sin(a), 0.0, 0.0, np.cos(a)])

def clipe_andar_agachado(walk, _hold, _rest):
    out = {}
    for osso, quadros in walk.items():
        if osso in POSE_AGACHADA:
            Rx = quat_eixo_x(POSE_AGACHADA[osso])
            novos = []
            for k in quadros:
                q = normalizar(qmul(Rx, np.array(k['rotation'])))     # Rx à esquerda, como o jogo faz
                t = list(k['translation'])
                if osso == 'Hips':
                    t[1] += HIP_DESCIDA_CM   # quadril mais baixo (unidades do Jake: cm)
                novos.append({'keytime': k['keytime'], 'rotation': [float(x) for x in q],
                              'translation': t})
            out[osso] = novos
        else:
            out[osso] = quadros
    return out

def para_animacao(nome, bones):
    return {'id': nome, 'bones': [{'boneId': b, 'keyframes': ks} for b, ks in bones.items()]}

if __name__ == '__main__':
    entrada, saida = sys.argv[1], sys.argv[2]
    jake = json.load(open(entrada))
    arquivos = dict(a.split('=', 1) for a in sys.argv[3:])
    anims = {}
    for nome, arq in arquivos.items():
        if nome in ('AndarAgachado', 'hold'):   # 'hold' é só a pose de referência; o outro é derivado
            continue
        anims[nome] = clipe_de_retarget(arq)
    if 'Walk' in anims and 'hold' in arquivos:
        anims['AndarAgachado'] = clipe_andar_agachado(anims['Walk'], None, None)
    novas = [para_animacao(n, b) for n, b in anims.items()]
    existentes = [a for a in jake['animations'] if a['id'] not in anims]
    jake['animations'] = existentes + novas
    json.dump(jake, open(saida, 'w'))
    print('clipes:', [a['id'] for a in jake['animations']])
