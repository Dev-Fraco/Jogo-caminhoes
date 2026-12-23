"""Construcoes medidas pela classe 6 (edificacao): contorno simplificado, base, topo e cor do telhado."""
import cv2
import numpy as np
from scipy import ndimage as nd


def raster(xyz, col, cl, size):
    W, H = size[0] + 1, size[1] + 1
    m = cl == 6
    c = np.round(xyz[m, 1]).astype(int).clip(0, H - 1) * W + np.round(xyz[m, 0]).astype(int).clip(0, W - 1)
    n = np.bincount(c, minlength=W * H)
    mean = np.bincount(c, xyz[m, 2], W * H) / np.maximum(n, 1)
    # media dos retornos altos da celula, sem o reboco da parede
    hi = xyz[m, 2] > mean[c] - .3
    n2 = np.maximum(np.bincount(c[hi], minlength=W * H), 1)
    top = np.bincount(c[hi], xyz[m, 2][hi], W * H) / n2
    rgb = np.stack([np.bincount(c[hi], col[m][hi, j], W * H) / n2 for j in range(3)], -1)
    return np.where(n > 1, top, np.nan).reshape(H, W), rgb.reshape(H, W, 3)


def rectangle(points):
    """Retangulo de menor area: centro, eixo maior unitario, meias-dimensoes."""
    (cx, cy), (w, h), a = cv2.minAreaRect(points.astype('f4'))
    a = np.radians(a)
    u = np.array([np.cos(a), np.sin(a)])
    if w < h: u, w, h = np.array([-u[1], u[0]]), h, w
    return np.array([cx, cy]), u, w / 2, h / 2


def outlines(top, rgb, ground, blocked, min_area=28):
    """Separa os telhados por degrau de altura e devolve um poligono para cada um."""
    H, W = top.shape
    solid = ~np.isnan(top) & ~blocked
    t = np.where(solid, top, 0)
    span = nd.maximum_filter(np.where(solid, top, -1e9), 3) - nd.minimum_filter(np.where(solid, top, 1e9), 3)
    lab, n = nd.label(solid & (span < 1.6))
    sizes = np.bincount(lab.ravel(), minlength=n + 1)
    lab[sizes[lab] < 10] = 0
    d, ix = nd.distance_transform_edt(lab == 0, return_indices=True)
    lab = np.where(solid & (d < 3), lab[tuple(ix)], lab)
    out = []
    for k, sl in enumerate(nd.find_objects(lab), 1):
        if sl is None: continue
        m = lab[sl] == k
        if m.sum() < min_area: continue
        m = nd.binary_fill_holes(nd.binary_opening(np.pad(m, 2), np.ones((2, 2)))).astype('u1')
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        if not cs: continue
        c = max(cs, key=cv2.contourArea)
        area = cv2.contourArea(c)
        if area < min_area * .6: continue
        box = cv2.minAreaRect(c)
        p = cv2.boxPoints(box) if area > .78 * box[1][0] * box[1][1] else cv2.approxPolyDP(c, 1.6, True)[:, 0].astype(float)
        if len(p) < 3: continue
        inside = (lab == k)[sl]
        z = float(np.median(top[sl][inside]))
        g = ground[sl][inside]
        p = p + [sl[1].start - 2, sl[0].start - 2]
        if cv2.contourArea(p.astype('f4'), True) < 0: p = p[::-1]          # anti-horario com y = norte
        out.append(dict(points=p, base=float(np.percentile(g, 5)) - .5, top=z, color=np.median(rgb[sl][inside], axis=0)))
    return [b for b in out if b['top'] - b['base'] > 2.2]
