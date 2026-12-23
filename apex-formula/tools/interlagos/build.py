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

import buildings
import pitlane
import walls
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
XYZ, COL, CL = pts['xyz'].astype(float), (pts['col'][:, :3] / 256.0).astype('f4'), pts['cl']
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
PIT = (838, 1014)                                                  # antes disso ha um muro entre a pista e os boxes
in_pit = (np.arange(N) >= PIT[0]) & (np.arange(N) < PIT[1])
pit_line = wl[PIT[0]:PIT[1]].copy()
wl = np.where(in_pit, np.maximum(wl, 12 - wr), wl)
wl = np.where(nd.binary_dilation(in_pit, iterations=12) & (np.arange(N) >= PIT[0]), nd.gaussian_filter1d(wl, 5, mode='wrap'), wl)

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
bare = nd.gaussian_filter(nd.grey_opening(dtm, size=(9, 9)), .8)   # chao sem nada fino, so para detectar muros

# --- 4b. faixa de boxes e muros ----------------------------------------------------------------------------------------
roof, roof_rgb = buildings.raster(XYZ, COL, CL, (SX, SY))
FRONT = ((165.0, 1250 - 744.0), (241.5, 1250 - 1028.0))            # fachada das garagens, refinada abaixo
a, b = np.array(FRONT)
u = (b - a) / np.linalg.norm(b - a)
v = np.array([-u[1], u[0]])                                        # aponta para dentro do predio
r6 = XYZ[CL == 6]
rel = r6[:, :2] - a
al, ac = rel @ u, rel @ v
m = (al > 0) & (al < np.linalg.norm(b - a)) & (ac > -4) & (ac < 32) & (r6[:, 2] - nd.map_coordinates(bare, [r6[:, 1], r6[:, 0]], order=1) > 4)
al, ac, az = al[m], ac[m], r6[m, 2]
bins = (al / 5).astype(int)
near = np.array([np.percentile(ac[bins == i], 2) if (bins == i).sum() > 30 else np.nan for i in range(bins.max() + 1)])
q = ~np.isnan(near)
x_ = np.arange(len(near)) * 5 + 2.5
fit = np.polyfit(x_[q], near[q], 1)
for _ in range(3): 
    res = np.abs(np.where(q, near - np.polyval(fit, x_), 9))
    fit = np.polyfit(x_[res < 1.2], near[res < 1.2], 1)
