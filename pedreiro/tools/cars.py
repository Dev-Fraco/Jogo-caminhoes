from exp import *
def paint():return flat('lataria',(.8,.8,.8),.3,.1)
def body(S,W,cuts,crease=.35,sub=1,ratio=1):
    """S: estacoes (y, zfundo, zcintura, ztopo, larg, largtopo, tipo) tipo: ''|'g' vidro lateral a partir desta|'w' parabrisa a partir desta"""
    bm=bmesh.new();R=[];cl=bm.edges.layers.float.new('crease_edge');vl=bm.verts.layers.float.new('crease_vert')
    for y,zb,zc,zt,w,wt,t in S:
        w*=W/2;wt*=W/2
        P=[(0,zb),(w*.86,zb),(w*.985,zb+.10),(w,zb+(zc-zb)*.5),(w*.975,zc),(wt,zt-.045),(wt*.8,zt),(0,zt+.018)]
        R.append([bm.verts.new((x,y,z)) for x,z in P])
    mats=[paint(),flat('vidroC',(.02,.025,.03),.05),flat('pretoC',(.02,.02,.022),.7)];gl=[]
    for i in range(len(R)-1):
        for k in range(7):
            f=bm.faces.new((R[i][k],R[i+1][k],R[i+1][k+1],R[i][k+1]));t=S[i][6];f.smooth=True
            if k<1:f.material_index=2
            if (k==4 and 'g' in t) or (k in(5,6) and 'w' in t):gl.append((f,k))
    for r,o in((R[0],1),(R[-1],-1)):bm.faces.new(r[::o]).smooth=True
    side=[f for f,k in gl if k==4];ws=[f for f,k in gl if k!=4]
    for grp,tk in((side,.045),):
        for f in grp:
            q=bmesh.ops.inset_individual(bm,faces=[f],thickness=tk,depth=0);f.material_index=1
    # parabrisas (metade): inset em regiao mantendo o centro aberto
    seen=set()
    for f in ws:
        if f in seen:continue
        grp=[g for g in ws if g not in seen and (set(g.verts)&set(f.verts))];seen|=set(grp)
        bmesh.ops.inset_region(bm,faces=grp,thickness=.05,depth=0,use_boundary=False)
        for g in grp:g.material_index=1
    for i in range(len(R)):
        for k,c in((1,.7),(4,crease),(5,.25)):
            if i<len(R)-1:
                ed=bm.edges.get((R[i][k],R[i+1][k]))
                if ed:ed[cl]=c
    for ed in bm.edges:
        if any(f.material_index==1 for f in ed.link_faces) and any(f.material_index!=1 for f in ed.link_faces):ed[cl]=1
    for v in bm.verts:
        k={f.material_index==1 for f in v.link_faces}
        if len(k)==2 and abs(v.co.x)>.01:v[vl]=.8
    for v in list(R[0])+list(R[-1]):
        for ed in v.link_edges:
            if len({q.co.y for q in ed.verts})==1:ed[cl]=max(ed[cl],.45)
    me=bpy.data.meshes.new('car');bm.to_mesh(me);bm.free()
    for m in mats:me.materials.append(m)
    o=link(bpy.data.objects.new('car',me));q=o.modifiers.new('m','MIRROR');q.use_clip=True;q.merge_threshold=.002;q=o.modifiers.new('s','SUBSURF');q.levels=q.render_levels=sub
    bpy.context.view_layer.update()
    bme=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o);o=link(bpy.data.objects.new('car',bme))
    for y,r in cuts:
        c=lathe([(0,-W/2-.1),(r,-W/2-.1),(r,W/2+.1),(0,W/2+.1)],mats[2],28,Matrix.Translation((0,y,.31))@Matrix.Rotation(math.pi/2,4,'Y'),False);c.data.update()
        bmx=bmesh.new();bmx.from_mesh(c.data);bmesh.ops.remove_doubles(bmx,verts=bmx.verts,dist=1e-4);bmesh.ops.recalc_face_normals(bmx,faces=bmx.faces);bmx.to_mesh(c.data)
        q=o.modifiers.new('b','BOOLEAN');q.object=c;q.operation='DIFFERENCE';q.solver='EXACT';q.material_mode='TRANSFER';bpy.context.view_layer.update()
        n=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o);bpy.data.objects.remove(c);o=link(bpy.data.objects.new('car',n))
    bpy.context.view_layer.update();return o
