"""Gera os dados de Interlagos usados pelo jogo a partir do LiDAR colorido.
Uso: python build.py PASTA_DE_TRABALHO PASTA_DE_SAIDA

Etapas: desenrola a pista -> rastreia as duas linhas brancas -> refaz o eixo -> mede alturas, zebras, solo, cores e arvores.
Coordenadas locais (E, N) em metros a partir do canto sudoeste; a saida usa x = leste, z = sul, com origem no centro da area."""
import json
import sys

import numpy as np
from PIL import Image
from pyproj import Transformer
from scipy import ndimage as nd
from scipy.interpolate import splev, splprep
from scipy.spatial import cKDTree

from fetch_lidar import E0, E1, N0, N1
from guides import LEFT, RIGHT, guide

WORK, OUT = sys.argv[1], sys.argv[2]
SX, SY = E1 - E0, N1 - N0
BASE = 730.0                     # altitude (m) que vira y = 0
HALF, DL = 16, .125              # meia-largura e resolucao lateral da faixa
M = int(2 * HALF / DL)
OFF = HALF - (np.arange(M) + .5) * DL   # + = esquerda no sentido da corrida
FINISH_S = 4263.0                # linha de chegada na faixa rastreada (lida na imagem)
GROUND, LOW, LOW2, TREE = 2, 20, 19, 5

pts = np.load(f'{WORK}/points.npz')
XYZ, COL, CL = pts['xyz'].astype(float), pts['col'] / 256.0, pts['cl']
near_ground = np.isin(CL, (GROUND, LOW, LOW2))
to_utm = Transformer.from_crs(4326, 31983, always_xy=True)


def utm(lonlat):
    a = np.array(lonlat, float)
    return np.c_[to_utm.transform(a[:, 0], a[:, 1])] - [E0, N0]


def resample(P, s, step=1.0):
    P = np.vstack([P, P[:1]])
    tck, _ = splprep(P.T, s=s, per=True)
    u = np.linspace(0, 1, 60001)
    f = np.array(splev(u, tck)).T
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(f, axis=0).T))]
    n = int(round(d[-1] / step))
    t = np.interp(np.arange(n) * d[-1] / n, d, u)
    C, D = np.array(splev(t, tck)).T, np.array(splev(t, tck, der=1)).T
    return C, D / np.linalg.norm(D, axis=1)[:, None], d[-1]


def project(C, D, xy, limit):
    dist, k = cKDTree(C).query(xy, distance_upper_bound=limit, workers=-1)
    ok = np.isfinite(dist)
    k = k[ok]
    v = xy[ok] - C[k]
    return ok, k + (v * D[k]).sum(1), D[k, 0] * v[:, 1] - D[k, 1] * v[:, 0]


def color_strip(C, D):
    xyz, col = XYZ[near_ground], COL[near_ground]
    ok, s, la = project(C, D, xyz[:, :2], HALF + 1)
    N = len(C)
    a, b = np.round(s).astype(int) % N, ((HALF - la) / DL).astype(int)
    q = (b >= 0) & (b < M)
    c = a[q] * M + b[q]
    blur = lambda v: nd.gaussian_filter(np.bincount(c, v, N * M).reshape(N, M), (.6, .5), mode=('wrap', 'nearest'))
    w = np.maximum(blur(np.ones(len(c))), 1e-3)
    return np.stack([blur(col[ok][q][:, j]) / w for j in range(3)], -1)


def edge_scores(im):
    r, g, b = np.moveaxis(im, -1, 0)
    lum, sat = im.mean(-1), np.abs(r - g) + np.abs(g - b)
    ridge = lum - .5 * (np.roll(lum, 5, 1) + np.roll(lum, -5, 1))
    ridge = 1.5 * np.clip(ridge, 0, 60) / 60 * np.clip(1.15 - sat / 32, 0, 1)   # branco puro; zebra e colorida
    asphalt = np.clip(1 - sat / 45, 0, 1) * np.clip(1 - np.maximum(lum - 150, 0) / 40, 0, 1) * (b > r - 4)
    cs, w = np.cumsum(asphalt, 1), 24
    left, right = np.zeros_like(asphalt), np.zeros_like(asphalt)
    left[:, 2:-w - 2] = (cs[:, w + 4:] - cs[:, 4:-w])[:, :M - w - 4] / w
    right[:, w + 4:] = (cs[:, w:-4] - cs[:, :-w - 4])[:, :M - w - 4] / w
    return ridge + .8 * left, ridge + .8 * right


