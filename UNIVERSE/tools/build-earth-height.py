"""Relevo da Terra: AWS Terrain Tiles (formato terrarium) -> blocos do cubo-esfera.

Uso: python3 -I tools/build-earth-height.py <cache> [nivel ...]
Baixa sob demanda os quadros necessários para <cache>/<z>/<x>_<y>.png.
"""
import json
import sys
import time
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, median_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terrain_common import N, box, encode_heights, lonlat, tile_dirs  # noqa: E402

F = 1 / 298.257223563
CACHE = Path(sys.argv[1])
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/terrain/earth/h'
REGIONS = json.loads((ROOT / 'tools/regions.json').read_text())['earth']
ZOOM = {0: 5, 1: 5, 2: 7, 3: 7, 5: 9, 7: 11, 9: 13}
QUANT = {0: 20, 1: 16, 2: 12, 3: 8, 5: 4, 7: 2, 9: 0.5}


def fetch(z, x, y):
    p = CACHE / str(z) / f'{x}_{y}.png'
    if p.exists():
        return
    p.parent.mkdir(parents=True, exist_ok=True)
    for k in range(5):
        try:
            data = urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=30).read()
            t = p.with_suffix(f'.{time.time_ns()}')
            t.write_bytes(data)
            t.rename(p)
            return
        except OSError:
            time.sleep(1 + k)
    raise RuntimeError(f'sem quadro {z}/{x}/{y}')


@lru_cache(600)
def quad(z, x, y):
    a = np.asarray(Image.open(CACHE / str(z) / f'{x}_{y}.png').convert('RGB')).astype(np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def sample(z, lon, lat):
    n = 2 ** z * 256
    fx = (lon + 180) / 360 * n - 0.5
    p = np.radians(np.clip(lat, -85.05, 85.05))
    fy = np.clip((1 - np.arcsinh(np.tan(p)) / np.pi) / 2 * n - 0.5, 0, n - 1)
    x0, y0 = np.floor(fx).astype(int), np.floor(fy).astype(int)
    tx, ty = fx - x0, fy - y0
    out = np.zeros(lon.shape, np.float32)
    for dx, dy, w in ((0, 0, (1 - tx) * (1 - ty)), (1, 0, tx * (1 - ty)), (0, 1, (1 - tx) * ty), (1, 1, tx * ty)):
        X, Y = (x0 + dx) % n, np.minimum(y0 + dy, n - 1)
        key = (Y // 256) * 2 ** z + X // 256
        ks = np.unique(key)
        missing = [(z, int(k % 2 ** z), int(k // 2 ** z)) for k in ks]
        with ThreadPoolExecutor(12) as ex:
            list(ex.map(lambda a: fetch(*a), missing))
        for k in ks:
            m = key == k
            out[m] += w[m] * quad(z, int(k % 2 ** z), int(k // 2 ** z))[Y[m] % 256, X[m] % 256]
    return out


def despike(h, spacing):
    """Remove falhas da fonte: saltos acima de ~65° entre pontos vizinhos, impossíveis nesta resolução."""
    limit, seed = 2.2 * spacing, np.zeros(h.shape, bool)
    a, b = np.abs(np.diff(h, axis=0)) > limit, np.abs(np.diff(h, axis=1)) > limit
    seed[1:] |= a; seed[:-1] |= a; seed[:, 1:] |= b; seed[:, :-1] |= b
    if not seed.any():
        return h
    smooth = median_filter(h, 7)
    bad = binary_dilation(seed, iterations=3) & (np.abs(h - smooth) > 0.6 * spacing)
    return np.where(bad, smooth, h)


def bake(job):
    f, l, x, y = job
    ss = 2
    lon, lat = lonlat(tile_dirs(f, l, x, y, ss), F)
    h = box(sample(ZOOM[l], lon, lat), ss)
    if l >= 5:
        h = despike(h, 10_018_754 / 2 ** l / 504)
    if l >= 2 and h.max() <= 0.5:
        return job, 0                       # só oceano: usa o nível acima
    data = encode_heights(np.maximum(h, -40), QUANT[l])   # fundo do mar não é visível
    (OUT / f'{l}-{f}-{x}-{y}.bin').write_bytes(data)
    return job, len(data)


def tiles_at(level):
    if level <= 3:
        return [(f, level, x, y) for f in range(6) for x in range(2 ** level) for y in range(2 ** level)]
    from terrain_common import FACES
    jobs = set()
    for name, spec in REGIONS.items():
        if level not in spec['h']:
            continue
        r = spec.get('raio', {}).get(str(level), 0)
        for lat, lon in spec['pontos']:
            pl = np.radians(lat); pc = np.arctan(np.tan(pl) * (1 - F) ** 2); pn = np.radians(lon)
            d = np.array([np.cos(pc) * np.cos(pn), np.cos(pc) * np.sin(pn), np.sin(pc)])
            f = int(np.argmax(FACES[:, 0] @ d)); q = d / (FACES[f, 0] @ d); n = 2 ** level
            cx, cy = [(FACES[f, i] @ q + 1) / 2 * n for i in (1, 2)]
            # raio em blocos ao redor do ponto
            for ix in range(int(np.floor(cx - r)), int(np.floor(cx + r)) + 1):
                for iy in range(int(np.floor(cy - r)), int(np.floor(cy + r)) + 1):
                    if 0 <= ix < n and 0 <= iy < n:
                        jobs.add((f, level, ix, iy))
    return sorted(jobs)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for level in map(int, sys.argv[2:] or ZOOM):
        t, jobs = time.time(), tiles_at(level)
        with ProcessPoolExecutor(4) as ex:
            r = list(ex.map(bake, jobs, chunksize=2))
        print(level, len(jobs), 'blocos', sum(1 for _, s in r if s), 'gravados', sum(s for _, s in r) / 1e6, 'MB', round(time.time() - t), 's', flush=True)
