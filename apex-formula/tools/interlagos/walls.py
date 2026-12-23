"""Muros, barreiras e grades. As guias foram lidas a olho nas faixas desenroladas; aqui cada uma se encaixa no que o laser mediu.

Guia: (tipo, 'distancia:lateral ...'), com lateral positiva para a esquerda. Tipos: tyre, wall, fence (muro com grade alta); '-pit' encaixa com alcance menor.
TRACK usa o eixo da pista; PIT usa o eixo da faixa de boxes."""
import numpy as np
from scipy import ndimage as nd

R = .25
TRACK = [
    # esquerda (lado de dentro)
    ('wall-pit', '4094:24 4102:17 4112:13 4140:10.5 4180:8.6 4220:8.3 4260:9 4296:9 4346:9 4521:8.6 4558:7.7 4588:6.5 4596:6.5'),
    ('wall-pit', '4256:11 4296:11.4 4396:11.6 4521:11 4558:10.5 4586:8.6'),
    ('tyre', '300:6.5 320:9.2 332:14 345:20 357:25 370:25.5 385:25 400:21 415:16.7 430:11.7 445:10.5'),
    ('tyre', '470:28.6 495:31 510:31 525:30.5 550:27 600:21 650:15 700:11 715:10.7'),
    ('wall', '960:14 985:11.7 1020:9.5 1060:8.7 1110:8.5 1160:8.7 1220:9 1285:9.5 1320:11 1350:13.6 1385:14.6'),
    ('wall', '1388:19.5 1425:18 1450:14'),
    ('tyre', '1480:44 1490:34 1505:21.7 1525:12.4 1560:9.9 1650:10.5 1720:7.7 1782:7.7 1805:12.4'),
    ('tyre', '1810:19 1920:19.9 1995:19 2010:23.6 2030:36.7 2050:43 2077:36'),
    ('tyre', '2170:30.5 2190:27.4 2220:27.4 2250:28.6 2280:30 2310:27.4 2330:21 2342:26.7 2345:40'),
    ('tyre', '2635:44 2650:25.5 2662:11.7 2675:8 2710:8 2745:9.2 2752:18 2772:27 2792:25.7'),
    ('fence', '3282:11 3310:12.4 3367:10.9'),
    ('tyre', '3600:40 3607:18 3615:12.4 3630:12.4'),
    ('wall', '3632:19 3645:14 3660:11.5 3700:10.5 3750:11 3795:12 3837:9.6'),
    ('wall', '3840:13 3875:9.9 3910:8.6 3940:9.5'),
    ('fence', '3927:14.9 3955:16.7 3990:23 4030:31 4050:33'),
    # direita (lado de fora)
    ('fence', '0:-9.7 40:-9.8 240:-9.5'),
    ('tyre', '240:-15 265:-15.7 290:-15 300:-17.6 325:-18 345:-22 357:-32 367:-44.5'),
    ('wall', '387:-45 390:-40.7 422:-40.5'),
    ('tyre', '475:-40.7 482:-27 486:-14'),
    ('fence', '497:-33 525:-23 560:-20 600:-20.4 645:-22'),
    ('tyre', '645:-22 690:-25.5 725:-24.5 760:-20.7'),
    ('tyre', '750:-25.7 780:-23 810:-24 860:-24.3 890:-24.5'),
    ('fence', '890:-24.5 910:-23.5 960:-22 980:-14.5 1002:-7.5 1025:-9.5 1110:-9.2 1210:-8.6 1260:-9.2'),
    ('fence', '1247:-10.7 1260:-18 1310:-18 1350:-17.2 1380:-18 1392:-22 1402:-33 1412:-45.7'),
    ('tyre', '1482:-45 1495:-38 1525:-32 1555:-29.5 1575:-31 1590:-34.5 1605:-35'),
    ('tyre', '1610:-38 1625:-29.5 1650:-24.7 1680:-24 1720:-26.3 1770:-28 1800:-28.5'),
    ('wall', '1852:-34.5 1905:-35.7 1930:-38 1955:-47'),
    ('tyre', '2410:-32 2415:-18 2425:-13 2445:-17 2470:-22 2500:-18 2515:-25.7 2522:-39.5'),
    ('tyre', '2845:-19 2875:-15.7 2905:-17 2925:-23'),
    ('fence', '2955:-33 2960:-28 2977:-26 2995:-27.6 3010:-34.5 3027:-43 3050:-39 3067:-38'),
    ('fence', '3072:-38.5 3127:-44 3150:-37 3190:-24.5 3225:-15 3240:-10.5'),
    ('tyre', '3240:-10.5 3255:-13 3262:-22 3280:-44'),
    ('tyre', '3300:-43 3350:-40 3375:-31 3390:-21 3410:-16.4 3440:-14.5 3465:-10'),
    ('fence', '3440:-27 3470:-20.7 3495:-12.6 3515:-10.7 3555:-9.9 3590:-10.7 3615:-13 3690:-13 3750:-12 3815:-11 3865:-9.5 3940:-9.9 3985:-9.5 '
              '4055:-10.7 4072:-10.4 4115:-9.2 4190:-8.9 4295:-9.6'),
]
PIT = [
    ('fence', '145:8.5 165:11.5 185:15'),
    ('wall', '267:10 310:8.8 327:10'),
    ('wall', '675:12 710:13 735:8.5 752:4 767:3 797:4.5'),
    ('tyre', '805:15 815:6 825:4.2 845:6.5 860:8.8 872:8.8'),
    ('wall', '875:15.5 910:10 945:4.2 987:4 1037:2.8'),
    ('wall', '1032:7.5 1060:4 1090:5 1140:7.5 1190:8 1275:8'),
    ('wall', '857:1 880:-2 910:-4 945:-5.2 987:-5 1020:-6.5 1050:-6.8 1090:-4.5 1145:.5'),
]


