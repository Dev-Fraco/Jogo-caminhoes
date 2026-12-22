"""Ajusta uma elipse em precessão (mais termos periódicos de longitude) aos vetores da NASA/JPL Horizons.

Uso: python3 -I tools/fit-moons.py <pasta de fetch-moons.py>   → src/data/orbits.json e tests/fixtures/moons.json
Validade: 2020–2045. O erro de cada astro fica gravado em `rms` e `max` (km), medido nos próprios vetores.
Ângulos em graus; tempo em dias TDB desde `epoch` (dias J2000); plano de referência dado pelo polo (ra, dec).
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

SRC, ROOT = Path(sys.argv[1]), Path(__file__).resolve().parent.parent
T0 = 2462502.5 - 2451545.0                    # 2030-01-01
TAU = 2 * np.pi


def frame(ra, dec):
    p = np.array([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)])
    x = np.array([-np.sin(ra), np.cos(ra), 0.0])
    return np.array([x, np.cross(p, x), p])


def position(q, t, terms=()):
    a, n, l0, h, k, dw, p, s, dO, ra, dec, l2, l3 = q
    e, w = np.hypot(h, k), np.arctan2(h, k) + dw * t
    si, O = np.hypot(p, s), np.arctan2(p, s) + dO * t      # si = sen(i/2)
    y = t / 3652.5
    lam = l0 + n * t + l2 * y ** 2 + l3 * y ** 3
    for f, A, B in terms:
        lam = lam + A * np.sin(f * t) + B * np.cos(f * t)
    M = lam - w
    E = M + e * np.sin(M)
    for _ in range(8):
        E = E - (E - e * np.sin(E) - M) / (1 - e * np.cos(E))
    u = 2 * np.arctan2(np.sqrt(1 + e) * np.sin(E / 2), np.sqrt(1 - e) * np.cos(E / 2)) + w - O
    r = a * (1 - e * np.cos(E))
    ci, si2 = 1 - 2 * si ** 2, 2 * si * np.sqrt(1 - si ** 2)
    X = np.stack([r * (np.cos(O) * np.cos(u) - np.sin(O) * np.sin(u) * ci), r * (np.sin(O) * np.cos(u) + np.cos(O) * np.sin(u) * ci), r * np.sin(u) * si2], -1)
    return X @ frame(ra, dec)


def start(d):
    """Elementos osculadores médios da janela densa."""
    r, v = d[:, 1:4], d[:, 4:7] * 86400
    L = np.cross(r, v); pole = L.mean(0); pole /= np.linalg.norm(pole)
    ra, dec = np.arctan2(pole[1], pole[0]), np.arcsin(pole[2])
    X = r @ frame(ra, dec).T
    ph = np.unwrap(np.arctan2(X[:, 1], X[:, 0]))
    t = d[:, 0] - T0
    n, l0 = np.polyfit(t, ph, 1)
    return np.array([np.linalg.norm(r, axis=1).mean(), n, l0, 1e-3, 1e-3, 0, 1e-3, 1e-3, 0, ra, dec, 0, 0])


# Polo do equador (sentido das órbitas), J2 e raio equatorial (km) do planeta, só para o ponto de partida.
HOST = {'phobos': (317.68, 52.89, 1.96e-3, 3396), 'jup': (268.06, 64.50, 1.47e-2, 71492), 'sat': (40.59, 83.54, 1.63e-2, 60268), 'ura': (77.31, 15.18, 3.51e-3, 25559)}
HOST.update(deimos=HOST['phobos'], **{k: HOST['jup'] for k in ('io', 'europa', 'ganymede', 'callisto')},
            **{k: HOST['sat'] for k in ('mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus')},
            **{k: HOST['ura'] for k in ('miranda', 'ariel', 'umbriel', 'titania', 'oberon')})


def start_equator(d, name):
    """Mesmo início, no equador do planeta e com a precessão que o achatamento prevê."""
    ra, dec, j2, R = HOST[name]
    ra, dec = np.radians(ra), np.radians(dec)
    F = frame(ra, dec)
    r, v, t = d[:, 1:4] @ F.T, d[:, 4:7] @ F.T * 86400, d[:, 0] - T0
    L = np.cross(r, v).mean(0); L /= np.linalg.norm(L)
    a = np.linalg.norm(r, axis=1).mean()
    n, l0 = np.polyfit(t, np.unwrap(np.arctan2(r[:, 1], r[:, 0])), 1)
    si, O = np.sin(np.arccos(L[2]) / 2), np.arctan2(L[0], -L[1])
    k = 1.5 * n * j2 * (R / a) ** 2
    return np.array([a, n, l0, 1e-3, 1e-3, k, si * np.sin(O), si * np.cos(O), -k, ra, dec, 0, 0])


def solve(name):
    """Tenta os dois pontos de partida e fica com o melhor."""
    return min((attempt(name, eq) for eq in ([True, False] if name in HOST else [False])), key=lambda r: r[1]['rms'])


def attempt(name, equator):
    raw = {k: np.array(v) for k, v in json.loads((SRC / f'{name}.json').read_text()).items()}
    q = start_equator(raw['dense'], name) if equator else start(raw['dense'])
    a = q[0]
    scale = np.array([a, 1e-3, 1, 1e-2, 1e-2, 1e-3, 1e-2, 1e-2, 1e-3, 1, 1, 1e-2, 1e-2])
    T = TAU / abs(q[1])
    def fit(d, q, free, terms=()):
        t, r = d[:, 0] - T0, d[:, 1:4]
        s = scale.copy(); s[1] = 0.1 / max(np.abs(t).max(), 1); s[5] = s[8] = 0.3 / max(np.abs(t).max(), 1)
        f = np.array(free)
        def res(z):
            g = q.copy(); g[f] = q[f] + z * s[f]
            return ((position(g, t, terms) - r) / a).ravel()
        o = least_squares(res, np.zeros(len(f)), method='trf', x_scale='jac', max_nfev=60, loss='soft_l1', f_scale=0.05)
        g = q.copy(); g[f] = q[f] + o.x * s[f]
        return g, a * np.sqrt((res(o.x) ** 2).reshape(-1, 3).sum(1))
    base = [0, 1, 2, 3, 4, 6, 7]
    q, _ = fit(raw['dense'], q, base)
    if 'long' in raw:
        # alarga a janela aos poucos: a fase nunca salta de volta
        alld = np.concatenate([raw['dense'], raw['mid'], raw['long']]); alld = alld[np.argsort(alld[:, 0])]
        span = 12 * T
        while True:
            w = np.abs(alld[:, 0] - T0) <= span
            d = alld[w]
            if len(d) > 900: d = d[np.linspace(0, len(d) - 1, 900).astype(int)]
            free = base + ([5, 8] if span > 60 * T else []) + ([9, 10] if span > 400 else []) + ([11, 12] if span > 1500 else [])
            q, _ = fit(d, q, free)
            if span > 9200: break
            span *= 1.8
        data, free = raw['long'], list(range(13))
    else:
        data, free = raw['dense'], [0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12]
        q, _ = fit(data, q, free)
    # termos periódicos de longitude (ressonâncias), um por vez
    terms = []
    for _ in range(4):
        t, r = data[:, 0] - T0, data[:, 1:4]
        m = position(q, t, terms)
        up = frame(q[9], q[10])[2]
        along = np.cross(up, m); along /= np.linalg.norm(along, axis=1)[:, None]
        res = ((r - m) * along).sum(1) / a
        fs = TAU / np.geomspace(max(4 * T, 20) if 'long' in raw else 400, 9000, 6000)
        S, C = np.sin(np.outer(fs, t)), np.cos(np.outer(fs, t))
        amp = np.hypot(S @ res, C @ res)
        f0 = fs[np.argmax(amp)]
        def one(z):
            return z[0] * np.sin(f0 * (1 + z[2] * 0.01) * t) + z[1] * np.cos(f0 * (1 + z[2] * 0.01) * t) - res
        o = least_squares(one, [0, 0, 0], x_scale=[1e-3, 1e-3, 1])
        new = terms + [(f0 * (1 + o.x[2] * 0.01), o.x[0], o.x[1])]
        q2, err2 = fit(data, q, free, new)
        _, err = fit(data, q, [2], terms)
        if np.sqrt((err2 ** 2).mean()) > 0.93 * np.sqrt((err ** 2).mean()): break
        terms, q = new, q2
    err = np.linalg.norm(position(q, data[:, 0] - T0, terms) - data[:, 1:4], axis=1)
    D = np.degrees
    e, si = np.hypot(q[3], q[4]), np.hypot(q[6], q[7])
    y = 3652.5
    out = {'a': round(q[0], 4), 'e': round(e, 8), 'i': round(D(2 * np.arcsin(si)), 6), 'n': round(D(q[1]), 10), 'L': round(D(q[2]) % 360, 6),
           'w': round(D(np.arctan2(q[3], q[4])) % 360, 6), 'dw': round(D(q[5]), 9), 'O': round(D(np.arctan2(q[6], q[7])) % 360, 6), 'dO': round(D(q[8]), 9),
           'ra': round(D(q[9]) % 360, 6), 'dec': round(D(q[10]), 6), 'L2': float(f'{D(q[11]) / y ** 2:.6e}'), 'L3': float(f'{D(q[12]) / y ** 3:.6e}'),
           'terms': [[round(D(f), 9), round(D(A), 6), round(D(B), 6)] for f, A, B in terms],
           'rms': round(float(np.sqrt((err ** 2).mean())), 1), 'max': round(float(err.max()), 1)}
    pick = data[np.linspace(3, len(data) - 4, 6).astype(int)]
    return name, out, [{'id': name, 'd': r[0], 'p': list(r[1:4]), 'v': list(r[4:7])} for r in pick]


if __name__ == '__main__':
    names = [f.stem for f in sorted(SRC.glob('*.json')) if f.stem != 'pluto']     # Plutão: astronomy-engine erra 5 vezes menos
    with ProcessPoolExecutor(4) as ex:
        res = list(ex.map(solve, names))
    for n, o, _ in res:
        print(f"{n:10s} a={o['a']:.1f} e={o['e']:.5f} i={o['i']:.3f} termos={len(o['terms'])} rms={o['rms']} km max={o['max']} km ({100 * o['max'] / o['a']:.3f}%)")
    body = ',\n'.join(f' "{n}": {json.dumps(o)}' for n, o, _ in res)
    (ROOT / 'src/data/orbits.json').write_text(f'{{"epoch": {T0}, "source": "NASA/JPL Horizons, ajuste próprio (tools/fit-moons.py)", "bodies": {{\n{body}\n}}}}\n')
    rows = ',\n'.join(json.dumps(r) for _, _, rs in res for r in rs)
    (ROOT / 'tests/fixtures/moons.json').write_text(f'{{"source": "NASA/JPL Horizons, ICRF, km e km/s, relativo ao astro principal, d = dias TDB desde J2000", "rows": [\n{rows}\n]}}\n')
