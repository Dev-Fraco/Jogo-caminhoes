"""Cratera Jezero em alta definição, em volta do depósito Three Forks: níveis 7 a 15 de relevo e cor.

Uso: python3 tools/build-jezero.py <M20_JezeroCrater_CTXDEM_20m.tif> <M20_JezeroCrater_CTXortho_mosaic_5m.tif> <relevo HiRISE.npz> <foto HiRISE.npz>
Fonte: USGS Astrogeology, mosaicos de navegação do pouso da Mars 2020 (CTX e HiRISE, domínio público). Os .npz são recortes {a, T (afim), crs}.
A foto é em tons de cinza: a cor vem do mosaico Viking já gravado, clareada ou escurecida pela foto. Rode depois build-terrain-index.mjs.
"""
import struct, sys, time, zlib
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
import rasterio
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent))
from terrain_common import FACES, INNER, N, bilinear, box, encode_heights, lonlat, tile_dirs  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / 'public/terrain/mars'
F, R, RAD = 1 / 169.894, 3396190.0, np.pi / 180
CENTRE = (18.4528, 77.4072)                      # planície de Three Forks, posição aproximada
# nível: (raio de blocos em relevo, em cor); fração de bloco em volta do ponto
PLAN = {7: (0.45, 0.45), 9: (1.0, 1.0), 11: (1.5, 1.6), 13: (1.8, 2.3), 15: (0, 2.6)}
TAN = np.array([128, 88, 58], 'f4')                 # tom médio, em sRGB
QUANT = {7: 2.0, 9: 0.6, 11: 0.2, 13: 0.08}


def eqc(lon, lat): return lon * RAD * R * np.cos(18.4663 * RAD), lat * RAD * R
def eqc0(lon, lat): return lon * RAD * R, lat * RAD * R
def ortho(lon, lat):
    a, b, c = lat * RAD, (lon - 77.4298) * RAD, 18.4663 * RAD
    return R * np.cos(a) * np.sin(b), R * (np.cos(c) * np.sin(a) - np.sin(c) * np.cos(a) * np.cos(b))


