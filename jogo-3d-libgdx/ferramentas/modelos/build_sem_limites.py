# Personagem SEM LIMITES: malha montada com as medidas da tabela "Padrão humanoide V1" (1,80 m), com as
# cores da referência (cabelo cinza, máscara preta, roupa preta com detalhes vermelhos, botas vermelhas).
# A malha é gerada em metros, em pé, com os pés em y = 0 (o mesmo espaço do dump_any). Os pesos dos ossos são
# dados pela distância de cada vértice aos ossos do Jake (como no build_man), e a saída não tem animações.
# Uso: python3 build_sem_limites.py saida.g3dj   (depois, o ModelPack converte para .mdl)
import os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import builder as B
from builder import JW, JCHILD, jhead, jdir, seg_dist, write

SIGMA = 0.08

# ---------- cores (da referência) ----------
MAT = {
    'pele':      (0.78, 0.58, 0.46),
    'cabelo':    (0.74, 0.74, 0.77),
    'mascara':   (0.06, 0.06, 0.07),
    'jaqueta':   (0.09, 0.09, 0.10),
    'vermelho':  (0.72, 0.06, 0.08),
    'calca':     (0.07, 0.07, 0.08),
    'bota':      (0.10, 0.10, 0.11),
    'luva':      (0.08, 0.08, 0.09),
}

# ---------- primitivas (malha por material) ----------
class Malha:
    def __init__(self):
        self.verts = []        # posições
        self.normais = []
        self.tris = []         # (a, b, c, material)

    def _add(self, p, n):
        self.verts.append(p); self.normais.append(n)
        return len(self.verts) - 1

    def elipsoide(self, c, r, mat, nu=14, nv=10):
        c = np.asarray(c, float); r = np.asarray(r, float)
        idx = {}
        for i in range(nv + 1):
            th = np.pi * i / nv
            for j in range(nu):
                ph = 2 * np.pi * j / nu
                u = np.array([np.sin(th) * np.cos(ph), np.cos(th), np.sin(th) * np.sin(ph)])
                p = c + u * r
                n = u / np.linalg.norm(u * (1 / r)) / r if False else (u / r); n = n / (np.linalg.norm(n) or 1)
                idx[(i, j)] = self._add(p, n)
        for i in range(nv):
            for j in range(nu):
                a = idx[(i, j)]; b = idx[(i, (j + 1) % nu)]; c1 = idx[(i + 1, j)]; d = idx[(i + 1, (j + 1) % nu)]
                self.tris.append((a, c1, b, mat)); self.tris.append((b, c1, d, mat))

    def cilindro(self, a, b, ra, rb, mat, nu=12):
        """Tronco de cone entre os centros a e b, com raios ra e rb (cápsulas sem as bolas das pontas)."""
        a = np.asarray(a, float); b = np.asarray(b, float)
        eixo = b - a; L = np.linalg.norm(eixo); e = eixo / (L or 1)
        t = np.cross(e, [1, 0, 0]);  t = t if np.linalg.norm(t) > 1e-6 else np.cross(e, [0, 0, 1])
        t /= np.linalg.norm(t); s = np.cross(e, t)
        ring_a = []; ring_b = []
        for j in range(nu):
            ph = 2 * np.pi * j / nu
            d = np.cos(ph) * t + np.sin(ph) * s
            ring_a.append(self._add(a + d * ra, d)); ring_b.append(self._add(b + d * rb, d))
        for j in range(nu):
            k = (j + 1) % nu
            self.tris.append((ring_a[j], ring_b[j], ring_a[k], mat)); self.tris.append((ring_a[k], ring_b[j], ring_b[k], mat))

    def caixa(self, c, t, mat):
        """Caixa de tamanho t (x, y, z) centrada em c."""
        c = np.asarray(c, float); h = np.asarray(t, float) / 2
        faces = [((1, 0, 0), 0), ((-1, 0, 0), 0), ((0, 1, 0), 1), ((0, -1, 0), 1), ((0, 0, 1), 2), ((0, 0, -1), 2)]
        for nrm, ax in faces:
            n = np.array(nrm, float)
            o = [i for i in range(3) if i != ax]
            base = c + n * h[ax]
            q = []
            for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = base.copy(); p[o[0]] += su * h[o[0]]; p[o[1]] += sv * h[o[1]]
                q.append(self._add(p, n))
            self.tris.append((q[0], q[1], q[2], mat)); self.tris.append((q[0], q[2], q[3], mat))

# ---------- medidas da tabela (metros) ----------
# Joints (pontos de articulação) usados para posicionar os membros
HIP_Y = 0.87               # entrepernas (pernas = 87 cm do chão)
KNEE_Y = 0.44
ANKLE_Y = 0.07
PELVIS_TOP = 1.07
NECK_BASE = 1.49            # tronco de 42 cm: 1,07 → 1,49
HEAD_BOT, HEAD_TOP = 1.57, 1.80
SHOULDER_Y = 1.42
SHOULDER_X = 0.20           # 46 cm de ombro a ombro (ombro externo a ~23 cm)
HIP_X = 0.09                # pelve de 36 cm
ELBOW_Y = SHOULDER_Y - 0.31 # braço superior 31 cm
WRIST_Y = ELBOW_Y - 0.27    # antebraço 27 cm
HAND_LEN = 0.19             # mão 19 cm

