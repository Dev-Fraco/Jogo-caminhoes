# Reduz os triângulos de um .g3dj mantendo as partes (materiais), os pesos dos ossos e a pose.
# Uso: python3 decimar.py entrada.g3dj saida.g3dj fracao_mantida [minimo_triangulos]
#   fracao_mantida: parte dos triângulos que fica em cada malha (ex.: 0.25 = 25%)
#   minimo_triangulos: nunca abaixo disso por malha (peças pequenas continuam legíveis)
# Cada parte é simplificada com fast_simplification; cada vértice novo copia peso, UV e posição do
# vértice original mais próximo (os pesos continuam certos porque a malha não muda de lugar).
import json, sys
import numpy as np
import fast_simplification
import trimesh
from scipy.spatial import cKDTree

TAM = {'POSITION': 3, 'NORMAL': 3, 'TEXCOORD': 2, 'COLOR': 4, 'BLENDWEIGHT': 2, 'TANGENT': 4, 'BINORMAL': 3}

def tamanho(attr):
    for k, v in TAM.items():
        if attr.startswith(k): return v
    raise ValueError('atributo desconhecido ' + attr)

AGG = 7   # agressividade do simplificador (7 = padrão; menor = mais cuidadoso, menos triângulos removidos por passo)

def reduzir_malha(mesh, manter, minimo):
    attrs = mesh['attributes']
    sizes = [tamanho(a) for a in attrs]
    stride = sum(sizes)
    off = np.cumsum([0] + sizes[:-1])
    verts = np.array(mesh['vertices'], float).reshape(-1, stride)
    total = sum(len(p['indices']) // 3 for p in mesh['parts'])
    alvo = max(minimo, int(total * manter))   # triângulos que ficam nesta malha
    novos = []; partes = []; base = 0
    for p in mesh['parts']:
        idx = np.array(p['indices'], int).reshape(-1, 3)
        usados = np.unique(idx)
        mapa = -np.ones(len(verts), int); mapa[usados] = np.arange(len(usados))
        P = verts[usados]; T = mapa[idx]
        pos = P[:, :3]
        n_tri = len(T)
        if n_tri > 0 and alvo < total:
            # Solda os vértices de mesma posição (costuras de UV e de normal) antes de simplificar. Sem isso, o
            # simplificador trata cada costura como borda e abre buracos na malha.
            _, rep, inv = np.unique(np.round(pos, 6), axis=0, return_index=True, return_inverse=True)
            inv = inv.ravel()
            pos_w = pos[rep]
            T_w = inv[T]
            # triângulos que ficaram com dois vértices iguais depois de soldar são descartados
            ok = (T_w[:, 0] != T_w[:, 1]) & (T_w[:, 1] != T_w[:, 2]) & (T_w[:, 0] != T_w[:, 2])
            T_w = T_w[ok]
            fracao = max(0.0, min(0.99, 1.0 - (alvo * n_tri / total) / n_tri))
            pts, tris = fast_simplification.simplify(pos_w, T_w, target_reduction=fracao, agg=AGG)
        else:
            pts, tris = pos, T
        _, nn = cKDTree(pos).query(pts)
        Q = P[nn].copy()
        Q[:, :3] = pts
        # normais recalculadas na malha nova (são aproximadas, mas acompanham a forma)
        m = trimesh.Trimesh(vertices=pts, faces=tris, process=False)
        nrm = np.array(m.vertex_normals)
        if 'NORMAL' in attrs:
            i = attrs.index('NORMAL'); Q[:, off[i]:off[i] + 3] = nrm
        novos.append(Q); partes.append(tris + base); base += len(pts)
    V = np.vstack(novos)
    mesh['vertices'] = V.reshape(-1).tolist()
    for p, t in zip(mesh['parts'], partes):
        p['indices'] = t.reshape(-1).tolist()
    return sum(len(t) for t in partes)

def main(entrada, saida, manter, minimo=1500):
    d = json.load(open(entrada))
    antes = depois = 0
    for m in d.get('meshes', []):
        if 'POSITION' not in ''.join(m['attributes']) and not any(a.startswith('POSITION') for a in m['attributes']):
            continue
        antes += sum(len(p['indices']) // 3 for p in m['parts'])
        depois += reduzir_malha(m, manter, minimo)
    json.dump(d, open(saida, 'w'))
    print(f'triângulos: {antes} -> {depois}')

if __name__ == '__main__':
    import os
    AGG = int(os.environ.get('AGG', AGG))
    main(sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 1500)
