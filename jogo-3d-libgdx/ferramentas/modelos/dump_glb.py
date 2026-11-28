# Lê um GLB (com esqueleto) e escreve o mesmo JSON intermediário que o dump_any.py (Blender) gera, sem Blender.
# Uso: python3 dump_glb.py entrada.glb saida.json
# Espaço do jogo: Y para cima, metros, pés em y = 0, 1,73 m de altura, centrado em x e z.
import json, struct, sys
import numpy as np

HEIGHT = 1.73
TYPES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}

def lerglb(path):
    b = open(path, 'rb').read()
    magic, ver, length = struct.unpack('<4sII', b[:12])
    assert magic == b'glTF' and ver == 2, 'não é um GLB 2.0'
    off = 12; j = None; bin_ = None
    while off < length:
        clen, ctype = struct.unpack('<I4s', b[off:off + 8]); data = b[off + 8: off + 8 + clen]
        if ctype == b'JSON': j = json.loads(data)
        elif ctype == b'BIN\x00': bin_ = data
        off += 8 + clen
    return j, bin_

def acc(j, bin_, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    n = TYPES[a['type']]; dt = np.dtype(CT[a['componentType']]).newbyteorder('<')
    stride = bv.get('byteStride', n * dt.itemsize)
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    raw = np.frombuffer(bin_, dtype=np.uint8, count=bv['byteLength'] + 0 if False else len(bin_) - base, offset=base)
    out = np.zeros((a['count'], n), dtype=np.float64)
    for k in range(a['count']):
        chunk = raw[k * stride: k * stride + n * dt.itemsize].view(dt)
        out[k] = chunk
    if a.get('normalized') and a['componentType'] in (5121, 5123):
        out = out / (255.0 if a['componentType'] == 5121 else 65535.0)
    return out.reshape(a['count'], n) if n > 1 else out.reshape(a['count'])

def main(entrada, saida, altura=HEIGHT):
    j, bin_ = lerglb(entrada)
    skin = j['skins'][0]
    joints = skin['joints']
    nomes = [j['nodes'][i].get('name', f'j{i}') for i in joints]
    ibm = acc(j, bin_, skin['inverseBindMatrices']).reshape(len(joints), 4, 4).transpose(0, 2, 1)   # coluna-maior -> matriz
    F = [np.linalg.inv(ibm[k]) for k in range(len(joints))]          # repouso de cada osso (mesh space)

    # Normalização: altura 1,73 m, pés em y=0, centrado em x e z (mesmo critério do dump_any)
    allp = []
    for m in j['meshes']:
        for p in m['primitives']:
            allp.append(acc(j, bin_, p['attributes']['POSITION']))
    P = np.vstack(allp)
    mn, mx = P.min(0), P.max(0)
    s = altura / (mx[1] - mn[1])
    t = np.array([-(mn[0] + mx[0]) / 2 * s, -mn[1] * s, -(mn[2] + mx[2]) / 2 * s])
    C = np.eye(4); C[:3, :3] *= s; C[:3, 3] = t

    data = {'objects': [], 'bones': {}, 'pieces': {}, 'materials': {}, 'textures': {}}
    arm = {}
    for k, n in enumerate(nomes):
        M = C @ F[k]
        arm[n] = [list(map(float, r)) for r in M]
    data['bones']['mh'] = {'bones': arm, 'parents': {}}

    mat_names = [mt.get('name', f'mat{i}') for i, mt in enumerate(j.get('materials', []))]
    for mi, mt in enumerate(j.get('materials', [])):
        c = mt.get('pbrMetallicRoughness', {}).get('baseColorFactor', [0.7, 0.7, 0.7, 1])
        data['materials'][mat_names[mi]] = [float(x) for x in c[:3]]

    for mesh in j['meshes']:
        for pi, p in enumerate(mesh['primitives']):
            pos = acc(j, bin_, p['attributes']['POSITION'])
            nor = acc(j, bin_, p['attributes']['NORMAL']) if 'NORMAL' in p['attributes'] else np.tile([0, 1, 0], (len(pos), 1))
            uv = acc(j, bin_, p['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in p['attributes'] else np.zeros((len(pos), 2))
            jid = acc(j, bin_, p['attributes']['JOINTS_0']).astype(int) if 'JOINTS_0' in p['attributes'] else np.zeros((len(pos), 4), int)
            wt = acc(j, bin_, p['attributes']['WEIGHTS_0']) if 'WEIGHTS_0' in p['attributes'] else np.zeros((len(pos), 4))
            verts = (pos * s + t).tolist()
            wts = []
            for k in range(len(pos)):
                wts.append([[nomes[jid[k][q]], float(wt[k][q])] for q in range(4) if wt[k][q] > 0])
            ind = acc(j, bin_, p['indices']).astype(int).reshape(-1, 3) if 'indices' in p else np.arange(len(pos)).reshape(-1, 3)
            mname = mat_names[p['material']] if 'material' in p else 'default'
            if 'default' not in data['materials']: data['materials']['default'] = [0.7, 0.7, 0.7]
            tris = []
            for tri in ind:
                corners = []
                for vid in tri:
                    # v do Blender = 1 - v do glTF: o builder escreve 1 - v, então o glTF volta ao original
                    corners.append([int(vid), float(uv[vid][0]), float(1.0 - uv[vid][1]),
                                    float(nor[vid][0]), float(nor[vid][1]), float(nor[vid][2])])
                tris.append([corners, mname])
            data['objects'].append({'name': f"{mesh.get('name', 'mesh')}_{pi}", 'kind': 'armature', 'armature': 'mh',
                                    'verts': verts, 'weights': wts, 'tris': tris})
    with open(saida, 'w') as f:
        json.dump(data, f)
    print('OBJETOS', len(data['objects']), 'OSSOS', len(arm), 'ESCALA', s, 'ALTURA_ORIG', mx[1] - mn[1])

if __name__ == '__main__':
    # 3º argumento: altura de normalização (a transferência para o Jake reduz a altura; ver FemaleBaseTests)
    main(sys.argv[1], sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else HEIGHT)
