# Moto para jogo

- `moto.glb`: completa, 134 mil triângulos, texturas de 4096. Para a moto do jogador.
- `moto-leve.glb`: 50 mil triângulos, texturas de 2048. Para celular ou motos ao longe.

Em metros, frente em +X, pneus no chão em Y = 0. Sem nomes de marcas.
Peças separadas, cada uma com o seu eixo: `corpo` > `guidao` > `roda_dianteira` e `corpo` > `balanca` > `roda_traseira`. As rodas giram em Z.
Cinco materiais: pintura, plastico, metal, borracha e luzes.

Para refazer, dentro de `fonte/`, com Python 3.11 e `pip install bpy numpy scipy shapely pillow`:

    python tex.py                      # grafismos, tela, pneu e farol
    python assa.py                     # monta a moto e abre as texturas
    python assa2.py cor 4096 1; python assa2.py rel 4096 1; python assa2.py som 2048 24
    python exporta.py 999999 moto.glb 4096
    python exporta.py 50000 moto-leve.glb 2048
