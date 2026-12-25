import clips,anim,numpy as np,sys
from clips import *
_r=clips.retarget
def rt(src,curl=.55):
    if isinstance(src,tuple):
        import video; v,a,b=src; f=video.obs.SH[v]; c=video.captura(v,int(a*f),int(b*f),1.1,curl); return c
    return _r(src,curl)
clips.retarget=rt
F,B,H,W,S,D='5fv2NnzFmKA 6m3cQucR2i4 cVfX8dPOpKs VzPCZhY0uk8 roOlhQHvi1M u9SAJNqbtSU'.split(); J4='h4z4JpbU3BY'
class V(tuple):
    def startswith(s,x): return False
def v(i,a,b): return V((i,a,b))
def tenta(f,*a,**k):
    try: f(*a,**k)
    except Exception as e: print('FALHA',a[0],repr(e)[:120])
def N():
    T=tenta
    T(loop,'conduz',v(F,17.9,21),.5,1.3,curl=.4); T(loop,'conduz2',v(B,73.5,77.2),.5,1.3,curl=.4); T(loop,'conduz3',v(F,188.0,192.4),.8,1.8,curl=.4)
    T(loop,'embaixadinha',v(J4,60,70),.4,1.4,curl=.4)
    T(action,'puxada',v(F,189.6,191.0),0,1.2); T(action,'puxada2',v(F,192.6,194.2),0,1.5); T(action,'corte',v(F,78.1,79.6),0,1.3); T(action,'corte2',v(F,79.3,80.7),0,1.3)
    T(action,'chapacurta',v(D,353.3,354.9),0,1.4,'kick','R'); T(action,'chapacurta2',v(D,351.0,352.0),0,.95,'kick','R'); T(action,'chapaL',v(D,351.9,353.0),0,1.0,'kick','L')
    T(action,'bote',v(W,328.6,330.0),0,1.1,'kick','L'); T(action,'domL',v(W,320.0,321.2),0,1.1,'kick','L'); T(action,'domL2',v(W,276.9,278.0),0,1.0,'kick','L')
    T(action,'chute2',v(S,457.7,459.1),0,1.35,'kick','R'); T(action,'chute3',v(S,31.6,33.3),.5,1.6,'kick','R'); T(action,'chute4',v(S,463.5,464.9),0,1.2,'kick','R')
    T(action,'girobola',v(H,300.3,302.0),0,1.5,yaw=True); T(action,'girobola2',v(H,292.5,294.2),0,1.5,yaw=True)
    for i,t in enumerate((38,46,68,92,96)): T(action,f'coxa{i}',v(H,t,t+2.5),0,2.4)
    for i,t in enumerate((25,31)): T(action,f'vol{i}',v(H,t,t+2.5),0,2.4,'kick','R')
    T(loop,'cercaE','c_102_28',.5,1.6,dirn=(1,0),vmin=.5,curl=.25); T(loop,'mancando','c_77_19',1,2.4,dirn=(0,1),vmin=.2)
    T(action,'tropeco','c_22_12',0,1.7,face='move'); T(action,'passe10','c_10_06',2.6,4.3,'kick'); T(action,'arbbraco','c_13_27',15,18.6); T(action,'arbaponta','c_13_27',18.8,23)
if __name__=='__main__':
    from video import folha
    N(); folha([(n,dict(g=c['g'],h=c['h'],fps=30,T=0)) for n,c in C.items()],'../pro/novos.png',16,1700,112) if 0 else None
    from PIL import Image,ImageDraw
    L=[]
    for n,c in C.items(): s=anim.strip(dict(g=c['g'],h=c['h'],fps=30),16,ax=0.,W=1400,H=100); ImageDraw.Draw(s).text((2,12),n+(' ev%.2f'%c['ev'] if 'ev' in c else ''),fill=(255,220,90)); L.append(s)
    o=Image.new('RGB',(1400,100*len(L))); [o.paste(s,(0,i*100)) for i,s in enumerate(L)]; o.save('../pro/novos.png')
