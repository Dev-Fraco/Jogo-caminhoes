# desenha os grafismos (vistos de lado, em pixels da foto x8), os relevos finos, o pneu e o farol
from PIL import Image,ImageDraw,ImageFilter
import numpy as np,math
Q=8;X0,Y0,W,H=80,770,700,420
def C(l):return [((x-X0)*Q,(y-Y0)*Q) for x,y in l]
im=Image.new('RGBA',(W*Q,H*Q),(0,0,0,0));d=ImageDraw.Draw(im)
red=(196,14,32,255);gr=(112,114,118,255);dk=(16,16,18,255);wh=(236,236,238,255)
def poly(l,c):d.polygon(C(l),fill=c)
def line(l,c,w):d.line(C(l),fill=c,width=int(w*Q),joint='curve')
poly([(488,873.2),(495,872.4),(525,884),(545,892.8),(554,901),(560,910),(552,908.5),(546,901.5),(537,896),(513,884.5)],red)
poly([(494,876.2),(513,885.8),(537,897.4),(544,902),(536,898.8),(513,888)],gr)
poly([(519,911.5),(530,911.5),(566,931.5),(590,925),(612,935.5),(650,960.3),(612,960.3),(585,946),(552,929)],gr)
line([(519,911.5),(545,922),(564,931.5)],red,1.1)
poly([(568,900),(576,905),(591,920),(589,927),(577,935),(565,935),(556,929),(570,929.5),(580,921)],red)
poly([(528,920.5),(540,924),(585,945.5),(597,955),(610,960.3),(650,960.3),(650,964),(602,964),(592,958.5),(540,931)],red)
poly([(566,943),(578,948),(596,960),(590,958.5)],wh);poly([(586,949),(595,951),(603,958),(613,960.8),(605,962.5),(598,958)],wh)
poly([(570,936.5),(588,937),(602,946),(610,949),(604,950.5),(594,948),(584,941)],dk);poly([(604,951.5),(619,952),(629,958.5),(614,957.8)],dk)
line([(583,924),(612,938.5),(645,960)],dk,1)
poly([(214,872),(276,872),(283,893),(262,888.2),(237,884)],red);poly([(259,888),(268,886.3),(282,890),(283,893),(272,890.5)],wh)
line([(234,886.5),(250,897)],dk,1.6);line([(250,889.5),(264,899)],dk,1.6)
im.save('grafismo.png')
# relevo: tela da tampa lateral
h=Image.new('L',(W*Q,H*Q),128);dh=ImageDraw.Draw(h);m=Image.new('L',h.size,0);ImageDraw.Draw(m).polygon(C([(362,982.5),(381,979.8),(403,981.8),(423,986.7),(405.5,999.5),(387.5,1011.5)]),fill=255)
t=Image.new('L',h.size,215);dt=ImageDraw.Draw(t);s=2.6
for j in range(18):
    for i in range(32):
        x=360+(i+(j%2)*.5)*s;y=978+j*s*.87;dt.polygon(C([(x+1.02*math.cos(a),y+1.02*math.sin(a)) for a in np.arange(6)*math.pi/3+math.pi/6]),fill=0)
h.paste(t,mask=m);h=h.filter(ImageFilter.GaussianBlur(1.2));h.save('relevo.png')
# pneu: um gomo da banda (u = em volta, v = de um lado ao outro)
T=768;a=Image.new('L',(T,T),255);da=ImageDraw.Draw(a)
def g(l,w):
    for k in(-T,0,T):da.line([(x*T+k,y*T) for x,y in l],fill=0,width=int(w*T),joint='curve')
for f in(0,1):
    q=(lambda y:1-y) if f else (lambda y:y);o=.5*f
    g([(.05+o,q(.47)),(.22+o,q(.40)),(.30+o,q(.33)),(.52+o,q(.25))],.028);g([(.40+o,q(.45)),(.62+o,q(.37)),(.80+o,q(.24))],.024);g([(.72+o,q(.33)),(.92+o,q(.25)),(1.02+o,q(.19))],.020);g([(.10+o,q(.29)),(.30+o,q(.21))],.018)
a.filter(ImageFilter.GaussianBlur(1.5)).save('pneu.png')
# farol visto de frente: z -36..36, y 895..960, x14
q=14;yy,xx=np.mgrid[0:65*q,0:72*q];X=np.abs(xx/q-36);Y=yy/q+895
rng=np.random.default_rng(3)
# refletor facetado: gomos inclinados com brilho que varia, clarao no meio e bordas escuras
u=X+.42*(Y-918);k=np.floor(u/2.3).astype(int);fr=u/2.3-k;val=rng.uniform(.34,.92,64)[np.clip(k+8,0,63)];v2=rng.uniform(-.16,.16,(64,32))[np.clip(k+8,0,63),np.clip(((Y-895)/4.6).astype(int),0,31)]
top=np.clip(val+v2+.35*(fr-.5),.08,1)+.95*np.exp(-(((X-14)/9)**2+((Y-922)/5.5)**2))
edge=(Y-(918-(X-3)*.5));top=np.where(edge<2.2,1.15,top)*np.where((edge>2.2)&(edge<3),.35,1)
b=(Y-938+X*.30)/3.3;kb=np.floor(b).astype(int);fb=b-kb;bot=np.where(fb<.22,.16,.45+.6*(1-fb))*np.clip(1.12-X/40,.4,1)+.35*np.exp(-((X-7)/5)**2-((Y-944)/5)**2)
g_=np.where(Y-936+X*.2>0,bot,top);g_=np.clip(g_,0,1.1)/1.1
f=Image.fromarray((np.clip(np.stack([g_*.93,g_*.965,g_],-1),0,1)*235+8).astype('uint8'))
f.filter(ImageFilter.GaussianBlur(3)).save('farol.png')
