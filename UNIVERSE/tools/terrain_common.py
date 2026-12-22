"""Peças comuns à gravação dos blocos de relevo e cor (ver docs/DADOS.md).

Convenção de amostragem, idêntica à de src/celestial/terrain/tiles.js:
bloco de 512x512 texels; o texel k fica em x = (k - 3.5) / 504 do bloco, ou seja, 4 texels de borda
repetem os vizinhos. Assim filtro e derivada são contínuos entre blocos.
"""
import struct
import zlib

import numpy as np

N, BORDER = 512, 4
INNER = N - 2 * BORDER
FACES = np.array([
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]],
    [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]], float)


def tile_dirs(face, level, x, y, ss=1):
    """Direções geocêntricas (n·ss, n·ss, 3) dos texels do bloco."""
    k = (np.arange(N * ss) + 0.5) / ss
    s = 2 / 2 ** level
    u = -1 + (x + (k - BORDER) / INNER) * s
    v = -1 + (y + (k - BORDER) / INNER) * s
    vv, uu = np.meshgrid(v, u, indexing='ij')
    n, a, b = FACES[face]
    d = n + uu[..., None] * a + vv[..., None] * b
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


def lonlat(d, flattening=0.0):
    """Longitude e latitude (graus). Com achatamento, a latitude é a geodésica dos mapas."""
    z = d[..., 2] / (1 - flattening) ** 2
    return np.degrees(np.arctan2(d[..., 1], d[..., 0])), np.degrees(np.arctan2(z, np.hypot(d[..., 0], d[..., 1])))


def bilinear(img, fx, fy, wrap):
    h, w = img.shape[:2]
    x0, y0 = np.floor(fx).astype(int), np.floor(fy).astype(int)
    tx, ty = (fx - x0).astype(np.float32), (fy - y0).astype(np.float32)
    if img.ndim == 3:
        tx, ty = tx[..., None], ty[..., None]
    def col(x):
        return x % w if wrap else np.clip(x, 0, w - 1)
    r0, r1, c0, c1 = np.clip(y0, 0, h - 1), np.clip(y0 + 1, 0, h - 1), col(x0), col(x0 + 1)
    top = img[r0, c0] * (1 - tx) + img[r0, c1] * tx
    return top * (1 - ty) + (img[r1, c0] * (1 - tx) + img[r1, c1] * tx) * ty


def box(a, s):
    if s == 1:
        return a
    h, w = a.shape[0] // s, a.shape[1] // s
    return a.reshape(h, s, w, s, *a.shape[2:]).mean((1, 3))


def encode_heights(h, q):
    """'UT1\\0', passo q (f32), zlib de [bytes baixos][bytes altos] do resíduo MED em zigue-zague."""
    v = np.round(h / q).astype(np.int32)
    a = np.pad(v, ((1, 0), (1, 0)))
    left, up, diag = a[1:, :-1], a[:-1, 1:], a[:-1, :-1]
    med = np.where(diag >= np.maximum(left, up), np.minimum(left, up), np.where(diag <= np.minimum(left, up), np.maximum(left, up), left + up - diag))
    med[0, 1:], med[1:, 0] = left[0, 1:], up[1:, 0]
    r = v - med
    z = np.where(r >= 0, 2 * r, -2 * r - 1)
    assert z.max() < 65536
    raw = (z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes()
    return b'UT1\0' + struct.pack('<f', q) + zlib.compress(raw, 9)
