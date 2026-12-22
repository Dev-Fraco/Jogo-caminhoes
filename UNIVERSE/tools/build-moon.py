"""Relevo e tom da Lua em blocos. LOLA LDEM 118 m e mosaico LROC WAC 100 m (NASA/GSFC/ASU, domínio público).

Uso: python3 -I tools/build-moon.py <lola.tif> <wac.tif>
O mosaico WAC tem sombras gravadas; dele só se usa o detalhe fino, atenuado, sobre o tom do mapa sem
sombras do CGI Moon Kit. A luz do jogo vem do relevo.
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
from scipy.ndimage import gaussian_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terrain_common import FACES, bilinear, box, encode_heights, lonlat, tile_dirs  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/terrain/moon'
REGIONS = json.loads((ROOT / 'tools/regions.json').read_text())['moon']
QUANT = {0: 12, 1: 8, 2: 6, 3: 4, 4: 3, 5: 2}  # passo mínimo (m)


def mapped(path, dtype):
    with rasterio.open(path) as d:
        off, w, h = int(d.get_tag_item('BLOCK_OFFSET_0_0', 'TIFF', 1)), d.width, d.height
    return np.memmap(path, dtype=dtype, mode='r', offset=off, shape=(h, w))


LOLA, WAC = mapped(sys.argv[1], '<i2'), mapped(sys.argv[2], 'u1')
BASE = np.asarray(Image.open(ROOT / 'assets/planets/moon-color-1024.webp').convert('RGB')).astype(np.float32)
# Versões reduzidas para os níveis globais.
RED = {}


def reduced(img, k):
    h, w = img.shape[0] // k, img.shape[1] // k
    out = np.empty((h, w), np.float32)
    for r in range(0, h, 64):
        n = min(64, h - r)
        out[r:r + n] = img[r * k:(r + n) * k, :w * k].astype(np.float32).reshape(n, k, w, k).mean((1, 3))
    return out


def pick(name, img, level):
    """Fator de redução para ~2 amostras por texel."""
    if level >= 4:
        return img
    return RED[name][8 if level <= 1 else 4]


def eq(img, lon, lat):
    h, w = img.shape[:2]
    return bilinear(img, (lon + 180) / 360 * w - 0.5, (90 - lat) / 180 * h - 0.5, True)


def bake(job):
    kind, f, l, x, y = job
    ss = 2
    lon, lat = lonlat(tile_dirs(f, l, x, y, ss))
    if kind == 'h':
        h = box(eq(pick('h', LOLA, l), lon, lat), ss) * 0.5
        # Passo pela rugosidade: fino nos mares (onde a luz rasante o mostraria), maior nas terras altas.
        rough = np.abs(h[:, 2:] - 2 * h[:, 1:-1] + h[:, :-2]).mean()
        data = encode_heights(h, float(np.clip(0.9 * rough, QUANT[l], 8 * QUANT[l])))
        p = OUT / 'h' / f'{l}-{f}-{x}-{y}.bin'
        p.write_bytes(data)
    else:
        w = eq(pick('c', WAC, l), lon, lat).astype(np.float32) + 4
        texel_km = 2729 / 2 ** l / 504 / ss
        detail = np.clip(w / eq(LOW, lon, lat), 0.4, 2.2) ** 0.65
        rgb = box(eq(BASE, lon, lat) * detail[..., None], ss)
        p = OUT / 'c' / f'{l}-{f}-{x}-{y}.webp'
        Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(p, quality=80, method=6)
    return kind, l, p.stat().st_size


def regional(kind):
    jobs = set()
    for spec in REGIONS.values():
        for l in spec[kind]:
            n, r = 2 ** l, spec['raio'][str(l)]
            for lat, lon in spec['pontos']:
                a, o = math.radians(lat), math.radians(lon)
                d = np.array([math.cos(a) * math.cos(o), math.cos(a) * math.sin(o), math.sin(a)])
                f = int(np.argmax(FACES[:, 0] @ d))
                q = d / (FACES[f, 0] @ d)
                cx, cy = [(FACES[f, i] @ q + 1) / 2 * n for i in (1, 2)]
                jobs |= {(kind, f, l, i, j) for i in range(math.floor(cx - r), math.floor(cx + r) + 1) for j in range(math.floor(cy - r), math.floor(cy + r) + 1) if 0 <= i < n and 0 <= j < n}
    return sorted(jobs)


t = time.time()
RED['h'] = {4: reduced(LOLA, 4)}
RED['h'][8] = reduced(RED['h'][4], 2)
RED['c'] = {4: reduced(WAC, 4)}
RED['c'][8] = reduced(RED['c'][4], 2)
small = reduced(RED['c'][8], 8)                    # ~6,4 km/pixel
LOW = gaussian_filter(small, 4.5, mode=('nearest', 'wrap')) + 4

if __name__ == '__main__':
    for k in 'hc':
        (OUT / k).mkdir(parents=True, exist_ok=True)
    print("reduzidos", round(time.time() - t), 's', flush=True)
    jobs = [(k, f, l, x, y) for k, top in (('h', 3), ('c', 2)) for l in range(top + 1) for f in range(6) for x in range(2 ** l) for y in range(2 ** l)]
    jobs += regional('h') + regional('c')
    tot = {}
    with ProcessPoolExecutor(4) as ex:
        for k, l, s in ex.map(bake, jobs, chunksize=4):
            a = tot.setdefault((k, l), [0, 0]); a[0] += 1; a[1] += s
    for (k, l), (n, s) in sorted(tot.items()):
        print(k, l, n, 'blocos', round(s / 1e6, 2), 'MB')
    print(round(time.time() - t), 's')