class Layer:
    """Imagem com pirâmide de médias, projeção e uma margem em que ela se funde com a de baixo."""
    def __init__(self, a, T, proj, margin, bad):
        self.T, self.proj, self.margin = T, proj, margin
        a = a.astype('f4'); ok = (~bad(a)).astype('f4'); a = np.where(ok > 0, a, 0); self.m = [(a, ok)]
        while min(self.m[-1][0].shape) > 200:
            a, ok = self.m[-1]; h, w = (n // 2 * 2 for n in a.shape); s = lambda x: x[:h, :w].reshape(h // 2, 2, w // 2, 2).mean((1, 3)); o = s(ok); self.m.append((np.where(o > 0, s(a * ok) / np.maximum(o, 1e-6), 0), (o > 0.99).astype('f4')))

    def sample(self, lon, lat, texel):
        x, y = self.proj(lon, lat); T = self.T; px, py = (x - T[2]) / T[0], (y - T[5]) / T[4]; k = int(np.clip(np.log2(max(1, texel / T[0])), 0, len(self.m) - 1)); a, ok = self.m[k]; s = 2 ** k
        h, w = self.m[0][0].shape; edge = np.minimum(np.minimum(px, w - px), np.minimum(py, h - py)) * T[0]
        v, o = bilinear(a, px / s - 0.5, py / s - 0.5, False), bilinear(ok, px / s - 0.5, py / s - 0.5, False)
        t = np.clip(edge / self.margin, 0, 1); return v, np.where(o > 0.999, t * t * (3 - 2 * t), 0)


def decode(p):
    b = p.read_bytes(); q = struct.unpack('<f', b[4:8])[0]; raw = np.frombuffer(zlib.decompress(b[8:]), 'u1').astype('i4'); z = raw[:N * N] + (raw[N * N:] << 8); r = np.where(z & 1, -((z + 1) >> 1), z >> 1).reshape(N, N).tolist(); up = [0] * N; out = []
    for j in range(N):
        row = []; left = diag = 0
        for i in range(N):
            u = up[i]
            if j == 0: med = left
            elif i == 0: med = u
            else: med = min(left, u) if diag >= max(left, u) else max(left, u) if diag <= min(left, u) else left + u - diag
            left = med + r[j][i]; row.append(left); diag = u
        out.append(row); up = row
    return np.array(out, 'f4') * q


def locate(d, l):
    """Face, u e v de cada direção; aqui toda a região cabe numa face só."""
    f = max(range(6), key=lambda i: d[..., 0].ravel()[0] * FACES[i][0][0] + d[..., 1].ravel()[0] * FACES[i][0][1] + d[..., 2].ravel()[0] * FACES[i][0][2]); n, a, b = FACES[f]; q = 1 / (d @ n); return f, (d @ a) * q, (d @ b) * q


CACHE = {}
def baked(kind, d):
    """O que já existe no jogo, do bloco mais fino gravado antes (até o nível 5)."""
    f, u, v = locate(d, 0)
    for l in (5, 4, 3):
        n = 2 ** l; x, y = int((u.mean() + 1) / 2 * n), int((v.mean() + 1) / 2 * n); p = OUT / kind / f"{l}-{f}-{x}-{y}.{'bin' if kind == 'h' else 'webp'}"
        if not p.exists(): continue
        if p not in CACHE: CACHE[p] = decode(p) if kind == 'h' else np.asarray(Image.open(p).convert('RGB')).astype('f4')
        return bilinear(CACHE[p], ((u + 1) / 2 * n - x) * INNER + 3.5, ((v + 1) / 2 * n - y) * INNER + 3.5, False)
    raise SystemExit('faltam os blocos de Marte')


def bake(job):
    kind, f, l, x, y = job; ss = 1 if l == 15 else 2; d = tile_dirs(f, l, x, y, ss); lon, lat = lonlat(d, F); texel = 5.3347e6 / 2 ** l / INNER / ss; p = OUT / kind / f"{l}-{f}-{x}-{y}.{'bin' if kind == 'h' else 'webp'}"
    v = baked(kind, d)
    if kind == 'h':
        for L in (CTXH, HIH): a, w = L.sample(lon, lat, texel); v = v * (1 - w) + a * w
        p.write_bytes(encode_heights(box(v, ss), QUANT[l]))
    else:
        # O mosaico Viking sai escuro e esverdeado aqui; as fotos do jipe mostram areia parda e rocha castanha.
        a, w = CTXC.sample(lon, lat, texel); g = 1 - w + (a / CTXC.mean) ** 0.8 * w; base = v * (1 - w[..., None]) + TAN * w[..., None]
        if l >= 11: a, w = HIC.sample(lon, lat, texel); g = g * (1 - w) + (np.maximum(a, 6) / HIC.mean) ** 0.72 * w
        g = np.where(g > 1.25, 1.25 + 0.55 * np.tanh((g - 1.25) / 0.7), np.maximum(g, 0.22))[..., None]
        # Rocha escura, vulcânica, é mais cinza; areia e poeira claras, mais alaranjadas.
        warm = np.clip((g - 0.5) / 0.8, 0, 1); c = base * g; lum = c.mean(-1, keepdims=True); c = lum + (c - lum) * (0.66 + 0.44 * warm)
        Image.fromarray(np.clip(box(c, ss), 0, 255).astype('u1')).save(p, quality=80, method=5)
    return kind, l, p.stat().st_size


if __name__ == '__main__':
    t0 = time.time()
    with rasterio.open(sys.argv[1]) as d: CTXH = Layer(d.read(1), d.transform[:6], eqc, 4000, lambda a: a < -1e5)
    with rasterio.open(sys.argv[2]) as d: CTXC = Layer(d.read(1), d.transform[:6], eqc, 4000, lambda a: a == 0)
    z = np.load(sys.argv[3], allow_pickle=False); HIH = Layer(z['a'], z['T'], eqc0, 350, lambda a: a < -1e5)
    z = np.load(sys.argv[4], allow_pickle=False); HIC = Layer(z['a'], z['T'], ortho, 250, lambda a: a == 0)
    lat, lon = CENTRE
    for L in (CTXC, HIC): a, ok = L.m[5]; L.mean = float(a[ok > 0].mean())
    print('camadas', round(time.time() - t0), CTXC.mean, HIC.mean)
    za = np.arctan(np.tan(lat * RAD) * (1 - F) ** 2); d = np.array([np.cos(za) * np.cos(lon * RAD), np.cos(za) * np.sin(lon * RAD), np.sin(za)]); f, u, v = locate(d[None], 0); jobs = []
    for l, rs in PLAN.items():
        n = 2 ** l; X, Y = (u[0] + 1) / 2 * n, (v[0] + 1) / 2 * n
        for kind, r in zip('hc', rs):
            if r: jobs += [(kind, f, l, x, y) for x in range(int(X - r), int(X + r) + 1) for y in range(int(Y - r), int(Y + r) + 1)]
    print(len(jobs), 'blocos')
    import multiprocessing as mp
    total = {}
    with ProcessPoolExecutor(4, mp_context=mp.get_context('fork')) as p:
        for k, l, s in p.map(bake, jobs, chunksize=4): a = total.setdefault((k, l), [0, 0]); a[0] += 1; a[1] += s
    print({k: (n, round(s / 1e6, 1)) for k, (n, s) in total.items()}, round(time.time() - t0), 's')
