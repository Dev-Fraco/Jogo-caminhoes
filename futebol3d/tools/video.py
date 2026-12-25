# robô observador (parte 2): esqueleto de vídeo (17 pontos) -> ossos do atleta + deslocamento pelo pé de apoio
import sys,os; PRO=os.environ.get('ESQUELETOS','esqueletos')  # pasta com esq/*.npy, shards.json e ids.json
sys.path.insert(0,PRO)
import os,numpy as np,q as Q,anim
from anim import R,J,JI,nb,fk,fingers
_c=os.getcwd(); os.chdir(PRO); import obs; os.chdir(_c)
def nz(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def base(y,x): # y=direção do osso, x=eixo lateral -> matriz -> quat
    y=nz(y); x=nz(x-y*(x*y).sum(-1,keepdims=True)); z=np.cross(x,y); return np.stack([x,y,z],-1)
def m2q(M):
    n=len(M); q=np.zeros((n,4))
    from clips import m2q as f
    for i in range(n): q[i]=f(M[i])
    return Q.cont(q)
def osso(g,j,d,x,rest_d,rest_x=np.array([1.,0,0])):
    g[:,JI[j]]=m2q(base(d,x)@np.swapaxes(base(rest_d[None],rest_x[None]),1,2))
def captura(v,k0,k1,s=1.1,curl=.5):
    os.chdir(PRO); r,p,T=obs.tomadas(v); os.chdir(_c); a,b=[(a,b) for a,b,_,_ in T if a<=k0<b][0]; k1=min(k1,b)
    x=r[a:b]/obs.lp(p[a:b,None],8)[:,:,None]; i0,i1=k0-a,k1-a
    # corrige a inclinação da câmera
    up=nz(np.median(nz(x[:,8]-(x[:,3]+x[:,6])/2),0)); ax=np.cross(up,[0,1.,0]); an=np.arcsin(np.clip(np.linalg.norm(ax),0,1)); 
    if an>.02: x=Q.rot(np.broadcast_to(Q.aa((ax/np.linalg.norm(ax))[None],np.array([min(an,.5)*.8]))[0],x.shape[:2]+(4,)),x)
    fps=obs.SH[v]; x=obs.lp(x,s)[i0:i1]
    if abs(fps-30)>1.5: t=np.arange(0,len(x)-1,fps/30); i=t.astype(int); f=(t-i)[:,None,None]; x=x[i]*(1-f)+x[i+1]*f
    n=len(x); g=np.zeros((n,nb,4)); g[...,3]=1; hl=obs.lp(nz(x[:,4]-x[:,1]),1.); sl=obs.lp(nz(x[:,11]-x[:,14]),1.); Y=np.array([0,1.,0])
    osso(g,'hips',nz(x[:,7]-x[:,0])*.5+Y*.6,hl,Y)
    for k,w in(('spine1',.3),('spine2',.65),('spine3',1.)): osso(g,k,nz(x[:,8]-x[:,7])*(.5+w*.5)+nz(x[:,7]-x[:,0])*(.5-w*.5),hl*(1-w)+sl*w,Y)
    fr=np.cross(sl,Y); cab=nz(x[:,10]-x[:,8]); osso(g,'neck',cab*.6+Y*.4,sl,Y); osso(g,'head',cab*.45+Y*.6-.0*fr,sl,Y)
    for L,sg,ih,ik,ia,iss,ie,iw in(('L',1,4,5,6,11,12,13),('R',-1,1,2,3,14,15,16)):
        g[:,JI['clav'+L]]=g[:,JI['spine3']]
        u,l=nz(x[:,ik]-x[:,ih]),nz(x[:,ia]-x[:,ik]); hin=np.cross(l,u); m=np.linalg.norm(hin,axis=1,keepdims=True); ref=nz(hl); e=nz(hin)*np.sign((hin*ref).sum(1,keepdims=True)); w=np.clip((m-.15)/.35,0,.75); ex=nz(obs.lp(e*w+ref*(1-w),1.))
        osso(g,'thigh'+L,u,ex,R[JI['shin'+L]]-R[JI['thigh'+L]]); osso(g,'shin'+L,l,ex,R[JI['foot'+L]]-R[JI['shin'+L]])
        # pé: plano quando apoiado, aponta quando a canela inclina para trás
        fw=nz(np.cross(ex,Y)); inc=np.arctan2(-(l*fw).sum(1),-l[:,1]); alt=np.clip((x[:,ia,1]-np.minimum(x[:,3,1],x[:,6,1])-.06)/.25,0,1); pit=np.clip(inc,-.25,1.3)*(.12+.68*alt)+.28*alt
        g[:,JI['foot'+L]]=Q.mul(m2q(base(np.broadcast_to(Y,fw.shape),ex)),Q.aa(np.array([1.,0,0]),pit)); g[:,JI['toe'+L]]=g[:,JI['foot'+L]]
        u,l=nz(x[:,ie]-x[:,iss]),nz(x[:,iw]-x[:,ie]); hin=np.cross(u,l); m=np.linalg.norm(hin,axis=1,keepdims=True); ref=nz(np.cross(np.broadcast_to(-Y,fr.shape)*.7+fr*.7,sl*sg)); 
        # eixo do cotovelo: lateral do tronco, corrigido pela dobra
        ref=-nz(sl); e=nz(hin); e=e*np.sign((e*ref).sum(1,keepdims=True)+1e-9); w=np.clip((m-.2)/.4,0,.9); ex=nz(obs.lp(e*w+ref*(1-w),1.2)); fz=np.array([0,0,1.])
        for j,c,d in(('arm','fore',u),('fore','hand',l)):
            rd=R[JI[c+L]]-R[JI[j+L]]; osso(g,j+L,d,ex,rd,np.cross(nz(rd),fz))
        g[:,JI['hand'+L]]=g[:,JI['fore'+L]]
    fingers(g,curl)
    # deslocamento: o pé de apoio fica parado
    z=fk(g,np.zeros((n,3))); pts=np.stack([z[:,JI[a]] for a in('footL','toeL','footR','toeR')],1); hh=pts[:,:,1]-np.array([R[JI['footL'],1],R[JI['toeL'],1]]*2); lo=hh.min(1); h=np.zeros((n,3)); h[:,1]=-obs.lp(lo[:,None],1.)[:,0]
    vel=np.gradient(pts,axis=0); w=np.exp(-(hh-lo[:,None])/.025); w/=w.sum(1,keepdims=True); vr=-(vel*w[:,:,None]).sum(1); vr[:,1]=0; h[:,[0,2]]=np.cumsum(obs.lp(vr,1.),0)[:,[0,2]]
    return dict(g=g,h=h,T=np.arange(n)/30,fps=30)
def folha(L,out,n=16,W=1900,H=130):
    from PIL import Image,ImageDraw
    im=[]
    for t,c in L: s=anim.strip(c,n,W=W,H=H); ImageDraw.Draw(s).text((2,12),t,fill=(255,220,90)); im.append(s)
    o=Image.new('RGB',(W,H*len(im)))
    for i,s in enumerate(im): o.paste(s,(0,i*H))
    o.save(out)
if __name__=='__main__':
    from multiprocessing import Pool
    v=sys.argv[1]; os.chdir(PRO); T,G=obs.gestos(v); os.chdir(_c)
    if len(sys.argv)>3: S=[(int(float(a)*obs.SH[v]),int(float(a)*obs.SH[v])+int(3*obs.SH[v])) for a in sys.argv[3:]]
    else: S=[(max(g['a'],g['k']-30),min(g['b'],g['k']+25)) for g in sorted(G,key=lambda g:g['conf']-g['vel']*.004-min(g['esc'],110)*.0004)[:14]]
    L=[]
    for a,b in S:
        try: L.append((f'{a/obs.SH[v]:.1f}s',captura(v,a,b)))
        except IndexError: print('fora',a)
    folha(L,sys.argv[2])
