#!/usr/bin/env python3
"""Texturas de chão para perto do solo, de fotos CC0 da Poly Haven (terrenos da Terra): RG = inclinação, B = brilho relativo (média 0,5).
Uso: python3 -I tools/build-ground.py <pasta com NOME_diff.jpg e NOME_nor.jpg>"""
import os, sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'planets')
SETS = {'ground-soil': 'dry_ground_rocks', 'ground-wide': 'aerial_ground_rock', 'ground-rock': 'rocks_ground_05'}

def blur(a, r):
    """Média móvel circular: a textura se repete, a borda também."""
    f = np.fft.fft2(a); y = np.fft.fftfreq(a.shape[0])[:, None]; x = np.fft.fftfreq(a.shape[1])[None]
    return np.fft.ifft2(f * np.exp(-2 * (np.pi * r) ** 2 * (x * x + y * y))).real

for name, src in SETS.items():
    c = np.asarray(Image.open(os.path.join(sys.argv[1], src + '_diff.jpg')).convert('L'), float) / 255
    n = np.asarray(Image.open(os.path.join(sys.argv[1], src + '_nor.jpg')).convert('RGB'), float) / 255
    lum = c ** 2.2
    lum = lum / (0.35 * lum.mean() + 0.65 * blur(lum, 90))      # tira manchas grandes, que denunciariam a repetição
    b = np.clip(0.5 * lum / lum.mean(), 0, 1)
    img = np.stack([n[..., 0], n[..., 1], b], -1)
    Image.fromarray((img * 255 + 0.5).astype('uint8')).save(os.path.join(OUT, name + '.webp'), quality=86, method=6)
    print(name, os.path.getsize(os.path.join(OUT, name + '.webp')) // 1024, 'KB')
