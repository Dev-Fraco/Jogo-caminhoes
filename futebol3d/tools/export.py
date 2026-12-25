import body,anim,q as Q,numpy as np,json,pickle,sys,os,ctypes
from PIL import Image,ImageFilter
import meshoptimizer as mo
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets',''); J=body.J; nb=len(J); PAR=anim.PAR
f=lambda k,v:{k:v}
def both(k,v): return {k%'l':v,k%'r':v}
V=[ # corpo, rosto, cabelo
 dict(race={'african':.55,'caucasian':.45},muscle=.70,height=.5,m=1.76,hair='short01',brows='eyebrows_eyebrow001',sl={'head/head-oval':.5,'nose/nose-scale-horiz':.35,'chin/chin-width':.3}),
 dict(race={'african':1},muscle=.80,height=.6,m=1.86,hair=None,brows='eyebrows_eyebrow006',sl={'head/head-rectangular':.6,'nose/nose-scale-vert':.3,'chin/chin-prominent':.4}),
 dict(race={'caucasian':1},muscle=.70,height=.55,m=1.81,hair='short02',brows='eyebrows_eyebrow003',sl={'head/head-square':.45,'nose/nose-hump':.4,'chin/chin-bones':.4}),
 dict(race={'caucasian':.7,'african':.3},muscle=.66,height=.45,m=1.72,hair='short01',brows='eyebrows_eyebrow001',sl={'head/head-diamond':.5,'nose/nose-point':.0,'nose/nose-scale-vert':-.35,'head/head-fat':-.4}),
 dict(race={'african':.85,'caucasian':.15},muscle=.74,height=.55,m=1.79,hair='afro01',brows='eyebrows_eyebrow006',sl={'head/head-triangular':.4,'nose/nose-width2':.4,'chin/chin-height':-.3}),
 dict(race={'asian':1},muscle=.66,height=.5,m=1.77,hair='short04',brows='eyebrows_eyebrow003',sl={'head/head-round':.4,'chin/chin-jaw-drop':.2}),
 dict(race={'caucasian':1},muscle=.78,height=.65,m=1.90,hair='short02',brows='eyebrows_eyebrow001',sl={'head/head-invertedtriangular':.45,'nose/nose-scale-depth':.35,'forehead/forehead-scale-vert':.3}),
 dict(race={'african':.4,'caucasian':.4,'asian':.2},muscle=.75,height=.6,m=1.83,hair=None,brows='eyebrows_eyebrow003',sl={'head/head-square':.6,'nose/nose-scale-horiz':.5,'cheek/l-cheek-bones':.4,'cheek/r-cheek-bones':.4}),
]
HA={'short01':(0,0),'short02':(1,0),'short03':(2,0),'short04':(3,0),'afro01':(0,1)}; BR={'eyebrows_eyebrow001':(4,2),'eyebrows_eyebrow003':(5,2),'eyebrows_eyebrow006':(6,2),'lash':(7,2)}
def planar(p,part):
    """separa frente/costas e gera UV do uniforme"""
    V,F=p['V'],p['F']; fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); back=fn[:,2]<0; P=V[np.unique(F)]; lo,hi=P.min(0),P.max(0)
    return back,lo,hi
def subdiv(p):
    '''compacta a peça e divide cada triângulo em 4 (tesselação de Phong); devolve partículas p/ a física'''
    use,inv=np.unique(p['F'],return_inverse=True); F=inv.reshape(-1,3); V=p['V'][use]; W=p['W'][use]; U=p['U']; uv=p['uv']; N=body.normals(V,F)
    def mid(F,arr=None):
        e=np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); q,i=np.unique(e,axis=0,return_inverse=True); return q,i.reshape(-1).reshape(3,-1).T
    q,i=mid(F); A,B=V[q[:,0]],V[q[:,1]]; na,nb_=N[q[:,0]],N[q[:,1]]; m=(A+B)/2; pj=lambda P,O,n:P-((P-O)*n).sum(1,keepdims=True)*n
    M=m*.35+.65*(pj(m,A,na)+pj(m,B,nb_))/2; n=len(V); V2=np.concatenate([V,M]); W2=np.concatenate([W,(W[q[:,0]]+W[q[:,1]])/2]); bind=np.concatenate([np.stack([np.arange(n)]*2,1),q])
    qu,iu=mid(U); uv2=np.concatenate([uv,(uv[qu[:,0]]+uv[qu[:,1]])/2]); nu=len(uv)
    def tri(F,i,o): a,b,c=F.T; x,y,z=(i+o).T; return np.concatenate([np.stack(t,1) for t in((a,x,z),(x,b,y),(z,y,c),(x,y,z))])
    F2,U2=tri(F,i,n),tri(U,iu,nu)
    # aresta estrutural + dobra (vértices opostos)
    ed={}
    for t in F:
        for a in range(3): k=tuple(sorted((t[a],t[(a+1)%3]))); ed.setdefault(k,[]).append(t[(a+2)%3])
    st=[k for k in ed]; bd=[tuple(sorted(v[:2])) for v in ed.values() if len(v)>=2 and v[0]!=v[1]]
    return dict(V=V2,W=W2,F=F2,U=U2,uv=uv2),dict(V=V,W=W,F=F,E=np.array(st),B=np.array(sorted(set(bd))),bind=bind,borda=np.array([k for k,v in ed.items() if len(v)==1]))
