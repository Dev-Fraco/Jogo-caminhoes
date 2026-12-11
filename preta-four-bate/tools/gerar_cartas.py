"""Gera as texturas das cartas (52 faces + verso) em assets/cards.
Estilo de baralho de bar: papel branco gasto, índice grande serifado no canto
(pra dar pra ler com as cartas abertas em leque).
Uso: python3 tools/gerar_cartas.py  (precisa de Pillow)
"""
import os
import random
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops

W, H = 300, 420
R = 24
AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA = os.path.join(AQUI, "..", "assets", "cards")
SERIF = os.path.join(AQUI, "..", "assets", "fonts", "DejaVuSerif-Bold.ttf")
SANS = os.path.join(AQUI, "..", "assets", "fonts", "DejaVuSans-Bold.ttf")
NAIPES = ["S", "H", "D", "C"]  # espadas, copas, ouros, paus
SIMB = {"S": "♠", "H": "♥", "D": "♦", "C": "♣"}
VERM = (196, 22, 30)
PRETO = (18, 18, 20)
NOMES = {11: "J", 12: "Q", 13: "K", 14: "A"}

os.makedirs(SAIDA, exist_ok=True)
f_rank = ImageFont.truetype(SERIF, 92)
f_suit_idx = ImageFont.truetype(SANS, 66)
f_pip = ImageFont.truetype(SANS, 40)
f_ace = ImageFont.truetype(SANS, 100)
f_face = ImageFont.truetype(SERIF, 120)
f_face_suit = ImageFont.truetype(SANS, 42)


def mascara():
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, W - 1, H - 1), R, fill=255)
    return m


MASK = mascara()


def papel(seed):
    """Papel off-white com manchas e desgaste leves."""
    rnd = random.Random(seed)
    base = Image.new("RGB", (W, H), (240, 238, 232))
    ruido = Image.effect_noise((W, H), 18).convert("RGB")
    ruido = ruido.filter(ImageFilter.GaussianBlur(1.2))
    base = ImageChops.blend(base, ImageChops.multiply(base, ruido.point(lambda v: 200 + v * 55 // 255)), 0.5)
    manchas = Image.new("L", (W, H), 0)
    md = ImageDraw.Draw(manchas)
    for _ in range(rnd.randint(4, 9)):
        x, y = rnd.randint(0, W), rnd.randint(0, H)
        r = rnd.randint(15, 70)
        md.ellipse((x - r, y - r, x + r, y + r), fill=rnd.randint(10, 28))
    # bordas mais gastas
    borda = Image.new("L", (W, H), 0)
    ImageDraw.Draw(borda).rounded_rectangle((0, 0, W - 1, H - 1), R, outline=60, width=10)
    manchas = ImageChops.add(manchas, borda).filter(ImageFilter.GaussianBlur(14))
    sujo = Image.new("RGB", (W, H), (150, 145, 135))
    base = Image.composite(sujo, base, manchas)
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    img.paste(base, (0, 0), MASK)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((1, 1, W - 2, H - 2), R, outline=(170, 168, 160), width=2)
    return img


def texto(img, xy, txt, font, cor, anchor="mm", condensar=1.0):
    if condensar == 1.0:
        ImageDraw.Draw(img).text(xy, txt, font=font, fill=cor, anchor=anchor)
        return
    camada = Image.new("RGBA", (W * 2, H), (0, 0, 0, 0))
    ImageDraw.Draw(camada).text((W, H // 2), txt, font=font, fill=cor, anchor="mm")
    bb = camada.getbbox()
    pedaco = camada.crop(bb)
    pedaco = pedaco.resize((int(pedaco.width * condensar), pedaco.height), Image.LANCZOS)
    x, y = xy
    img.alpha_composite(pedaco, (int(x - pedaco.width / 2), int(y - pedaco.height / 2)))


def indice(img, rank, s, cor):
    camada = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    txt = NOMES.get(rank, str(rank))
    texto(camada, (50, 58), txt, f_rank, cor, condensar=0.72 if rank == 10 else 1.0)
    texto(camada, (50, 138), SIMB[s], f_suit_idx, cor)
    img.alpha_composite(camada)
    img.alpha_composite(camada.rotate(180))


def pips(rank):
    L, M, Rr = 0.42, 0.5, 0.58
    t, b = 0.16, 0.84
    m1, m2 = 0.39, 0.61
    return {
        2: [(M, t), (M, b)],
        3: [(M, t), (M, .5), (M, b)],
        4: [(L, t), (Rr, t), (L, b), (Rr, b)],
        5: [(L, t), (Rr, t), (M, .5), (L, b), (Rr, b)],
        6: [(L, t), (Rr, t), (L, .5), (Rr, .5), (L, b), (Rr, b)],
        7: [(L, t), (Rr, t), (M, .35), (L, .5), (Rr, .5), (L, b), (Rr, b)],
        8: [(L, t), (Rr, t), (M, .35), (L, .5), (Rr, .5), (M, .65), (L, b), (Rr, b)],
        9: [(L, t), (Rr, t), (L, m1), (Rr, m1), (M, .5), (L, m2), (Rr, m2), (L, b), (Rr, b)],
        10: [(L, t), (Rr, t), (M, .3), (L, m1), (Rr, m1), (L, m2), (Rr, m2), (M, .7), (L, b), (Rr, b)],
    }[rank]


for si, s in enumerate(NAIPES):
    cor = VERM if s in "HD" else PRETO
    for rank in range(2, 15):
        img = papel(si * 100 + rank)
        indice(img, rank, s, cor)
        if rank <= 10:
            for (x, y) in pips(rank):
                cam = Image.new("RGBA", (W, H), (0, 0, 0, 0))
                texto(cam, (x * W, y * H), SIMB[s], f_pip, cor)
                if y > 0.55:
                    cam = cam.rotate(180, center=(x * W, y * H))
                img.alpha_composite(cam)
        elif rank == 14:
            texto(img, (W * 0.5, H * 0.5), SIMB[s], f_ace, cor)
        else:
            texto(img, (W * 0.5, H * 0.48), NOMES[rank], f_face, cor)
            texto(img, (W * 0.5, H * 0.27), SIMB[s], f_face_suit, cor)
            texto(img, (W * 0.5, H * 0.71), SIMB[s], f_face_suit, cor)
        img.save(os.path.join(SAIDA, f"{s}{rank}.png"))

# verso
img = papel(999)
pat = Image.new("RGBA", (W, H), (150, 20, 30, 255))
pd = ImageDraw.Draw(pat)
for i in range(-H, W + H, 20):
    pd.line((i, 0, i + H, H), fill=(178, 42, 52), width=4)
    pd.line((i, H, i + H, 0), fill=(178, 42, 52), width=4)
m = Image.new("L", (W, H), 0)
ImageDraw.Draw(m).rounded_rectangle((16, 16, W - 17, H - 17), 14, fill=255)
img.paste(pat, (0, 0), m)
ImageDraw.Draw(img).rounded_rectangle((16, 16, W - 17, H - 17), 14, outline=(240, 238, 232), width=6)
img.save(os.path.join(SAIDA, "verso.png"))
print("ok")
