"""Constrói os atletas a partir dos dados CC0 do MakeHuman (corpo, formas, cabelo, roupa)."""
import mh,numpy as np,json
B=mh.load('base.pack'); TG=mh.load('targets.pack'); TM=TG['meta']['targets']
P0=B['positions'].reshape(-1,3).astype('f8'); NV=len(P0)
FV=B['faceVerts'].reshape(-1,4).astype(int); FU=B['faceUVs'].reshape(-1,4).astype(int); BUV=B['uvs'].reshape(-1,2)
BN=[b['name'] for b in B['meta']['bones']]; BP={b['name']:b['parent'] for b in B['meta']['bones']}

J=['hips','spine1','spine2','spine3','neck','head']
for s in 'LR': J+=[x+s for x in('clav','arm','fore','hand','fingA','fingB','thigh','shin','foot','toe')]
JP={'hips':None,'spine1':'hips','spine2':'spine1','spine3':'spine2','neck':'spine3','head':'neck'}
for s in 'LR': JP.update({'clav'+s:'spine3','arm'+s:'clav'+s,'fore'+s:'arm'+s,'hand'+s:'fore'+s,'fingA'+s:'hand'+s,'fingB'+s:'fingA'+s,'thigh'+s:'hips','shin'+s:'thigh'+s,'foot'+s:'shin'+s,'toe'+s:'foot'+s})
JI={j:i for i,j in enumerate(J)}
def bmap(n):
    s=n[-1] if n[-2:] in('.L','.R') else ''; r=n[:-2] if s else n
    if r in('root','pelvis'): return 'hips'
    if r in('spine05','spine04'): return 'spine1'
    if r in('spine03',): return 'spine2'
    if r in('spine02','spine01','breast'): return 'spine3'
    if r in('neck01','neck02'): return 'neck'
    if r in('clavicle',): return 'clav'+s
    if r in('shoulder01','upperarm01','upperarm02'): return 'arm'+s
    if r.startswith('lowerarm'): return 'fore'+s
    if r=='wrist' or r.startswith('metacarpal') or r.startswith('finger1'): return 'hand'+s
    if r.startswith('finger'): return ('fingA' if r.endswith('-1') else 'fingB')+s
    if r.startswith('upperleg'): return 'thigh'+s
    if r.startswith('lowerleg'): return 'shin'+s
    if r=='foot': return 'foot'+s
    if r.startswith('toe'): return 'toe'+s
    return 'head'
M=np.array([JI[bmap(n)] for n in BN]); nb=len(J)
W=np.zeros((NV,nb)); off=B['wOff']
vi=np.repeat(np.arange(NV),np.diff(off)); np.add.at(W,(vi,M[B['wBone']]),B['wVal']); W/=W.sum(1,keepdims=True)

def tgt(P,k,w):
    if abs(w)<1e-5: return
    s,n,sc=TM[k]; idx=np.cumsum(TG['idx'][s:s+n].astype('i8'))&0xffff
    d=np.stack([(TG[a+'lo'][s:s+n].astype('u2')|(TG[a+'hi'][s:s+n].astype('u2')<<8)).cumsum(dtype='u2').astype('i2') for a in 'xyz'],1)*sc
    P[idx]+=d*w
def shape(race,muscle,height,sl):
    """race: dict af/as/ca; muscle .5..1; height .5=médio"""
    P=P0.copy(); mw={'average':2*(1-muscle),'max':2*muscle-1}
    wt=sl.pop('_weight',.42); ww={'average':1-(.5-wt)*2,'min':(.5-wt)*2}
    for m,a in mw.items():
        for w,b in ww.items():
            q=f'male-young-{m}muscle-{w}weight'
            tgt(P,'macrodetails/universal-'+q,a*b)
            h=(height-.5)*2
            tgt(P,'macrodetails/height/'+q+('-maxheight' if h>0 else '-minheight'),abs(h)*a*b)
            tgt(P,'macrodetails/proportions/'+q+'-idealproportions',.75*a*b)
    for r,w in race.items(): tgt(P,f'macrodetails/{r}-male-young',w)
    for k,v in sl.items():
        for kk in ([k] if k in TM or k+'-incr' in TM else []):
            tgt(P,k,v) if k in TM else tgt(P,k+('-incr' if v>0 else '-decr'),abs(v))
    return P
