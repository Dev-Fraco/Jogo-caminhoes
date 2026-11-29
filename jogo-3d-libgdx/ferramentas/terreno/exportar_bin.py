# Converte o heightmap.npy do gerador (Blender) para o formato que o jogo lê: assets/mapa/heightmap.bin
# Formato (little-endian): int32 N (lado em pixels), float32 PASSO (m por pixel), depois N*N float32 com linha = z, coluna = x.
# Uso: python3 exportar_bin.py heightmap.npy ../../assets/mapa/heightmap.bin [passo_em_metros]
import sys
import numpy as np

H = np.load(sys.argv[1]).astype('<f4')
n = H.shape[0]
assert H.shape == (n, n), 'o heightmap precisa ser quadrado'
PASSO = float(sys.argv[3]) if len(sys.argv) > 3 else 6.0
with open(sys.argv[2], 'wb') as f:
    f.write(np.array([n], '<i4').tobytes())
    f.write(np.array([PASSO], '<f4').tobytes())
    f.write(H.tobytes())
print(f'OK {n}x{n}, passo {PASSO} m, lado {(n - 1) * PASSO} m, {H.nbytes // 1024} KB de altura')