def track_path(score, max_step, smooth):
    """Programacao dinamica: caminho continuo de maior pontuacao, com a volta fechada (3 voltas, usa a do meio)."""
    S = np.vstack([score] * 3)
    J, back = S[0].copy(), np.zeros(S.shape, 'i2')
    for i in range(1, len(S)):
        best, arg = np.full(M, -1e9), np.zeros(M, int)
        for d in range(-max_step, max_step + 1):
            v = np.roll(J, d) - smooth * d * d
            if d > 0: v[:d] = -1e9
            elif d < 0: v[d:] = -1e9
            m = v > best
            best[m], arg[m] = v[m], -d
        J, back[i] = best + S[i], arg
    p = np.empty(len(S), int)
    p[-1] = J.argmax()
    for i in range(len(S) - 1, 0, -1):
        p[i - 1] = p[i] + back[i][p[i]]
    n = len(score)
    return p[n:2 * n]


# --- 1. bordas -------------------------------------------------------------------------------------------------------
seed = utm(np.array(json.load(open('seed.geojson'))['features'][0]['geometry']['coordinates'])[:, :2])
if np.allclose(seed[0], seed[-1]): seed = seed[:-1]
C, D, _ = resample(seed, len(seed) * .5)
half = None
for it in range(4):
    N = len(C)
    im = color_strip(C, D)
    sl, sr = edge_scores(im)
    if it == 0: gl, gr, tol = guide(LEFT, N), guide(RIGHT, N), 1.7
    else:
        gl = np.interp(np.arange(N) / N * len(half), np.arange(len(half)), half)
        gr, tol = -gl, .7
    mask = lambda g: 9 * (np.abs(OFF[None] - g[:, None]) >= tol)
    args = (5, .01) if it == 0 else (2, .06)
    ol, orr = OFF[track_path(sl - mask(gl), *args)], OFF[track_path(sr - mask(gr), *args)]
    clean = lambda o: nd.gaussian_filter1d(nd.median_filter(o, 9, mode='wrap'), 2.5, mode='wrap')
    ol, orr = clean(ol), clean(orr)
    normal = np.c_[-D[:, 1], D[:, 0]]
    half = (ol - orr) / 2
    mid = C + normal * nd.gaussian_filter1d((ol + orr) / 2, 4, mode='wrap')[:, None]
    if it == 3: break
    C, D, _ = resample(mid, len(mid) * .02)
strip_len = N

# --- 2. eixo final, comecando na linha de chegada, estacoes de ~2 m ----------------------------------------------------
start = C[int(round(FINISH_S)) % N]
edgeL, edgeR = C + normal * ol[:, None], C + normal * orr[:, None]
C, D, length = resample(mid, len(mid) * .02)
i0 = np.argmin(np.hypot(*(C - start).T))
C, D = np.roll(C, -i0, 0), np.roll(D, -i0, 0)
N = len(C)


def edge_offset(E):
    ok, s, la = project(C, D, E, 14)
    o = np.argsort(s)
    s, la = s[o], la[o]
    return nd.gaussian_filter1d(np.interp(np.arange(N), np.r_[s - N, s, s + N], np.r_[la, la, la]), 1.5, mode='wrap')


wl, wr = edge_offset(edgeL), -edge_offset(edgeR)

# Saida dos boxes: a linha pintada divide um asfalto continuo e deixaria a pista com 5 m. A borda vira a de 12 m (minimo oficial)
# e a linha medida fica guardada a parte, para ser pintada.
PIT = (800, 1014)
in_pit = (np.arange(N) >= PIT[0]) & (np.arange(N) < PIT[1])
pit_line = wl[PIT[0]:PIT[1]].copy()
wl = np.where(in_pit, np.maximum(wl, 12 - wr), wl)
wl = np.where(nd.binary_dilation(in_pit, iterations=12), nd.gaussian_filter1d(wl, 5, mode='wrap'), wl)

