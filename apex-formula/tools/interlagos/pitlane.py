"""Faixa de boxes: eixo guiado a olho, linhas brancas rastreadas na cor, alturas medidas."""
import numpy as np
from scipy import ndimage as nd
from scipy.interpolate import splev, splprep
from scipy.spatial import cKDTree

HALF, DL = 16, .125
# pontos do eixo (x a partir da borda oeste, y a partir da borda NORTE), no sentido da corrida
GUIDE = np.array([
    (101, 405), (104, 450), (110, 490), (115, 515), (121, 545), (127, 575), (127, 600), (127, 620), (131, 650), (139, 680), (148, 710), (158.7, 755),
    (171, 800), (184, 840), (206, 912), (224, 975), (237.5, 1027), (248, 1052), (262, 1059), (280, 1053), (310, 1028), (331, 1001), (345, 994),
    (358, 993), (376, 998), (400, 1016), (430, 1032), (460, 1039), (490, 1038), (520, 1029), (550, 1008), (560, 995), (575, 975), (587, 942),
    (600, 915), (610, 890), (620, 865), (632, 830), (645, 778), (657, 727)], float)
LEFT = ('0:7.8 25:5 50:2.7 70:2 100:2.2 130:4 175:5.7 190:4.2 210:1.5 230:2.7 260:5 300:5.5 330:4.5 380:4.3 430:4.5 480:2.8 530:-1.5 555:-2.3 580:-1.8 '
        '605:1 625:2.2 640:1.5 655:-.5 660:3 670:5 705:8 730:5 767:-.5 795:2 825:5 860:7.7 885:7 910:4.8 935:3.5 987:3.1 1035:1.7 1060:1.5 1090:3.5 '
        '1140:6 1190:6.7 1240:6.5 1290:5.7 1317:4.8')
RIGHT = ('0:.2 35:-1.2 75:-3.7 100:-3.2 140:-1.5 170:0 190:-1.2 210:-4.3 230:-2.5 260:.3 300:.5 330:-.1 430:-.1 480:-1.8 530:-5.5 560:-6.7 590:-6 '
         '630:-3 655:-6 662:-7 680:-3 705:1.3 735:-3.5 767:-6.5 795:-3.5 825:-2.2 860:2 885:.7 910:-1.3 935:-2.5 987:-2.8 1050:-4.3 1090:-2 1140:1 '
         '1155:1.5 1210:1.1')
BOXES = (335, 648)        # trecho com patio de concreto diante das garagens


def axis():
    t, _ = splprep(GUIDE.T, s=30)
    u = np.linspace(0, 1, 40001)
    f = np.array(splev(u, t)).T
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(f, axis=0).T))]
    q = np.interp(np.arange(int(d[-1])), d, u)
    C, D = np.array(splev(q, t)).T, np.array(splev(q, t, der=1)).T
    C[:, 1], D[:, 1] = 1250 - C[:, 1], -D[:, 1]
    return C, D / np.linalg.norm(D, axis=1)[:, None]


def local(C, D, xy, limit):
    d, k = cKDTree(C).query(xy, distance_upper_bound=limit, workers=-1)
    ok = np.isfinite(d)
    k = k[ok]
    v = xy[ok] - C[k]
    along = (v * D[k]).sum(1)
    keep = np.abs(along) < 1.5                                     # descarta o que passa das pontas
    idx = np.where(ok)[0][keep]
    return idx, (k + along)[keep], (D[k, 0] * v[:, 1] - D[k, 1] * v[:, 0])[keep]


