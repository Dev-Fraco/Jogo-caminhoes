# Moto para jogo

`moto-jogo.glb`: moto estilizada, 16,5 mil triângulos, em metros, frente em +X, pneus no chão em Y = 0. Sem marcas.

Peças separadas, cada uma com o seu eixo: `corpo` > `guidao` > `roda_dianteira` e `corpo` > `balanca` > `roda_traseira`. As rodas giram em Z.

Para refazer: `pip install numpy scipy trimesh shapely mapbox_earcut` e `python moto.py`. As medidas saem de uma foto de lado.