# --- 3. alturas da pista -----------------------------------------------------------------------------------------------
HL = 14
xyz = XYZ[near_ground]
ok, s, la = project(C, D, xyz[:, :2], HL + 1)
h, k = xyz[ok, 2], np.round(s).astype(int) % N
nb = int(2 * HL / .5)
b = ((la + HL) / .5).astype(int)
q = (b >= 0) & (b < nb)
cell = k[q] * nb + b[q]
# mediana aproximada: descarta quem foge mais de 0,35 m da media local (muros, capim, carros)
cnt = np.maximum(np.bincount(cell, minlength=N * nb), 1)
low = np.full(N * nb, 1e9)
np.minimum.at(low, cell, h[q])
low = nd.median_filter(np.where(low > 1e8, np.nan, low).reshape(N, nb), (5, 3), mode='nearest').ravel()
keep = np.abs(h[q] - low[cell]) < .45
cell, hh = cell[keep], h[q][keep]
blur = lambda v: nd.gaussian_filter(np.bincount(cell, v, N * nb).reshape(N, nb), (4.0, 1.6), mode=('wrap', 'nearest'))
strip_w = blur(np.ones(len(cell)))
strip_h = blur(hh) / np.maximum(strip_w, 1e-6)
strip_h[strip_w < .05] = np.nan
fill = nd.distance_transform_edt(np.isnan(strip_h), return_distances=False, return_indices=True)
strip_h = strip_h[tuple(fill)]
residual = hh - strip_h.ravel()[cell]


def height_at(si, lat):
    return nd.map_coordinates(strip_h, [np.asarray(si, float), (np.asarray(lat, float) + HL) / .5 - .5], order=1, mode='grid-wrap')


# --- 4. terreno (1 m) --------------------------------------------------------------------------------------------------
W, H = SX + 1, SY + 1
g = np.isin(CL, (GROUND, LOW))
gx, gy, gz = XYZ[g].T
c = np.round(gy).astype(int) * W + np.round(gx).astype(int)
low = np.full(W * H, 1e9)
np.minimum.at(low, c, gz)
low = np.where(low > 1e8, np.nan, low).reshape(H, W)
c2 = np.round(XYZ[CL == GROUND][:, 1]).astype(int) * W + np.round(XYZ[CL == GROUND][:, 0]).astype(int)
n2 = np.bincount(c2, minlength=W * H).reshape(H, W)
z2 = np.bincount(c2, XYZ[CL == GROUND][:, 2], W * H).reshape(H, W) / np.maximum(n2, 1)
dtm = np.where(n2 > 0, z2, low)


def fill_pyramid(a, valid):
    """Preenche buracos com a media dos vizinhos, do grosso para o fino (sob predios, copas e no lago)."""
    if valid.all() or min(a.shape[:2]) < 4: 
        out = a.copy(); out[~valid] = a[valid].mean(0) if valid.any() else 0; return out
    v = valid.astype(float)
    vv = v[..., None] if a.ndim == 3 else v
    pad = [(0, a.shape[0] % 2), (0, a.shape[1] % 2)]
    A, V = np.pad(np.where(vv > 0, a, 0), pad + [(0, 0)] * (a.ndim - 2)), np.pad(v, pad)
    red = lambda x: x[::2, ::2] + x[1::2, ::2] + x[::2, 1::2] + x[1::2, 1::2]
    n = red(V)
    small = red(A) / np.maximum(n[..., None] if a.ndim == 3 else n, 1e-9)
    small = fill_pyramid(small, n > 0)
    big = nd.zoom(small, (2, 2) + (1,) * (a.ndim - 2), order=1)[:a.shape[0], :a.shape[1]]
    return np.where(vv > 0, a, big)


valid = ~np.isnan(dtm)
dtm = fill_pyramid(np.nan_to_num(dtm), valid)
dtm = nd.gaussian_filter(nd.grey_opening(dtm, size=(5, 5)), .8)   # tira muros finos e carros
gy_, gx_ = np.mgrid[0:H, 0:W]
grid = np.c_[gx_.ravel(), gy_.ravel()].astype(float)
ok, s, la = project(C, D, grid, 14)
edge = np.where(la > 0, wl[np.round(s).astype(int) % N], wr[np.round(s).astype(int) % N])
fade = np.clip((edge + 5 - np.abs(la)) / 3, 0, 1)                 # junto da pista vale a superficie medida da faixa
flat = dtm.ravel()
flat[np.where(ok)[0]] = flat[ok] * (1 - fade) + height_at(s % N, la) * fade
dtm = flat.reshape(H, W)

