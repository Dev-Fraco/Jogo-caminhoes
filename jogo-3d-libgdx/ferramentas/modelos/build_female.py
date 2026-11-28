# Base feminina (GLB do MakeHuman, via dump_glb.py) -> g3dj no esqueleto e com as animações do Jake.
# Uso: python3 build_female.py female_dump.json saida.g3dj
import os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from builder import *   # write, rigid, jrest (esqueleto e animações do Jake)

# Osso MakeHuman -> osso do Jake (os ossos do rosto, língua e pálpebras não entram no corpo)
MAP = {'root': 'Hips', 'pelvis.L': 'Hips', 'pelvis.R': 'Hips',
       'spine01': 'Spine', 'spine02': 'Spine1', 'spine03': 'Spine2', 'spine04': 'Spine2', 'spine05': 'Spine2',
       'breast.L': 'Spine2', 'breast.R': 'Spine2',
       'neck01': 'Neck', 'neck02': 'Neck1', 'neck03': 'Neck1', 'head': 'Head'}
# Osso principal de cada osso do Jake (define a pose de repouso usada para levar a malha ao Jake)
PRIMARY = {'Hips': 'root', 'Spine': 'spine01', 'Spine1': 'spine02', 'Spine2': 'spine03',
           'Neck': 'neck01', 'Neck1': 'neck02', 'Head': 'head'}
FINGERS = [('Thumb', 1), ('Index', 2), ('Middle', 3), ('Ring', 4), ('Pinky', 5)]
BRACO = {'L': 'LeftArm', 'R': 'RightUpperArm'}   # o Jake chama o braço direito de RightUpperArm
for side, lado in (('L', 'Left'), ('R', 'Right')):
    MAP.update({f'clavicle.{side}': f'{lado}Shoulder', f'shoulder01.{side}': f'{lado}Shoulder',
                f'upperarm01.{side}': BRACO[side], f'upperarm02.{side}': BRACO[side],
                f'lowerarm01.{side}': f'{lado}ForeArm', f'lowerarm02.{side}': f'{lado}ForeArm',
                f'wrist.{side}': f'{lado}Hand',
                f'upperleg01.{side}': f'{lado}UpperLeg', f'upperleg02.{side}': f'{lado}UpperLeg',
                f'lowerleg01.{side}': f'{lado}LowerLeg', f'lowerleg02.{side}': f'{lado}LowerLeg',
                f'foot.{side}': f'{lado}Foot', f'toe1-1.{side}': f'{lado}ToeBase', f'toe1-2.{side}': f'{lado}ToeBase'})
    PRIMARY.update({f'{lado}Shoulder': f'clavicle.{side}', BRACO[side]: f'upperarm01.{side}',
                    f'{lado}ForeArm': f'lowerarm01.{side}', f'{lado}Hand': f'wrist.{side}',
                    f'{lado}UpperLeg': f'upperleg01.{side}', f'{lado}LowerLeg': f'lowerleg01.{side}',
                    f'{lado}Foot': f'foot.{side}', f'{lado}ToeBase': f'toe1-1.{side}'})
    for fing, n in FINGERS:
        for k in (1, 2, 3):
            MAP[f'finger{n}-{k}.{side}'] = f'{lado}Hand{fing}{k}'
            PRIMARY.setdefault(f'{lado}Hand{fing}{k}', f'finger{n}-{k}.{side}')
        MAP[f'metacarpal{n}.{side}'] = f'{lado}Hand'

def main(entrada, saida):
    dump = json.load(open(entrada))
    arm = dump['bones']['mh']['bones']
    Mb = {}; Rb = {}; heads = {}
    for jn, src in PRIMARY.items():
        F = rigid(np.array(arm[src], float))
        Mb[jn] = jrest(jn) @ np.linalg.inv(F)   # leva o repouso deste osso para o repouso do Jake
        Rb[jn] = Mb[jn][:3, :3]
        heads[jn] = F[:3, 3]
    def weights_of(oi, o, vid):
        ws = [(MAP[n], w) for n, w in o['weights'][vid] if n in MAP and MAP[n] in Mb]
        if ws: return ws
        p = np.array(o['verts'][vid], float)
        best = min(heads, key=lambda k: np.linalg.norm(heads[k] - p))
        return [(best, 1.0)]
    write(saida, dump, None, Mb, Rb, weights_of)
    print('OK', saida)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
