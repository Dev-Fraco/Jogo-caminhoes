from exp import *
reset();e=Exp()
cam=Matrix.Translation((0,-.02,1.74))@(Vector((0,-1,math.tan(math.radians(-20))))).to_track_quat('-Z','Y').to_matrix().to_4x4()
CV=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))  # camera(x,y,z)->(x,-z,y)
PRE=CV@cam.inverted()
zt=6*(BH+J);WY=-.66
ta=Matrix.Translation((-.21,-.47,zt+.25))@Matrix.Rotation(math.radians(38),4,'Z')@Matrix.Rotation(math.radians(-6),4,'Y')@Matrix.Rotation(math.radians(13),4,'X')
hb=Matrix.Translation((.49,WY,zt+J+BH/2+.028))
h=Human(muscle=.8);z=-h.zmin;L_=lambda p:Vector((p[0],p[1],p[2]-z))
d=(ta.to_3x3()@Vector((0,-1,0))).normalized()
arm(h,'R',L_(ta.translation),tuple(d*.9+Vector((0,0,.42))),(.22,-.7,-.55),(66,84,55),(14,24,34),.022,(-.75,.6,-.25))
top=hb@Vector((0,0,BH/2));arm(h,'L',L_(top+Vector((0,.012,.004))),(-1,0,0),(-.12,-.8,-.42),(26,42,22),(40,10,8),.018,(1,.4,-.6))
sk=D+'skins/textures/';m=flat('skin',(1,1,1));h.objs=[];h.pend=[]
F=h.b['fvert'];g=h.fg('body');V=h.deform(cv(h.c),h.W)+[0,0,z]
from PIL import Image
im=Image.blend(Image.open(sk+'young_lightskinned_male_diffuse2.png').convert('RGB').resize((2048,2048)),Image.open(sk+'young_darkskinned_male_diffuse.png').convert('RGB').resize((2048,2048)),.6)
e.m['skin']=e.G.mat('skin',e.G.tex(im,2048,q=88),rough=.6)
for sd in'LR':
    w=sum(h.W[:,h.ix[n]] for n in h.kids['lowerarm01.'+sd])+h.W[:,h.ix['upperarm02.'+sd]]
    k=g&(w[F]>.5).all(1);o=h.mesh('braco'+sd,V,F[k],h.b['fuvs'][k],h.b['texco'],m,1);bpy.context.view_layer.update()
    e.node('braco'+sd,[o],PRE,keepuv=True)
def M44(M):
    Q=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)));X_=Q@M@Q.inverted();return [X_[r][c] for c in range(4) for r in range(4)]
G0=PRE@ta;B0=PRE@hb;e.G.j['nodes'].append(dict(name='pega',matrix=M44(G0)));e.G.j['nodes'].append(dict(name='pegaTijolo',matrix=M44(B0)));e.G.j['scenes'][0]['nodes']+=[2,3]
COL.update({'aco':(.6,.61,.62),'cabo':(.42,.24,.12),'massa':(.3,.3,.29)})
with New() as n:trowel(Matrix(),False)
e.node('colher',n.o)
with New() as n:heap((0,-.205,-.056),.062,.034,mortar(),7,.3,30,1.15,Matrix(),1.1,.004)
e.node('colherMassa',n.o)
cabo=world_mat('cabo','wood_planks_dirt',.4)
R90=Matrix.Rotation(math.pi/2,4,'X')
with New() as n:
    lathe([(0,-.09),(.014,-.09),(.017,-.05),(.015,.1),(.013,.24),(0,.24)],cabo,16,R90);st=flat('ferroM',(.16,.16,.17),.5,.8);box((-.024,-.262,-.062),(.024,-.212,.062),st,bev=.006)
e.node('marreta',n.o)
with New() as n:
    lathe([(0,-.065),(.014,-.065),(.018,0),(.013,.06),(0,.06)],flat('plastA',(.75,.3,.03),.5),16,R90);a=flat('ferroR',(.6,.6,.62),.35,.8)
    tube([(0,-.05,0),(0,-.17,0),(.13,-.19,0),(.13,-.27,0),(.0,-.27,0)],.0035,a);lathe([(0,-.115),(.024,-.115),(.026,-.1),(.026,.1),(.024,.115),(0,.115)],flat('la',(.9,.9,.88),1),20,Matrix.Translation((0,-.27,0))@Matrix.Rotation(math.pi/2,4,'Y'))
e.node('rolo',n.o)
with New() as n:
    lathe([(0,-.065),(.015,-.065),(.017,0),(.014,.06),(0,.06)],cabo,16,R90);box((-.06,-.36,-.045),(.06,-.1,-.04),flat('ferroR',(.6,.6,.62),.35,.8));box((-.012,-.2,-.042),(.012,-.03,-.012),cabo)
e.node('desempenadeira',n.o);e.save('ferramentas')
# carrinho e materiais
reset();e=Exp();COL.clear();COL.update({'chassi':(.05,.05,.06),'cacamba':(.04,.13,.33),'pneu':(.025,.025,.025),'aro':(.5,.36,.05),'punho':(.02,.02,.02),'massa':(.3,.3,.29)})
with New() as n:barrow(Matrix.Translation((0,0,-.18)),True)
e.node('carrinho',[o for o in n.o if not o.name.startswith('massa')])
mm=[o for o in n.o if o.name.startswith('massa')];mm[0].modifiers.new('d','DECIMATE').ratio=.2;e.node('carrinhoMassa',mm);e.save('carrinho')
reset();e=Exp()
COL['tijolo']=(1,1,1);COL['telha']=(1,1,1)
for i,L in enumerate((BL,)):
    o=link(bpy.data.objects.new('t',brick_mesh(L)));bpy.context.view_layer.update();e.node('tijolo',[o])
o=link(bpy.data.objects.new('t2',tile_mesh()));bpy.context.view_layer.update();e.node('telha',[o]);e.save('pecas')
# modelos prontos do Poly Haven reduzidos
for nm,src,rt in(('cimento','cement_bag',1),('cadeira','plastic_monobloc_chair_01',.5)):
    reset();e=Exp();me=list(load(src).values())[0];o=link(bpy.data.objects.new(nm,me));bpy.context.view_layer.update()
    import glob
    ims=glob.glob(A+f'{src}/textures/*diff*');q=o.modifiers.new('d','DECIMATE');q.ratio=rt;bpy.context.view_layer.update()
    e.m[me.materials[0].name.split('.')[0]]=e.G.mat(nm,e.G.tex(Image.open(ims[0]),512),rough=.8);e.node(nm,[o],keepuv=True);e.save(nm)