def line(o,pts,s,r=.004,mat=None):
    q=[]
    for (y0,z0),(y1,z1) in zip(pts,pts[1:]):
        n=max(2,int(math.hypot(y1-y0,z1-z0)/.09))
        for i in range(n+1):
            y,z=y0+(y1-y0)*i/n,z0+(z1-z0)*i/n;ok,p,nn,_=o.ray_cast(Vector((s*3,y,z)),Vector((-s,0,0)))
            if ok:q.append(tuple(p))
    if len(q)>1:tube(q,r,mat or flat('pretoC',(.02,.02,.022),.7),res=1)
def on(o,p,d):ok,q,n,_=o.ray_cast(Vector(p),Vector(d));return q if ok else Vector(p)
def lamp(o,x,z,yf,sx,sz,mat,dirn):
    """lente que acompanha a lataria"""
    v=[];f=[];N=6
    for i in range(N+1):
        for j in range(4):
            X_=x-sx/2+sx*i/N;Z=z-sz/2+sz*j/3;ok,q,_a,_b=o.ray_cast(Vector((X_,yf,Z)),Vector((0,dirn,0)))
            if not ok or abs(q.y-yf)>2.2:return
            v.append((X_,q.y-dirn*.012,Z))
    for i in range(N):
        for j in range(3):a=i*4+j;f.append((a,a+4,a+5,a+1) if dirn>0 else (a,a+1,a+5,a+4))
    m=mesh('farol',v,f,mat,True);m.modifiers.new('s','SOLIDIFY').thickness=.02
def wheel(r=.31,w=.2,steel=True):
    with New() as n:
        R=Matrix.Rotation(math.pi/2,4,'Y');a=w/2
        lathe([(r*.64,-a*.9),(r*.72,-a),(r*.95,-a*.95),(r,-a*.7),(r,a*.7),(r*.95,a*.95),(r*.72,a),(r*.64,a*.9)],flat('pneuC',(.025,.025,.027),.9),28,R)
        al=flat('aroC',(.55,.56,.58),.35,.7)
        for s in(1,-1):
            lathe([(r*.66,s*a*.88),(r*.6,s*a*.7),(r*.56,s*a*.45)],al,28,R);lathe([(0,s*a*.62),(r*.13,s*a*.62),(r*.17,s*a*.5)],al,12,R)
            for i in range(5):box((s*a*.42,-r*.07,r*.1),(s*a*.6,r*.07,r*.6),al,Matrix.Rotation(i*2*math.pi/5,4,'X'))
        lathe([(0,0),(r*.6,0)],flat('pretoC',(.02,.02,.022),.7),20,R)
    return n.o
def car(name,S,W,wh,doors,front=.62,rear=.8,r=.31,extra=None,plate_z=.45):
    reset()
    with New() as n:
        o=body(S,W,[(y,r+.055) for y in wh]);y0=S[0][0];y1=S[-1][0]
        F=flat('farolC',(.95,.95,.9),.08);T=flat('lanternaC',(.55,.01,.01),.2);K=flat('pretoC',(.02,.02,.022),.7);C=flat('cromoC',(.7,.7,.72),.2,.9)
        for s in(-1,1):
            lamp(o,s*W*.33,front,y0-1,W*.2,.13,F,1);lamp(o,s*W*.38,rear,y1+1,W*.14,.2,T,-1)
            for d in doors:line(o,d,s)
            line(o,[(wh[0]+.42,.3),(wh[1]-.42,.3)],s,.018,K)
            for h_ in [d[-1] for d in doors]:pass
            m=on(o,(s*3,S[3][0]+.12,S[3][2]+.0),(-s,0,0));box((m.x-.02*s,m.y-.05,m.z-.02),(m.x+s*.17,m.y+.05,m.z+.12),paint(),bev=.02);box((m.x+s*.02,m.y+.05,m.z),(m.x+s*.155,m.y+.056,m.z+.1),flat('vidroC',(.02,.025,.03),.05))
        lamp(o,0,front-.005,y0-1,W*.36,.09,K,1);lamp(o,0,.36,y0-1,W*.6,.11,K,1);lamp(o,0,.36,y1+1,W*.7,.12,K,-1)
        for yy,dr,zz in((y0-1,1,.44),(y1+1,-1,plate_z+.1)):lamp(o,0,zz,yy,.4,.12,flat('placaC',(.85,.86,.88),.5),dr)
        for s in(-1,1):
            for d in doors:
                yb=max(p[0] for p in d)-.16;q=on(o,(s*3,yb,.83),(-s,0,0));box((q.x-.01*s,yb-.07,.815),(q.x+.025*s,yb+.07,.84),paint(),bev=.006)
        if extra:extra(o,W)
    e=Exp();e.node('carro',n.o,extra=dict(rodas=[[s*(W/2-.12),r,y] for y in wh for s in(1,-1)],comp=[y0,y1],larg=W,raio=r))
    e.node('roda',wheel(r));e.save(name)
