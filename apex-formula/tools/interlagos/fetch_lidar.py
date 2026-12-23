"""Baixa do LiDAR publico da Prefeitura de Sao Paulo (AWS Open Data, pmsp-lidar) os pontos da area do autodromo.
Uso: python fetch_lidar.py PASTA_DE_TRABALHO   (~150 MB; gera points.npz)"""
import concurrent.futures as cf
import json
import os
import sys
import urllib.request

import laspy
import numpy as np

URL = 'https://ept-m3dc-pmsp.s3.sa-east-1.amazonaws.com'
E0, N0, E1, N1 = 326530, 7377080, 327480, 7378330  # SIRGAS 2000 / UTM 23S (EPSG:31983)
Z0, Z1 = 700, 860
ORIGIN, SIZE = (300545.0, 7343491.0, -35718.0), 72918.0  # raiz da octree, de ept.json


def inside(key):
    d, x, y, z = map(int, key.split('-'))
    s = SIZE / 2**d
    lo = [ORIGIN[i] + v * s for i, v in enumerate((x, y, z))]
    return all(a < hi and a + s > lo_ for a, lo_, hi in zip(lo, (E0, N0, Z0), (E1, N1, Z1)))


def main(work):
    os.makedirs(f'{work}/laz', exist_ok=True)
    nodes, todo = [], ['0-0-0-0']
    with cf.ThreadPoolExecutor(24) as pool:
        while todo:
            pages = pool.map(lambda k: json.load(urllib.request.urlopen(f'{URL}/ept-hierarchy/{k}.json', timeout=60)), todo)
            todo = []
            for page in pages:
                for key, count in page.items():
                    if inside(key):
                        (todo if count == -1 else nodes).append(key)

        def get(key):
            path = f'{work}/laz/{key}.laz'
            if not os.path.exists(path):
                data = urllib.request.urlopen(f'{URL}/ept-data/{key}.laz', timeout=60).read()
                with open(path, 'wb') as f:
                    f.write(data)
            return path

        paths = list(pool.map(get, nodes))
    parts = []
    for path in paths:
        las = laspy.read(path)
        x, y = np.asarray(las.x), np.asarray(las.y)
        m = (x > E0) & (x < E1) & (y > N0) & (y < N1)
        parts.append((
            np.c_[x[m] - E0, y[m] - N0, np.asarray(las.z)[m]].astype('f4'),
            np.c_[np.asarray(las.red)[m], np.asarray(las.green)[m], np.asarray(las.blue)[m]].astype('u2'),
            np.asarray(las.classification)[m].astype('u1'),
        ))
    xyz, col, cl = (np.concatenate(p) for p in zip(*parts))
    np.savez(f'{work}/points.npz', xyz=xyz, col=col, cl=cl)
    print(f'{len(xyz):,} pontos')


if __name__ == '__main__':
    main(sys.argv[1])
