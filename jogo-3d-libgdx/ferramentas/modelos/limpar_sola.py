# Remove da malha de origem os triângulos longos encostados no chão (a sola plana da base), que viram espinhos
# depois da redução. Uso: python3 limpar_sola.py entrada.g3dj saida.g3dj
import json, sys
import numpy as np

def main(entrada, saida, altura_max=0.08, aresta_max=0.08):
    d = json.load(open(entrada))
    antes = depois = 0
    for m in d.get('meshes', []):
        att = m['attributes']
        size = {'POSITION': 3, 'NORMAL': 3, 'TEXCOORD0': 2, 'BLENDWEIGHT0': 2, 'BLENDWEIGHT1': 2, 'BLENDWEIGHT2': 2, 'BLENDWEIGHT3': 2}
        stride = sum(size[a] for a in att)
        V = np.array(m['vertices'], float).reshape(-1, stride)
        P = V[:, :3]
        for p in m['parts']:
            T = np.array(p['indices'], int).reshape(-1, 3)
            antes += len(T)
            e = np.stack([np.linalg.norm(P[T[:, i]] - P[T[:, (i + 1) % 3]], axis=1) for i in range(3)], 1).max(1)
            c = P[T].mean(1)
            ruim = (e > aresta_max) & (c[:, 1] < altura_max)
            p['indices'] = T[~ruim].reshape(-1).tolist()
            depois += int((~ruim).sum())
    json.dump(d, open(saida, 'w'))
    print(f'triângulos: {antes} -> {depois} (sola removida)')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
