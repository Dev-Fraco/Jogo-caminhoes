# Base masculina (FBX estático, sem ossos) -> g3dj no esqueleto e com as animações do Jake.
# A malha já está na pose e nas proporções do Jake (1,73 m, braços para baixo): não é transferida.
# Os pesos são dados pela distância de cada vértice aos segmentos dos ossos do Jake (como no lutador).
# Uso: python3 build_man.py man_dump.json saida.g3dj
import os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from builder import *   # write, jhead, jdir, jrest, seg_dist, JCHILD, JW

SIGMA = 0.08   # raio de influência (m): cada vértice aceita os ossos a menos de ~8 cm

def main(entrada, saida):
    dump = json.load(open(entrada))
    # Ossos do personagem: os que têm peça no corpo (os do Jake usados no modelo)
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
    def weights_of(oi, o, vid):
        p = np.array(o['verts'][vid], float)
        ds = {b: float(seg_dist(p, seg[b][0], seg[b][1])) for b in seg}
        ws = [(b, float(np.exp(-(d / SIGMA) ** 2))) for b, d in ds.items()]
        ws = [(b, w) for b, w in ws if w > 1e-3]
        if not ws:
            ws = [(min(ds, key=ds.get), 1.0)]
        return ws
    write(saida, dump, None, Mb, Rb, weights_of)
    print('OK', saida, 'ossos', len(seg))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