span = np.linalg.norm(b - a)
FRONT = (a + v * np.polyval(fit, 0), b + v * np.polyval(fit, span))
print('fachada', np.round(FRONT, 1).tolist(), 'afastamentos', np.round(near, 1).tolist())
pit = pitlane.measure(XYZ, COL, CL, FRONT)
print('boxes: linhas vistas', np.round(pit['seen'], 2), 'largura', np.percentile(pit['left'] - pit['right'], [5, 50, 95]).round(1))
low_, high_ = walls.rasters(XYZ, CL, bare, (SX, SY))
barriers = [w_ for w_ in walls.find_walls(low_, high_, (C, D), (pit['C'], pit['D'])) if w_['seen'] > .3]
for w_ in barriers: print(w_['kind'], np.round(w_['points'][0], 0), 'visto', round(w_['seen'], 2), 'altura', round(w_['height'], 2), 'grade', round(w_['fence'], 1))
under = walls.cover(barriers, low_.shape)
idx = (np.round(np.mgrid[0:H, 0:W] / walls.R).astype(int))
under = under[idx[0].clip(0, under.shape[0] - 1), idx[1].clip(0, under.shape[1] - 1)]
dtm = fill_pyramid(np.where(under, 0, dtm), ~under)
dtm = nd.gaussian_filter(nd.grey_opening(dtm, size=(5, 5)), .8)   # tira muros finos e carros
gy_, gx_ = np.mgrid[0:H, 0:W]
grid = np.c_[gx_.ravel(), gy_.ravel()].astype(float)
ok, s, la = project(C, D, grid, 14)
edge = np.where(la > 0, wl[np.round(s).astype(int) % N], wr[np.round(s).astype(int) % N])
fade = np.clip((edge + 5 - np.abs(la)) / 3, 0, 1)                 # junto da pista vale a superficie medida da faixa
flat = dtm.ravel()
flat[np.where(ok)[0]] = flat[ok] * (1 - fade) + height_at(s % N, la) * fade
# faixa de boxes, fora da pista
i, ps, pl = pitlane.local(pit['C'], pit['D'], grid, 15)
k = np.round(ps).astype(int).clip(0, len(pit['C']) - 1)
out_ = np.maximum(pl - pit['paved'][k], pit['right'][k] - pl)
fade = np.clip((5 - out_) / 3, 0, 1)
on_track = np.zeros(len(grid))
on_track[np.where(ok)[0]] = np.clip((edge + 3 - np.abs(la)) / 3, 0, 1)
fade *= 1 - on_track[i]
flat[i] = flat[i] * (1 - fade) + pitlane.height(pit, ps, pl) * fade
# sob o predio dos boxes nao ha medida do chao: fica logo abaixo do piso das garagens
fr = np.array(FRONT)
fu = (fr[1] - fr[0]) / np.linalg.norm(fr[1] - fr[0])
rel = grid - fr[0]
al_, ac_ = rel @ fu, rel @ np.array([-fu[1], fu[0]])
m = (al_ > -1) & (al_ < span + 1) & (ac_ > -.5) & (ac_ < 24)
edge_pts = fr[0] + np.arange(0, span)[:, None] * fu
_, es, el = pitlane.local(pit['C'], pit['D'], edge_pts, 15)
sill = pitlane.height(pit, es, el)
flat[m] = np.interp(al_[m], np.linspace(0, span, len(sill)), sill) - .2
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
i, ps, pl = pitlane.local(pit['C'], pit['D'], grid, 15)
k = np.round(ps).astype(int).clip(0, len(pit['C']) - 1)
kind.ravel()[i[(pl < pit['paved'][k]) & (pl > pit['right'][k])]] = 1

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

# --- 7b. construcoes ----------------------------------------------------------------------------------------------------
gz9 = lambda p: nd.map_coordinates(dtm, [p[:, 1], p[:, 0]], order=1, mode='nearest')
yy, xx = np.mgrid[0:H, 0:W]
cells = np.c_[xx.ravel(), yy.ravel()].astype(float)
ok, cs_, cl_ = project(C, D, cells, 62)
S_, L_ = np.full(W * H, -1.0), np.full(W * H, 999.0)
S_[ok], L_[ok] = cs_ % N, cl_
S_, L_ = S_.reshape(H, W), L_.reshape(H, W)
blocked = (np.abs(L_) < 16)
covered = []
for lo, hi in ((4236, 4400), (62, 116), (122, 300)):              # arquibancadas cobertas da reta, lado direito
    s2 = np.where(S_ < 1000, S_ + N, S_) if hi > N else S_
    zone = (s2 > lo) & (s2 < (N + 40 if lo > 4000 else hi)) & (L_ < -9) & (L_ > -50) & ~np.isnan(roof)
    h_ = np.where(zone, roof - dtm, 0)
    lab, n_ = nd.label(h_ > 10)
    k = np.bincount(lab.ravel())[1:].argmax() + 1
    m = lab == k
    c0, u0, hl, hw = buildings.rectangle(np.argwhere(m)[:, ::-1].astype(float))
    if (u0 @ D[int((lo + 30) % N)]) < 0: u0 = -u0
    p = np.argwhere(m)[:, ::-1].astype(float)
    t_ = (p - c0) @ u0
    f = np.polyfit(t_, roof[m], 1)
    covered.append(dict(center=c0, along=u0, half=(hl, hw), roof=(np.polyval(f, -hl), np.polyval(f, hl))))
    blocked |= nd.binary_dilation(m, iterations=4)
    print('arquibancada coberta', np.round(c0), round(2 * hl, 1), 'x', round(2 * hw, 1), 'teto', np.round(covered[-1]['roof'], 1))

