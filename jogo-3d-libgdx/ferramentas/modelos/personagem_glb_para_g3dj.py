# Converte um personagem GLB com esqueleto próprio em g3dj do jogo, LEVANDO O ESQUELETO DELE JUNTO.
#
# Diferente do conversor_pesos_glb.py (que encaixa a malha no esqueleto do Jake), aqui o esqueleto do
# próprio GLB vira o esqueleto do personagem no jogo. Serve para personagens cujas proporções não batem
# com as do manequim (quadril mais baixo, tronco mais longo): forçar a malha no esqueleto antigo deformaria.
# Em troca, as animações precisam ser retargetadas de novo em cima desta pose de repouso.
#
# Correções aplicadas (todas medidas, não chutadas):
#   - altura: escala uniforme para ALTURA_ALVO metros;
#   - pés no chão: desloca para o ponto mais baixo da malha ficar em y = 0;
#   - frente: gira 180° em torno de Y quando o personagem está de costas (o jogo usa frente +Z);
#   - nomes dos ossos: renomeados para os nomes que o código do jogo procura.
#
# Convenção do g3dj (a mesma do manequim_base.g3dj, para os scripts de retarget continuarem valendo):
#   - nó "Armature" com escala 0,01 e translações dos ossos em centímetros (o mundo sai em metros);
#   - rotação local de cada osso: identidade (como o Hips do modelo antigo), para as poses por código
#     (agachar, mirar) girarem em torno dos eixos do mundo;
#   - vértices da malha em metros, no nó "character" sem transformação;
#   - "bones" de cada parte: a transformação de repouso (bind) de cada osso no mundo.
#
# Uso: python3 -I personagem_glb_para_g3dj.py entrada.glb saida.g3dj [pasta_texturas] [--sem-girar]
import base64
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from conversor_pesos_glb import ler_glb, trs_matriz

TIPOS = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
COMPS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def buffers_de(g, binario):
    """
    Resolve TODOS os buffers do glTF, não só o chunk binário do GLB. Este personagem guarda a malha no
    chunk e os índices em "data:...;base64" dentro do JSON — o conversor_pesos_glb.py lê só o primeiro
    buffer e, nesse caso, devolveria lixo (índices lidos de cima dos vértices).
    """
    out = []
    for b in g['buffers']:
        uri = b.get('uri')
        if uri is None:
            out.append(binario)
        elif uri.startswith('data:'):
            out.append(base64.b64decode(uri.split(',', 1)[1]))
        else:
            raise SystemExit('buffer externo não suportado: ' + uri)
    return out


def acessor(g, bufs, idx):
    a = g['accessors'][idx]
    bv = g['bufferViews'][a['bufferView']]
    tipo = TIPOS[a['componentType']]
    nc = COMPS[a['type']]
    item = np.dtype(tipo).itemsize
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    passo = bv.get('byteStride') or item * nc
    dados = bufs[bv.get('buffer', 0)]
    n = a['count']
    if passo == item * nc:
        arr = np.frombuffer(dados, dtype=tipo, count=n * nc, offset=off).reshape(n, nc)
    else:
        arr = np.stack([np.frombuffer(dados, dtype=tipo, count=nc, offset=off + i * passo) for i in range(n)])
    arr = arr.astype(np.float64)
    if a.get('normalized') and a['componentType'] in (5121, 5123):
        arr = arr / float(np.iinfo(tipo).max)
    return arr


def textura_do_material(g, bufs, mat_idx, pasta):
    m = g['materials'][mat_idx]
    tex = m.get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if not tex:
        return None
    img = g['images'][g['textures'][tex['index']]['source']]
    if 'bufferView' in img:
        bv = g['bufferViews'][img['bufferView']]
        off = bv.get('byteOffset', 0)
        dados = bufs[bv.get('buffer', 0)][off:off + bv['byteLength']]
    elif img.get('uri', '').startswith('data:'):
        dados = base64.b64decode(img['uri'].split(',', 1)[1])
    else:
        return None
    ext = '.jpg' if 'jpeg' in img.get('mimeType', 'png') else '.png'
    nome = m.get('name', 'mat%d' % mat_idx).replace(' ', '_') + ext
    os.makedirs(pasta, exist_ok=True)
    open(os.path.join(pasta, nome), 'wb').write(dados)
    return nome

