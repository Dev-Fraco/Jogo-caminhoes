import anim,q as Q,numpy as np,json
from anim import R,J,JI,PAR,nb,fk,retarget,fingers
FPS=30; D2=np.pi/180
def ident(n): a=np.zeros((n,4)); a[:,3]=1; return a
def ry(a): a=np.atleast_1d(a); return Q.aa(np.array([0,1.,0]),a)
def resample(c,a,b):
    T=c['T']-c['T'][0]; n=int(round((b-a)*FPS))+1; t=np.linspace(a,b,n); i=np.clip(np.searchsorted(T,t)-1,0,len(T)-2); f=np.clip((t-T[i])/(T[i+1]-T[i]),0,1)
    g=np.stack([Q.slerp(c['g'][i,k],c['g'][i+1,k],f) for k in range(nb)],1); h=c['h'][i]*(1-f[:,None])+c['h'][i+1]*f[:,None]; return g,h
def turn(g,h,y): q=ry(y); return Q.mul(np.broadcast_to(q,g.shape),g),Q.rot(np.broadcast_to(q,(len(h),4)),h)
def lowpass(x,s):
    n=len(x); k=int(3*s*FPS)+1; w=np.exp(-.5*(np.arange(-k,k+1)/(s*FPS))**2); w/=w.sum(); p=np.concatenate([2*x[0]-x[1:k+1][::-1] if n>k else np.full((k,)+x.shape[1:],x[0]),x,2*x[-1]-x[-k-1:-1][::-1] if n>k else np.full((k,)+x.shape[1:],x[-1])])
    return np.stack([np.convolve(p[:,i],w,'valid') for i in range(x.shape[1])],1)
def grounded(g,h,win=None):
    p=fk(g,h); f=np.minimum.reduce([p[:,JI['foot'+s],1]-R[JI['footL'],1] for s in 'LR']+[p[:,JI['toe'+s],1]-R[JI['toeL'],1] for s in 'LR']); h=h.copy(); h[:,1]-=np.percentile(f,4 if win is None else win); return h
