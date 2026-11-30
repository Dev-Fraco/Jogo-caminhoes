# Reconstrói o esqueleto do personagem (sem_limites.g3dj) do zero, no padrão Mixamo completo: todos os
# ossos do corpo que já existiam (Hips…Toe_End) MAIS os 40 ossos dos dedos (polegar a mindinho, 4
# segmentos cada, como o Mixamo exporta), que o personagem não tinha (só "LeftHandEnd"/"RightHandEnd",
# marcadores sem osso de verdade).
#
# A malha e a pose de repouso não mudam (já são as corretas, com os braços no ângulo certo). O que muda:
#   1) a árvore de ossos (Armature): ganha os 40 ossos de dedo, nas posições calculadas por
#      calcular_esqueleto.py (proporção do Mixamo, escalada para o tamanho da mão do personagem);
#   2) o peso de cada vértice: recalculado pela distância ao osso mais próximo (mesmo método do
#      --refazer-pesos do personagem_glb_para_g3dj.py), agora cobrindo os 65 ossos, não só os 27 do corpo.
#      Tentei o peso automático do Blender (heat diffusion) primeiro: falhou (a malha tem várias peças
#      soltas — jaqueta, calça, pele, sapato — e a difusão não atravessa entre peças desconectadas).
#
# Uso: python3 -I reconstruir_esqueleto.py <sem_limites.g3dj> <esqueleto_completo.json>
import json
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('/', 1)[0])
from personagem_glb_para_g3dj import segmentos_dos_ossos, dist_segmento, SIGMA
from retarget_quaternius import trs


