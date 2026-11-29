# Conversor GLB (rigged) -> g3dj do jogo, preservando os pesos de cada vértice.
#
# Diferente do gerar_g3dj.py (que calcula pesos pela distância aos ossos), aqui os pesos JOINTS_0 / WEIGHTS_0
# do próprio GLB são copiados. Assim a roupa e o corpo mantêm a amarração que o autor deu.
#
# Passos:
#   1) lê o GLB (JSON + binário), resolve os accessors de POSITION, NORMAL, TEXCOORD_0, JOINTS_0, WEIGHTS_0 e índices;
#   2) cada primitive vira um "objeto" do dump: vértices, triângulos e pesos (até 4 ossos por vértice);
#   3) extrai as texturas embutidas (uma por material) para a pasta de saída;
#   4) escreve o g3dj com o esqueleto do Jake (builder.py) e sem animações.
#
# Limite: os nós da malha precisam estar com transformação identidade (o que o Blender exporta para
# um personagem rigged). O script avisa se não estiver.
#
# Uso: python3 conversor_pesos_glb.py entrada.glb saida.g3dj [pasta_de_texturas] [materiais_a_excluir,separados,por,virgula]
import os, sys, json, struct, base64
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import builder as B

# Nomes do GLB que diferem do esqueleto do Jake (o do jogo)
MAPA_OSSOS = {'RightArm': 'RightUpperArm'}

TIPOS = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
COMPS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def ler_glb(caminho):
    dados = open(caminho, 'rb').read()
    magia, versao, _ = struct.unpack('<III', dados[:12])
    if magia != 0x46546C67:
        raise SystemExit('não é GLB: ' + caminho)
    pos = 12; json_txt = None; binario = None
    while pos < len(dados):
        tam, tipo = struct.unpack('<II', dados[pos:pos + 8]); pos += 8
        bloco = dados[pos:pos + tam]; pos += tam
        if tipo == 0x4E4F534A: json_txt = bloco.decode('utf-8')
        elif tipo == 0x004E4942: binario = bloco
    return json.loads(json_txt), binario

def accessor(g, binario, idx):
    a = g['accessors'][idx]
    bv = g['bufferViews'][a['bufferView']]
    tipo = TIPOS[a['componentType']]
    nc = COMPS[a['type']]
    tam_item = np.dtype(tipo).itemsize
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    passo = bv.get('byteStride', tam_item * nc)
    n = a['count']
    if passo == tam_item * nc:
        arr = np.frombuffer(binario, dtype=tipo, count=n * nc, offset=off).reshape(n, nc).astype(np.float64)
    else:
        arr = np.zeros((n, nc))
        for i in range(n):
            base = off + i * passo
            arr[i] = np.frombuffer(binario, dtype=tipo, count=nc, offset=base)
    if a.get('normalized') and a['componentType'] in (5121, 5123):
        arr = arr / float(np.iinfo(tipo).max)
    return arr

def trs_matriz(no):
    t = np.array(no.get('translation', [0, 0, 0]), float)
    q = np.array(no.get('rotation', [0, 0, 0, 1]), float)
    sc = np.array(no.get('scale', [1, 1, 1]), float)
    x, y, z, w = q
    R = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
    M = np.eye(4); M[:3, :3] = R * sc[None, :]; M[:3, 3] = t
    return M

def posicoes_das_juntas(g):
    """Posição de repouso (no espaço do modelo) de cada nó, pela hierarquia de transformações."""
    nos = g['nodes']
    pai = {}
    for i, no in enumerate(nos):
        for c in no.get('children', []):
            pai[c] = i
    cache = {}
    def mundo(i):
        if i in cache: return cache[i]
        M = trs_matriz(nos[i])
        if i in pai: M = mundo(pai[i]) @ M
        cache[i] = M
        return M
    return {nos[i].get('name'): mundo(i)[:3, 3].copy() for i in range(len(nos)) if nos[i].get('name')}

