"""Cor da Terra em blocos: Sentinel-2 (ESA WorldCover S2 2021, CC BY 4.0) nos recortes de regions.json
e Blue Marble (NASA) no global. O canal alfa marca água (80) e terra (255).

Uso: python3 -I tools/build-earth-color.py <pasta de fetch-blue-marble.py> [nivel ...]
"""
import json
import math
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.windows import Window

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terrain_common import FACES, bilinear, box, lonlat, tile_dirs  # noqa: E402

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='1', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif')
Image.MAX_IMAGE_PIXELS = None
F = 1 / 298.257223563
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/terrain/earth/c'
REGIONS = json.loads((ROOT / 'tools/regions.json').read_text())['earth']
# Mosaicos de tools/fetch-blue-marble.py; k = redução. Cada nível usa ~2 amostras por texel.
SOURCE = Path(sys.argv[1])
BASES = {k: np.load(SOURCE / f'bm-{k}.npy', mmap_mode='r') for k in (1, 2, 4, 8, 16)}
WATERS = {k: np.load(SOURCE / f'agua-{k}.npy', mmap_mode='r') for k in (1, 2, 4, 8, 16)}
BASE, WATER = BASES[1], WATERS[1]
GLOBAL = 4                       # último nível de cobertura global


def lin(c):
    c = c / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055) * 255


def equirect(img, lon, lat):
    h, w = img.shape[:2]
    return bilinear(img, (lon + 180) / 360 * w - 0.5, (90 - lat) / 180 * h - 0.5, True)


def scene(lon, lat):
    ns = f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}"
    ew = f"{'E' if lon >= 0 else 'W'}{abs(lon):03d}"
    band = f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}"
    return f'/vsicurl/https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/{band}/ESA_WorldCover_10m_2021_v200_{ns}{ew}_S2RGBNIR.tif'


