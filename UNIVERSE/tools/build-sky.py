"""Monta public/sky: Via Láctea, estrelas do Hipparcos mais fracas que as do catálogo de Yale, e as fotos do Hubble e do Webb.
Uso: python3 tools/build-sky.py <mw.npy> <pasta com hA*.csv e hB*.csv> <pasta de fetch-deepsky.py>
Fontes: NASA/GSFC SVS 4851 (Deep Star Maps 2020, domínio público); ESA Hipparcos (van Leeuwen 2007); ESA/Hubble e ESA/Webb (CC BY 4.0)."""
import glob, json, os, re, sys
import numpy as np
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); OUT = os.path.join(ROOT, 'public', 'sky'); os.makedirs(OUT, exist_ok=True)
mw, hip, deep = sys.argv[1:4]

# Via Láctea: tira o fundo uniforme e guarda em raiz quadrada, que preserva os tons escuros em 8 bits.
a = np.load(mw).astype('f4'); floor = np.percentile(a, 4, axis=(0, 1)); a = np.clip(a - floor, 0, None); a = np.clip(a / 0.6, 0, 1) ** 0.5
im = Image.fromarray((a * 255 + 0.5).astype('u1')); im.save(f'{OUT}/milkyway.jpg', quality=88, optimize=True); im.resize((2048, 1024), Image.LANCZOS).save(f'{OUT}/milkyway-2k.jpg', quality=86, optimize=True)

# Estrelas: 8 bytes cada: AR u16, Dec i16, V u8 (×25), B−V u8, 1/pc u16 (×20.000).
def table(p): return {int(l[0]): l[1:] for f in glob.glob(f'{hip}/{p}*.csv') if re.search(r'\d\.csv$', f) for l in (x.strip().split(',') for x in open(f).read().split('\n')[1:]) if l[0]}
A, B = table('hA'), table('hB'); yale = [(r[1], r[2], r[3]) for r in json.load(open(f'{ROOT}/assets/stars/bsc5.json'))]
vec = lambda ra, de: np.stack([np.cos(de) * np.cos(ra), np.cos(de) * np.sin(ra), np.sin(de)], -1)
from scipy.spatial import cKDTree
y = np.array(yale); tree = cKDTree(vec(np.radians(y[:, 0]), np.radians(y[:, 1]))); rows = []
for k, (v, bv) in A.items():
    if k not in B or not v: continue
    ra, de, plx, e = (float(x) for x in B[k]); v = float(v)
    if v > 9: continue
    rows.append((ra, de, v, float(bv) if bv else 0.6, plx, e))
r = np.array(rows); d, _ = tree.query(vec(np.radians(r[:, 0]), np.radians(r[:, 1]))); r = r[d > 1.5e-4]; r = r[np.argsort(r[:, 2])]
# Sem paralaxe confiável (erro acima de 30%), a distância é estimada como a de uma gigante típica (Mv 0,5).
good = r[:, 4] > r[:, 5] / 0.3; pc = np.where(good, 1000 / np.maximum(r[:, 4], 1e-3), 10 ** ((r[:, 2] - 0.5 + 5) / 5))
o = np.zeros(len(r), dtype=[('ra', '<u2'), ('de', '<i2'), ('v', 'u1'), ('bv', 'u1'), ('n', '<u2')])
o['ra'] = np.round(r[:, 0] / 360 * 65536).astype('i8') % 65536; o['de'] = np.round(r[:, 1] / 90 * 32767); o['v'] = np.clip(np.round(r[:, 2] * 25), 0, 255); o['bv'] = np.clip(np.round((r[:, 3] + 0.5) * 80), 0, 255); o['n'] = np.clip(np.round(20000 / pc), 1, 65535)
o.tofile(f'{OUT}/stars.bin'); print(len(o), 'estrelas', good.mean())

# Fotos: um atlas pequeno para o céu e uma imagem grande para o telescópio e os destinos.
meta = json.load(open(f'{deep}/meta.json')); skip = {'m74', 'm87', 'monoceros', 'phantom', 'omega'}
meta['casa'].update(fov='6.04 x 6.92 arcminutes', north='0.0° left')
def soften(im):
    # O mosaico tem borda em escada, onde acabam as fotos: a luz se apaga aos poucos perto dela.
    from scipy import ndimage as nd
    im = ImageOps.contain(im, (2048, 2048), Image.LANCZOS); a = np.asarray(im).astype('f4'); lit = nd.binary_closing(nd.uniform_filter(a.max(-1), 5) > 5, iterations=6); lit = nd.binary_fill_holes(np.pad(lit, 4))
    d = nd.distance_transform_edt(lit)[4:-4, 4:-4]; m = np.clip(d / 85, 0, 1); m = nd.gaussian_filter(m * m * (3 - 2 * m), 8); m = np.minimum(m, np.clip(d / 12, 0, 1)); return Image.fromarray((a * m[..., None]).astype('u1'))
sex = lambda s: [float(x) for x in re.findall(r'\d+(?:\.\d+)?', s)][:3]
keys = [k for k in meta if k not in skip and meta[k].get('fov')]; N, CELL = 6, 340; atlas = Image.new('RGB', (2048, 2048)); info = {}
for i, k in enumerate(keys):
    m = meta[k]; src = Image.open(f'{deep}/{k}.jpg'); src.draft('RGB', (2400, 2400)); src = src.convert('RGB')
    if k in ('andromeda', 'triangulo'): src = soften(src)
    big = ImageOps.contain(src, (2048, 2048) if src.width > 1.8 * src.height else (1536, 1536), Image.LANCZOS); big.save(f'{OUT}/{k}.jpg', quality=84, optimize=True, progressive=True)
    small = ImageOps.contain(src, (CELL - 8, CELL - 8), Image.LANCZOS); x, yy = (i % N) * CELL + 4, (i // N) * CELL + 4; atlas.paste(small, (x, yy))
    h, mi, s = sex(m['ra']); dd, dm, ds = sex(m['dec']); w, hh = (float(x) for x in re.findall(r'\d+(?:\.\d+)?', m['fov'])[:2]); ang = float(re.search(r'[\d.]+', m['north'])[0]) * (1 if 'left' in m['north'] else -1)
    credit = re.sub(r'\s+([,;.])', r'\1', re.sub(r'\s+', ' ', m['credit'] or 'NASA, ESA')).replace('( ', '(').strip()
    info[k] = dict(id=m['id'], ra=round((h + mi / 60 + s / 3600) * 15, 5), dec=round((dd + dm / 60 + ds / 3600) * (-1 if '-' in m['dec'] else 1), 5), size=[w, hh], north=ang, cell=[x, yy, small.width, small.height], pixels=[big.width, big.height], credit=credit)
atlas.save(f'{OUT}/atlas.jpg', quality=88, optimize=True); json.dump(info, open(f'{ROOT}/src/data/deepsky.json', 'w'), ensure_ascii=False, indent=1); print(len(info), 'fotos')