def main(caminho_jogo, caminho_esqueleto):
    esq = json.load(open(caminho_esqueleto))
    pos_m, pai = {k: np.array(v, float) for k, v in esq['pos'].items()}, esq['pai']
    nomes = list(pai.keys())
    filhos = {}
    for b, p in pai.items():
        if p is not None:
            filhos.setdefault(p, []).append(b)
    raizes = [n for n in nomes if pai[n] is None]

    d = json.load(open(caminho_jogo))

    def no_osso(nome):
        p = pai[nome]
        t = (pos_m[nome] - pos_m[p]) * 100.0 if p else pos_m[nome] * 100.0
        n = {'id': nome, 'translation': [float(v) for v in t], 'rotation': [0, 0, 0, 1], 'scale': [1, 1, 1]}
        if nome in filhos:
            n['children'] = [no_osso(c) for c in filhos[nome]]
        return n

    # O g3dj tem dois nós de topo: "Armature" (só os ossos) e "character" (a malha). Troca só o Armature.
    assert [n['id'] for n in d['nodes']] == ['Armature', 'character'], 'estrutura inesperada: %s' % [n['id'] for n in d['nodes']]
    char = d['nodes'][1]
    armature = {'id': 'Armature', 'translation': [0, 0, 0], 'rotation': [0, 0, 0, 1],
                'scale': [0.01, 0.01, 0.01], 'children': [no_osso(r) for r in raizes]}
    d['nodes'] = [armature, char]

    # ---------- pesos por proximidade, para os 65 ossos ----------
    m = d['meshes'][0]
    nf = {'POSITION': 3, 'NORMAL': 3, 'TEXCOORD0': 2, 'BLENDWEIGHT0': 2, 'BLENDWEIGHT1': 2, 'BLENDWEIGHT2': 2, 'BLENDWEIGHT3': 2}
    stride = sum(nf[a] for a in m['attributes'])
    V = np.array(m['vertices'], float).reshape(-1, stride)
    P = V[:, :3]

    # As mãos ficam perto do quadril na pose de repouso: a DISTÂNCIA crua não separa bem "é a mão" de
    # "é a calça que por acaso está perto" (testado: vazava peso de dedo para a cintura). A malha, porém,
    # já vem em PEDAÇOS DESCONECTADOS (jaqueta, calça, mão/luva, sapato — é por isso que o peso automático
    # do Blender falhou, ver docstring do arquivo). Isso dá uma fronteira exata: achar o pedaço (grupo de
    # vértices ligados por aresta) que contém a mão, e só ELE compete com os ossos de dedo.
    tris = [tuple(t) for p in m['parts'] for t in zip(p['indices'][0::3], p['indices'][1::3], p['indices'][2::3])]
    vizinhos = [set() for _ in range(len(P))]
    for a, b, c in tris:
        vizinhos[a] |= {b, c}
        vizinhos[b] |= {a, c}
        vizinhos[c] |= {a, b}
    pedaco = -np.ones(len(P), dtype=int)
    atual = 0
    for inicio in range(len(P)):
        if pedaco[inicio] >= 0 or not vizinhos[inicio]:
            continue
        pilha = [inicio]
        pedaco[inicio] = atual
        while pilha:
            v = pilha.pop()
            for w_ in vizinhos[v]:
                if pedaco[w_] < 0:
                    pedaco[w_] = atual
                    pilha.append(w_)
        atual += 1
    print('pedaços desconectados na malha:', atual)

    DEDOS = [n for n in nomes if any(k in n for k in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'))]
    CORPO = [n for n in nomes if n not in DEDOS]

    # A mão/luva é feita de VÁRIOS pedaços pequenos (cada dedo curvado é um pedaço à parte) perto do osso
    # Hand — mas a perna e o tronco também têm ALGUM vértice ali perto por coincidência (a malha é bem
    # fragmentada: 268 pedaços no total). A diferença: um pedaço da mão fica INTEIRO perto do osso Hand;
    # um pedaço de perna/tronco que só encosta ali tem o resto bem longe. Por isso o critério usa o pedaço
    # inteiro (todo vértice dele perto do osso), não só um vértice.
    RAIO_MAO = 0.15
    pedacos_mao = set()
    for lado in ('Left', 'Right'):
        d0 = np.linalg.norm(P - pos_m[lado + 'Hand'], axis=1)
        for pc in set(pedaco[d0 < RAIO_MAO]) - {-1}:
            if d0[pedaco == pc].max() < RAIO_MAO:   # o pedaço TODO fica perto (não é perna/tronco de passagem)
                pedacos_mao.add(int(pc))
    perto_mao = np.isin(pedaco, list(pedacos_mao)) if pedacos_mao else np.zeros(len(P), dtype=bool)
    print('vértices no(s) pedaço(s) da mão:', int(perto_mao.sum()), 'de', len(P), '(%d pedaços)' % len(pedacos_mao))

    idx_osso = {nome: i for i, nome in enumerate(nomes)}
    J = np.zeros((len(P), 4), dtype=int)
    Wtop = np.zeros((len(P), 4))

    def pesa(mascara, lista_ossos):
        segs = segmentos_dos_ossos(lista_ossos, pos_m, pai, filhos)
        ossos = sorted(segs)
        Pm = P[mascara]
        D = np.stack([np.min([dist_segmento(Pm, a, b) for a, b in segs[nome]], axis=0) for nome in ossos], axis=1)
        W = np.exp(-(D / SIGMA) ** 2)
        melhor = D.argmin(1)
        W[np.arange(len(Pm)), melhor] = np.maximum(W[np.arange(len(Pm)), melhor], 1e-6)
        ordem = np.argsort(-W, axis=1)[:, :4]
        Wsel = np.take_along_axis(W, ordem, 1)
        Wsel /= Wsel.sum(1, keepdims=True)
        Jsel = np.array([[idx_osso[ossos[j]] for j in linha] for linha in ordem])
        J[mascara] = Jsel
        Wtop[mascara] = Wsel
        print('  %d vértices, %d ossos candidatos' % (mascara.sum(), len(ossos)))

    print('mão (dedos competem):')
    pesa(perto_mao, DEDOS + ['LeftHand', 'RightHand', 'LeftForeArm', 'RightForeArm'])
    print('resto do corpo (sem dedos):')
    pesa(~perto_mao, CORPO)

    for i in range(len(V)):
        for c in range(4):
            V[i, 8 + 2 * c] = J[i, c]
            V[i, 8 + 2 * c + 1] = Wtop[i, c]
    m['vertices'] = [float(x) for r in V for x in r]

    # ---------- bind: cada parte da malha passa a referenciar os 65 ossos, na ordem de 'nomes' ----------
    ossos_bind = [{'node': nome, 'translation': [float(v) for v in pos_m[nome]],
                   'rotation': [0, 0, 0, 1], 'scale': [0.01, 0.01, 0.01]} for nome in nomes]
    for part in char['parts']:
        part['bones'] = ossos_bind

    json.dump(d, open(caminho_jogo, 'w'))
    print('ossos no esqueleto final:', len(nomes))
    print('OK', caminho_jogo)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