ALTURA_ALVO = 1.80   # metros, a mesma altura do manequim que estava no jogo

# osso do GLB -> nome que o código do jogo procura (sem o prefixo "mixamorig:")
RENOMEAR = {
    'RightArm': 'RightUpperArm',
    'LeftUpLeg': 'LeftUpperLeg', 'LeftLeg': 'LeftLowerLeg',
    'RightUpLeg': 'RightUpperLeg', 'RightLeg': 'RightLowerLeg',
}


def nome_do_osso(nome):
    base = nome.split(':')[-1]          # "mixamorig:LeftArm" -> "LeftArm"
    return RENOMEAR.get(base, base)


def mat_para_quat(R):
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1.0) * 2; w = 0.25 * s; x = (R[2, 1] - R[1, 2]) / s; y = (R[0, 2] - R[2, 0]) / s; z = (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2; w = (R[2, 1] - R[1, 2]) / s; x = 0.25 * s; y = (R[0, 1] + R[1, 0]) / s; z = (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = np.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2; w = (R[0, 2] - R[2, 0]) / s; x = (R[0, 1] + R[1, 0]) / s; y = 0.25 * s; z = (R[1, 2] + R[2, 1]) / s
    else:
        s = np.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2; w = (R[1, 0] - R[0, 1]) / s; x = (R[0, 2] + R[2, 0]) / s; y = (R[1, 2] + R[2, 1]) / s; z = 0.25 * s
    q = np.array([x, y, z, w])
    return q / np.linalg.norm(q)


def triangulos_de(I, modo):
    """
    Lista de triângulos a partir dos índices do primitive. As malhas deste personagem vêm em
    TRIANGLE_STRIP (modo 5) — formato típico de captura de jogo —, e o g3dj só aceita TRIANGLES.
    Num strip, o sentido alterna a cada triângulo; os degenerados (índices repetidos, usados para
    emendar strips) são descartados.
    """
    I = [int(v) for v in I]
    if modo in (None, 4):                      # TRIANGLES
        return [tuple(I[k:k + 3]) for k in range(0, len(I) - 2, 3)]
    if modo == 5:                              # TRIANGLE_STRIP
        tris = []
        for k in range(len(I) - 2):
            a, b, c = (I[k], I[k + 1], I[k + 2]) if k % 2 == 0 else (I[k + 1], I[k], I[k + 2])
            if a != b and b != c and a != c:
                tris.append((a, b, c))
        return tris
    if modo == 6:                              # TRIANGLE_FAN
        return [(I[0], I[k], I[k + 1]) for k in range(1, len(I) - 1)]
    raise SystemExit('modo de primitive não suportado: %s' % modo)


def hierarquia(g):
    pai = {}
    for i, n in enumerate(g['nodes']):
        for c in n.get('children', []):
            pai[c] = i
    cache = {}

    def mundo(i):
        if i not in cache:
            M = trs_matriz(g['nodes'][i])
            cache[i] = (mundo(pai[i]) @ M) if i in pai else M
        return cache[i]
    return pai, mundo


def main(entrada, saida, pasta_tex=None, girar=True):
    g, binario = ler_glb(entrada)
    bufs = buffers_de(g, binario)
    nos = g['nodes']
    pai, mundo = hierarquia(g)
    if pasta_tex is None:
        pasta_tex = os.path.dirname(os.path.abspath(saida))

    skin = g['skins'][0]
    juntas = skin['joints']
    IBM = acessor(g, bufs, skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    bind = np.array([mundo(juntas[k]) @ IBM[k] for k in range(len(juntas))])   # malha: pose de repouso
    osso_mundo = np.array([mundo(j) for j in juntas])                          # osso: posição no mundo
    nomes = [nome_do_osso(nos[j]['name']) for j in juntas]
    print('ossos:', len(nomes))

    # ---------- malha na pose de repouso (bind), com os pesos ----------
    objetos = []
    materiais = {}
    texturas = {}
    for i, n in enumerate(nos):
        if 'mesh' not in n:
            continue
        for prim in g['meshes'][n['mesh']]['primitives']:
            at = prim['attributes']
            P = acessor(g, bufs, at['POSITION'])
            N = acessor(g, bufs, at['NORMAL']) if 'NORMAL' in at else np.tile([0, 1.0, 0], (len(P), 1))
            UV = acessor(g, bufs, at['TEXCOORD_0']) if 'TEXCOORD_0' in at else np.zeros((len(P), 2))
            J = acessor(g, bufs, at['JOINTS_0']).astype(int)
            W = acessor(g, bufs, at['WEIGHTS_0'])
            I = acessor(g, bufs, prim['indices']).reshape(-1) if 'indices' in prim else np.arange(len(P))
            tris = triangulos_de(I, prim.get('mode', 4))
            # posição e normal de repouso: a soma ponderada das matrizes de bind
            Ph = np.concatenate([P, np.ones((len(P), 1))], 1)
            Pr = np.zeros((len(P), 3))
            Nr = np.zeros((len(P), 3))
            for c in range(4):
                M = bind[J[:, c]]
                Pr += W[:, c:c + 1] * np.einsum('nij,nj->ni', M, Ph)[:, :3]
                Nr += W[:, c:c + 1] * np.einsum('nij,nj->ni', M[:, :3, :3], N)
            mat_idx = prim.get('material')
            nome_mat = 'padrao' if mat_idx is None else g['materials'][mat_idx].get('name', 'mat%d' % mat_idx).replace(' ', '_')
            if mat_idx is not None:
                pbr = g['materials'][mat_idx].get('pbrMetallicRoughness', {})
                materiais[nome_mat] = pbr.get('baseColorFactor', [1, 1, 1, 1])[:3]
                if nome_mat not in texturas:
                    t = textura_do_material(g, bufs, mat_idx, pasta_tex)
                    if t:
                        texturas[nome_mat] = t
            else:
                materiais[nome_mat] = [0.7, 0.7, 0.7]
            objetos.append({'P': Pr, 'N': Nr, 'UV': UV, 'J': J, 'W': W, 'tris': tris, 'mat': nome_mat})

    todos = np.vstack([o['P'] for o in objetos])
    alt = float(todos[:, 1].max() - todos[:, 1].min())
    escala = ALTURA_ALVO / alt
    print('altura original %.3f m -> escala %.4f (alvo %.2f m)' % (alt, escala, ALTURA_ALVO))

    # ---------- transformação: girar 180° em Y (frente +Z), escalar e pôr os pés no chão ----------
    R = np.diag([-1.0, 1.0, -1.0]) if girar else np.eye(3)
    if girar:
        print('girando 180° em Y: o personagem estava de costas (frente -Z; o jogo usa +Z)')
    T = np.eye(4)
    T[:3, :3] = R * escala
    base = (R @ todos.T).T * escala
    T[1, 3] = -float(base[:, 1].min())

    def aplica(p):
        return (T[:3, :3] @ p.T).T + T[:3, 3]

    for o in objetos:
        o['P'] = aplica(o['P'])
        o['N'] = (R @ o['N'].T).T
        o['N'] /= np.maximum(np.linalg.norm(o['N'], axis=1, keepdims=True), 1e-9)

    # ---------- esqueleto: posição de repouso no mundo, rotação identidade ----------
    pos = {}
    for k, nome in enumerate(nomes):
        pos[nome] = aplica(osso_mundo[k][:3, 3].reshape(1, 3))[0]
    pai_osso = {}
    for k, j in enumerate(juntas):
        p = pai.get(j)
        if p is not None and p in juntas:
            pai_osso[nomes[k]] = nomes[juntas.index(p)]

    raizes = [n for n in nomes if n not in pai_osso]
    filhos = {}
    for b, p in pai_osso.items():
        filhos.setdefault(p, []).append(b)

    def no_osso(nome):
        p = pai_osso.get(nome)
        # translação local em centímetros: o nó "Armature" tem escala 0,01
        t = (pos[nome] - pos[p]) * 100.0 if p else pos[nome] * 100.0
        n = {'id': nome, 'translation': [float(v) for v in t], 'rotation': [0, 0, 0, 1], 'scale': [1, 1, 1]}
        if nome in filhos:
            n['children'] = [no_osso(c) for c in filhos[nome]]
        return n

    armature = {'id': 'Armature', 'translation': [0, 0, 0], 'rotation': [0, 0, 0, 1],
                'scale': [0.01, 0.01, 0.01], 'children': [no_osso(r) for r in raizes]}

    # transformação de bind de cada osso no mundo (com a escala 0,01, como o modelo antigo)
    ossos_bind = [{'node': nome, 'translation': [float(v) for v in pos[nome]],
                   'rotation': [0, 0, 0, 1], 'scale': [0.01, 0.01, 0.01]} for nome in nomes]
    idx_osso = {nome: i for i, nome in enumerate(nomes)}

    # ---------- vértices e partes ----------
    attrs = ['POSITION', 'NORMAL', 'TEXCOORD0', 'BLENDWEIGHT0', 'BLENDWEIGHT1', 'BLENDWEIGHT2', 'BLENDWEIGHT3']
    verts = []
    chave = {}
    partes = {}
    for oi, o in enumerate(objetos):
        for vid in [v for t in o['tris'] for v in t]:
            k = (oi, int(vid))
            if k not in chave:
                chave[k] = len(verts)
                p, n, uv = o['P'][vid], o['N'][vid], o['UV'][vid]
                linha = [p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]]
                ws = sorted(((int(o['J'][vid, c]), float(o['W'][vid, c])) for c in range(4)), key=lambda x: -x[1])
                tot = sum(w for _, w in ws) or 1.0
                for j, w in ws:
                    linha += [float(idx_osso[nomes[j]]), w / tot]
                verts.append(linha)
            partes.setdefault(o['mat'], []).append(chave[k])

    mats = []
    for m in partes:
        if m in texturas:
            mats.append({'id': m, 'diffuse': [1, 1, 1],
                         'textures': [{'id': 'tex_' + m, 'filename': texturas[m], 'type': 'DIFFUSE'}]})
        else:
            mats.append({'id': m, 'diffuse': [float(x) for x in materiais.get(m, [0.7, 0.7, 0.7])]})

    mesh_parts = [{'id': 'part_%d' % i, 'type': 'TRIANGLES', 'indices': idx} for i, (m, idx) in enumerate(partes.items())]
    char = {'id': 'character',
            'parts': [{'meshpartid': 'part_%d' % i, 'materialid': m, 'bones': ossos_bind}
                      for i, m in enumerate(partes.keys())]}

    d = {'version': [0, 1], 'id': os.path.splitext(os.path.basename(saida))[0],
         'meshes': [{'id': 'malha', 'attributes': attrs,
                     'vertices': [float(x) for r in verts for x in r], 'parts': mesh_parts}],
         'materials': mats, 'nodes': [armature, char], 'animations': []}
    json.dump(d, open(saida, 'w'))

    P = np.array([r[:3] for r in verts])
    print('vértices %d, triângulos %d, materiais %d' % (len(verts), sum(len(p['indices']) for p in mesh_parts) // 3, len(mats)))
    print('bbox final: X %.3f..%.3f  Y %.3f..%.3f  Z %.3f..%.3f' % (
        P[:, 0].min(), P[:, 0].max(), P[:, 1].min(), P[:, 1].max(), P[:, 2].min(), P[:, 2].max()))
    for nome in ('Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'LeftToeBase'):
        if nome in pos:
            print('  %-12s %s' % (nome, np.round(pos[nome], 3)))
    print('OK', saida)


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    main(args[0], args[1], args[2] if len(args) > 2 else None, '--sem-girar' not in sys.argv)