def dr(a,b,zt,zb=.32):return [(a,zt),(a,zb),(b,zb),(b,zt)]
Z=.24
def hatch():
    S=[(-1.92,.30,.52,.62,.80,.62,''),(-1.86,Z,.60,.74,.93,.72,''),(-1.45,Z,.72,.86,.99,.80,''),(-.86,Z,.86,.97,1,.84,'w'),(-.12,Z,.90,1.42,1,.72,'g'),(.52,Z,.91,1.47,1,.72,'g'),(1.12,Z,.93,1.44,1,.70,'g'),(1.55,Z,.95,1.34,.98,.66,'w'),(1.84,Z,.92,1.0,.95,.74,''),(1.93,.30,.62,.80,.86,.70,'')]
    car('hatch',S,1.66,(-1.22,1.22),[dr(-.62,.42,.86),dr(.42,1.0,.88,.42)])
def sedan():
    S=[(-2.2,.30,.52,.62,.82,.66,''),(-2.13,Z,.62,.75,.94,.76,''),(-1.65,Z,.73,.86,.99,.82,''),(-1.0,Z,.86,.96,1,.84,'w'),(-.22,Z,.89,1.40,1,.70,'g'),(.42,Z,.90,1.45,1,.70,'g'),(1.0,Z,.92,1.41,1,.68,'gw'),(1.6,Z,.95,1.05,1,.78,''),(2.1,Z,.93,1.02,.96,.78,''),(2.22,.30,.62,.82,.86,.72,'')]
    car('sedan',S,1.75,(-1.38,1.32),[dr(-.72,.32,.86),dr(.32,1.08,.88,.42)])
def suv():
    S=[(-2.12,.36,.62,.76,.84,.68,''),(-2.05,.3,.74,.92,.95,.80,''),(-1.55,.3,.86,1.02,1,.86,''),(-.98,.3,1.0,1.10,1,.86,'w'),(-.30,.3,1.03,1.60,1,.76,'g'),(.42,.3,1.04,1.66,1,.76,'g'),(1.15,.3,1.05,1.64,1,.75,'g'),(1.78,.3,1.06,1.54,.99,.72,'w'),(2.05,.3,1.0,1.1,.96,.78,''),(2.14,.36,.7,.88,.86,.72,'')]
    car('suv',S,1.84,(-1.3,1.32),[dr(-.68,.36,1.0,.4),dr(.36,1.1,1.0,.48)],.76,.95,.35)
def pickup():
    S=[(-2.4,.36,.62,.78,.84,.7,''),(-2.33,.32,.76,.92,.95,.82,''),(-1.8,.32,.86,1.02,1,.86,''),(-1.18,.32,1.0,1.08,1,.86,'w'),(-.52,.32,1.02,1.58,1,.74,'g'),(.10,.32,1.03,1.63,1,.74,'gw'),(.42,.32,1.04,1.10,1,.90,''),(1.3,.32,1.04,1.10,1,.92,''),(2.2,.32,1.02,1.08,.98,.92,''),(2.42,.38,.8,.96,.92,.86,'')]
    def ex(o,W):box((-W*.40,.55,1.02),(W*.40,2.25,1.128),flat('pretoC',(.02,.02,.022),.7))
    car('pickup',S,1.82,(-1.5,1.45),[dr(-.86,.26,1.0,.4)],.76,.86,.36,ex)
def furgao():
    S=[(-2.3,.34,.62,.8,.84,.7,''),(-2.24,.28,.78,.98,.95,.82,''),(-1.85,.28,.98,1.14,1,.86,'w'),(-1.05,.28,1.06,1.92,1,.80,'g'),(-.35,.28,1.08,2.02,1,.82,''),(.8,.28,1.08,2.04,1,.82,''),(1.9,.28,1.08,2.03,1,.82,''),(2.35,.28,1.05,1.98,.98,.8,''),(2.42,.34,.9,1.8,.95,.78,'')]
    car('furgao',S,1.92,(-1.5,1.4),[dr(-1.2,-.3,1.05,.38),dr(-.25,.75,1.5,.38)],.82,1.0,.35)