# --- 5. foto aerea (0,5 m) e tipos de solo ------------------------------------------------------------------------------
R = .5
PW, PH = int(SX / R), int(SY / R)
c = ((SY - XYZ[near_ground][:, 1]) / R).astype(int).clip(0, PH - 1) * PW + (XYZ[near_ground][:, 0] / R).astype(int).clip(0, PW - 1)
n = np.bincount(c, minlength=PW * PH).reshape(PH, PW)
photo = np.stack([np.bincount(c, COL[near_ground][:, j], PW * PH).reshape(PH, PW) / np.maximum(n, 1) for j in range(3)], -1)
photo = fill_pyramid(photo, n > 0)
r, gg, b = np.moveaxis(nd.gaussian_filter(photo, (.8, .8, 0)), -1, 0)
lum = (r + gg + b) / 3
sat = np.maximum.reduce([r, gg, b]) - np.minimum.reduce([r, gg, b])
kind = np.zeros((PH, PW), 'u1')                                   # 0 grama/terra
kind[(sat < 26) & (b > r - 5) & (lum > 50) & (lum < 172)] = 1      # 1 asfalto
kind[(gg - r > 26) & (b - r > 14)] = 2                             # 2 asfalto pintado (escape)
kind[(sat < 30) & (lum >= 172)] = 3                                # 3 concreto/patio claro
kind = nd.median_filter(kind, 5)
py, px = np.mgrid[0:PH, 0:PW]
grid = np.c_[(px.ravel() + .5) * R, SY - (py.ravel() + .5) * R]
ok, s, la = project(C, D, grid, 14)
si = np.round(s).astype(int) % N
on = (la < wl[si]) & (la > -wr[si])
kind.ravel()[np.where(ok)[0][on]] = 1

# --- 6. zebras ----------------------------------------------------------------------------------------------------------
im = color_strip(C, D)
kerbs = []
for side, w in ((1, wl), (-1, wr)):
    d = np.arange(.25, 3.5, .125)
    cols = ((HALF - side * (w[:, None] + d[None])) / DL).astype(int).clip(0, M - 1)
    px3 = im[np.arange(N)[:, None], cols]
    L_, Y_ = px3.mean(-1), (px3[..., 0] + px3[..., 1]) / 2 - px3[..., 2]
    bright = nd.uniform_filter1d(((L_ > 150) & (Y_ > 10)).astype(float), 7, axis=0, mode='wrap')
    width = (bright > .5).sum(1) * .125
    on = nd.binary_closing(nd.binary_opening(np.r_[width, width] > .45, iterations=2), iterations=5)[:N]
    lab, cnt_ = nd.label(on)
    if on[0] and on[-1] and cnt_ > 1: lab[lab == cnt_] = 1
    for j in range(1, lab.max() + 1):
        idx = np.where(lab == j)[0]
        # Trechos curtos sao falso positivo; na reta dos boxes (s < 300) o amarelo e branco e do muro.
        if len(idx) < 18 or idx[0] < 300: continue
        if idx[0] == 0 and idx[-1] == N - 1:
            gap = np.argmax(np.diff(idx) > 1)
            a, z = idx[gap + 1], idx[gap] + N
        else: a, z = idx[0], idx[-1]
        kerbs.append(dict(side='left' if side > 0 else 'right', start=int(a), end=int(z), width=round(float(np.median(width[idx])) + .25, 2)))
kerbs.sort(key=lambda x: x['start'])

# --- 7. arvores ---------------------------------------------------------------------------------------------------------
t = XYZ[CL == TREE]
c = np.round(t[:, 1]).astype(int) * W + np.round(t[:, 0]).astype(int)
top = np.full(W * H, -1e9)
np.maximum.at(top, c, t[:, 2])
canopy = nd.gaussian_filter(np.clip(top.reshape(H, W) - dtm, 0, 40), 1)
peak = (canopy == nd.maximum_filter(canopy, 7)) & (canopy > 2.5)
ty, tx = np.where(peak)
trees = np.c_[tx - SX / 2, SY / 2 - ty, dtm[ty, tx] - BASE, canopy[ty, tx]]

# --- 8. nomes dos trechos -----------------------------------------------------------------------------------------------
names = []
for name, line in json.load(open('osm-names.json')).items():
    ok, s, _ = project(C, D, utm(line), 20)
    if ok.any():
        a = np.angle(np.exp(2j * np.pi * s / N).mean()) / 2 / np.pi * N % N
        names.append(dict(name=name.replace('Curva do Laranjinha', 'Laranjinha'), at=int(round(a))))
