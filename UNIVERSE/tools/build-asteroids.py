"""Asteroides e corpos transnetunianos mais brilhantes do arquivo ELEMENTS.NUMBR da NASA/JPL (domínio público).

Uso: python3 -I tools/build-asteroids.py <ELEMENTS.NUMBR.gz>
Grava public/data/asteroids.bin (Float32 little-endian, 7 por objeto: a UA, e, i, ω, Ω, M graus na época, H) e src/data/asteroids.json.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
NEAR, FAR = 4200, 500
FAMOUS = ['Pallas', 'Juno', 'Hygiea', 'Psyche', 'Eros', 'Hektor', 'Eris', 'Haumea', 'Makemake', 'Sedna', 'Quaoar', 'Orcus', 'Gonggong', 'Chiron', 'Arrokoth']
rows, epochs = [], {}
with gzip.open(sys.argv[1], 'rt') as f:
    next(f); next(f)
    for l in f:
        num, name = int(l[:6]), l[7:24].strip()
        if num in (1, 4, 134340):          # Ceres, Vesta e Plutão são astros completos no jogo
            continue
        v = l[24:].split()
        try:
            epoch, a, e, i, w, node, M, H = [float(x) for x in v[:8]]
        except ValueError:
            continue
        if e < 1:
            epochs[epoch] = epochs.get(epoch, 0) + 1
            rows.append((num, name, epoch, a, e, i, w, node, M, H))
T0 = max(epochs, key=epochs.get)
K = 0.01720209895 * 180 / np.pi
rows = [(n, s, a, e, i, w, o, (M + K / a ** 1.5 * (T0 - ep)) % 360, H) for n, s, ep, a, e, i, w, o, M, H in rows]
near = sorted((r for r in rows if r[2] < 30), key=lambda r: r[8])[:NEAR]
far = sorted((r for r in rows if r[2] >= 30), key=lambda r: r[8])[:FAR]
keep = near + far
have = {r[0] for r in keep}
keep += [r for r in rows if r[1] in FAMOUS and r[0] not in have]
out = np.array([r[2:] for r in keep], '<f4')
(ROOT / 'public/data').mkdir(exist_ok=True)
(ROOT / 'public/data/asteroids.bin').write_bytes(out.tobytes())
names = {k: [r[0], r[1]] for k, r in enumerate(keep) if r[1] in FAMOUS}
(ROOT / 'src/data/asteroids.json').write_text(json.dumps({'epoch': T0 - 51544.5, 'count': len(keep), 'catalogued': len(rows), 'limit': [near[-1][8], far[-1][8]], 'names': names}) + '\n')
print(len(rows), len(keep), T0, near[-1][8], far[-1][8], list(names.values()))
