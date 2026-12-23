import sys;sys.path.insert(0,'scripts')
from lib import *;from glb import *;from PIL import Image
OUT='/home/user/Jogo-caminhoes/pedreiro/public/m/'
B={'hips':'root','spine':'spine03','chest':'spine01','neck':'neck01','head':'head'}
for s_ in'LR':B.update({'clav'+s_:'clavicle.'+s_,'uarm'+s_:'upperarm01.'+s_,'farm'+s_:'lowerarm01.'+s_,'hand'+s_:'wrist.'+s_,'thigh'+s_:'upperleg01.'+s_,'shin'+s_:'lowerleg01.'+s_,'foot'+s_:'foot.'+s_})
PAR={'hips':None,'spine':'hips','chest':'spine','neck':'chest','head':'neck'}
for s_ in'LR':PAR.update({'clav'+s_:'chest','uarm'+s_:'clav'+s_,'farm'+s_:'uarm'+s_,'hand'+s_:'farm'+s_,'thigh'+s_:'hips','shin'+s_:'thigh'+s_,'foot'+s_:'shin'+s_})
BN=list(PAR);inv={v:k for k,v in B.items()}
def recolor(p,c,female=False):
    a=np.asarray(Image.open(p).convert('RGB').resize((1024,1024))).astype(float)/255;H=1024;m=np.zeros((H,H),bool);m[:int(.41 if female else .395)*0+int(H*(.415 if female else .395))]=1
    if female:m[int(H*.4):int(H*.87),int(H*.725):]=1
    l=a[...,2];o=(a[...,0]>a[...,2])|(abs(a[...,0]-a[...,2])<.12);l=np.where(o,.57,l);n=(.88+.6*(l-.57))[...,None]*np.array(c);a=np.where(m[...,None],n,a);return Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