C={}
def loop(name,src,lo,hi,rng=None,dirn=None,curl=.55,vmin=0,rate=None):
    c=retarget(src,curl); T=c['T']-c['T'][0]; a,b=rng or (0,T[-1]); g,h=resample(c,a,b); n=len(g)
    yw=np.unwrap(Q.yaw(g[:,0])); loc=np.stack([Q.rot(np.broadcast_to(ry(-yw),(n,4)),fk(g,h)[:,k]-h*[1,0,1]) for k in range(nb)],1); loc[:,:,1]*=1
    vel=np.gradient(loc,axis=0)*FPS*.12; X=np.concatenate([loc[:,1:].reshape(n,-1),vel.reshape(n,-1)],1); best=(1e9,)
    for L in range(int(lo*FPS),int(hi*FPS)+1):
        if L>=n: break
        d=np.sqrt(((X[:-L]-X[L:])**2).sum(1)/nb); dy=abs(yw[L:]-yw[:-L]); disp=h[L:]-h[:-L]; sp=np.linalg.norm(disp[:,[0,2]],axis=1)/(L/FPS)
        cost=d+dy*.35+(sp<vmin)*9
        # desvio de rumo no meio
        if vmin:
            m=yw[np.minimum(np.arange(n-L)+L//2,n-1)]; cost+=.15*abs(m-(yw[:-L]+yw[L:])/2)
        if dirn is not None:
            ym=(yw[L:]+yw[:-L])/2; lx=disp[:,0]*np.cos(ym)-disp[:,2]*np.sin(ym); lz=disp[:,0]*np.sin(ym)+disp[:,2]*np.cos(ym)
            cost+=np.where((lx*dirn[0]+lz*dirn[1])/np.maximum(np.hypot(lx,lz),1e-6)>.9,0,9)
        i=cost.argmin()
        if cost[i]<best[0]: best=(cost[i],i,L)
    cst,s,L=best; g2,h2=g[s:s+L+1].copy(),h[s:s+L+1].copy(); dis=(h2[-1]-h2[0])*[1,0,1]; spd=np.linalg.norm(dis)/(L/FPS)
    y=yw[s:s+L+1].mean() if (dirn and dirn[0]) or spd<.3 else np.arctan2(dis[0],dis[2])+(np.pi if dirn and dirn[1]<0 else 0)
    g2,h2=turn(g2,h2,-y); dis=(h2[-1]-h2[0]); t=np.linspace(0,1,L+1)
    h2-=t[:,None]*dis; h2-=[h2[:,0].mean(),0,h2[:,2].mean()]
    # fecha o ciclo espalhando a diferença
    for k in range(nb):
        e=Q.mul(g2[0,k],Q.inv(g2[-1,k])); e=e*np.sign(e[3] or 1); g2[:,k]=Q.mul(Q.slerp(ident(L+1),np.broadcast_to(e,(L+1,4)),t),g2[:,k])
    if src.startswith('s_'):   # a captura 100STYLE projeta o queixo para baixo
        for j,a in(('neck',-7),('head',-15)): g2[:,JI[j]]=Q.mul(g2[:,JI[j]],np.broadcast_to(Q.aa(np.array([1.,0,0]),np.array([a*D2]))[0],(L+1,4)))
    h2=grounded(g2,h2); C[name]=dict(g=g2,h=h2,loop=1,speed=float(spd),dir=dirn or (0,1),root=None); print(f'{name:12s} ciclo {L/FPS:.2f}s em {a+s/FPS:.1f} custo {cst:.3f} vel {spd:.2f} m/s')
def mirror(c):
    p=[JI[j[:-1]+({'L':'R','R':'L'}[j[-1]])] if j[-1] in 'LR' and j not in('neck','head') else i for i,j in enumerate(J)]; m=np.array([1,-1,-1,1.]); r=dict(c); r['g']=c['g'][:,p]*m; r['h']=c['h']*[-1,1,1]
    if c.get('root') is not None: r['root']=c['root']*[-1,1,-1]
    for k in('ball','hold'):
        if k in c: r[k]=dict(c[k],p=[-c[k]['p'][0]]+c[k]['p'][1:]) if 'p' in c[k] else c[k]
    if 'foot' in c: r['foot']={'L':'R','R':'L'}.get(c['foot'],c['foot'])
    return r
def rootify(g,h,yaw=False,s=.16):
    n=len(g); y=np.zeros(n)
    if yaw: y=lowpass(np.unwrap(Q.yaw(g[:,0]))[:,None],.12)[:,0]; y-=y[0]
    r=lowpass(h[:,[0,2]],s); r-=r[0]
    h=h.copy(); h[:,[0,2]]-=r+h[0,[0,2]]*0; q=ry(-y); g=Q.mul(np.broadcast_to(q[:,None],g.shape),g); h=Q.rot(q,h); return g,h,np.stack([r[:,0],r[:,1],y],1)
def action(name,src,a,b,ev=None,foot='R',face='start',yaw=False,nod=None,curl=.55,ground=4,speed=1,at=None):
    c=retarget(src,curl); g,h=resample(c,a,b); p=fk(g,h); n=len(g); yw=np.unwrap(Q.yaw(g[:,0])); info={}
    if ev=='kick':
        t=p[:,JI['toe'+foot]]; v=np.gradient(t,axis=0)*FPS; k=int((np.linalg.norm(v,axis=1)*(t[:,1]<.75)).argmax()); k=k if at is None else int(at*FPS); y=np.arctan2(v[k,0],v[k,2]) if at is None else np.arctan2(*(t[k]-h[k])[[0,2]]) if face=='pe' else np.arctan2(*(h[-1]-h[0])[[0,2]]); info=dict(ev=k/FPS,foot=foot)
    elif face=='move': d=h[-1]-h[0]; y=np.arctan2(d[0],d[2])
    elif face=='end': y=yw[-5:].mean()
    else: y=yw[:5].mean()
    g,h=turn(g,h,-y); h=h-[h[0,0],0,h[0,2]]
    if nod:
        tm=np.arange(n)/FPS; b_=lambda c,w:np.exp(-((tm-c)/w)**2); ang=(-24*b_(nod-.16,.12)+34*b_(nod+.05,.11))*D2
        for j,w in(('spine2',.35),('spine3',.6),('neck',.9),('head',1.25),('clavL',.6),('clavR',.6)):
            i=JI[j]; g[:,i]=Q.mul(Q.mul(g[:,i],Q.aa(np.array([1.,0,0]),ang*w)),ident(n))
        for s in 'LR':
            for j in('arm','fore','hand','fingA','fingB'): i=JI[j+s]; g[:,i]=Q.mul(Q.aa(np.array([1.,0,0]),ang*.4),g[:,i])
        info=dict(ev=nod+.02,foot='head')
    h=grounded(g,h,ground); g,h,r=rootify(g,h,yaw); c=dict(g=g,h=h,loop=0,root=r,**info)
    if 'ev' in info:
        foot=info['foot']
        k=int(round(info['ev']*FPS)); pp=fk(g,h)[k]; o=pp[JI['toe'+foot]]+[0,.02,.13] if foot in 'LR' else pp[JI['head']]+[0,.12,.22]; c['ball']=dict(p=[float(o[0]),float(max(o[1],.11)) if foot=='head' or at else .11,float(o[2])])
    C[name]=c; print(f'{name:12s} {n/FPS:.2f}s',{k:round(v,2) if isinstance(v,float) else v for k,v in info.items()},'raiz',np.round(r[-1],2))
# ---------- animações autorais com cinemática inversa
def frame(d,n):
    d=d/np.linalg.norm(d); n=n-d*(n@d); n/=np.linalg.norm(n); return np.stack([d,n,np.cross(d,n)],1)
def m2q(m):
    w=np.sqrt(max(0,1+m[0,0]+m[1,1]+m[2,2]))/2
    if w>1e-3: return np.array([(m[2,1]-m[1,2])/(4*w),(m[0,2]-m[2,0])/(4*w),(m[1,0]-m[0,1])/(4*w),w])
    i=np.argmax(np.diag(m)); j,k=(i+1)%3,(i+2)%3; s=np.sqrt(max(1e-9,1+m[i,i]-m[j,j]-m[k,k]))*2; q=np.zeros(4); q[i]=s/4; q[j]=(m[j,i]+m[i,j])/s; q[k]=(m[k,i]+m[i,k])/s; q[3]=(m[k,j]-m[j,k])/s; return q
def eul(y,p,r): return Q.mul(Q.mul(Q.aa(np.array([0,1.,0]),np.array([y*D2]))[0],Q.aa(np.array([1.,0,0]),np.array([p*D2]))[0]),Q.aa(np.array([0,0,1.]),np.array([r*D2]))[0])
def rv(q,v): return Q.rot(np.asarray(q)[None],np.asarray(v,float)[None])[0]
def ik(a,t,l1,l2,pole):
    d=t-a; L=np.linalg.norm(d); d/=max(L,1e-6); L=np.clip(L,abs(l1-l2)+.02,(l1+l2)*.997); x=(l1*l1-l2*l2+L*L)/(2*L); hh=np.sqrt(max(l1*l1-x*x,1e-6)); p=pole-d*(pole@d); p/=max(np.linalg.norm(p),1e-6); m=a+d*x+p*hh; return m,a+d*L
DEF=dict(hp=(0,.0,0),hr=(0,0,0),sp=(0,0,0),hd=(0,0,0),hL=(.24,-.52,.08),hR=(-.24,-.52,.08),eL=(.5,-.3,-1),eR=(-.5,-.3,-1),fL=(.13,0,.02),fR=(-.13,0,-.02),kL=(.18,0,1),kR=(-.18,0,1),tL=(0,0,0),tR=(0,0,0),fw=(1,),cu=(.5,),pr=(0,))
def pose(k):
    g=np.zeros((nb,4)); g[:,3]=1; P=np.zeros((nb,3)); hq=eul(*k['hr']); g[0]=hq; P[0]=[k['hp'][0],LEG+k['hp'][1],k['hp'][2]]
    s=k['sp']; acc=hq
    for j in('spine1','spine2','spine3'): acc=Q.mul(acc[None],eul(s[2]/3,s[0]/3,s[1]/3)[None])[0]; g[JI[j]]=acc
    g[JI['neck']]=Q.mul(acc[None],eul(k['hd'][1]*.4,k['hd'][0]*.4,k['hd'][2]*.4)[None])[0]; g[JI['head']]=Q.mul(acc[None],eul(k['hd'][1],k['hd'][0],k['hd'][2])[None])[0]
    def put(i): P[i]=P[PAR[i]]+rv(g[PAR[i]],R[i]-R[PAR[i]])
    for j in('spine1','spine2','spine3','neck','head'): put(JI[j])
    mid=P[JI['spine3']]+rv(acc,(R[JI['armL']]+R[JI['armR']])/2-R[JI['spine3']])
    for s,sg in(('L',1),('R',-1)):
        up=np.clip((k['h'+s][1]+.1)/.7,0,1); g[JI['clav'+s]]=Q.mul(acc[None],eul(0,0,sg*28*up)[None])[0]; put(JI['clav'+s]); put(JI['arm'+s])
        a=P[JI['arm'+s]]; t=mid+rv(acc,k['h'+s]); i,j,h=JI['arm'+s],JI['fore'+s],JI['hand'+s]
        d1,d2=R[j]-R[i],R[h]-R[j]; m,e=ik(a,t,np.linalg.norm(d1),np.linalg.norm(d2),rv(acc,k['e'+s])); u,l=m-a,e-m; n=np.cross(u,l); fz=np.array([0,0,1.])
        g[i]=m2q(frame(u,n)@frame(d1,np.cross(d1,fz)).T); g[j]=m2q(frame(l,n)@frame(d2,np.cross(d2,fz)).T); put(j); put(h)
        g[h]=Q.mul(Q.aa(l/np.linalg.norm(l),np.array([sg*k['pr'][0]*D2]))[0][None],g[j][None])[0]
        hipj=JI['thigh'+s]; put(hipj); a=P[hipj]; ankle=R[JI['foot'+s]]
        fw=k['fw'][0]; tw=np.array([k['f'+s][0],ankle[1]+k['f'+s][1],k['f'+s][2]]); tb=P[0]+rv(hq,[k['f'+s][0],-LEG+ankle[1]+k['f'+s][1],k['f'+s][2]]); t=tw*fw+tb*(1-fw)
        i,j,h=JI['thigh'+s],JI['shin'+s],JI['foot'+s]; d1,d2=R[j]-R[i],R[h]-R[j]
        y0=eul(k['hr'][0],0,0); pole=rv(hq,k['k'+s])*(1-fw)+rv(y0,k['k'+s])*fw
        m,e=ik(a,t,np.linalg.norm(d1),np.linalg.norm(d2),pole); u,l=m-a,e-m; n=np.cross(u,l); X=np.array([1.,0,0])
        g[i]=m2q(frame(u,n)@frame(d1,X).T); g[j]=m2q(frame(l,n)@frame(d2,X).T); put(j); put(h)
        q1=eul(k['hr'][0]+k['t'+s][1],k['t'+s][0],k['t'+s][2]); q2=Q.mul(g[j][None],eul(0,k['t'+s][0],0)[None])[0]; g[h]=Q.slerp(q2[None],q1[None],np.array([fw]))[0]; put(h); g[JI['toe'+s]]=g[h]; put(JI['toe'+s])
    return g,P
LEG=R[JI['thighL'],1]
def author(name,keys,root=True,yaw=False,ball=None,floor=True,**kw):
    """keys: [(t,{param:valor})]; o que não aparece mantém o valor anterior"""
    cur=dict(DEF); full=[]
    for t,k in keys: cur=dict(cur,**k); full.append((t,cur))
    tt=np.array([t for t,_ in full]); n=int(round(tt[-1]*FPS))+1; tm=np.arange(n)/FPS; val={}
    for p in DEF:
        Y=np.array([k[p] for _,k in full],float); d=np.zeros_like(Y); hh=np.diff(tt)[:,None]; sl=np.diff(Y,axis=0)/hh
        for i in range(1,len(tt)-1): w=sl[i-1]*sl[i]; d[i]=np.where(w>0,2*w/np.where(sl[i-1]+sl[i]==0,1,sl[i-1]+sl[i]),0)
        i=np.clip(np.searchsorted(tt,tm,side='right')-1,0,len(tt)-2); u=((tm-tt[i])/(tt[i+1]-tt[i]))[:,None]; H=hh[i]
        val[p]=(2*u**3-3*u**2+1)*Y[i]+(u**3-2*u**2+u)*H*d[i]+(3*u**2-2*u**3)*Y[i+1]+(u**3-u**2)*H*d[i+1]
    g=np.zeros((n,nb,4)); h=np.zeros((n,3)); 
    for f in range(n):
        g[f],P=pose({p:val[p][f] for p in DEF}); h[f]=P[0]
    for s in 'LR': pass
    cu=val['cu'][:,0]
    for f in range(n): fingers(g[f:f+1],cu[f])
    if floor:   # nada atravessa o gramado
        p=fk(g,h); rad=np.array([.12,.1,.1,.1,.06,.09]+[.09,.05,.045,.03,.02,.015,.07,.055,R[JI['footL'],1],R[JI['toeL'],1]]*2); lo=(p[:,:,1]-rad).min(1); h[:,1]-=np.minimum(lowpass(np.minimum(lo,0)[:,None],.05)[:,0],0)
    for k in range(nb): Q.cont(g[:,k])
    if root: g,h,r=rootify(g,h,yaw)
    else: r=np.zeros((n,3))
    c=dict(g=g,h=h,loop=0,root=r,**kw)
    if ball: c['ball']=dict(p=list(ball))
    if kw.get('foot')=='hands': pp=fk(g,h)[int(round(kw['ev']*FPS))]; m=(pp[JI['fingBL']]+pp[JI['fingBR']])/2; c['ball']=dict(p=[float(x) for x in m])
    C[name]=c; print(f'{name:12s} {n/FPS:.2f}s autoral')

def stride(name,k):
    """amplia a passada (sprint)"""
    c=C[name]; g=c['g']
    for s in 'LR':
        i=JI['thigh'+s]; m=g[:,i]*np.sign((g[:,i]*g[:1,i]).sum(-1,keepdims=True)); m=Q.norm(m.mean(0)[None])[0]; e=Q.mul(g[:,i],Q.inv(m)[None]); e*=np.sign(e[:,3:]); a=2*np.arccos(np.clip(e[:,3],-1,1)); ax=e[:,:3]/np.maximum(np.linalg.norm(e[:,:3],axis=1,keepdims=True),1e-6)
        ex=np.concatenate([ax*np.sin(a*(k-1)/2)[:,None],np.cos(a*(k-1)/2)[:,None]],1)
        for j in('thigh','shin','foot','toe'): g[:,JI[j+s]]=Q.mul(ex if j in('thigh','shin') else Q.slerp(ident(len(a)),ex,np.full(len(a),.5)),g[:,JI[j+s]])
    c['h']=grounded(g,c['h']); c['speed']*=k*.97; print(name,'passada',k,'vel',round(c['speed'],2))
