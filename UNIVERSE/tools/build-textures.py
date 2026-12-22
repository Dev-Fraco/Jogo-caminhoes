"""Gera assets/planets/*.webp e tools/sources/*.webp a partir dos pacotes npm de origem (ver docs/DADOS.md).

Uso: npm pack three-globe@2.45.7 @johnmorrisdotca/wakusei-planets@1.4.0 ; extrair cada um; depois
     python3 tools/build-textures.py <pasta three-globe/package> <pasta wakusei-planets/package>
"""
import shutil
import sys
from pathlib import Path

from PIL import Image

globe, wakusei = Path(sys.argv[1]) / "example", Path(sys.argv[2])
out = Path(__file__).resolve().parent.parent / "assets" / "planets"
sources = Path(__file__).resolve().parent / "sources"      # só para as ferramentas de terreno
clouds = Image.open(globe / "clouds/clouds.png").convert("RGBA").getchannel("A")
jobs = [
    (Image.open(globe / "img/earth-blue-marble.jpg").convert("RGB"), "earth-day", 88),
    (Image.open(globe / "img/earth-night.jpg").convert("L"), "earth-night", 82),
    (clouds, "earth-clouds", 80),
]
for image, name, quality in jobs:
    for w in (1024, 2048, 4096):
        image.resize((w, w // 2), Image.LANCZOS).save((sources if name == "earth-day" else out) / f"{name}-{w}.webp", quality=quality, method=6)
# R = água, G = relevo
size = (2048, 1024)
water = Image.open(globe / "img/earth-water.png").convert("L").resize(size, Image.LANCZOS)
relief = Image.open(globe / "img/earth-topology.png").convert("L").resize(size, Image.LANCZOS)
Image.merge("RGB", (water, relief, Image.new("L", size))).save(sources / "earth-masks-2048.webp", quality=90, method=6)
shutil.copy(wakusei / "dist/textures/moon-1024.webp", sources / "moon-color-1024.webp")