def make(name,g,cloth,shirt,dark,hair=None,shoe='shoes05',helm=False,fist=.4,faces=5200,muscle=.55):
    reset();h=Human(g=g,muscle=muscle);h.rot('root',Matrix.Translation((0,0,-h.zmin+.012)).to_3x3())
    dz=-h.zmin+.012
    for sd in'LR':h.curl(sd,tuple(np.array((66,84,55))*fist),tuple(np.array((20,25,30))*min(1,fist*1.4)))
    M_={k:flat(k,(1,1,1)) for k in('skin','cloth','shoe','eye','hair','brow')}
    cl=[(f'clothes/{cloth}/{cloth}',M_['cloth']),(f'clothes/{shoe}/{shoe}',M_['shoe']),('eyes/low-poly/low-poly',M_['eye']),('eyebrows/eyebrow001/eyebrow001',M_['brow'])]
    if hair:cl.append((f'hair/{hair}/{hair}',M_['hair']))
    # pesos: reduzidos
    def red(W):
        R=np.zeros((len(W),len(BN)))
        for n,i in h.ix.items():
            q=n
            while q and q not in inv:q=h.par[q]
            R[:,BN.index(inv.get(q,'hips'))]+=W[:,i]
        return R
    h.build({'skin':M_['skin']},cl,0);
    D_=D;sk=D+'skins/textures/'
    G=GLB();sx='female' if g=='female' else 'male'
    im=Image.blend(Image.open(sk+f'young_lightskinned_{sx}_diffuse2.png').convert('RGB').resize((1024,1024)),Image.open(sk+f'young_darkskinned_{sx}_diffuse.png').convert('RGB').resize((1024,1024)),dark)
    T_={'skin':G.mat('skin',G.tex(im,1024),rough=.55),'shoe':G.mat('shoe',G.tex(Image.open(D+f'clothes/{shoe}/{shoe}_diffuse.png'),256)),'eye':G.mat('eye',G.tex(Image.open(D+'eyes/materials/brown_eye.png'),256,True),rough=.2,alpha=.4)}
    src=D+f'clothes/{cloth}/{cloth}_diffuse.png';T_['cloth']=G.mat('cloth',G.tex(recolor(src,shirt,g=='female') if shirt else Image.open(src),1024),rough=.95,double=True)
    T_['brow']=G.mat('brow',G.tex(Image.open(D+'eyebrows/eyebrow001/eyebrow001.png'),128,True),alpha=.35,double=True)
    if hair:T_['hair']=G.mat('hair',G.tex(Image.open(D+f'hair/{hair}/{hair}_diffuse.png'),512,True),rough=.7,alpha=.45,double=True)
    # indices dos nos
    H={b:np.array(h.H[B[b]])+[0,0,dz] for b in BN};sw=lambda a:[float(a[0]),float(a[2]),float(-a[1])]
    for b in BN:
        p=PAR[b];G.j['nodes'].append(dict(name=b,translation=sw(H[b]-(H[p] if p else 0)),children=[BN.index(c) for c in BN if PAR[c]==b]))
        if not G.j['nodes'][-1]['children']:del G.j['nodes'][-1]['children']
    ibm=np.zeros((len(BN),16),np.float32)
    for i,b in enumerate(BN):ibm[i]=np.array([1,0,0,0,0,1,0,0,0,0,1,0,*[-q for q in sw(H[b])],1])
    G.j['skins']=[dict(joints=list(range(len(BN))),inverseBindMatrices=G.acc(ibm,'MAT4'),skeleton=0)]
    prims=[];tot=0
    def emit(o,Wv,key,ratio):
        nonlocal tot
        for i,b in enumerate(BN):
            vg=o.vertex_groups.new(name=b)
        for v in range(len(Wv)):
            for i in np.nonzero(Wv[v]>.01)[0]:o.vertex_groups[int(i)].add([v],float(Wv[v,i]),'REPLACE')
        if ratio<1:
            m=o.modifiers.new('d','DECIMATE');m.ratio=ratio;m.use_collapse_triangulate=True
        ev=o.evaluated_get(bpy.context.evaluated_depsgraph_get());me=ev.to_mesh();P,N,U,I,vi=tris(me);P=P+np.array([0,dz,0],np.float32)
        W=np.zeros((len(me.vertices),len(BN)))
        for v in me.vertices:
            for q in v.groups:W[v.index,q.group]=q.weight
        W=W[vi];o4=np.argsort(-W,1)[:,:4];w4=np.take_along_axis(W,o4,1);w4/=np.maximum(w4.sum(1,keepdims=True),1e-6);tot+=len(I)
        prims.append(dict(attributes=dict(POSITION=G.acc(P,'VEC3',34962),NORMAL=G.acc(N,'VEC3',34962),TEXCOORD_0=G.acc(U,'VEC2',34962),JOINTS_0=G.acc(o4.astype(np.uint8),'VEC4',34962),WEIGHTS_0=G.acc(w4.astype(np.float32),'VEC4',34962)),indices=G.acc(I.astype(np.uint16).ravel(),'SCALAR',34963),material=T_[key]))
    # recuperar pesos: from_pydata+remocao de soltos preserva a ordem
    for o,(p,v,W,z,m,sub) in zip(h.objs,h.pend):
        used=np.unique(z['fvert'].ravel());k={q.name:n for n,q in M_.items()}[m.name]
        n=len(o.data.vertices);f=len(o.data.polygons)*2
        o.modifiers.clear();emit(o,red(W[used]) if n==len(used) else red(W)[:n],k,{'cloth':min(1,3000/f),'shoe':min(1,500/f),'hair':min(1,1300/f)}.get(k,1))
    o=h.objs[-1];F=h.b['fvert'];keep=h.fg('body')&~h.dele[F].all(1);used=np.unique(F[keep]);o.modifiers.clear();f=len(o.data.polygons)*2;assert len(used)==len(o.data.vertices)
    emit(o,red(h.W[used]),'skin',min(1,faces/f))
    if helm:
        T_['helm']=G.mat('helm',None,(.85,.55,.02,1),.35);n0=len(h.objs);helmet(h)
        for o in h.objs[n0:]:
            me=o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh();me.transform(o.matrix_world);W=np.zeros((len(me.vertices),len(BN)));W[:,BN.index('head')]=1
            P,N,U,I,vi=tris(me);P=P+np.array([0,dz,0],np.float32);w=np.zeros((len(P),4),np.float32);w[:,0]=1;j=np.zeros((len(P),4),np.uint8);j[:,0]=BN.index('head')
            prims.append(dict(attributes=dict(POSITION=G.acc(P,'VEC3',34962),NORMAL=G.acc(N,'VEC3',34962),TEXCOORD_0=G.acc(U,'VEC2',34962),JOINTS_0=G.acc(j,'VEC4',34962),WEIGHTS_0=G.acc(w,'VEC4',34962)),indices=G.acc(I.astype(np.uint16).ravel(),'SCALAR',34963),material=T_['helm']))
    G.j['meshes']=[dict(primitives=prims)];G.j['nodes'].append(dict(name='corpo',mesh=0,skin=0));G.j['scenes'][0]['nodes']=[0,len(G.j['nodes'])-1]
    G.save(OUT+name+'.glb');print('OK',name,tot,'tri',len(G.b)//1024,'KB')
A_={'servente':lambda:make('servente','male','male_casualsuit04',(.72,.14,.1),.68,helm=True,fist=1),
'homem1':lambda:make('homem1','male','male_casualsuit06',(.9,.88,.8),.45,'short02',faces=2600),
'homem2':lambda:make('homem2','male','male_casualsuit04',(.12,.3,.22),.8,'short04',faces=2600),
'mulher1':lambda:make('mulher1','female','female_casualsuit01',(.85,.62,.15),.55,'ponytail01','shoes05',faces=2600,muscle=.3),
'mulher2':lambda:make('mulher2','female','female_casualsuit02',(.72,.25,.4),.75,'long01',faces=2600,muscle=.3)}
for k in sys.argv[1:]:A_[k]()