def proxy(f,P):
    R=mh.load('proxies/'+f+'.pack'); r=R['refs'].reshape(-1,3).astype(int); w=R['weights'].reshape(-1,3); o=R['offsets'].reshape(-1,3).astype('f8').copy()
    for a,(i,j,d) in enumerate(R['meta']['scale']): o[:,a]*=abs(P[i,a]-P[j,a])/d
    V=(P[r]*w[...,None]).sum(1)+o; WW=(W[r]*w[...,None]).sum(1); WW=np.clip(WW,0,None); WW/=WW.sum(1,keepdims=True)
    F=[];U=[];k=0
    for s in R['faceSizes'].astype(int):
        fv=R['faceVerts'][k:k+s].astype(int); fu=R['faceUVs'][k:k+s].astype(int); k+=s
        for t in range(1,s-1):
            a,b,c=fv[0],fv[t],fv[t+1]
            if a==b or b==c or a==c: continue
            F.append((a,b,c)); U.append((fu[0],fu[t],fu[t+1]))
    return dict(V=V,W=WW,F=np.array(F),U=np.array(U),uv=R['uvs'].reshape(-1,2),dele=R['deleteVerts'].astype(int),meta=R['meta'])
def quads(F,U):
    t=[(0,1,2),(0,2,3)]; f=np.concatenate([F[:,x] for x in t]); u=np.concatenate([U[:,x] for x in t])
    ok=(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2]); return f[ok],u[ok]
def normals(V,F):
    n=np.zeros_like(V); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
    for i in range(3): np.add.at(n,F[:,i],fn)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def adj(n,F):
    import scipy.sparse as sp
    e=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]); e=np.concatenate([e,e[:,::-1]])
    A=sp.csr_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)); A.data[:]=1; return A
def smooth(V,A,k,l=.5,mask=None):
    d=np.maximum(np.asarray(A.sum(1)).ravel(),1)[:,None]
    for _ in range(k):
        N=V+l*(A@V/d-V); V=N if mask is None else V*(1-mask)+N*mask
    return V
def joint(P,name,end='head'): return P[B['meta']['joints'][f'{name}____{end}']].mean(0)
SS=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))

