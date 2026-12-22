"""Mapas globais equirretangulares dos astros desenhados como esfera (longitude 0 no centro, leste à direita).

Uso: python3 -I tools/build-maps.py <pasta usgs> <pasta astraeus-data/src/textures> <pasta wakusei/dist/textures>
Fontes e créditos em docs/DADOS.md. Falhas dos mosaicos (regiões nunca fotografadas) são preenchidas com o tom vizinho, sem detalhe.
Grava assets/planets/<id>-<largura>.webp e src/data/maps.json (tamanho máximo, média de luminância).
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from scipy.ndimage import gaussian_filter

USGS, AST, WAK = map(Path, sys.argv[1:4])
ROOT = Path(__file__).resolve().parent.parent
Image.MAX_IMAGE_PIXELS = None
# id: (arquivo, longitude do centro do mapa de origem, tinta sRGB relativa, saturação, largura máxima)
JOBS = {
    'io': (USGS / 'Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif', 0, (1.04, 1.0, 0.86), 0.72, 4096),
    'europa': (USGS / 'Europa_Voyager_GalileoSSI_global_mosaic_500m.tif', 180, (1.03, 0.98, 0.90), 1, 4096),
    'ganymede': (USGS / 'Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif', 180, (1.0, 0.99, 0.98), 0.55, 4096),
    'callisto': (USGS / 'Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif', 180, (1.05, 0.98, 0.88), 1, 4096),
    'mimas': (AST / 'mimas-4k.jpg', 0, (1, 0.995, 0.985), 1, 2048),
    'enceladus': (AST / 'enceladus-4k.jpg', 180, (1, 1, 1.01), 0.3, 4096),
    'tethys': (AST / 'tethys-4k.jpg', 180, (1, 1, 0.99), 0.2, 4096),
    'dione': (AST / 'dione-4k.jpg', 180, (1, 1, 0.99), 0.2, 4096),
    'rhea': (AST / 'rhea-4k.jpg', 180, (1, 1, 0.99), 0.2, 4096),
    'iapetus': (AST / 'iapetus-4k.jpg', 180, (1, 1, 0.99), 0.9, 4096),
    'triton': (AST / 'triton-4k.jpg', 0, (1.04, 0.98, 0.96), 0.35, 4096),
    'pluto': (AST / 'pluto-4k.jpg', 180, (1.0, 0.99, 0.96), 0.5, 4096),
    'charon': (USGS / 'Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif', 0, (1.01, 1, 0.98), 1, 2048),
    'ceres': (USGS / 'Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif', 180, (1.01, 1, 0.98), 1, 4096),
    'vesta': (USGS / 'Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd.tif', 0, (1.05, 1, 0.92), 1, 4096),
    'phobos': (USGS / 'Phobos_ME_SRC_Mosaic_Global_16ppd.tif', 0, (1.08, 0.98, 0.90), 1, 2048),
    'deimos': (WAK / 'deimos-1024.webp', 0, (1.06, 0.99, 0.92), 1, 1024),
    'miranda': (WAK / 'miranda-512.webp', 0, (1, 1, 1), 1, 1024), 'ariel': (WAK / 'ariel-512.webp', 0, (1, 1, 1), 1, 1024),
    'umbriel': (WAK / 'umbriel-512.webp', 0, (1, 1, 1), 1, 1024), 'titania': (WAK / 'titania-512.webp', 0, (1.03, 1, 0.97), 1, 1024),
    'oberon': (WAK / 'oberon-512.webp', 0, (1.04, 1, 0.96), 1, 1024),
    'jupiter': (WAK / 'jupiter-1024.webp', 0, (1, 1, 1), 0.72, 1024), 'saturn': (WAK / 'saturn-1024.webp', 0, (1, 1, 1), 0.9, 1024),
}
VOID = {'pluto', 'charon', 'triton', 'europa', 'ganymede', 'callisto', 'phobos', 'ceres', 'vesta', 'titan'}
# A Voyager 2 só viu o hemisfério sul das luas de Urano (Sol a 82° S em 1986). O norte destes mapas foi pintado por um modelo de imagem
# (NOTICE do pacote wakusei-planets): é descartado aqui e preenchido com o tom vizinho.
UNSEEN_NORTH = {'miranda', 'ariel', 'umbriel', 'titania', 'oberon'}


def bands(seed, w, base, stops, contrast, wisps):
    """Topo de nuvens sem mapa útil em luz visível: tons médios publicados com faixas suaves. Procedural."""
    h = w // 2
    rng = np.random.default_rng(seed)
    lat = np.linspace(90, -90, h)
    tone = np.interp(lat, [s[0] for s in stops], [s[1] for s in stops])
    fine = gaussian_filter(rng.normal(size=h), h / 90, mode='nearest')
    tone = tone + contrast * 0.25 * fine / (np.abs(fine).max() + 1e-9)
    n = gaussian_filter(rng.normal(size=(h, w)), (h / 200, w / 26), mode=('nearest', 'wrap'))
    n /= np.abs(n).max()
    return np.clip(np.array(base)[None, None] * (tone[:, None, None] + wisps * n[..., None]), 0, 1) * 255


def load(path, w):
    if path.suffix == '.tif':
        with rasterio.open(path) as d:
            a = np.moveaxis(d.read(out_shape=(d.count, w // 2, w), resampling=Resampling.average), 0, -1).astype(np.float32)
        return np.repeat(a, 3, -1) if a.shape[-1] == 1 else a
    return np.asarray(Image.open(path).convert('RGB').resize((w, w // 2), Image.LANCZOS)).astype(np.float32)


def bake(name):
    if name in JOBS:
        path, centre, tint, sat, top = JOBS[name]
        a = load(path, top)
        if centre == 180:
            a = np.roll(a, top // 2, 1)
        if name in VOID | UNSEEN_NORTH:
            hole = gaussian_filter((a.max(-1) < {'phobos': 60, 'ceres': 45}.get(name, 5)).astype(np.float32), 2, mode=('nearest', 'wrap')) > 0.12
            # só conta como falha o que é extenso; sombra de cratera fica
            wide = gaussian_filter(hole.astype(np.float32), top / 300, mode=('nearest', 'wrap')) > 0.55
            hole = gaussian_filter((hole & wide).astype(np.float32), top / 900, mode=('nearest', 'wrap')) > 0.02
            if name in UNSEEN_NORTH:
                hole[:int(top // 2 * (90 - 5) / 180)] = True
            # preenchimento suave calculado em mapa reduzido e ampliado depois
            k0 = top // 512
            pool = lambda z: z.reshape(256, k0, 512, k0, *z.shape[2:]).mean((1, 3))
            m, src = pool((~hole).astype(np.float32)), pool(a * (~hole)[..., None])
            low, weight = np.zeros_like(src), np.zeros(m.shape, np.float32)
            for sg in (4, 16, 64):
                g = gaussian_filter(m, sg, mode=('nearest', 'wrap'))
                f = np.stack([gaussian_filter(src[..., c], sg, mode=('nearest', 'wrap')) for c in range(3)], -1)
                k = np.clip(g * 3, 0, 1) * (1 - weight)
                low += f / np.maximum(g, 1e-5)[..., None] * k[..., None]; weight += k
            low += a[~hole].mean(0) * (1 - weight)[..., None]
            fill = np.stack([np.asarray(Image.fromarray(low[..., c]).resize((top, top // 2), Image.BICUBIC)) for c in range(3)], -1)
            soft = gaussian_filter(hole.astype(np.float32), top / 700, mode=('nearest', 'wrap'))[..., None]
            soft = np.maximum(soft, hole[..., None])
            a = a * (1 - soft) + fill * soft
        lum = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        a = (lum[..., None] + (a - lum[..., None]) * sat) * np.array(tint, np.float32)
    else:
        top = 1024
        a = {'venus': lambda: bands(2, top, (0.97, 0.92, 0.78), [(-90, .93), (-60, 1), (-30, .96), (0, .92), (30, .96), (60, 1), (90, .93)], 0.05, 0.035),
             'uranus': lambda: bands(7, top, (0.70, 0.88, 0.91), [(-90, .95), (-45, .94), (-10, .97), (10, .97), (40, .98), (55, 1.05), (90, 1.08)], 0.03, 0.006),
             'neptune': lambda: bands(8, top, (0.54, 0.74, 0.90), [(-90, .96), (-70, 1.04), (-45, .92), (-20, 1.0), (0, 1.02), (25, .97), (60, .95), (90, .92)], 0.05, 0.022),
             'titan': lambda: bands(6, top, (0.90, 0.66, 0.30), [(-90, .90), (-20, .95), (0, .97), (20, 1.0), (70, 1.03), (90, .92)], 0.02, 0.004)}[name]()
    a = np.clip(a, 0, 255).astype(np.uint8)
    im, sizes = Image.fromarray(a), [w for w in (1024, 2048, 4096) if w <= top]
    for w in sizes:
        im.resize((w, w // 2), Image.LANCZOS).save(ROOT / f'assets/planets/{name}-{w}.webp', quality=80 if w < 4096 else 76, method=5)
    lin = (np.asarray(im.resize((720, 360))) / 255.0) ** 2.2
    cos = np.cos(np.radians(np.linspace(90, -90, 360)))[:, None]
    mean = float(((lin @ [0.2126, 0.7152, 0.0722]) * cos).sum() / (cos.sum() * 720))
    return name, {'max': top, 'mean': round(mean, 4)}


if __name__ == '__main__':
    names = [*JOBS, 'venus', 'uranus', 'neptune', 'titan']
    only = sys.argv[5].split(',') if len(sys.argv) > 5 else names        # 5º argumento: refaz só alguns
    out = json.loads((ROOT / 'src/data/maps.json').read_text()) if only != names else {}
    with ProcessPoolExecutor(4) as ex:
        out.update(ex.map(bake, only))
    (ROOT / 'src/data/maps.json').write_text(json.dumps(out, indent=1) + '\n')
    im = Image.open(WAK / 'saturn-ring-2048.webp'); im.save(ROOT / 'assets/planets/saturn-ring.webp', lossless=True)
    print(out)
    sheet = Image.new('RGB', (480 * 4, 240 * 7))
    for i, n in enumerate(names):
        sheet.paste(Image.open(ROOT / f'assets/planets/{n}-1024.webp').resize((480, 240)), ((i % 4) * 480, (i // 4) * 240))
    if len(sys.argv) > 4:
        sheet.save(sys.argv[4])