def rasters(xyz, cl, ground, size):
    """Topo das estruturas baixas (0,35 a 2,3 m) e altas (2,3 a 8 m) por celula de R; linha 0 = sul."""
    W, H = int(size[0] / R), int(size[1] / R)
    keep = np.isin(cl, (2, 19, 20))
    x, y, z = xyz[keep].T
    h = z - nd.map_coordinates(ground, [y, x], order=1, mode='nearest')
    c = (y / R).astype(int).clip(0, H - 1) * W + (x / R).astype(int).clip(0, W - 1)
    low, high = np.zeros(W * H), np.zeros(W * H)
    m = (h > .35) & (h < 2.3)
    np.maximum.at(low, c[m], h[m])
    m = (h >= 2.3) & (h < 8)
    np.maximum.at(high, c[m], h[m])
    return low.reshape(H, W), high.reshape(H, W)


def expand(text, C, D):
    """Guia -> pontos do plano a cada metro."""
    s, la = np.array([p.split(':') for p in text.split()], float).T
    at = np.arange(s[0], s[-1] + .01, .5)
    k = at.astype(int) % len(C)
    n = np.c_[-D[k][:, 1], D[k][:, 0]]
    p = C[k] + n * np.interp(at, s, la)[:, None]
    return resample(p)


def resample(p, step=1.0):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    keep = np.r_[True, np.diff(d) > 1e-6]
    n = max(2, int(round(d[-1] / step)) + 1)
    t = np.linspace(0, d[-1], n)
    return np.c_[np.interp(t, d[keep], p[keep, 0]), np.interp(t, d[keep], p[keep, 1])]


def snap(p, low, reach, smooth=2):
    """Desloca cada ponto na normal da guia para onde o laser viu a estrutura. Devolve pontos e a fracao com evidencia."""
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9
    n = np.c_[-t[:, 1], t[:, 0]]
    d = np.arange(-reach, reach + .01, R / 2)
    q = p[:, None] + n[:, None] * d[None, :, None]
    e = nd.map_coordinates(np.minimum(low, 1.2), [q[..., 1] / R - .5, q[..., 0] / R - .5], order=1)
    e = nd.gaussian_filter(e, (2.0, 2.0), mode='nearest')
    score = e - .08 * (d / reach) ** 2
    best = score.argmax(1)
    seen = e[np.arange(len(p)), best] > .12
    if seen.sum() < 4: return p, 0.0
    off = np.interp(np.arange(len(p)), np.where(seen)[0], d[best][seen])
    off = nd.gaussian_filter1d(nd.median_filter(off, 7, mode='nearest'), smooth, mode='nearest')
    return p + n * off[:, None], float(seen.mean())


def simplify(p, tol=.08):
    """Douglas-Peucker."""
    if len(p) < 3: return p
    a, b = p[0], p[-1]
    v = b - a
    L = np.linalg.norm(v)
    d = np.abs(v[0] * (p[:, 1] - a[1]) - v[1] * (p[:, 0] - a[0])) / L if L > 1e-6 else np.linalg.norm(p - a, axis=1)
    i = d.argmax()
    if d[i] < tol: return np.array([a, b])
    return np.vstack([simplify(p[:i + 1], tol)[:-1], simplify(p[i:], tol)])


def find_walls(low, high, track, pit):
    out = []
    for guides, (C, D) in ((TRACK, track), (PIT, pit)):
        for kind, text in guides:
            p = expand(text, C, D)
            first = .8 if 'pit' in kind else 2.5                    # as duas faces do muro dos boxes ficam a 2,5 m uma da outra
            p, _ = snap(p, low, first, 6)
            p, seen = snap(resample(p), low, .7, 5)
            kind = kind.split('-')[0]
            i = (p / R).astype(int)
            near = nd.maximum_filter(low, 5)[i[:, 1].clip(0, len(low) - 1), i[:, 0].clip(0, low.shape[1] - 1)]
            tall = nd.maximum_filter(high, 9)[i[:, 1].clip(0, len(low) - 1), i[:, 0].clip(0, low.shape[1] - 1)]
            out.append(dict(kind=kind, points=p, seen=seen, height=float(np.median(near[near > 0])) if (near > 0).any() else 1.0,
                            fence=float(np.median(tall[tall > 0])) if (tall > 0).sum() > 5 else 0.0))
    return out


def cover(walls, shape, reach=1.5):
    """Mascara (R) do chao a menos de `reach` dos muros, para nao virar lombada no terreno."""
    m = np.ones(shape, bool)
    for w in walls:
        q = resample(w['points'], .2)
        i = (q / R).astype(int)
        m[i[:, 1].clip(0, shape[0] - 1), i[:, 0].clip(0, shape[1] - 1)] = False
    return nd.distance_transform_edt(m) * R < reach
