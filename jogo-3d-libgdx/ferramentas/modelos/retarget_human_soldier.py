# Retarget de animações do pacote "Human Soldier Animations 2.0 FREE" (Kevin Iglesias, Unity Asset
# Store EULA: uso comercial livre, proibida a revenda dos arquivos) para o manequim do jogo.
#
# Origem: glTF combinado (exportar_human_soldier.py junta várias ações FBX num só arquivo), rig HumanM
# (ossos "B-*"), Y para cima, frente +Z (conferido: a perna oscila no eixo Z, não no X).
# Destino: g3dj do manequim (nós em cm; Armature com escala 0,01; frente +Z).
#
# Mesma técnica do retarget_quaternius.py (direção do osso até o filho ligado, repouso em A vs em T),
# com duas diferenças: o rig de origem só tem 2 ossos de coluna (Spine/Chest, não Spine2), e este script
# PRESERVA as animações do g3dj que não estão em CLIPES (ex.: Crouch, vindo da Quaternius) em vez de
# substituir a lista inteira.
#
# Uso (a partir da raiz de jogo-3d-libgdx):
#   python3 -I ferramentas/modelos/retarget_human_soldier.py <combo.gltf> <manequim_base.g3dj>
import json
import sys

import numpy as np

from retarget_quaternius import (
    FPS, ler_biblioteca, mundos_biblioteca, pais_de, ler_jogo, rot_pura, rotacao_entre, mat_quat,
)

# clipe do jogo -> nome da ação exportada (ver ferramentas/modelos/export_human_soldier.py)
CLIPES = [('Idle', 'HumanM@Idle01'), ('Walk', 'HumanM@Walk01_Forward'), ('Run', 'HumanM@Run01_Forward')]

# osso do jogo -> osso do rig HumanM. Lado: .L fica em +X, como LeftArm do jogo (conferido no rest).
# Sem Spine2: o rig de origem só tem Spine/Chest (2 segmentos); Spine2 fica sem par (passa a reto, ver main()).
OSSOS = {
    'Hips': 'B-hips', 'Spine': 'B-spine', 'Spine1': 'B-chest',
    'Neck': 'B-neck', 'Head': 'B-head',
    'LeftShoulder': 'B-shoulder.L', 'LeftArm': 'B-upperArm.L', 'LeftForeArm': 'B-forearm.L', 'LeftHand': 'B-hand.L',
    'RightShoulder': 'B-shoulder.R', 'RightUpperArm': 'B-upperArm.R', 'RightForeArm': 'B-forearm.R', 'RightHand': 'B-hand.R',
    'LeftUpperLeg': 'B-thigh.L', 'LeftLowerLeg': 'B-shin.L', 'LeftFoot': 'B-foot.L', 'LeftToeBase': 'B-toe.L',
    'RightUpperLeg': 'B-thigh.R', 'RightLowerLeg': 'B-shin.R', 'RightFoot': 'B-foot.R', 'RightToeBase': 'B-toe.R',
}
NO_QUADRIL = 'Hips'
IN_PLACE = True   # zera o deslocamento horizontal do quadril (o andar do jogo move o personagem)
# osso do jogo -> filho do jogo cuja direção define o osso (swing). Ossos fora daqui usam o delta.
FILHO = {
    'Hips': 'Spine', 'Spine': 'Spine1',
    # Ombros FORA do swing: a clavicula da biblioteca e horizontal; forcar a direcao do ombro para ela levanta
    # o braco para o lado. O ombro usa so o delta da animacao, sobre o repouso.
    'LeftArm': 'LeftForeArm', 'LeftForeArm': 'LeftHand',
    'RightUpperArm': 'RightForeArm', 'RightForeArm': 'RightHand',
    'LeftUpperLeg': 'LeftLowerLeg', 'LeftLowerLeg': 'LeftFoot', 'LeftFoot': 'LeftToeBase',
    'RightUpperLeg': 'RightLowerLeg', 'RightLowerLeg': 'RightFoot', 'RightFoot': 'RightToeBase',
}


def slerp(q0, q1, t):
    q0 = np.asarray(q0, float); q1 = np.asarray(q1, float)
    d = float(np.dot(q0, q1))
    if d < 0:
        q1 = -q1; d = -d
    if d > 0.9995:
        q = q0 + t * (q1 - q0)
        return q / np.linalg.norm(q)
    ang = np.arccos(np.clip(d, -1.0, 1.0))
    return (np.sin((1 - t) * ang) * q0 + np.sin(t * ang) * q1) / np.sin(ang)