RENAME = {'Descida do Lago': 'Curva do Lago'}                     # no OSM a curva leva o nome da descida
for x in names: x['name'] = RENAME.get(x['name'], x['name'])
names.append(dict(name='Pinheirinho', at=2480))                   # sem nome no OSM; posicionada pela ordem das curvas
names.append(dict(name='Reta dos Boxes', at=4100))
names.sort(key=lambda x: x['at'])

# --- saida --------------------------------------------------------------------------------------------------------------
n_out = int(round(length / 2))
si = np.arange(n_out) * N / n_out
F = np.linspace(-1, 1, 9)
pick = lambda v: np.interp(si, np.arange(N + 1), np.r_[v, v[:1]])
cx, cy, l_, r_ = pick(C[:, 0]), pick(C[:, 1]), pick(wl), pick(wr)
lat = np.where(F[None] < 0, -F[None] * l_[:, None], -F[None] * r_[:, None])   # da esquerda para a direita
hs = height_at(np.repeat(si, 9), lat.ravel()).reshape(-1, 9) - BASE
track = dict(
    id='interlagos', name='Autódromo José Carlos Pace', place='São Paulo, Brasil', officialLength=4309, length=round(length, 2),
    baseAltitude=BASE, size=[SX, SY], stationStep=length / n_out, terrainStep=2, photoStep=R,
    startLineAt=30.0, grid=dict(slots=28, poleAt=28.0, spacing=8.0, poleLateral=-4.0, otherLateral=3.0),
    provenance=dict(
        axis='medido', edges='medido', elevation='medido', camber='medido', kerbPosition='medido', surfaces='derivado', trees='derivado',
        kerbProfile='estimado', startFinishLines='derivado',
        source='LiDAR colorido, Prefeitura de São Paulo (pmsp-lidar)', heightNoise=round(float(residual.std()), 3)),
    x=np.round(cx - SX / 2, 3).tolist(), z=np.round(SY / 2 - cy, 3).tolist(),
    left=np.round(l_, 3).tolist(), right=np.round(r_, 3).tolist(),
    heights=np.round(hs, 3).ravel().tolist(), kerbs=kerbs, sections=names,
    pitExitLine=dict(start=PIT[0], offsets=np.round(pit_line[::5], 2).tolist(), step=5))
json.dump(track, open(f'{OUT}/track.json', 'w'), ensure_ascii=False, separators=(',', ':'))
np.round((dtm[::-1][::2, ::2] - BASE + 100) * 100).clip(0, 65535).astype('<u2').tofile(f'{OUT}/terrain.bin')
Image.fromarray(photo.clip(0, 255).astype('u1')).save(f'{OUT}/photo.webp', quality=82, method=6)
Image.fromarray(kind * 60).save(f'{OUT}/surface.png', optimize=True)
np.round(trees * 10).clip(-32768, 32767).astype('<i2').tofile(f'{OUT}/trees.bin')

mean = hs.mean(1)
ripple = strip_h[:, 14:42] - nd.gaussian_filter1d(strip_h[:, 14:42], 12, axis=0, mode='wrap')
print('ondulacao (fina, <~40 m) rms m', ripple[:, 10:18].std().round(4), 'p99', np.percentile(abs(ripple[:, 10:18]), 99).round(3))
print('comprimento', round(length, 1), 'faixa rastreada', strip_len, 'estacoes', n_out)
print('largura', np.percentile(l_ + r_, [0, 5, 50, 95, 100]).round(1), 'desnivel', round(np.ptp(mean), 2), 'residuo rms', residual.std().round(3))
slope = nd.gaussian_filter1d(np.gradient(np.r_[mean, mean], 2), 4)[:n_out] * 100
print('rampa max/min %', slope.max().round(1), slope.min().round(1), 'arvores', len(trees), 'terreno', dtm[::2, ::2].shape)
d2 = np.unwrap(np.arctan2(D[:, 1], D[:, 0]))
turn = np.gradient(nd.gaussian_filter1d(np.r_[d2, d2 + (d2[-1] - d2[0])], 3))[:N]
print('raio minimo', (1 / np.abs(turn).max()).round(1), 'em s', int(np.abs(turn).argmax()))
for k_ in kerbs: print(k_)
print(names)