# arquibancada descoberta: frente, fundo e alturas a cada 4 m
bleacher = []
high6 = XYZ[(CL == 6) | (CL == LOW2)]
ok, hs_, hl_ = project(C, D, high6[:, :2], 42)
hz = high6[ok, 2]
for s0 in range(3700, 4226, 4):
    m = (np.abs(hs_ - s0) < 2) & (hl_ < -11.5) & (hl_ > -40)
    o_, z_ = -hl_[m], hz[m] - height_at([s0], [0])
    if m.sum() < 40: continue
    prof = np.array([np.median(z_[(o_ >= d) & (o_ < d + 1)]) if ((o_ >= d) & (o_ < d + 1)).sum() > 3 else np.nan for d in range(11, 40)])
    d = np.arange(11, 40) + .5
    good = ~np.isnan(prof) & (prof > .8) & (prof < 10.5)
    if good.sum() < 6: continue
    f = np.polyfit(d[good], prof[good], 1)
    good &= np.abs(prof - np.polyval(f, d)) < 1.2
    if good.sum() < 6: continue
    f = np.polyfit(d[good], prof[good], 1)
    bleacher.append((s0, d[good].min() - .5, d[good].max() + .5, *f))
bleacher = np.array(bleacher)
for j in range(1, 3): bleacher[:, j] = nd.gaussian_filter1d(nd.median_filter(bleacher[:, j], 9, mode='nearest'), 2, mode='nearest')
rise = nd.gaussian_filter1d(nd.median_filter(bleacher[:, 3], 11, mode='nearest'), 3, mode='nearest')
mid_ = nd.gaussian_filter1d(nd.median_filter(bleacher[:, 3] * 22 + bleacher[:, 4], 9, mode='nearest'), 2, mode='nearest')   # altura a 22 m do eixo
bleacher[:, 3], bleacher[:, 4] = rise, mid_ - rise * 22
print('arquibancada descoberta'); print(bleacher[::12].round(2))
zone = (S_ > 3690) & (S_ < 4235) & (L_ < -10) & (L_ > -42)
blocked |= zone