def construir():
    m = Malha()
    # cabeça (23 cm de altura, 16,5 de largura, 20 de profundidade)
    cabeca_c = np.array([0.0, (HEAD_BOT + HEAD_TOP) / 2 - 0.015, 0.0])
    m.elipsoide(cabeca_c, (0.083, 0.112, 0.098), 'pele')
    m.elipsoide([0.0, 1.745, -0.005], (0.092, 0.060, 0.102), 'cabelo')         # cabelo cinza, em volta do topo
    m.caixa([0.0, 1.625, 0.072], (0.13, 0.085, 0.05), 'mascara')                 # máscara cobrindo a boca
    m.elipsoide([0.0, 1.615, 0.106], (0.052, 0.030, 0.014), 'mascara')           # volume da máscara
    m.caixa([0.0, 1.61, -0.085], (0.12, 0.13, 0.05), 'cabelo')                   # nuca com cabelo
    # pescoço (8 cm)
    m.cilindro([0.0, NECK_BASE, 0.0], [0.0, HEAD_BOT, 0.0], 0.046, 0.042, 'pele')
    # tronco: cintura (8 cm, 31 de largura), abdômen (15 cm, 31), peitoral (20 cm, 39), pelve (20 cm, 36)
    m.caixa([0.0, 1.11, 0.0], (0.31, 0.08, 0.20), 'calca')                       # cintura/bacia
    m.caixa([0.0, 1.22, 0.0], (0.31, 0.14, 0.20), 'jaqueta')                     # abdômen
    m.caixa([0.0, 1.39, 0.0], (0.39, 0.20, 0.22), 'jaqueta')                     # peitoral
    m.caixa([0.0, 0.98, 0.0], (0.36, 0.20, 0.22), 'calca')                       # pelve (20 cm)
    m.caixa([0.0, 1.00, 0.10], (0.25, 0.16, 0.03), 'vermelho')                   # faixa vermelha da cintura
    m.caixa([0.0, 1.20, 0.112], (0.10, 0.12, 0.012), 'vermelho')                 # logo/peito
    # ombros (deltoides) e braços (mangas pretas, antebraço e luva)
    for s in (-1, 1):
        ox = s * SHOULDER_X
        m.elipsoide([ox, SHOULDER_Y, 0.0], (0.072, 0.072, 0.072), 'jaqueta')
        m.cilindro([ox, SHOULDER_Y, 0.0], [ox, ELBOW_Y, 0.0], 0.062, 0.050, 'jaqueta')          # manga/braço
        m.cilindro([ox, ELBOW_Y, 0.0], [ox, WRIST_Y, 0.0], 0.046, 0.034, 'pele')                # antebraço nu
        m.cilindro([ox, WRIST_Y + 0.02, 0.0], [ox, WRIST_Y, 0.0], 0.040, 0.040, 'vermelho')    # punho vermelho
        m.elipsoide([ox, WRIST_Y - HAND_LEN / 2, 0.0], (0.045, HAND_LEN / 2, 0.022), 'luva')   # mão com luva
        m.caixa([ox, ELBOW_Y - 0.005, 0.0], (0.13, 0.02, 0.13), 'vermelho') if False else None
    # pernas (coxa 46 cm, 17 de largura; panturrilha 41 cm, 12 de largura)
    for s in (-1, 1):
        hx = s * HIP_X
        m.cilindro([hx, HIP_Y, 0.0], [hx, KNEE_Y, 0.0], 0.088, 0.062, 'calca')                  # coxa
        m.cilindro([hx, KNEE_Y, 0.0], [hx, ANKLE_Y, 0.0], 0.060, 0.042, 'calca')                 # canela
        m.caixa([hx + s * 0.07, 0.62, 0.0], (0.03, 0.14, 0.08), 'vermelho')                      # listra lateral
        # tênis vermelho com sola preta (pé 27 cm)
        m.caixa([hx, 0.06, 0.04], (0.11, 0.10, 0.29), 'bota')
        m.caixa([hx, 0.12, 0.05], (0.095, 0.05, 0.25), 'vermelho')
    return m

def main(saida):
    m = construir()
    P = np.array(m.verts, float)
    print('bbox (m):', P.min(0).round(3), P.max(0).round(3), 'altura', round(P[:, 1].max() - P[:, 1].min(), 3))
    # ossos do Jake usados pelo personagem (distância dos vértices a cada segmento)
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
    # dump no formato do dump_any: objetos com vértices e triângulos (vid, u, v, normal) por material
    tris = {}
    for a, b, c, mat in m.tris:
        cantos = []
        for vid in (a, b, c):
            n = m.normais[vid]
            cantos.append([vid, 0.0, 0.0, float(n[0]), float(n[1]), float(n[2])])
        tris.setdefault(mat, []).append(cantos)
    objeto = {'verts': [list(map(float, v)) for v in m.verts],
              'tris': [[c, mat] for mat, lista in tris.items() for c in lista]}
    dump = {'objects': [objeto], 'textures': {}, 'materials': {k: list(v) for k, v in MAT.items()}}
    tmp = saida + '.dump.json'
    json.dump(dump, open(tmp, 'w'))
    # escreve o g3dj com o esqueleto do Jake (sem animações)
    write(saida, dump, None, Mb, Rb, pesos)
    d = json.load(open(saida))
    d['animations'] = []
    d['id'] = 'sem_limites'
    json.dump(d, open(saida, 'w'))
    os.remove(tmp)
    print('OK', saida)

if __name__ == '__main__':
    main(sys.argv[1])