def suaviza_picos(ossos_saida):
    """
    Troca por interpolação os quadros isolados cujo giro foge muito dos dois vizinhos (que ficam parecidos
    entre si): acontece quando a direção de um osso passa perto do oposto da direção de repouso do jogo (a
    "virada do menor caminho" não é contínua nesse ponto exato). Um quadro ruim no meio de 20 a 90 quadros
    não aparece sozinho na animação original: é um erro numérico deste retarget, não do clipe de origem.
    """
    for bone_id, ks in ossos_saida.items():
        for i in range(1, len(ks) - 1):
            q0, q1, q2 = np.array(ks[i - 1]['rotation']), np.array(ks[i]['rotation']), np.array(ks[i + 1]['rotation'])
            d01, d12, d02 = abs(np.dot(q0, q1)), abs(np.dot(q1, q2)), abs(np.dot(q0, q2))
            if d01 < 0.85 and d12 < 0.85 and d02 > 0.9:
                ks[i]['rotation'] = [float(v) for v in slerp(q0, q2, 0.5)]
                t0, t2 = np.array(ks[i - 1]['translation']), np.array(ks[i + 1]['translation'])
                ks[i]['translation'] = [float(v) for v in (t0 + t2) / 2.0]
                print('  corrigido pico isolado:', bone_id, 'quadro', i, '(%.0f ms)' % ks[i]['keytime'])


def main(caminho_lib, caminho_jogo):
    g, clipes_lib = ler_biblioteca(caminho_lib)
    d, nos = ler_jogo(caminho_jogo)
    pai_lib = pais_de(g['nodes'])
    idx_lib = {n.get('name'): i for i, n in enumerate(g['nodes']) if n.get('name')}
    idx_jogo = {n['id']: i for i, n in enumerate(nos)}

    # Repouso da biblioteca: o quadro 0 do Idle, NÃO os valores "sem animação" do nó. Este rig é todo
    # animado (nenhum osso tem uma pose de repouso própria no glTF); o valor "sem canal" do Blender é o
    # osso ainda no espaço Z-para-cima dele, antes da conversão para Y-para-cima do glTF — pegar isso
    # sem querer fura a conversão de eixos (a altura vaza para o eixo errado). O quadro 0 de um clipe
    # já sai correto (conferido: cada osso sobe do pé para a cabeça, como devia).
    rest_lib = mundos_biblioteca(g, pai_lib, clipes_lib[CLIPES[0][1]], 0.0)
    W_jogo = [None] * len(nos)

    def wj(i):
        if W_jogo[i] is None:
            W_jogo[i] = (wj(nos[i]['pai']) if nos[i]['pai'] is not None else np.eye(4)) @ nos[i]['local']
        return W_jogo[i]
    for i in range(len(nos)):
        wj(i)

    s_alt = W_jogo[idx_jogo['Hips']][1, 3] / rest_lib[idx_lib[OSSOS['Hips']]][1, 3]
    print('escala de altura (jogo / biblioteca):', round(float(s_alt), 4))

    ligados = [(j, lib) for j, lib in OSSOS.items() if j in idx_jogo and lib in idx_lib]
    faltam = [j for j in OSSOS if j not in idx_jogo or OSSOS[j] not in idx_lib]
    if faltam:
        print('AVISO: ossos sem par (ficam no repouso):', faltam)
    print('ossos ligados:', len(ligados), '(Spine2 fica sem clipe: o rig de origem só tem 2 segmentos de coluna)')

    animacoes_novas = {}
    resumo = []
    for nome_jogo, nome_lib in CLIPES:
        canais = clipes_lib[nome_lib]
        dur = max(max(par[0][-1] for par in c.values()) for c in canais.values())
        n_quadros = int(round(dur * FPS)) + 1
        ossos_saida = {}
        for q in range(n_quadros):
            t = min(q / FPS, dur)
            Wl = mundos_biblioteca(g, pai_lib, canais, t)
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
                        cj = idx_jogo[FILHO[nome]]
                        cb = idx_lib[OSSOS[FILHO[nome]]]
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
                        dT = Wl[ib][:3, 3] - rest_lib[ib][:3, 3]
                        if IN_PLACE:
                            dT = np.array([0.0, dT[1], 0.0])
                        dT = dT * s_alt
                        t_loc = t_loc + (np.linalg.inv(rot_pai) @ dT) * 100.0
                    locais_des[nome] = (t_loc, mat_quat(loc_R))
                else:
                    rot_des[j] = rot_pai @ rest_loc_R
            for nome, (t_loc, q_loc) in locais_des.items():
                ossos_saida.setdefault(nome, []).append({'keytime': round(t * 1000.0, 3),
                                                         'translation': [float(v) for v in t_loc],
                                                         'rotation': [float(v) for v in q_loc]})
        suaviza_picos(ossos_saida)
        animacoes_novas[nome_jogo] = {'id': nome_jogo, 'bones': [{'boneId': k, 'keyframes': v} for k, v in ossos_saida.items()]}
        resumo.append((nome_jogo, dur, n_quadros, len(ossos_saida)))

    # Troca só os clipes de CLIPES; os outros (ex.: Crouch, da Quaternius) ficam como estavam.
    existentes = {a['id']: a for a in d.get('animations', [])}
    existentes.update(animacoes_novas)
    d['animations'] = list(existentes.values())
    json.dump(d, open(caminho_jogo, 'w'))
    for r in resumo:
        print('clipe %-7s duração %.2f s, %d quadros, %d ossos' % r)
    print('clipes no arquivo final:', [a['id'] for a in d['animations']])
    print('OK', caminho_jogo)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
