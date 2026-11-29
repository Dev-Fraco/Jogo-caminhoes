# Dump (JSON no formato do dump_any, em metros, Y para cima) -> g3dj no esqueleto do Jake, sem animações.
# Os pesos de cada vértice vêm da distância aos ossos do Jake (como no build_man.py).
# Uso: python3 gerar_g3dj.py dump.json saida.g3dj
import os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from builder import JW, JCHILD, jhead, jdir, seg_dist, write

SIGMA = 0.08

def main(entrada, saida):
    dump = json.load(open(entrada))
    ossos = sorted(set(JCHILD.keys()) | set(JCHILD.values()) | {'Head', 'Spine', 'Neck', 'Neck1'})
    ossos = [b for b in ossos if b in JW and not b.startswith('CC_Base')]
    seg = {}
    for b in ossos:
        if b in JCHILD and JCHILD[b] in JW:
            a, c = jhead(b), jhead(JCHILD[b])
        else:
            a = jhead(b); c = a + jdir(b) * 0.10
        seg[b] = (a, c)
    Mb = {b: np.eye(4) for b in seg}
    Rb = {b: np.eye(3) for b in seg}
    def pesos(oi, o, vid):
        p = np.array(o['verts'][vid], float)
        ds = {b: float(seg_dist(p, seg[b][0], seg[b][1])) for b in seg}
        ws = [(b, float(np.exp(-(d / SIGMA) ** 2))) for b, d in ds.items()]
        ws = [(b, w) for b, w in ws if w > 1e-3]
        return ws or [(min(ds, key=ds.get), 1.0)]
    write(saida, dump, None, Mb, Rb, pesos)
    d = json.load(open(saida))
    d['animations'] = []
    d['id'] = 'sem_limites'
    json.dump(d, open(saida, 'w'))
    print('OK', saida)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
