import json,os,io,urllib.request as u
from concurrent.futures import ThreadPoolExecutor as P
from PIL import Image
O='/home/user/Jogo-caminhoes/pedreiro/public/t/'
def g(x):return u.urlopen(u.Request(x,headers={'User-Agent':'concept-render'}),timeout=60).read()
T={'asfalto':'worn_asphalt','calcada':'concrete_pavement','reboco':'rough_plaster_03','terra':'red_dirt_mud_01','concreto':'concrete_wall_008','grama':'sparse_grass','barro':'clay_floor_001','madeira':'wood_planks_dirt','areia':'sand_01','massa':'grey_plaster_02','piso':'red_brick_03','pedra':'rustic_stone_wall'}
def f(kv):
    n,a=kv;d=json.loads(g('https://api.polyhaven.com/files/'+a))
    for m,s in(('Diffuse','d'),('nor_gl','n'),('Rough','r')):
        im=Image.open(io.BytesIO(g(d[m]['1k']['jpg']['url']))).convert('L' if s=='r' else 'RGB').resize((512,512) if s=='r' else (1024,1024))
        im.save(O+n+'_'+s+'.jpg',quality=80 if s!='n' else 84)
list(P(12).map(f,T.items()))