def textura_do_material(g, binario, mat_idx, pasta):
    m = g['materials'][mat_idx]
    pbr = m.get('pbrMetallicRoughness', {})
    tex = pbr.get('baseColorTexture')
    if not tex:
        return None
    img = g['images'][g['textures'][tex['index']]['source']]
    bv = g['bufferViews'][img['bufferView']]
    dados = binario[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
    ext = '.png' if 'png' in img.get('mimeType', 'png') else '.jpg'
    nome = m.get('name', f'mat{mat_idx}').replace(' ', '_') + ext
    os.makedirs(pasta, exist_ok=True)
    open(os.path.join(pasta, nome), 'wb').write(dados)
    return nome

def main(entrada, saida, pasta_tex=None, excluir=()):
    g, binario = ler_glb(entrada)
    if pasta_tex is None:
        pasta_tex = os.path.join(os.path.dirname(os.path.abspath(saida)), 'texturas_' + os.path.splitext(os.path.basename(saida))[0])
    # nomes dos ossos por índice de junta (cada skin tem a sua lista)
    nos = g['nodes']
    objetos = []; materiais = {}; texturas = {}
    for no in nos:
        if 'mesh' not in no:
            continue
        if any(abs(a - b) > 1e-6 for a, b in zip(no.get('matrix', [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]), [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])) \
                or any(abs(v) > 1e-6 for v in no.get('translation', [0, 0, 0])) or any(abs(v - 1) > 1e-6 for v in no.get('scale', [1, 1, 1])) \
                or any(abs(v) > 1e-6 for v in no.get('rotation', [0, 0, 0, 1])[:3]):
            print('AVISO: o nó', no.get('name'), 'tem transformação; os vértices são usados como estão')
        nomes_joint = None
        if 'skin' in no:
            skin = g['skins'][no['skin']]
            nomes_joint = [nos[j]['name'] for j in skin['joints']]
        malha = g['meshes'][no['mesh']]
        for prim in malha['primitives']:
            at = prim['attributes']
            P = accessor(g, binario, at['POSITION'])
            N = accessor(g, binario, at['NORMAL']) if 'NORMAL' in at else np.tile([0, 0, 1.0], (len(P), 1))
            UV = accessor(g, binario, at['TEXCOORD_0']) if 'TEXCOORD_0' in at else np.zeros((len(P), 2))
            if 'indices' in prim:
                I = accessor(g, binario, prim['indices']).astype(int).reshape(-1)
            else:
                I = np.arange(len(P))
            pesos_v = []
            if 'JOINTS_0' in at and 'WEIGHTS_0' in at and nomes_joint:
                J = accessor(g, binario, at['JOINTS_0']).astype(int)
                W = accessor(g, binario, at['WEIGHTS_0'])
                juntas_pos = posicoes_das_juntas(g)
                ossos_reais = [n for n in nomes_joint if n in juntas_pos and n not in ('neutral_bone',)]
                for i in range(len(P)):
                    lista = []
                    for k in range(4):
                        if W[i, k] > 1e-6:
                            nome = MAPA_OSSOS.get(nomes_joint[J[i, k]], nomes_joint[J[i, k]])
                            lista.append((nome, float(W[i, k])))
                    tot = sum(w for _, w in lista) or 1.0
                    lista = [(MAPA_OSSOS.get(b, b), w / tot) for b, w in lista]
                    lista = [(b, w) for b, w in lista if b != 'neutral_bone']
                    if not lista and ossos_reais:
                        # vértice só com o osso neutro do Blender: vai para o osso real mais próximo
                        mais = min(ossos_reais, key=lambda n: np.linalg.norm(juntas_pos[n] - P[i]))
                        lista = [(MAPA_OSSOS.get(mais, mais), 1.0)]
                    pesos_v.append(lista)
            else:
                pesos_v = [[] for _ in range(len(P))]
            mat_idx = prim.get('material')
            if mat_idx is None:
                nome_mat = 'padrao'
                cor = [0.7, 0.7, 0.7]
            else:
                mat = g['materials'][mat_idx]
                nome_mat = mat.get('name', f'mat{mat_idx}').replace(' ', '_')
                if nome_mat in excluir:
                    continue   # peça que o corpo base já tem (pele, olhos): não entra na camada de roupa
                cor = mat.get('pbrMetallicRoughness', {}).get('baseColorFactor', [0.7, 0.7, 0.7, 1])[:3]
                if nome_mat not in texturas:
                    t = textura_do_material(g, binario, mat_idx, pasta_tex)
                    if t: texturas[nome_mat] = t
            materiais[nome_mat] = cor
            tris = []
            for k in range(0, len(I) - 2, 3):
                cantos = []
                for vid in (I[k], I[k + 1], I[k + 2]):
                    cantos.append([int(vid), float(UV[vid, 0]), float(UV[vid, 1]),
                                   float(N[vid, 0]), float(N[vid, 1]), float(N[vid, 2])])
                tris.append([cantos, nome_mat])
            objetos.append({'verts': P.tolist(), 'tris': tris, 'pesos': pesos_v})
    print('objetos', len(objetos), 'materiais', list(materiais), 'texturas', texturas)
    fora = set()
    for o in objetos:
        for lista in o['pesos']:
            for b, _ in lista:
                if b not in B.JW:
                    fora.add(b)
    if fora:
        print('AVISO: ossos do GLB sem osso equivalente no jogo (pesos descartados):', sorted(fora))
    dump = {'objects': objetos, 'textures': texturas, 'materials': materiais}

    def pesos_de(oi, o, vid):
        return o['pesos'][vid] if o['pesos'][vid] else [('Hips', 1.0)]

    Mb = {}; Rb = {}
    for b in B.JW:
        Mb[b] = np.eye(4); Rb[b] = np.eye(3)
    B.TEXFILE.update({m: f for m, f in texturas.items()})
    B.write(saida, dump, None, Mb, Rb, pesos_de)
    d = json.load(open(saida))
    d['animations'] = []
    d['id'] = os.path.splitext(os.path.basename(saida))[0]
    json.dump(d, open(saida, 'w'))
    print('OK', saida, '(pesos do GLB preservados)')

if __name__ == '__main__':
    excl = tuple(sys.argv[4].split(',')) if len(sys.argv) > 4 else ()
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None, excl)