def read_cell(cell, bounds, res):
    lon0, lat0 = cell
    try:
        with rasterio.open(scene(lon0, lat0)) as d:
            sx, sy = d.width, d.height
            x0, x1 = [int(np.clip((v - lon0) * sx, 0, sx)) for v in (bounds[0] - 3 * res, bounds[1] + 3 * res)]
            y0, y1 = [int(np.clip((lat0 + 1 - v) * sy, 0, sy)) for v in (bounds[3] + 3 * res, bounds[2] - 3 * res)]
            if x1 - x0 < 2 or y1 - y0 < 2:
                return cell, None
            f = max(1, int(res * sy))
            a = d.read(window=Window(x0, y0, x1 - x0, y1 - y0), out_shape=(4, max(2, (y1 - y0) // f), max(2, (x1 - x0) // f)))
            return cell, (np.moveaxis(a, 0, -1).astype(np.float32), lon0 + x0 / sx, lat0 + 1 - y0 / sy, (x1 - x0) / sx, (y1 - y0) / sy)
    except rasterio.errors.RasterioIOError as e:
        if '404' in str(e) or 'does not exist' in str(e) or 'not recognized' in str(e):
            return cell, None                    # mar aberto: não há cena
        raise


def sentinel(lon, lat, res):
    b = (lon.min(), lon.max(), lat.min(), lat.max())
    cells = [(x, y) for x in range(math.floor(b[0]), math.floor(b[1]) + 1) for y in range(math.floor(b[2]), math.floor(b[3]) + 1)]
    out = np.zeros(lon.shape + (4,), np.float32)
    with ThreadPoolExecutor(8) as ex:
        for (cx, cy), r in ex.map(lambda c: read_cell(c, b, res), cells):
            if r is None:
                continue
            a, x0, y0, w, h = r
            m = (np.floor(lon) == cx) & (np.floor(lat) == cy)
            if m.any():
                out[m] = bilinear(a, (lon[m] - x0) / w * a.shape[1] - 0.5, (y0 - lat[m]) / h * a.shape[0] - 0.5, False)
    return out / 1e4


@lru_cache(None)
def cell_gain(cx, cy):
    """Razão de brilho mapa global / Sentinel-2 na terra de uma célula de 1°."""
    _, r = read_cell((cx, cy), (cx, cx + 1, cy, cy + 1), 1 / 90)
    if r is None:
        return None
    a = r[0] / 1e4
    h, w = a.shape[:2]
    lon, lat = np.meshgrid(cx + (np.arange(w) + .5) / w, cy + 1 - (np.arange(h) + .5) / h)
    land = (a[..., :3].min(-1) > 0) & (a[..., 1] < a[..., 3])
    if land.mean() < 0.03:
        return None
    return float(np.clip(lin(equirect(BASE, lon, lat)).mean(-1)[land].mean() / a[..., :3].mean(-1)[land].mean(), 0.7, 1.8))


def gain_at(lon, lat):
    """Ganho contínuo, interpolado entre centros de célula: não cria emenda entre blocos."""
    fx, fy = lon - 0.5, lat - 0.5
    x0, y0 = np.floor(fx).astype(int), np.floor(fy).astype(int)
    out, wsum = np.zeros(lon.shape, np.float32), np.zeros(lon.shape, np.float32)
    for i in (0, 1):
        for j in (0, 1):
            w = np.abs(1 - i - (fx - x0)) * np.abs(1 - j - (fy - y0))
            for cx, cy in {(int(a), int(b)) for a in np.unique(x0 + i) for b in np.unique(y0 + j)}:
                m = (x0 + i == cx) & (y0 + j == cy)
                if not m.any():
                    continue
                g = cell_gain(cx, cy)
                if g is not None:
                    out[m] += w[m] * g
                    wsum[m] += w[m]
    return np.where(wsum > 1e-3, out / np.maximum(wsum, 1e-3), 1.0)


def bake(job):
    f, l, x, y = job
    if l <= GLOBAL:
        k = 2 ** (GLOBAL - l)
        lon, lat = lonlat(tile_dirs(f, l, x, y, 2), F)
        water = box(equirect(WATERS[k], lon, lat), 2) / 255
        rgb, w = box(lin(equirect(BASES[k], lon, lat)), 2), water
        if l >= 2 and w.min() > 0.99:
            return job, 0                        # só oceano
    else:
        lon, lat = lonlat(tile_dirs(f, l, x, y, 1 if l >= 11 else 2), F)
        s = sentinel(lon, lat, 90 / 2 ** l / 504 / 2)
        ok = s[..., :3].min(-1) > 0
        ndwi = (s[..., 1] - s[..., 3]) / np.maximum(1e-4, s[..., 1] + s[..., 3])
        w = np.where(ok, np.clip((ndwi + 0.02) / 0.12, 0, 1), 1.0).astype(np.float32)
        base = lin(equirect(BASE, lon, lat)).astype(np.float32)
        rgb = np.where(ok[..., None], s[..., :3] * gain_at(lon, lat)[..., None], base)
        # Mar aberto usa o mapa global (as cenas acabam perto da costa); rios e lagos, o Sentinel-2.
        sea = np.where(ok, np.clip((equirect(WATER, lon, lat) / 255 - 0.55) / 0.35, 0, 1), 1.0) * w
        rgb = rgb * (1 - sea[..., None]) + base * sea[..., None]
        k = lon.shape[0] // 512
        rgb, w = box(rgb, k), box(w, k)
        if w.min() > 0.99:
            return job, 0
    a = 255 - 175 * w
    img = Image.fromarray(np.dstack([srgb(rgb), a]).round().astype(np.uint8), 'RGBA')
    p = OUT / f'{l}-{f}-{x}-{y}.webp'
    img.save(p, quality=90 if l >= 7 else 82, alpha_quality=70, method=6, exact=True)
    return job, p.stat().st_size


def tiles_at(level):
    if level <= GLOBAL:
        return [(f, level, x, y) for f in range(6) for x in range(2 ** level) for y in range(2 ** level)]
    jobs, n = set(), 2 ** level
    for spec in REGIONS.values():
        if level not in spec['c']:
            continue
        r = spec['raio'][str(level)]
        for lat, lon in spec['pontos']:
            pc, pn = math.atan(math.tan(math.radians(lat)) * (1 - F) ** 2), math.radians(lon)
            d = np.array([math.cos(pc) * math.cos(pn), math.cos(pc) * math.sin(pn), math.sin(pc)])
            f = int(np.argmax(FACES[:, 0] @ d))
            q = d / (FACES[f, 0] @ d)
            cx, cy = [(FACES[f, i] @ q + 1) / 2 * n for i in (1, 2)]
            jobs |= {(f, level, i, j) for i in range(math.floor(cx - r), math.floor(cx + r) + 1) for j in range(math.floor(cy - r), math.floor(cy + r) + 1) if 0 <= i < n and 0 <= j < n}
    return sorted(jobs)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for level in map(int, sys.argv[2:]):
        t, jobs = time.time(), tiles_at(level)
        with ThreadPoolExecutor(4) as ex:
            r = list(ex.map(bake, jobs))
        print(level, len(jobs), 'blocos', sum(1 for _, s in r if s), 'gravados', sum(s for _, s in r) / 1e6, 'MB', round(time.time() - t), 's', flush=True)
