"""Baixa o Blue Marble Next Generation e a máscara de água MODIS (NASA GIBS, ~1 km/pixel) e monta mosaicos.

Uso: python3 -I tools/fetch-blue-marble.py <pasta>     (~65 MB de download, ~4,5 GB em disco)
Grava bm-<k>.npy e agua-<k>.npy: 40960/k x 20480/k pixels, norte em cima.
"""
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(sys.argv[1])
URL = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/{}/default/{}/6/{}/{}.{}'
LAYERS = {'t6': ('BlueMarble_NextGeneration', '500m', 'jpeg'), 'w6': ('MODIS_Water_Mask', '250m', 'png')}
W, H, T = 80, 40, 512


def fetch(job):
    folder, y, x = job
    layer, matrix, ext = LAYERS[folder]
    p = OUT / folder / f'{y}_{x}.{ext}'
    if p.exists():
        return
    for k in range(6):
        try:
            data = urllib.request.urlopen(URL.format(layer, matrix, y, x, ext), timeout=25).read()
            t = p.with_suffix('.parcial')
            t.write_bytes(data)
            t.rename(p)
            return
        except OSError:
            time.sleep(1 + k)
    raise RuntimeError(f'sem quadro {p.name}')


def main():
    for f in LAYERS:
        (OUT / f).mkdir(parents=True, exist_ok=True)
    grid = [(y, x) for y in range(H) for x in range(W)]
    with ThreadPoolExecutor(12) as ex:
        list(ex.map(fetch, [(f, y, x) for f in LAYERS for y, x in grid]))
    k = 1
    while k <= 16:
        n = T // k
        bm = np.lib.format.open_memmap(OUT / f'bm-{k}.npy', 'w+', np.uint8, (H * n, W * n, 3))
        water = np.lib.format.open_memmap(OUT / f'agua-{k}.npy', 'w+', np.uint8, (H * n, W * n))

        def put(a):
            y, x = a
            s = np.s_[y * n:y * n + n, x * n:x * n + n]
            rgb = np.asarray(Image.open(OUT / 't6' / f'{y}_{x}.jpeg').convert('RGB'))
            # Plataformas de gelo aparecem como água na máscara, mas são superfície branca.
            wet = np.where(rgb.min(-1) < 110, np.asarray(Image.open(OUT / 'w6' / f'{y}_{x}.png').convert('RGBA'))[..., 3], 0)
            bm[s] = np.asarray(Image.fromarray(rgb).reduce(k))
            water[s] = np.asarray(Image.fromarray(wet.astype(np.uint8)).reduce(k))

        with ThreadPoolExecutor(4) as ex:
            list(ex.map(put, grid))
        k *= 2


if __name__ == '__main__':
    main()
