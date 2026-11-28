# Lê um FBX estático (sem esqueleto), com a biblioteca ufbx, e escreve o JSON intermediário do dump_any.
# Uso: python3 dump_fbx.py entrada.fbx saida.json [altura]
# Espaço do jogo: Y para cima, metros, pés em y = 0, centrado em x e z.
import json, os, sys
import numpy as np
import ufbx

def eixo(v):
    # O FBX do Blender vem com Z para cima: (x, y, z) -> (x, z, -y) para Y para cima (como no jogo)
    return [v.x, v.z, -v.y]

def main(entrada, saida, altura=1.73):
    sc = ufbx.load_file(entrada)
    data = {'objects': [], 'bones': {}, 'pieces': {}, 'materials': {}, 'textures': {}}
    # Normalização (mesmo critério do dump_glb)
    allp = []
    for m in sc.meshes:
        allp.append(np.array([eixo(v) for v in m.vertex_position.values], float))
    P = np.vstack(allp)
    mn, mx = P.min(0), P.max(0)
    s = altura / (mx[1] - mn[1])
    t = np.array([-(mn[0] + mx[0]) / 2 * s, -mn[1] * s, -(mn[2] + mx[2]) / 2 * s])
    for mi, m in enumerate(sc.meshes):
        pos = np.array([eixo(v) for v in m.vertex_position.values], float) * s + t
        nrm = np.array([eixo(v) for v in m.vertex_normal.values], float) if m.vertex_normal.exists else np.tile([0, 1, 0], (len(pos), 1)).astype(float)
        uvs = np.array([[v.x, v.y] for v in m.vertex_uv.values], float) if m.vertex_uv.exists else np.zeros((len(pos), 2))
        pidx = np.array(m.vertex_position.indices, int)
        nidx = np.array(m.vertex_normal.indices, int) if m.vertex_normal.exists else np.zeros(len(pidx), int)
        uidx = np.array(m.vertex_uv.indices, int) if m.vertex_uv.exists else np.zeros(len(pidx), int)
        # Cada face é um triângulo (confirmado: faces == triângulos)
        vid_of = {}; verts = []; wts = []
        def vid(pi, ni, ui):
            key = (pi, ni, ui)
            if key not in vid_of:
                vid_of[key] = len(verts)
                verts.append(pos[pi].tolist())
                wts.append([])
            return vid_of[key]
        tris = []
        mat_name = sc.materials[0].name if sc.materials else 'homem'
        base = [0.7, 0.7, 0.7]   # cor da pele é definida depois, no material
        data['materials'][mat_name] = base
        nf = m.num_triangles
        ci = np.array(m.vertex_indices, int)
        for f in range(nf):
            corners = []
            for k in range(3):
                c = f * 3 + k
                v = vid(pidx[c], nidx[c], uidx[c])
                uu, vv = uvs[uidx[c]]
                nn = nrm[nidx[c]]
                corners.append([v, float(uu), float(1.0 - vv), float(nn[0]), float(nn[1]), float(nn[2])])
            tris.append([corners, mat_name])
        data['objects'].append({'name': f'homem_{mi}', 'kind': 'piece', 'armature': None,
                                'verts': verts, 'weights': [[] for _ in verts], 'tris': tris})
    with open(saida, 'w') as f:
        json.dump(data, f)
    print('OBJETOS', len(data['objects']), 'VERTICES', sum(len(o['verts']) for o in data['objects']),
          'TRIS', sum(len(o['tris']) for o in data['objects']), 'ESCALA', s, 'ALTURA_ORIG', mx[1] - mn[1])

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 1.73)
    sys.stdout.flush()
    os._exit(0)   # a biblioteca ufbx falha ao liberar memória no fim do processo; o arquivo já foi gravado