def caminhao():
    reset()
    with New() as n:
        S=[(-3.3,.5,1.15,1.25,.92,.8,'w'),(-3.12,.45,1.2,2.28,1,.86,'g'),(-2.3,.45,1.2,2.38,1,.86,''),(-1.62,.45,1.2,2.34,1,.86,''),(-1.6,.5,1.2,2.2,.98,.84,'')]
        o=body(S,2.1,[(-2.45,.5)],sub=1,ratio=1);K=flat('pretoC',(.02,.02,.022),.7);w=worn('madeiraC',(.32,.19,.1),.8);COL['madeiraC']=(.32,.19,.1)
        for s in(-1,1):lamp(o,s*.72,.82,-5,.34,.2,flat('farolC',(.95,.95,.9),.08),1);box((s*.45-.06,-2,.55),(s*.45+.06,3.2,.75),K);box((s*.95-.17,3.2,.7),(s*.95+.17,3.24,.85),flat('lanternaC',(.55,.01,.01),.2));line(o,dr(-3.0,-1.9,1.9,.65),s);tube([(s*1.0,-3.05,1.5),(s*1.28,-3.1,1.55),(s*1.28,-3.1,1.95)],.015,K);box((s*1.2,-3.12,1.5),(s*1.4,-3.06,1.95),K)
        lamp(o,0,.8,-5,1.0,.24,K,1);box((-1.12,-1.45,.95),(1.12,3.25,1.05),w)
        for s in(-1,1):
            for z in(1.1,1.28,1.46):box((s*1.1-.02,-1.45,z),(s*1.1+.02,3.25,z+.15),w)
            for y in(-1.4,.2,1.7,3.15):box((s*1.13-.025,y-.04,.95),(s*1.13+.025,y+.04,1.65),K)
        for y in(-1.45,3.23):
            for z in(1.1,1.28,1.46):box((-1.1,y-.02,z),(1.1,y+.02,z+.15),w)
    e=Exp();e.node('carro',n.o,extra=dict(rodas=[[s*.92,.46,y] for y in(-2.45,2.0) for s in(1,-1)],comp=[-3.35,3.28],larg=2.25,raio=.46));e.node('roda',wheel(.46,.3));e.save('caminhao')
def onibus():
    reset()
    with New() as n:
        P=paint();G=flat('vidroC',(.02,.025,.03),.05);K=flat('pretoC',(.02,.02,.022),.7);fx=flat('faixaC',(.05,.2,.5),.35);W=1.25
        o=box((-W,-5.6,.42),(W,5.6,3.05),P,bev=.14);bpy.context.view_layer.update();me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o);o=link(bpy.data.objects.new('bus',me));bpy.context.view_layer.update()
        for s in(-1,1):
            for i in range(8):box((s*(W-.01),-4.45+i*1.22,1.55),(s*(W+.012),-4.45+i*1.22+1.12,2.5),G)
            box((s*(W-.01),-5.45,.95),(s*(W+.008),5.45,1.25),fx);lamp(o,s*.92,.85,-8,.34,.2,flat('farolC',(.95,.95,.9),.08),1);lamp(o,s*1.0,1.1,8,.2,.5,flat('lanternaC',(.55,.01,.01),.2),-1)
            for y in(-3.4,3.0):lathe([(0,0),(.56,0)],K,24,Matrix.Translation((s*(W+.006),y,.5))@Matrix.Rotation(math.pi/2,4,'Y'))
            tube([(s*1.1,-5.6,2.6),(s*1.45,-5.85,2.55)],.02,K);box((s*1.38,-5.92,2.05),(s*1.55,-5.84,2.6),K)
        for y in(-4.9,-.2):box((-W-.014,y-.0,.55),(-W+.01,y+1.0,2.5),G)
        box((-1.1,-5.615,1.3),(1.1,-5.59,2.5),G);box((-.85,-5.62,2.58),(.85,-5.59,2.88),K);box((-.95,5.59,1.6),(.95,5.61,2.5),G);box((-1.15,-5.64,.45),(1.15,-5.55,.68),K);box((-1.15,5.55,.45),(1.15,5.64,.7),K)
        box((-.7,-1.8,3.05),(.7,.6,3.28),P,bev=.08)
    e=Exp();e.node('carro',n.o,extra=dict(rodas=[[s*1.14,.48,y] for y in(-3.4,3.0) for s in(1,-1)],comp=[-5.65,5.65],larg=2.55,raio=.48));e.node('roda',wheel(.48,.28));e.save('onibus')
A_=dict(hatch=hatch,sedan=sedan,suv=suv,pickup=pickup,furgao=furgao,caminhao=caminhao,onibus=onibus)
if __name__=='__main__':
    for k in sys.argv[1:]:A_[k]()
