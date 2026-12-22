"""Relevo e cor em blocos de Marte e Mercúrio, a partir dos mosaicos globais da USGS Astrogeology (domínio público).

Uso: python3 -I tools/build-rocky.py <mars|mercury> <relevo.tif> <cor.tif> [hc|h|c]
Marte: MGS MOLA 463 m e Viking 925 m. Mercúrio: MESSENGER DEM 665 m e MDIS MD3 665 m (cores atenuadas para o tom visual).
"""
import json
import math
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terrain_common import FACES, bilinear, box, encode_heights, lonlat, tile_dirs  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
BODY, DEM, COLOR = sys.argv[1:4]
KINDS = sys.argv[4] if len(sys.argv) > 4 else 'hc'
CFG = {
    'mars': dict(h=3, c=3, gain=1.0, shift=0.0, sat=1.05, tint=(1.05, 0.93, 0.80), f=1 / 169.894, quant=[30, 20, 14, 9, 6, 4]),
    'mercury': dict(h=2, c=3, gain=0.5, shift=180.0, sat=0.30, tint=(1, 1, 1), f=0.0, quant=[24, 16, 10, 7, 5, 4]),
}[BODY]
REGIONS = json.loads((ROOT / 'tools/regions.json').read_text())[BODY]
OUT = ROOT / 'public/terrain' / BODY
Image.MAX_IMAGE_PIXELS = None


def shrink(a, k):
    h, w = a.shape[0] // k, a.shape[1] // k
    out = np.empty((h, w, *a.shape[2:]), np.float32)
    for r in range(0, h, 64):
        n = min(64, h - r)
        out[r:r + n] = a[r * k:(r + n) * k, :w * k].astype(np.float32).reshape(n, k, w, k, *a.shape[2:]).mean((1, 3))
    return out


with rasterio.open(DEM) as d:
    H = {1: d.read(1)}
with rasterio.open(COLOR) as d:
    C = {1: np.moveaxis(d.read(), 0, -1)}
HOLES = (C[1].max(-1) == 0).mean()
for M in (H, C):
    M[2] = shrink(M[1], 2); M[4] = shrink(M[2], 2); M[8] = shrink(M[4], 2)
# Tom médio por latitude, para preencher as poucas falhas do mosaico de cor.
valid = C[8].max(-1) > 3
FILL = C[8][valid].mean(0)


def sample(M, lon, lat, texel_deg, shift):
    base = 360 / M[1].shape[1]
    k = max((j for j in M if base * j <= max(texel_deg, base)), default=1)
    img = M[k]; h, w = img.shape[:2]
    return bilinear(img, ((lon + 180 + shift) % 360) / 360 * w - 0.5, (90 - lat) / 180 * h - 0.5, True)


def bake(job):
    kind, f, l, x, y = job
    ss = 2
    lon, lat = lonlat(tile_dirs(f, l, x, y, ss), CFG['f'])
    texel = 90 / 2 ** l / 504 / ss
    p = OUT / kind / f"{l}-{f}-{x}-{y}.{'bin' if kind == 'h' else 'webp'}"
    if kind == 'h':
        h = box(sample(H, lon, lat, texel, CFG['shift']), ss) * CFG['gain']
        rough = np.abs(h[:, 2:] - 2 * h[:, 1:-1] + h[:, :-2]).mean()
        p.write_bytes(encode_heights(h, float(np.clip(0.9 * rough, CFG['quant'][l], 8 * CFG['quant'][l]))))
    else:
        c = box(sample(C, lon, lat, texel, 0.0), ss)
        lum = c.mean(-1, keepdims=True)
        hole = np.clip(1 - lum / 6, 0, 1)
        c = c * (1 - hole) + FILL * hole
        lum = c.mean(-1, keepdims=True)
        c = lum + (c - lum) * CFG['sat']
        c = c * np.array(CFG['tint'], np.float32)
        if BODY == 'mars':     # as áreas escuras do mosaico Viking saem arroxeadas; a cor real delas é castanha
            c[..., 2] = np.minimum(c[..., 2], 0.86 * c[..., 1])
            c[..., 0] = np.minimum(c[..., 0], 1.75 * c[..., 1] + 8)
        Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).save(p, quality=78, method=5)
    return kind, l, p.stat().st_size


def regional(kind):
    jobs = set()
    for spec in REGIONS.values():
        for l in spec[kind]:
            n, r = 2 ** l, spec['raio'][str(l)]
            for lat, lon in spec['pontos']:
                a, o = math.radians(lat), math.radians(lon)
                d = np.array([math.cos(a) * math.cos(o), math.cos(a) * math.sin(o), math.sin(a)])
                f = int(np.argmax(FACES[:, 0] @ d)); q = d / (FACES[f, 0] @ d)
                cx, cy = [(FACES[f, i] @ q + 1) / 2 * n for i in (1, 2)]
                jobs |= {(kind, f, l, i, j) for i in range(math.floor(cx - r), math.floor(cx + r) + 1) for j in range(math.floor(cy - r), math.floor(cy + r) + 1) if 0 <= i < n and 0 <= j < n}
    return sorted(jobs)


if __name__ == '__main__':
    t = time.time()
    for k in 'hc':
        (OUT / k).mkdir(parents=True, exist_ok=True)
    print('falhas de cor', HOLES, 'altura', H[8].min() * CFG['gain'], H[1].max() * CFG['gain'], 'tom', FILL, flush=True)
    jobs = [(k, f, l, x, y) for k in KINDS for l in range(CFG[k] + 1) for f in range(6) for x in range(2 ** l) for y in range(2 ** l)] + [j for k in KINDS for j in regional(k)]
    tot = {}
    with ProcessPoolExecutor(4) as ex:
        for k, l, s in ex.map(bake, jobs, chunksize=4):
            a = tot.setdefault((k, l), [0, 0]); a[0] += 1; a[1] += s
    for (k, l), (n, s) in sorted(tot.items()):
        print(k, l, n, 'blocos', round(s / 1e6, 2), 'MB')
    print(round(time.time() - t), 's')
