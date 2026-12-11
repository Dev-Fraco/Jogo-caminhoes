"""Gera as texturas das cartas (52 faces + verso) em assets/cards.
Uso: python3 tools/gerar_cartas.py  (precisa de Pillow e da fonte DejaVu Sans Bold)
"""
import os
from PIL import Image, ImageDraw, ImageFont

W, H = 256, 360
R = 22
AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA = os.path.join(AQUI, "..", "assets", "cards")
FONTE = os.path.join(AQUI, "..", "assets", "fonts", "DejaVuSans-Bold.ttf")
NAIPES = ["S", "H", "D", "C"]  # espadas, copas, ouros, paus
SIMB = {"S": "♠", "H": "♥", "D": "♦", "C": "♣"}
VERM = (200, 20, 35)
PRETO = (20, 20, 25)
NOMES = {11: "J", 12: "Q", 13: "K", 14: "A"}

os.makedirs(SAIDA, exist_ok=True)
f_rank = ImageFont.truetype(FONTE, 44)
f_ten = ImageFont.truetype(FONTE, 36)
f_small = ImageFont.truetype(FONTE, 36)
f_pip = ImageFont.truetype(FONTE, 42)
f_big = ImageFont.truetype(FONTE, 150)
f_face = ImageFont.truetype(FONTE, 120)


def base():
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((1, 1, W - 2, H - 2), R, fill=(250, 248, 240), outline=(120, 120, 120), width=3)
    return img, d


def centro(d, xy, txt, font, cor):
    d.text(xy, txt, font=font, fill=cor, anchor="mm")


def pips(rank):
    # posições (x,y) normalizadas para cartas numéricas
    L, M, Rr = 0.37, 0.5, 0.63
    col = {
        2: [(M, .25), (M, .75)],
        3: [(M, .25), (M, .5), (M, .75)],
        4: [(L, .25), (Rr, .25), (L, .75), (Rr, .75)],
        5: [(L, .25), (Rr, .25), (M, .5), (L, .75), (Rr, .75)],
        6: [(L, .25), (Rr, .25), (L, .5), (Rr, .5), (L, .75), (Rr, .75)],
        7: [(L, .25), (Rr, .25), (M, .375), (L, .5), (Rr, .5), (L, .75), (Rr, .75)],
        8: [(L, .25), (Rr, .25), (M, .375), (L, .5), (Rr, .5), (M, .625), (L, .75), (Rr, .75)],
        9: [(L, .22), (Rr, .22), (L, .41), (Rr, .41), (M, .5), (L, .59), (Rr, .59), (L, .78), (Rr, .78)],
        10: [(L, .22), (Rr, .22), (M, .32), (L, .41), (Rr, .41), (L, .59), (Rr, .59), (M, .68), (L, .78), (Rr, .78)],
    }
    return col[rank]


for s in NAIPES:
    cor = VERM if s in "HD" else PRETO
    for rank in range(2, 15):
        img, d = base()
        txt = NOMES.get(rank, str(rank))
        # cantos
        for flip in (False, True):
            layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            ld = ImageDraw.Draw(layer)
            centro(ld, (34, 36), txt, f_rank if rank != 10 else f_ten, cor)
            centro(ld, (34, 78), SIMB[s], f_small, cor)
            if flip:
                layer = layer.rotate(180)
            img.alpha_composite(layer)
        d = ImageDraw.Draw(img)
        if rank <= 10:
            for (x, y) in pips(rank):
                centro(d, (x * W, y * H), SIMB[s], f_pip, cor)
        elif rank == 14:
            centro(d, (W / 2, H / 2), SIMB[s], f_big, cor)
        else:
            d.rounded_rectangle((62, 72, W - 62, H - 72), 12, outline=cor, width=4, fill=(255, 236, 170))
            centro(d, (W / 2, H / 2 - 18), txt, f_face, cor)
            centro(d, (W / 2, H / 2 + 72), SIMB[s], f_small, cor)
        img.save(os.path.join(SAIDA, f"{s}{rank}.png"))

# verso
img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle((1, 1, W - 2, H - 2), R, fill=(250, 248, 240), outline=(120, 120, 120), width=3)
d.rounded_rectangle((14, 14, W - 15, H - 15), 14, fill=(150, 20, 30))
pat = Image.new("RGBA", (W, H), (150, 20, 30, 255))
pd = ImageDraw.Draw(pat)
for i in range(-H, W + H, 18):
    pd.line((i, 0, i + H, H), fill=(175, 40, 50), width=4)
    pd.line((i, H, i + H, 0), fill=(175, 40, 50), width=4)
mask = Image.new("L", (W, H), 0)
ImageDraw.Draw(mask).rounded_rectangle((14, 14, W - 15, H - 15), 14, fill=255)
img.paste(pat, (0, 0), mask)
d = ImageDraw.Draw(img)
d.rounded_rectangle((14, 14, W - 15, H - 15), 14, outline=(250, 248, 240), width=6)
img.save(os.path.join(SAIDA, "verso.png"))
print("ok")