def top4(w): o=np.argsort(-w,1)[:,:4]; v=np.take_along_axis(w,o,1); return o,v/v.sum(1,keepdims=True)
MORF=['piscar','boca','sorriso','esforco']
def morfos(cfg):
    P=body.shape(cfg['race'],cfg['muscle'],cfg['height'],dict(cfg['sl'])); R=max(cfg['race'],key=cfg['race'].get); u=f'expression/units/{R}/'; out=[]
    for L in ([('eye-left-closure',1),('eye-right-closure',1)],[('mouth-open',.62),('mouth-part-later',.3)],[('mouth-corner-puller',.9),('mouth-part-later',.45),('eye-left-slit',.35),('eye-right-slit',.35)],[('eyebrows-left-down',.6),('eyebrows-right-down',.6),('mouth-retraction',.5),('mouth-part-later',.5),('nose-left-elevation',.5),('nose-right-elevation',.5),('eye-left-slit',.3),('eye-right-slit',.3)]):
        Q=P.copy()
        for k,w in L:
            assert u+k in body.TM,k; body.tgt(Q,u+k,w)
        out.append(Q)
    return P,out
def pack(cfg):
    parts,jp,H=body.build(cfg); s=cfg['m']/H; sims=[]
    P0,MQ=morfos(cfg); bx={'shirt':0,'shorts':1}
    parts['teeth']=body.proxy('teeth_teeth_base',P0*.1); parts['teeth']['V']=parts['teeth']['V']-[0,0,0]
    g0=(P0*.1)[:,1]-parts['skin']['V'][:,1]; g0=np.median(g0); parts['teeth']['V'][:,1]-=g0
    dM=dict(skin=[(q-P0)*.1 for q in MQ],lashes=[body.proxy('eyelashes_eyelashes01',q*.1)['V']-body.proxy('eyelashes_eyelashes01',P0*.1)['V'] for q in MQ],teeth=[body.proxy('teeth_teeth_base',q*.1)['V']-body.proxy('teeth_teeth_base',P0*.1)['V'] for q in MQ])
    for nm in('shirt','shorts'): parts[nm],sm=subdiv(parts[nm]); sims.append(sm)
    brow=parts.pop('brows'); parts.pop('hair',None); ns=[len(x['V']) for x in sims]
    import trimesh
    O=dict(pos=[],nor=[],uv=[],ji=[],jw=[],part=[],idx=[]); n=0; T={}
    for name,pid in(('skin',0),('shirt',1),('shorts',2),('socks',3),('boots',4),('eyes',5),('hair',6),('brows',7),('lashes',7),('teeth',8)):
        if name not in parts: continue
        p=parts[name]; b=body.flat(p); u=b['uv'].copy(); b['srcv']=b['src']; uv4=np.concatenate([u,u],1)
        if pid in(1,2,3):
            # duplica vértices nas costuras frente/costas
            back,lo,hi=planar(p,name); idx=b['idx']; key=idx*2+back[:,None]; q,inv=np.unique(key,return_inverse=True); inv=inv.reshape(-1,3); sv=q//2; bk=(q%2).astype(float)
            for k in('pos','nor','ji','jw','srcv'): b[k]=b[k][sv]
            b['idx']=inv; pp=b['pos']; x=np.clip(pp[:,0]/(.56 if pid==1 else .40),-1,1)*.5+.5; x=np.where(bk>0,1-x,x); y=(pp[:,1]-lo[1])/(hi[1]-lo[1])
            box={1:(0,.42,.5,.58),2:(0,.16,.5,.25),3:(0,.01,.5,.14)}[pid]; uv4=np.stack([box[0]+bk*.5+(.01+.98*x)*box[2],box[1]+(.02+.96*y)*box[3],u[sv][:,0],u[sv][:,1]],1)
        if pid==6: c=HA[cfg['hair']]; uv4[:,0]=(c[0]+u[:,0].clip(0.002,.998))/4; uv4[:,1]=1-(c[1]+1-u[:,1].clip(.002,.998))/2 if c[1]==0 else 1-(1+1-u[:,1].clip(.002,.998))/2
        
        T[name]=(b,uv4,pid)
    allV=np.concatenate([b['pos'] for k,(b,_,p) in T.items()]); al=np.concatenate([b['nor'] for b,_,_ in T.values()])
    off=0;tri=[]
    for k,(b,_,p) in T.items():
        if p<7 or p==8: tri.append(b['idx']+off)
        off+=len(b['pos'])
    tm=trimesh.Trimesh(allV,np.concatenate(tri),process=False); from trimesh.ray.ray_pyembree import RayMeshIntersector; ri=RayMeshIntersector(tm)
    rg=np.random.default_rng(1); D=rg.normal(size=(56,3)); D/=np.linalg.norm(D,axis=1,keepdims=True); hit=np.zeros(len(allV))
    for d in D:
        dd=np.where((al@d)[:,None]<0,-d,d); w=ri.intersects_location(allV+al*.004+dd*.002,dd,multiple_hits=False); dist=np.full(len(allV),9.); dist[w[1]]=np.linalg.norm(w[0]-allV[w[1]],axis=1); hit+=np.exp(-dist/.09)*(dist<9)
    ao=np.clip(1-hit/56*1.25,.12,1)
    lods=[[],[],[]]; hl=[[],[],[]]; off=0
    for k,(b,uv4,pid) in T.items():
        nv=len(b['pos']); I=b['idx'].astype(np.uint32).ravel(); P=b['pos'].astype(np.float32)
        for L,(r,e) in enumerate([(1,0),(.34 if pid in(0,4) else .3 if pid<3 else .5,.012),(.09 if pid in(0,4) else .06 if pid<3 else .2,.05)]):
            if L==2 and pid==8: II=I[:0]
            elif pid==5: II=I
            elif L==2 and pid==7: II=I[:0]
            elif L==0: II=I
            else:
                d=np.zeros_like(I); c=mo.simplify(d,I,P,target_index_count=int(len(I)*r)//3*3,target_error=e); II=d[:c]
            (hl if pid==7 else lods)[L].append(II+off)
        O['pos'].append(b['pos']);O['nor'].append(b['nor']);O['uv'].append(uv4);O['ji'].append(b['ji']);O['jw'].append(b['jw']);O['part'].append(np.full(nv,pid)); off+=nv
    # física do tecido
    MJ={'neck':jp['neck'],'sp3':jp['spine3']}; SS=body.SS; ky=(jp['shinL'][1]+jp['shinR'][1])/2; hy=jp['hips'][1]; XB=[]; nbind=np.full((off,2),65535)
    c0=0; oo=0
    for k,(b,_,pid) in T.items():
        if pid in(1,2): nbind[c0:c0+len(b['pos'])]=sims[pid-1]['bind'][b['srcv']]+(ns[0] if pid==2 else 0)
        c0+=len(b['pos'])
    LS=[]
    for i,sm in enumerate(sims):
        X=sm['V']; w=sm['W']
        if i==0:
            y=X[:,1]; arm=w[:,[J.index(a) for a in('armL','armR','foreL','foreR')]].sum(1); tor=1-SS(.3,.7,arm); m=.004+.018*SS(MJ['sp3'][1]+.10,MJ['sp3'][1]-.05,y)+.062*SS(MJ['sp3'][1]-.02,hy+.0,y); m*=tor
            for sd in 'LR':
                a,b=jp['arm'+sd],jp['fore'+sd]; ax=(b-a)/np.linalg.norm(b-a); t=(X-a)@ax; m+=(np.sign(X[:,0])==np.sign(a[0]))*(1-tor)*(.005+.030*SS(.04,.17,t))
            m*=SS(.09,.17,np.linalg.norm((X-MJ['neck'])*[1,1.2,1],axis=1))
        else: m=.075*SS(hy+.02,ky+.12,X[:,1])
        LS.append(m)
    ld=np.concatenate(LS)*s; sp=np.concatenate([x['V'] for x in sims])*s; o4,w4=top4(np.concatenate([x['W'] for x in sims])); jn=lambda k:np.concatenate([x[k]+(ns[0] if i else 0) for i,x in enumerate(sims) if len(x[k])])
    E,Bd,Fc=jn('E'),jn('B'),jn('F'); sim=dict(n=int(len(sp)),e=len(E),b=len(Bd),f=len(Fc)); sb=sp.astype('<f4').tobytes()+ld.astype('<f4').tobytes()+w4.astype('<f4').tobytes()+E.astype('<u2').tobytes()+Bd.astype('<u2').tobytes()+Fc.astype('<u2').tobytes()+o4.astype('u1').tobytes()
    # expressões faciais: índice + deslocamento
    al_=[np.concatenate([dM[k][m][b['srcv']] if k in dM else np.zeros((len(b['pos']),3)) for k,(b,_,p) in T.items()])*s for m in range(4)]
    al_=np.stack(al_,1); mx=[float(abs(al_[:,m]).max()) for m in range(4)]; idm=np.nonzero(abs(al_).max((1,2))>.00012)[0]; md=np.round(al_[idm]/np.array(mx)[None,:,None]*127).astype('i1'); mb=idm.astype('<u2').tobytes()+md.tobytes()
    # raízes da sobrancelha (amostradas pelo alfa da textura)
    bi=np.asarray(Image.open(body.mh.A+'textures/'+cfg['brows']+'.png').convert('RGBA').resize((256,256)))[...,3]/255.; rg=np.random.default_rng(3); F,U=brow['F'],brow['U']; V=brow['V']; fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); ar=np.linalg.norm(fn,axis=1); t=rg.choice(len(F),6000,p=ar/ar.sum()); a,b=rg.random((2,6000)); k=a+b>1; a[k],b[k]=1-a[k],1-b[k]; ba=np.stack([1-a-b,a,b],1); pb=(V[F[t]]*ba[...,None]).sum(1); ub=(brow['uv'][U[t]]*ba[...,None]).sum(1); al2=bi[np.clip(((1-ub[:,1])*255).astype(int),0,255),np.clip((ub[:,0]*255).astype(int),0,255)]; k=rg.random(6000)<al2**1.5; pb=pb[k][:760]*s; nn=(fn/ar[:,None])[t][k][:760]; nn*=np.sign(nn[:,2:]) ; brb=np.concatenate([pb,nn],1).astype('<f4').tobytes()
    j=lambda n,e='head':(body.joint(P0*.1,n,e)-[0,g0,0])*s
    sk=T['skin'][0]['pos']*s; hd=jp['head']*s; hm=(T['skin'][0]['jw']*(T['skin'][0]['ji']==J.index('head'))).sum(1)>.6; hv=sk[hm]; near=hv[(abs(hv[:,1]-j('eye.L')[1])<.03)]; mk=dict(olho=j('eye.L').tolist(),queixo=j('jaw','tail').tolist(),topo=float(hv[:,1].max()),nariz=float(hv[(abs(hv[:,0])<.01)&(hv[:,1]<j('eye.L')[1])][:,2].max()),boca=float(dM['skin'][1][:,1].argmin()*0+ (parts['teeth']['V'][:,1].mean())*s),orelha=float(abs(near[:,0]).max()),tras=float(hv[:,2].min()))
    pos=np.concatenate(O['pos'])*s; nor=np.concatenate(O['nor']); uv=np.concatenate(O['uv']); ji=np.concatenate(O['ji']); jw=np.concatenate(O['jw']); part=np.concatenate(O['part'])
    lo,hi=pos.min(0),pos.max(0); q=np.round((pos-lo)/(hi-lo)*65535).astype('<u2'); q=np.concatenate([q,part[:,None].astype('<u2')],1)
    n8=np.concatenate([np.round(nor*127),(ao*127)[:,None]],1).astype('i1'); w8=np.round(jw*255).astype(int); w8[:,0]+=255-w8.sum(1)
    blob=[q.tobytes(),n8.tobytes(),np.round(np.clip(uv,0,1)*65535).astype('<u2').tobytes(),ji.astype('u1').tobytes(),w8.astype('u1').tobytes(),nbind.astype('<u2').tobytes()]
    ix=[np.concatenate(x).astype('<u2') for x in lods+hl]; assert len(pos)<65536
    print(cfg['hair'],'verts',len(pos),'tris',[len(x)//3 for x in ix],'alt',cfg['m'])
    pad=lambda b:b+b'\0'*(-len(b)%4)
    X=pad(sb)+pad(mb)+pad(brb); print('partículas',ns,'arestas',len(E),'morfo',len(idm),mx,'sobr',len(pb),{k:np.round(v,3) for k,v in mk.items()})
    return dict(sim=sim,morf=dict(n=len(idm),mx=mx),sobr=len(pb),marcos=mk,nx=len(X),n=len(pos),lo=lo.tolist(),hi=hi.tolist(),counts=[len(x) for x in ix],joints=[[round(float(z),4) for z in jp[j]*s] for j in J],height=cfg['m']),X+b''.join(blob)+b''.join(x.tobytes() for x in ix)
def anims():
    C=pickle.load(open('clips.pkl','rb')); meta={}; blob=b''
    for n,c in C.items():
        g=c['g']; l=g.copy()
        for i in range(1,nb): l[:,i]=Q.mul(Q.inv(g[:,PAR[i]]),g[:,i])
        for k in range(nb): Q.cont(l[:,k])
        F=len(g); l=np.round(Q.norm(l)*32767).astype('<i2'); r=c.get('root'); r=np.zeros((F,3)) if r is None else r
        tr=np.concatenate([(c['h']-[0,0,0]),r],1).astype('<f4'); o=len(blob); blob+=l.tobytes()+tr.tobytes()
        m=dict(o=o,f=F,loop=c['loop']); 
        if c['loop']: m.update(speed=round(c['speed'],3),dir=c['dir'])
        for k in('ev','foot'): 
            if k in c: m[k]=c[k] if k=='foot' else round(c[k],3)
        if 'ball' in c: m['ball']=[round(x,3) for x in c['ball']['p']]
        meta[n]=m
    return meta,blob
def tex():
    S=body.mh.A+'textures/'; o=lambda n,m='RGB':Image.open(S+n).convert(m)
    af,ca,c2,as_=[o(f'skin_young_{x}.jpg') for x in('african_male','caucasian_male','caucasian_male2','asian_male')]
    for n,i in dict(negra=af,parda=Image.blend(ca,af,.62),morena=Image.blend(c2,af,.34),clara=ca,clara2=c2,asiatica=as_).items(): i.save(OUT+f'pele_{n}.webp',quality=84,method=6)
    o('eyelashes_eyelashes01.png','RGBA').resize((256,256),Image.LANCZOS).save(OUT+'cilios.webp',quality=86,method=6)
    o('teeth_teeth_base.png').resize((256,256),Image.LANCZOS).save(OUT+'dentes.webp',quality=86)
    b=o('outfit_shoes05.jpg').convert('L'); b=np.asarray(b.resize((512,512)),float); b=np.clip((b-10)/200,0,1)**.7*255; Image.fromarray(b.astype('u1')).convert('RGB').save(OUT+'chuteira.webp',quality=85)
    nm=o('outfit_male_casualsuit04_normal.jpg').resize((1024,1024),Image.LANCZOS); nm.save(OUT+'tecido_n.webp',quality=88)
    E=Image.new('RGB',(1024,256)); [E.paste(o(f'eyes_{e}.png').resize((256,256)),(i*256,0)) for i,e in enumerate(['brown','darkbrown','brownlight','blue'])]; E.save(OUT+'olhos.webp',quality=88)
if __name__=='__main__':
    from multiprocessing import Pool
    with Pool(4) as P: r=P.map_async(pack,V); t=P.apply_async(tex); r=r.get(); t.get()
    m,ab=anims(); blob=b''; vs=[]
    for a,b in r:
        while len(blob)%4: blob+=b'\0'
        a['o']=len(blob); blob+=b; vs.append(a)
    import gzip; open(OUT+'atletas.bin','wb').write(gzip.compress(blob,9,mtime=0)); open(OUT+'animacoes.bin','wb').write(gzip.compress(ab,9,mtime=0))
    json.dump(dict(bones=J,parents=PAR,leg=float(anim.LEG),fps=30,variants=vs,clips=m),open(OUT+'atletas.json','w'),separators=(',',':'))
    os.system('ls -la '+OUT)