# predio dos boxes: comprimento da fachada, profundidade e topo por trecho
deep = np.array([np.percentile(ac[bins == i], 97) for i in range(bins.max() + 1) if (bins == i).sum() > 30])
tops = [(float(i * 20 + 10), float(np.median(az[(al // 20 == i) & (ac > 3) & (ac < 18)]))) for i in range(int(span // 20))]
front = np.array(FRONT)
fu = (front[1] - front[0]) / span
fv = np.array([-fu[1], fu[0]])
rel = cells - front[0]
blocked |= ((rel @ fu > -6) & (rel @ fu < span + 6) & (rel @ fv > -8) & (rel @ fv < np.median(deep) + 2)).reshape(H, W)
print('predio dos boxes', round(span, 1), 'x', np.round(deep, 1).tolist(), tops)
# passarela sobre a reta (s ~ 292)
bm = (np.abs(L_) < 34) & (S_ > 284) & (S_ < 304)
blocked |= bm
ok, bs, bl_ = project(C, D, high6[:, :2], 30)
b6 = high6[ok]
m = (bs > 284) & (bs < 304) & (np.abs(bl_) < 9) & (b6[:, 2] - height_at([292], [0]) > 4)
c0, u0, hl, hw = buildings.rectangle(b6[m][:, :2])
if (u0 @ np.array([-D[292, 1], D[292, 0]])) < 0: u0 = -u0              # aponta para a esquerda
bridge = dict(center=c0, along=u0, halfWidth=hw, y=np.percentile(b6[m][:, 2], [2, 98]))
print('passarela', np.round(c0, 1), 'meia-largura', round(hw, 1), 'acima do asfalto', np.round(bridge['y'] - height_at([292], [0]), 1), len(b6[m]))
# portico da largada
a6 = XYZ[(CL == LOW2) | (CL == 6) | (CL == LOW)]
ok, gs, gl = project(C, D, a6[:, :2], 9)
a6 = a6[ok]
m = (gs > 40) & (gs < 100) & (np.abs(gl) < 6) & (a6[:, 2] - height_at(np.clip(gs, 0, N - 1), np.zeros(len(gs))) > 3)
gantry = dict(at=float(np.median(gs[m])), y=np.percentile(a6[m][:, 2] - height_at([66], [0]), [5, 95]), n=int(m.sum())) if m.sum() > 5 else None
print('portico', gantry)
# estruturas de evento encostadas na pista (s 1780-1850 e 3070-3125, lado direito) sao temporarias: ficam de fora
blocked |= ((S_ > 1730) & (S_ < 1860) | (S_ > 3060) & (S_ < 3135)) & (L_ < 0) & (L_ > -60)
houses = buildings.outlines(roof, roof_rgb, dtm, blocked)
print('construcoes', len(houses), 'vertices', sum(len(b['points']) for b in houses))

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
to_x = lambda p: np.round(np.asarray(p)[..., 0] - SX / 2, 2)
to_z = lambda p: np.round(SY / 2 - np.asarray(p)[..., 1], 2)
flat_xz = lambda p: np.stack([to_x(p), to_z(p)], -1).ravel().tolist()
vec = lambda u: [round(float(u[0]), 5), round(float(-u[1]), 5)]
np_ = len(pit['C'])
pi = np.arange(0, np_ - 1e-6, 1.5)
pk = lambda v: np.interp(pi, np.arange(np_), v)
paved, right = pk(pit['paved']), pk(pit['right'])
lat = paved[:, None] + (right - paved)[:, None] * np.linspace(0, 1, 9)[None]
ph = pitlane.height(pit, np.repeat(pi, 9), lat.ravel()) - BASE
scene = dict(
    pit=dict(step=1.5, boxes=list(pitlane.BOXES), x=to_x(np.c_[pk(pit['C'][:, 0]), pk(pit['C'][:, 1])]).tolist(), z=to_z(np.c_[pk(pit['C'][:, 0]), pk(pit['C'][:, 1])]).tolist(),
             paved=np.round(paved, 2).tolist(), left=np.round(pk(pit['left']), 2).tolist(), right=np.round(right, 2).tolist(), heights=np.round(ph, 3).tolist()),
    walls=[dict(kind=w_['kind'], height=round(w_['height'], 2), fence=round(w_['fence'], 1), seen=round(w_['seen'], 2), points=flat_xz(walls.simplify(w_['points']))) for w_ in barriers],
    covered=[dict(center=flat_xz(c['center']), along=vec(c['along']), half=np.round(c['half'], 2).tolist(), roof=np.round(np.array(c['roof']) - BASE, 2).tolist()) for c in covered],
    bridge=dict(center=flat_xz(bridge['center']), along=vec(bridge['along']), halfWidth=round(bridge['halfWidth'], 2), y=np.round(bridge['y'] - BASE, 2).tolist()),
    gantry=gantry and dict(at=round(gantry['at'], 1), above=np.round(gantry['y'], 1).tolist()),
    bleacher=np.round(bleacher, 3).tolist(),
    garages=dict(front=flat_xz(front), depth=round(float(np.median(deep)), 1), tops=[[t0, round(z0 - BASE, 2)] for t0, z0 in tops]),
    buildings=[dict(p=flat_xz(b['points']), y=[round(b['base'] - BASE, 1), round(b['top'] - BASE, 1)], c='%02x%02x%02x' % tuple(int(v) for v in np.clip(b['color'], 0, 255))) for b in houses])
json.dump(scene, open(f'{OUT}/scene.json', 'w'), separators=(',', ':'))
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