def build(cfg):
    P=shape(cfg['race'],cfg['muscle'],cfg['height'],dict(cfg.get('sl',{}))); 
    P[:]*=.1
    body=np.unique(FV[B['regions'][FV].max(1)<255])
    jp={'hips':(joint(P,'pelvis.L')+joint(P,'pelvis.R'))/2,'spine1':joint(P,'spine05'),'spine2':joint(P,'spine03'),'spine3':joint(P,'spine02'),'neck':joint(P,'neck01'),'head':joint(P,'head')}
    jp['hips']=(joint(P,'upperleg01.L')+joint(P,'upperleg01.R'))/2
    for s in 'LR':
        e='.'+s
        jp.update({'clav'+s:joint(P,'clavicle'+e),'arm'+s:joint(P,'upperarm01'+e),'fore'+s:joint(P,'lowerarm01'+e),'hand'+s:joint(P,'wrist'+e),
          'fingA'+s:joint(P,'finger3-1'+e),'fingB'+s:joint(P,'finger3-2'+e),'thigh'+s:joint(P,'upperleg01'+e),'shin'+s:joint(P,'lowerleg01'+e),'foot'+s:joint(P,'foot'+e),'toe'+s:joint(P,'toe2-1'+e)})
    parts={}
    sf,su=quads(FV,FU); ok=B['regions'][sf].max(1)<255; sf,su=sf[ok],su[ok]
    N=normals(P,sf)
    out=proxy('outfit_male_casualsuit04',P); boots=proxy(cfg.get('boots','shoes_shoes05'),P)
    vc=out['uv'][out['U']].mean(1)[:,1]
    shirtF=vc>.585
    # --- camisa
    f=out['F'][shirtF]; u=out['U'][shirtF]; V=out['V'].copy(); A=adj(len(V),f); nn=normals(V,f)
    armw=out['W'][:,[JI['armL'],JI['armR'],JI['foreL'],JI['foreR']]].sum(1)
    hipY=jp['hips'][1]; chY=jp['spine3'][1]; c=np.array([0,0,(V[np.unique(f)][:,2]).mean()])
    tor=1-SS(.25,.7,armw)
    V=smooth(V,A,2,.5,(tor*.7)[:,None])
    low=SS(chY+.02,hipY+.02,V[:,1])*tor                     # caimento solto na cintura
    d=(V-c)*[1,0,1]; d/=np.maximum(np.linalg.norm(d,axis=1,keepdims=True),1e-6)
    V+=d*(.006*tor+.016*low)[:,None]
    V[:,1]-=.035*SS(chY-.05,hipY+.03,V[:,1])*tor
    for s in 'LR':                                            # manga mais larga e um pouco mais longa
        a,b=jp['arm'+s],jp['fore'+s]; ax=(b-a)/np.linalg.norm(b-a); m=(np.sign(V[:,0])==np.sign(a[0]))
        t=(V-a)@ax; r=V-a-t[:,None]*ax; w=SS(.02,.15,t)*SS(.3,.75,armw)*m
        rn=np.linalg.norm(r,axis=1,keepdims=True)
        V+=r/np.maximum(rn,1e-6)*(w*.011)[:,None]+ax*(w*.045)[:,None]
    parts['shirt']=dict(V=V,W=out['W'],F=f,U=u,uv=out['uv'])
    # --- calção (calça cortada acima do joelho e alargada)
    f=out['F'][~shirtF]; u=out['U'][~shirtF]; V=out['V'].copy(); WS=out['W'].copy()
    ky=(jp['shinL'][1]+jp['shinR'][1])/2; cut=ky+.085; k=(V[f][:,:,1]>cut).any(1); f,u=f[k],u[k]
    A=adj(len(V),f); V[:,1]=np.maximum(V[:,1],cut); V=smooth(V,A,3,.5,((V[:,1]>cut)*1.)[:,None])
    ty=jp['thighL'][1]
    for s in 'LR':
        a,b=jp['thigh'+s],jp['shin'+s]; m=np.sign(V[:,0])==np.sign(a[0]); t=np.clip((a[1]-V[:,1])/(a[1]-b[1]),-.3,1)
        cc=a+(b-a)*np.clip(t,0,1)[:,None]; r=(V-cc)*[1,0,1]; rn=np.maximum(np.linalg.norm(r,axis=1),1e-6)
        inner=np.clip(-r[:,0]*np.sign(a[0])/rn,0,1)
        g=(.012+.030*SS(-.05,.75,t))*(1-.72*inner)
        V+=(r/rn[:,None])*(g*m)[:,None]
    parts['shorts']=dict(V=V,W=WS,F=f,U=u,uv=out['uv'])
    # --- meião (canela do corpo, levemente inflada)
    top=ky-.075; bot=jp['footL'][1]+.0
    legw=W[:,[JI[x+s] for x in('shin','foot') for s in 'LR']].sum(1)
    sel=((P[sf][:,:,1]<top+.02)&(P[sf][:,:,1]>bot-.02)&(legw[sf]>.5)).all(1)
    V=P.copy(); V[:,1]=np.where((legw>.5)&(V[:,1]>top),top,V[:,1]); g=.0045+.0035*SS(top-.05,top-.02,P[:,1]); V+=N*g[:,None]*[1,.2,1]
    parts['socks']=dict(V=V,W=W,F=sf[sel],U=su[sel],uv=BUV)
    by=boots['V'][:,1]; k=~((boots['uv'][boots['U']].mean(1)[:,1]<.27)&(boots['uv'][boots['U']].mean(1)[:,0]>.76))
    parts['boots']=dict(V=boots['V'],W=boots['W'],F=boots['F'][k],U=boots['U'][k],uv=boots['uv'])
    # --- pele: remove o que a roupa cobre
    hide=np.zeros(NV,bool); hide[out['dele']]=1; hide[boots['dele']]=1
    legpart=W[:,[JI[x+s] for x in('thigh','shin','foot','toe') for s in 'LR']].sum(1)>.5
    hide[legpart]=0; hide|=legpart&(P[:,1]>cut+.035); hide|=legpart&(P[:,1]<top-.03)
    armS=W[:,[JI['armL'],JI['armR'],JI['foreL'],JI['foreR'],JI['handL'],JI['handR']]].sum(1)>.6; 
    for s in 'LR':
        a,b=jp['arm'+s],jp['fore'+s]; ax=(b-a)/np.linalg.norm(b-a); m=armS&(np.sign(P[:,0])==np.sign(a[0])); t=(P-a)@ax; hide[m]=t[m]<.075
    keep=~hide[sf].all(1); 
    parts['skin']=dict(V=P,W=W,F=sf[keep],U=su[keep],uv=BUV,N=N)
    ey=proxy('eyes_low-poly',P); parts['eyes']=ey
    parts['brows']=proxy(cfg.get('brows','eyebrows_eyebrow001'),P); parts['lashes']=proxy('eyelashes_eyelashes01',P)
    if cfg.get('hair'): parts['hair']=proxy('hair_'+cfg['hair'],P)
    g0=parts['boots']['V'][:,1].min()
    for p in parts.values(): p['V']=p['V']-[0,g0,0]
    jp={k:v-[0,g0,0] for k,v in jp.items()}
    H=parts['skin']['V'][body][:,1].max(); 
    return parts,jp,H
def flat(p,kit=None):
    """separa vértices por UV e devolve buffers prontos"""
    V,F,U=p['V'],p['F'],p['U']; N=p.get('N'); N=normals(V,F) if N is None else N
    key=np.stack([F.ravel(),U.ravel()],1); q,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.reshape(-1)
    w=p['W'][q[:,0]]; o=np.argsort(-w,1)[:,:4]; ww=np.take_along_axis(w,o,1); ww/=ww.sum(1,keepdims=True)
    return dict(pos=V[q[:,0]],nor=N[q[:,0]],uv=p['uv'][q[:,1]],ji=o,jw=ww,idx=inv.reshape(-1,3),src=q[:,0])
