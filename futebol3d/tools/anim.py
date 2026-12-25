import body,q as Q,numpy as np,json,struct,os
J,JP,JI=body.J,body.JP,body.JI; nb=len(J); PAR=[-1 if JP[j] is None else JI[JP[j]] for j in J]
REFCFG=dict(race={'caucasian':.5,'african':.3,'asian':.2},muscle=.72,height=.55,hair=None)
def refskel():
    p='ref.npy'
    if os.path.exists(p): return np.load(p)
    parts,jp,H=body.build(REFCFG); a=np.array([jp[j] for j in J])*(1.80/H); np.save(p,a); return a
R=refskel(); LEG=R[JI['thighL'],1]
CH={'armL':'foreL','foreL':'handL','handL':'fingAL','thighL':'shinL','shinL':'footL'}; CH.update({k[:-1]+'R':v[:-1]+'R' for k,v in CH.items()})
def load(f):
    b=open('../mo/'+f+'.glb','rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); d=b[20+n+8:]
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; c={'SCALAR':1,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        return np.frombuffer(d,'<f4',a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c).astype(float)
    N=j['nodes']; par=[-1]*len(N)
    for i,x in enumerate(N):
        for c in x.get('children',[]): par[c]=i
    A=j['animations'][0]; T=acc(A['samplers'][0]['input'])[:,0]; F=len(T)
    rq=np.zeros((F,len(N),4)); rq[...,3]=1; tr=np.array([x.get('translation',[0,0,0]) for x in N],float)[None].repeat(F,0)
    for c in A['channels']:
        s=A['samplers'][c['sampler']]; v=acc(s['output']); k=c['target']['node']; t=acc(s['input'])[:,0]
        if len(v)!=F: v=np.stack([np.interp(T,t,v[:,x]) for x in range(v.shape[1])],1)
        if c['target']['path']=='rotation': rq[:,k]=Q.norm(v)
        else: tr[:,k]=v
    G=np.zeros_like(rq); P=np.zeros((F,len(N),3)); rest=np.zeros((len(N),3))
    for i in range(len(N)):   # ordem já é pai antes do filho
        p=par[i]; t0=np.array(N[i].get('translation',[0,0,0]),float)
        if p<0: G[:,i]=rq[:,i]; P[:,i]=tr[:,i]
        else: G[:,i]=Q.mul(G[:,p],rq[:,i]); P[:,i]=P[:,p]+Q.rot(G[:,p],tr[:,i]); rest[i]=rest[p]+t0
    return {x['name']:i for i,x in enumerate(N)},G,P,rest,T
CMU=dict(hips='root',spine1='lowerback',spine2='upperback',spine3='thorax',neck='lowerneck',head='head')
STY=dict(hips='Hips',spine1='Chest',spine2='Chest2',spine3='Chest4',neck='Neck',head='Head')
for s,l,L in(('L','l','Left'),('R','r','Right')):
    CMU.update({a+s:l+b for a,b in dict(clav='clavicle',arm='humerus',fore='radius',hand='wrist',thigh='femur',shin='tibia',foot='foot',toe='toes').items()})
    STY.update({a+s:L+b for a,b in dict(clav='Collar',arm='Shoulder',fore='Elbow',hand='Wrist',thigh='Hip',shin='Knee',foot='Ankle',toe='Toe').items()})
SC={'CMU':{'handL':'lhand','handR':'rhand'},'STY':{'handL':'LeftWrist_end','handR':'RightWrist_end'}}
def fk(g,h):
    P=np.zeros(g.shape[:-1]+(3,)); P[:,0]=h
    for i in range(1,nb): P[:,i]=P[:,PAR[i]]+Q.rot(g[:,PAR[i]],np.broadcast_to(R[i]-R[PAR[i]],(len(g),3)))
    return P
def fingers(g,curl):
    for s,sg in(('L',1),('R',-1)):
        d=R[JI['fingA'+s]]-R[JI['hand'+s]]; fw=np.array([0,0,1.]); ax=fw-d*(fw@d)/(d@d)  # eixo ~ para frente
        for n,k in(('fingA',.75),('fingB',1.0)):
            i=JI[n+s]; g[:,i]=Q.mul(g[:,PAR[i]],np.broadcast_to(Q.aa(-ax*sg,np.array([k*curl*1.35]))[0],(len(g),4)))
def retarget(f,curl=.55):
    ix,G,P,rest,T=load(f); m=CMU if 'root' in ix else STY; sc=SC['CMU' if 'root' in ix else 'STY']; F=len(T)
    g=np.zeros((F,nb,4)); g[...,3]=1
    for j in J:
        if j not in m: continue
        D=G[:,ix[m[j]]]
        if j in CH:
            td=R[JI[CH[j]]]-R[JI[j]]; c=sc.get(j) or m[CH[j]]; sd=rest[ix[c]]-rest[ix[m[j]]]
            D=Q.mul(D,np.broadcast_to(Q.between(td[None],sd[None])[0],D.shape))
        g[:,JI[j]]=D
    if m is CMU:
        for s in 'LR': i=JI['toe'+s]; g[:,i]=Q.slerp(g[:,PAR[i]],g[:,i],.4)
    ll=sum(np.linalg.norm(rest[ix[m[a]]]-rest[ix[m[b]]]) for a,b in(('thighL','shinL'),('shinL','footL')))
    tl=sum(np.linalg.norm(R[JI[a]]-R[JI[b]]) for a,b in(('thighL','shinL'),('shinL','footL')))
    k=tl/ll; legc=(P[:,ix[m['thighL']]]+P[:,ix[m['thighR']]])/2
    fingers(g,curl); return finish(g,legc*k,T)
def finish(g,h,T):
    p=fk(g,h)
    foot=np.minimum.reduce([p[:,JI['foot'+s],1]-R[JI['footL'],1] for s in 'LR']+[p[:,JI['toe'+s],1]-R[JI['toeL'],1] for s in 'LR'])
    h=h.copy(); h[:,1]-=np.percentile(foot,6); return dict(g=g,h=h,T=T,fps=1/np.mean(np.diff(T)))
def strip(c,n=14,a=0,b=None,ax=None,W=1500,H=170):
    from PIL import Image,ImageDraw
    F=len(c['g']); b=F if b is None else b; I=np.linspace(a,b-1,n).astype(int); p=fk(c['g'][I],c['h'][I]); im=Image.new('RGB',(W,H),(24,28,34)); d=ImageDraw.Draw(im); s=H/2.3
    yw=Q.yaw(c['g'][a:b,0]); y=yw[len(yw)//2] if ax is None else ax
    for k in range(n):
        o=p[k]-p[k,0]*[1,0,1]; x=o[:,0]*np.sin(y)+o[:,2]*np.cos(y); 
        x=x*.94+.34*(o[:,0]*np.cos(y)-o[:,2]*np.sin(y))
        X=(k+.5)*W/n+x*s; Y=H-8-p[k][:,1]*s
        for i in range(1,nb): col=(255,120,90) if J[i][-1]=='R' and J[i]!='head' else ((90,180,255) if J[i][-1]=='L' else (230,230,230)); d.line([X[PAR[i]],Y[PAR[i]],X[i],Y[i]],fill=col,width=3)
        d.ellipse([X[5]-5,Y[5]-16,X[5]+7,Y[5]-2],fill=(230,230,230)); d.text(((k+.35)*W/n,2),'%.2f'%(I[k]/c['fps']),fill=(150,150,150))
    d.line([0,H-8,W,H-8],fill=(60,110,60)); return im