def measure(xyz, col, cl, front):
    """`front`: dois pontos da fachada das garagens. Devolve eixo, bordas do asfalto, linhas pintadas e alturas (9 por secao, esquerda -> direita)."""
    C, D = axis()
    N = len(C)
    m = np.isin(cl, (2, 19, 20))
    P, K = xyz[m], col[m]
    i, s, la = local(C, D, P[:, :2], HALF)
    M = int(2 * HALF / DL)
    along_station = np.round(s).astype(int).clip(0, N - 1)
    c = np.round(s).astype(int).clip(0, N - 1) * M + ((HALF - la) / DL).astype(int).clip(0, M - 1)
    blur = lambda v: nd.gaussian_filter(np.bincount(c, v, N * M).reshape(N, M), (1.5, .6))
    w = np.maximum(blur(np.ones(len(c))), 1e-3)
    im = np.stack([blur(K[i][:, j]) / w for j in range(3)], -1)
    lum, sat = im.mean(-1), np.ptp(im, axis=-1)
    ridge = (lum - .5 * (np.roll(lum, 5, 1) + np.roll(lum, -5, 1))).clip(0, 60) * np.clip(1.2 - sat / 40, 0, 1)
    off = HALF - (np.arange(M) + .5) * DL

    def line(text):
        a, b = np.array([p.split(':') for p in text.split()], float).T
        g = np.interp(np.arange(N), a, b)
        score = ridge - 8 * ((off[None] - g[:, None]) / .6) ** 2
        best = score.argmax(1)
        ok = ridge[np.arange(N), best] > 6
        v = np.interp(np.arange(N), np.where(ok)[0], off[best][ok])
        return nd.gaussian_filter1d(nd.median_filter(v, 9, mode='nearest'), 2.5, mode='nearest'), ok.mean()

    left, seen_l = line(LEFT)
    right, seen_r = line(RIGHT)
    # patio: ate a fachada das garagens
    a, b = np.array(front, float)
    n = np.c_[-D[:, 1], D[:, 0]]
    e = b - a
    den = n[:, 0] * e[1] - n[:, 1] * e[0]
    reach = ((a - C)[:, 0] * e[1] - (a - C)[:, 1] * e[0]) / np.where(np.abs(den) < 1e-6, 1, den)
    s = np.arange(N)
    # Diante das garagens a faixa e reta: caminhoes e a obra de 2017 cobriam parte das linhas, entao vale a reta que melhor se ajusta.
    straight = (s > BOXES[0] + 15) & (s < BOXES[1] - 18)
    blend = nd.gaussian_filter1d(((s > BOXES[0] + 5) & (s < BOXES[1] - 8)).astype(float), 5)
    for v in (left, right):
        gap = reach - v
        use = straight.copy()
        for _ in range(4):
            f = np.polyfit(s[use], gap[use], 1)
            use = straight & (np.abs(gap - np.polyval(f, s)) < .5)
        print('linha dos boxes: desvio mediano da reta', round(float(np.median(np.abs(gap - np.polyval(f, s))[straight])), 2), 'm; aproveitado', round(use.sum() / straight.sum(), 2))
        v[:] = v * (1 - blend) + (reach - np.polyval(f, s)) * blend
    ramp = np.clip(np.minimum(s - BOXES[0], BOXES[1] - s) / 8, 0, 1)
    paved = left + ramp * np.maximum(0, reach - left)

    # alturas: menor retorno por celula, sem muros nem carros, suavizado
    B = .5
    nb = int(2 * HALF / B)
    c = along_station * nb + ((la + HALF) / B).astype(int).clip(0, nb - 1)
    low = np.full(N * nb, 1e9)
    np.minimum.at(low, c, P[i][:, 2])
    low = np.where(low > 1e8, np.nan, low).reshape(N, nb)
    fill = nd.distance_transform_edt(np.isnan(low), return_distances=False, return_indices=True)
    low = nd.median_filter(low[tuple(fill)], (9, 5), mode='nearest')
    keep = np.abs(P[i][:, 2] - low.ravel()[c]) < .25
    h = level(c[keep], P[i][keep][:, 2], (N, nb), (4, 1.6), 'nearest')
    return dict(C=C, D=D, left=left, right=right, paved=paved, h=h, seen=(seen_l, seen_r))


def level(cell, z, shape, sigma, mode):
    """Superficie suave que passa pelos pontos, em grade.

    A media ponderada simples puxa a altura para o lado onde ha mais pontos: numa rampa de 10%, a borda de uma faixa de
    voo sobreposta virava um degrau de 20 cm. Repetir a media sobre o que sobrou (residuo) elimina esse desvio.
    """
    blur = lambda v: nd.gaussian_filter(np.bincount(cell, v, shape[0] * shape[1]).reshape(shape), sigma, mode=mode)
    weight = blur(np.ones(len(cell)))
    h = np.zeros(shape)
    for _ in range(4):
        step = blur(z - h.ravel()[cell]) / np.maximum(weight, 1e-6)
        step[weight < .05] = np.nan
        h += step[tuple(nd.distance_transform_edt(np.isnan(step), return_distances=False, return_indices=True))]
    # repetir a media estreita o filtro; ondas mais curtas que ~12 m ficam abaixo do ruido do laser e saem aqui
    return nd.gaussian_filter1d(h, 5, axis=0, mode=mode[0] if isinstance(mode, tuple) else mode)


def height(pit, s, la):
    return nd.map_coordinates(pit['h'], [np.asarray(s, float), (np.asarray(la, float) + HALF) / .5 - .5], order=1, mode='nearest')
