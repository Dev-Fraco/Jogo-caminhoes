"""Gerador de carros: casca com espessura, cabine oca, vidros recortados, interior e versao simples para longe.
Eixos do Blender: frente em -y, motorista em +x, z para cima."""
from exp import *
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt,normal
V2=lambda p:Vector((p[0],p[1]))
def mt(n):
    return {'lataria':lambda:flat('lataria',(.8,.8,.8),.3,.1),'vidro':lambda:flat('vidroC',(.02,.025,.03),.05),'preto':lambda:flat('pretoC',(.022,.022,.024),.7),'plast':lambda:flat('plasticoC',(.045,.046,.05),.62),'farol':lambda:flat('farolC',(.93,.94,.92),.06),'refl':lambda:flat('cromoC',(.72,.73,.75),.16,.95),'lant':lambda:flat('lanternaC',(.5,.012,.012),.15),'pisca':lambda:flat('piscaC',(.85,.32,.03),.15),'re':lambda:flat('reC',(.8,.8,.78),.15),'placa':lambda:flat('placaC',(.8,.81,.83),.5),'forro':lambda:flat('forroC',(.13,.13,.135),.92),'claro':lambda:flat('forro2C',(.36,.35,.33),.95),'banco':lambda:flat('bancoC',(.075,.078,.085),.95),'banco2':lambda:flat('banco2C',(.2,.21,.23),.95),'tela':lambda:flat('telaC',(.02,.05,.07),.1),'aro':lambda:flat('aroC',(.52,.53,.55),.33,.75),'aroE':lambda:flat('aroEC',(.12,.12,.125),.45,.5),'pneu':lambda:flat('pneuC',(.024,.024,.026),.92),'disco':lambda:flat('discoC',(.3,.29,.28),.4,.8),'azul':lambda:flat('tarjaC',(.02,.09,.4),.5)}[n]()
def tab(t,y,sig=0):
    x=np.array([p[0] for p in t],float);v=np.array([p[1] for p in t],float);y=np.asarray(y,float)
    if not sig:return np.interp(y,x,v)
    o=np.linspace(-2.2,2.2,13);w=np.exp(-o*o/2);w/=w.sum();return sum(a*np.interp(np.clip(y+q*sig,x[0],x[-1]),x,v) for a,q in zip(w,o))
SEC=[(0,.90),(.07,.955),(.2,.985),(.42,1),(.62,.998),(.8,.985),(.93,.965),(1,.935)]
class Carro:
    def __init__(s,**k):
        s.sig=.05;s.crown=.045;s.tw=.76;s.sec=SEC;s.nose=[(0,0),(2,0)];s.tail=[(0,0),(2,0)];s.zb=.2;s.quina=.055;s.__dict__.update(k);s.y0=-s.L/2;s.y1=s.L/2
    def ring(s,y,nl=11,ng=6,nr=7,inset=0,floor=None):
        hw=float(tab(s.hw,y,s.sig))*s.W/2-inset;zt=float(tab(s.top,y,s.sig))-inset*.9;zc=float(tab(s.belt,y,s.sig));zc=min(zc,zt-.012);zb=float(tab(s.zbt,y,s.sig)) if hasattr(s,'zbt') else s.zb
        if floor is not None:zb=floor
        tw=float(tab(s.tw,y,s.sig)) if isinstance(s.tw,list) else s.tw;P=[]
        for t in np.linspace(0,1,nl):P.append((hw*float(tab(s.sec,t,.035)),zb+(zc-zb)*t))
        xb=P[-1][0];xt=max(.05,s.W/2*float(tab(s.hw,y,s.sig))*tw-inset);ze=zt-s.crown;q=min(s.quina,(ze-zc)*.45) if ze>zc else 0
        for t in np.linspace(0,1,ng+1)[1:]:P.append((xb+(xt-xb)*t+.022*math.sin(math.pi*t)*(1 if ze-zc>.2 else .3),zc+(ze-zc)*t if ze>zc else zc+(zt-.004-zc)*t*.6))
        x0,z0=P[-1]
        for t in np.linspace(0,1,nr+1)[1:-1]:
            a=t*math.pi/2;P.append((x0*(1-t)**.92 if True else 0,z0+(zt-z0)*(1-(1-t)**2.4)))
        P.append((0,zt));return P
    def casca(s,ny=64,nl=11,ng=6,nr=7,nx=8):
        # mais estacoes nas pontas
        t=np.linspace(0,1,ny);e=.5-.5*np.cos(math.pi*t);ys=s.y0+(s.y1-s.y0)*(.55*t+.45*e);ys=np.unique(np.concatenate([ys,[q for q in getattr(s,'cortes',[])]]))
        bm=bmesh.new();R=[]
        def mv(x,y,z):
            wf=max(0,1-(y-s.y0)/.42);wr=max(0,1-(s.y1-y)/.42);sm=lambda w:w*w*(3-2*w);return (x,y+sm(wf)*float(tab(s.nose,z,.02))+sm(wr)*float(tab(s.tail,z,.02)),z)
        for y in ys:
            P=s.ring(float(y),nl,ng,nr);E=[bm.verts.new(mv(x,y,z)) for x,z in P];D=[bm.verts.new(mv(-x,y,z)) for x,z in P[:-1]];R.append((E,D+[E[-1]],P))
        n=len(R[0][0])
        for (a,b,_),(c,d,_2) in zip(R,R[1:]):
            for k in range(n-1):bm.faces.new((a[k],c[k],c[k+1],a[k+1]));bm.faces.new((b[k],b[k+1],d[k+1],d[k]))
            bm.faces.new((a[0],b[0],d[0],c[0]))
        for (a,b,P),fl in((R[0],1),(R[-1],-1)):
            y=s.y0 if fl>0 else s.y1;prev=None
            for k in range(n):
                if k==n-1:row=[a[k]]
                else:row=[b[k]]+[bm.verts.new(mv(-P[k][0]+2*P[k][0]*i/nx,y,P[k][1])) for i in range(1,nx)]+[a[k]]
                if prev:
                    if len(row)==1:
                        for i in range(nx):bm.faces.new((prev[i],prev[i+1],row[0])[::fl])
                    else:
                        for i in range(nx):bm.faces.new((prev[i],prev[i+1],row[i+1],row[i])[::fl])
                prev=row
        # fundo ja fechado por quads; costura da base das tampas
        for (a,b,P),fl in((R[0],1),(R[-1],-1)):pass
        bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0);bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        me=bpy.data.meshes.new('casca');bm.to_mesh(me);bm.free();me.materials.append(mt('lataria'));me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));o=link(bpy.data.objects.new('casca',me));return o
def prisma(pts,eixo,a,b,mat):
    """solido a partir de poligono 2D. eixo 'x': pts=(y,z) ; eixo 'y': pts=(x,z); 'z': (x,y)"""
    f=dict(x=lambda p,q:(q,p[0],p[1]),y=lambda p,q:(p[0],q,p[1]),z=lambda p,q:(p[0],p[1],q))[eixo];n=len(pts);v=[f(p,a) for p in pts]+[f(p,b) for p in pts];F=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,n+i,n+(i+1)%n,(i+1)%n) for i in range(n)]
    o=mesh('prisma',v,F,mat);bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(o.data);bm.free();return o
def arred(pts,r=.03,n=3):
    """arredonda quinas do poligono"""
    o=[];m=len(pts)
    for i in range(m):
        p=V2(pts[i]);a=V2(pts[i-1])-p;b=V2(pts[(i+1)%m])-p;q=min(r,a.length*.45,b.length*.45);A=p+a.normalized()*q;B=p+b.normalized()*q
        for t in np.linspace(0,1,n+1):o.append(tuple(A*(1-t)**2+p*2*t*(1-t)+B*t*t))
    return o
def menos(o,c):
    q=o.modifiers.new('b','BOOLEAN');q.object=c;q.operation='DIFFERENCE';q.solver='EXACT';q.material_mode='TRANSFER';bpy.context.view_layer.update()
    n=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o);bpy.data.objects.remove(c);return link(bpy.data.objects.new('corpo',n))
class Sup:
    """superficie original para projetar pecas"""
    def __init__(s,o):
        me=o.data;s.v=[v.co.copy() for v in me.vertices];s.n=[v.normal.copy() for v in me.vertices];me.calc_loop_triangles();s.t=[tuple(t.vertices) for t in me.loop_triangles];s.b=BVHTree.FromPolygons(s.v,s.t)
    def nor(s,p,i):
        a,b,c=s.t[i];A,B,C=s.v[a],s.v[b],s.v[c];n=(B-A).cross(C-A);d=n.length_squared or 1;u=(C-B).cross(p-B).dot(n)/d;v=(A-C).cross(p-C).dot(n)/d;return (s.n[a]*u+s.n[b]*v+s.n[c]*(1-u-v)).normalized()
    def raio(s,o,d):
        p,n,i,_=s.b.ray_cast(Vector(o),Vector(d))
        return (p,s.nor(p,i)) if p else None
def malha(pts,passo):
    P=[];n=len(pts)
    for i in range(n):
        a,b=V2(pts[i]),V2(pts[(i+1)%n]);k=max(1,int((b-a).length/passo+.5));P+=[a+(b-a)*t/k for t in range(k)]
    nb=len(P);xs=[p.x for p in P];ys=[p.y for p in P]
    def dentro(q):
        c=False
        for i in range(nb):
            a,b=P[i],P[i-1]
            if (a.y>q.y)!=(b.y>q.y) and q.x<(b.x-a.x)*(q.y-a.y)/(b.y-a.y)+a.x:c=not c
        return c
    Q=list(P)
    for x in np.arange(min(xs)+passo*.5,max(xs),passo):
        for y in np.arange(min(ys)+passo*.5,max(ys),passo):
            q=Vector((x,y))
            if dentro(q) and min((q-p).length for p in P)>passo*.45:Q.append(q)
    v,e,f,*_=delaunay_2d_cdt(Q,[(i,(i+1)%nb) for i in range(nb)],[],1,1e-6);return v,f,nb
def pele(S,pts,lado,mat,off=.004,passo=.07,saia=.015,rec=.2):
    """peca que acompanha a lataria. lado: 'f' frente, 't' tras (pts x,z); 'e' +x, 'd' -x (pts y,z)"""
    v,f,nb=malha(pts,passo);O={'f':lambda p:((p.x,-5,p.y),(0,1,0)),'t':lambda p:((p.x,5,p.y),(0,-1,0)),'e':lambda p:((3,p.x,p.y),(-1,0,0)),'d':lambda p:((-3,p.x,p.y),(1,0,0)),'c':lambda p:((p.x,p.y,4),(0,0,-1))}[lado];D=Vector(O(v[0])[1]);A=[];N=[];ult=None
    for p in v:
        h=S.raio(*O(p));
        if h is None:h=ult or (Vector(O(p)[0]),-D)
        ult=h;A.append(h[0]+h[1]*off);N.append(h[1])
    if lado in 'ft':
        rec=max(rec,.45) if lado=='f' else rec;g=1 if lado=='f' else -1;m=min(p.y*g for p in A)
        for p in A:
            if p.y*g>m+rec:p.y=g*(m+rec)
    F=[]
    for t in f:
        t=list(t);n=normal([A[i] for i in t]) if len(t)>2 else D
        F.append(tuple(t if n.dot(D)<0 else t[::-1]))
    if saia:
        cnt={}
        for t in F:
            for a,b in zip(t,t[1:]+t[:1]):cnt[(a,b)]=1
        for (a,b) in [k for k in cnt if (k[1],k[0]) not in cnt]:
            i=len(A);A+= [A[a]-N[a]*saia,A[b]-N[b]*saia];N+=[N[a],N[b]];F.append((b,a,i,i+1))
    o=mesh('pele',[tuple(p) for p in A],F,mat,True);sm=o.data;sm.normals_split_custom_set_from_vertices([tuple(q) for q in N]) if False else None;return o
def espelha(p):return [(-x,z) for x,z in p][::-1]
def par(S,pts,lado,mat,**k):
    if lado in 'ft':return pele(S,pts,lado,mat,**k),pele(S,espelha(pts),lado,mat,**k)
    return pele(S,pts,'e',mat,**k),pele(S,pts,'d',mat,**k)
def risco(S,pts,r=.0035,mat=None,lados='ed',passo=.06):
    for l in lados:
        s=1 if l=='e' else -1;q=[]
        for (y0,z0),(y1,z1) in zip(pts,pts[1:]):
            n=max(1,int(math.hypot(y1-y0,z1-z0)/passo))
            for i in range(n+1):
                h=S.raio((s*3,y0+(y1-y0)*i/n,z0+(z1-z0)*i/n),(-s,0,0))
                if h and abs(h[0].x)>.3:q.append(tuple(h[0]))
        if len(q)>1:tube(q,r,mat or mt('preto'),res=1)
def disco(c,r,mat,eixo='y',prof=.012,n=20,s=-1):
    R=Matrix.Translation(c)@(Matrix.Rotation(math.pi/2,4,'X') if eixo=='y' else Matrix.Rotation(-math.pi/2,4,'X') if eixo=='Y' else Matrix.Rotation(math.pi/2,4,'Y'));return lathe([(0,prof*-s*0+prof),(r*.9,prof),(r,0)] if s<0 else [(0,-prof),(r*.9,-prof),(r,0)],mat,n,R)
def texto(t,p,h,mat,tras=True,larg=None):
    c=bpy.data.curves.new('t','FONT');c.body=t;c.size=h;c.align_x='CENTER';c.extrude=.003;c.resolution_u=1;o=link(bpy.data.objects.new('t',c));o.rotation_euler=(math.pi/2,0,math.pi if tras else 0);o.location=p;bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));me.transform(o.matrix_world);bpy.data.objects.remove(o);me.materials.clear();me.materials.append(mat);me.polygons.foreach_set('material_index',[0]*len(me.polygons));return link(bpy.data.objects.new('t',me))
def roda(r,w,tipo='liga5',baixo=False):
    n=14 if baixo else 32;R=Matrix.Rotation(math.pi/2,4,'Y');a=w/2;ri=r*(.62 if r<.33 else .64);A=mt('aro');P=mt('pneu');K=mt('preto')
    with New() as N:
        if baixo:
            lathe([(ri,-a*.9),(r*.96,-a),(r,-a*.6),(r,a*.6),(r*.96,a),(ri,a*.9)],P,n,R);lathe([(0,a*.6),(ri*.35,a*.6),(ri,a*.86)],A,n,R);lathe([(ri,-a*.86),(ri*.35,-a*.6),(0,-a*.6)],A,n,R)
        else:
            lathe([(ri*.97,-a*.8),(ri*1.03,-a*.93),(r*.8,-a),(r*.93,-a*.97),(r*.985,-a*.8),(r,-a*.6),(r*1.0,-a*.42),(r*.985,-a*.4),(r*.985,-a*.32),(r,-a*.3),(r,a*.3),(r*.985,a*.32),(r*.985,a*.4),(r,a*.42),(r,a*.6),(r*.985,a*.8),(r*.93,a*.97),(r*.8,a),(ri*1.03,a*.93),(ri*.97,a*.8)],P,n,R)
            lathe([(ri*.98,-a*.86),(ri*.93,-a*.84),(ri*.9,-a*.3),(ri*.9,a*.3),(ri*.93,a*.84),(ri*.98,a*.86)],A,n,R);lathe([(0,-.01),(ri*.72,-.01),(ri*.72,.01),(0,.01)],mt('disco'),20,R)
            for s in(1,-1):
                X=lambda q:s*a*q
                if tipo=='calota':
                    lathe([(0,X(.72)),(ri*.2,X(.72)),(ri*.32,X(.64)),(ri*.86,X(.76)),(ri*.97,X(.86))][::s],A,n,R)
                    for i in range(8):
                        t=i*math.pi/4;box((X(.70),-ri*.07,ri*.5),(X(.80),ri*.07,ri*.8),K,Matrix.Rotation(t,4,'X'),bev=.006)
                elif tipo=='ferro':
                    lathe([(0,X(.45)),(ri*.24,X(.45)),(ri*.3,X(.3)),(ri*.62,X(.42)),(ri*.75,X(.3)),(ri*.95,X(.55))][::s],A,n,R)
                    for i in range(10):t=i*math.pi/5;box((X(.28),-ri*.055,ri*.66),(X(.45),ri*.055,ri*.82),K,Matrix.Rotation(t,4,'X'))
                    for i in range(5):t=i*2*math.pi/5;box((X(.42),-.009,ri*.36),(X(.55),.009,ri*.36+.018),mt('refl'),Matrix.Rotation(t,4,'X'))
                else:
                    m=int(tipo[4:]);lathe([(0,X(.68)),(ri*.17,X(.68)),(ri*.24,X(.55)),(ri*.24,X(.2))][::s],A,20,R)
                    for i in range(m):
                        t=i*2*math.pi/m;b1,b2=(.13,.085) if m<7 else (.075,.05)
                        v=[(X(.6),-ri*b1,ri*.15),(X(.6),ri*b1,ri*.15),(X(.8),ri*b2,ri*.94),(X(.8),-ri*b2,ri*.94),(X(.3),-ri*b1*1.2,ri*.15),(X(.3),ri*b1*1.2,ri*.15),(X(.45),ri*b2*1.4,ri*.94),(X(.45),-ri*b2*1.4,ri*.94)];o=mesh('raio',v,[(0,1,2,3),(0,3,7,4),(1,5,6,2),(4,7,6,5)] if s>0 else [(3,2,1,0),(4,7,3,0),(2,6,5,1),(5,6,7,4)],A,False,Matrix.Rotation(t,4,'X'))
                    disco((X(.7),0,0),ri*.11,mt('aroE'),'x',.004*s,12,1 if s>0 else 1)
    return N.o
def banco(x,y,z,w=.5,enc=.62,cor='banco',tras=False,cab=True):
    B=mt(cor);C=mt('banco2');k=.03
    box((x-w/2,y-.25,z),(x+w/2,y+.26,z+.15),B,bev=k);box((x-w/2+.06,y-.235,z+.05),(x+w/2-.06,y+.2,z+.162),C,bev=k)
    M=Matrix.Translation((x,y+.24,z+.1))@Matrix.Rotation(-.28 if not tras else -.32,4,'X');box((-w/2,-.05,0),(w/2,.09,enc),B,M,bev=k+.01);box((-w/2+.07,-.064,.05),(w/2-.07,.02,enc-.06),C,M,bev=k)
    for s in (() if not cab else (0,) if not tras else (-w*.3,w*.3)):
        box((s-.12,-.03,enc+.05),(s+.12,.06,enc+.2),B,M,bev=.03)
        for q in(-.05,.05):box((s+q-.006,.01,enc-.02),(s+q+.006,.025,enc+.07),mt('refl'),M)
def volante(r=.185):
    with New() as n:
        K=mt('plast');tube([(math.cos(t)*r,math.sin(t)*r,0) for t in np.linspace(0,2*math.pi,29)],.0145,K,res=2)
        lathe([(0,.022),(.05,.02),(.066,0),(.05,-.03),(0,-.03)],K,18)
        for t in(0,math.pi,-math.pi/2):box((.04,-.018,-.012),(r,.018,.006),K,Matrix.Rotation(t,4,'Z'),bev=.005)
        lathe([(0,.026),(.02,.025),(.022,.02)],mt('refl'),14)
    return n.o
def interior(C,yd,zd,ys,zs,atras=None,moderno=False,xm=.36,fundo=.3,enc=True):
    """yd: y do painel (face para o motorista), zd: altura do topo do painel, ys/zs: banco da frente"""
    w=C.W/2-.14;F=mt('plast');G=mt('forro')
    ze=min(zd,float(tab(C.top,yd-.18,C.sig))-.06)
    v=[];pf=[(yd-.42,ze-.02),(yd-.12,zd),(yd-.03,zd-.02),(yd,zd-.09),(yd-.03,zd-.2),(yd-.1,zd-.27),(yd-.12,zd-.42),(yd-.42,zd-.45)]
    o=prisma(arred(pf,.02,2),'x',-w,w,F);bevel=o
    box((xm-.17,yd-.12,zd-.03),(xm+.17,yd+.0,zd+.055),F,bev=.03);box((xm-.14,yd-.004,zd-.085),(xm+.14,yd+.006,zd+.035),mt('tela'))
    for q in(-.07,.07):disco((xm+q,yd+.008,zd-.028),.048,mt('claro'),'Y',.002,18);box((xm+q-.002,yd+.0095,zd-.028),(xm+q+.002,yd+.011,zd+.01),mt('lant'),Matrix.Identity(4))
    if moderno:box((-.13,yd-.01,zd-.19),(.13,yd+.012,zd-.03),mt('tela'),bev=.004)
    else:box((-.1,yd-.01,zd-.15),(.1,yd+.006,zd-.095),mt('tela'))
    for x in(-w+.1,-.2,.2,w-.09):box((x-.055,yd-.02,zd-.085),(x+.055,yd+.007,zd-.035),mt('preto'),bev=.006)
    for x in(-.06,0,.06):disco((x,yd-.005,zd-.225),.021,mt('preto'),'Y',.02,12)
    box((-.13,yd-.12,fundo),(.13,ys+.32,zs+.0),F,bev=.03);tube([(0,yd+.12,zs),(0,yd+.14,zs+.17)],.009,mt('refl'));lathe([(0,.026),(.02,.02),(.026,0),(.018,-.025),(0,-.03)],mt('plast'),12,Matrix.Translation((0,yd+.14,zs+.19)));tube([(.03,ys+.02,zs+.02),(.03,ys-.14,zs+.09)],.014,mt('plast'))
    for s in(-1,1):banco(s*xm,ys,zs)
    if atras is not None:banco(0,atras,zs+.0,C.W-.42,.55 if enc else .44,tras=True,cab=enc)
    for i,x in enumerate((xm-.13,xm,xm+.11)):box((x-.03,yd-.22,fundo+.08),(x+.03,yd-.2,fundo+.17),mt('preto'))
    tube([(xm,yd-.05,zd-.1),(xm,yd+.12,zd-.045)],.03,F);C.vol=(xm,yd+.13,zd-.045)
    hz=float(tab(C.top,yd+.28,C.sig));box((-.11,yd+.24,hz-.17),(.11,yd+.262,hz-.1),mt('plast'),bev=.008);box((-.1,yd+.262,hz-.165),(.1,yd+.265,hz-.105),mt('refl'))
    for s in(-1,1):
        y0,y1=yd+.02,ys+.55;x=s*(C.W/2*.955-.07);box((x-.025,y0,fundo+.18),(x+.025,y1,zs+.3),G,bev=.02);box((x-s*.055-.025,y0+.25,zs+.18),(x-s*.055+.025,y1-.2,zs+.225),F,bev=.015);box((x-s*.03-.006,y0+.2,zs+.27),(x-s*.03+.006,y0+.32,zs+.285),mt('refl'))
    C.olho=(xm,ys+.06,zs+.70)
def monta(nome,C,detalhe,dentro):
    """detalhe(S,C,alto) poe farois, grades etc."""
    reset();nodes={};out={}
    for alto in(True,False):
        with New() as n:
            o=C.casca(72,12,6,7,10) if alto else C.casca(26,6,2,3,4);S=Sup(o)
            for y in C.eixos:
                for s in(1,-1):
                    c=lathe([(0,-.17),(C.r+C.folga,-.17),(C.r+C.folga,.17),(0,.17)],mt('preto'),36 if alto else 14,Matrix.Translation((s*(C.W/2-.04),y,C.r+.012))@Matrix.Rotation(math.pi/2,4,'Y'),False);bx=bmesh.new();bx.from_mesh(c.data);bmesh.ops.remove_doubles(bx,verts=bx.verts,dist=1e-4);bmesh.ops.recalc_face_normals(bx,faces=bx.faces);bx.to_mesh(c.data);bx.free();o=menos(o,c)
            if getattr(C,'cacamba',None):x,a,b,z=C.cacamba;o=menos(o,prisma(arred([(-x,z),(x,z),(x,2.5),(-x,2.5)],.05,2),'y',a,b,mt('preto')))
            if alto:
                a,b=C.cabine;bm=bmesh.new();R=[]
                for y in np.linspace(a,b,26):
                    P=C.ring(float(y),7,5,5,.05,C.piso);P=[(x if k else P[0][0]*1.0,z) for k,(x,z) in enumerate(P)];R.append([bm.verts.new((x,y,z)) for x,z in P]+[bm.verts.new((-x,y,z)) for x,z in P[-2::-1]])
                m=len(R[0])
                for p,q in zip(R,R[1:]):
                    for k in range(m):bm.faces.new((p[k],p[(k+1)%m],q[(k+1)%m],q[k]))
                bm.faces.new(R[0]);bm.faces.new(R[-1][::-1]);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);me=bpy.data.meshes.new('cav');bm.to_mesh(me);bm.free();me.materials.append(mt('forro'));o=menos(o,link(bpy.data.objects.new('cav',me)))
                for g in C.janelas:
                    g=arred(g,.035,3)
                    for s in(1,-1):o=menos(o,prisma(g,'x',s*.28,s*2,mt('preto')))
                o=menos(o,prisma(arred(C.pb,.05,3),'y',-4,(a+b)/2,mt('preto')))
                if C.vt:o=menos(o,prisma(arred(C.vt,.05,3),'y',(a+b)/2,4,mt('preto')))
                # normais da lataria original: some com manchas do recorte
                me=o.data;me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));me.calc_loop_triangles();NL=[None]*len(me.loops)
                for p in me.polygons:
                    pint=me.materials[p.material_index].name.startswith('lataria')
                    for li in p.loop_indices:
                        q=p.normal
                        if pint:
                            h,_n,i,_d=S.b.find_nearest(me.vertices[me.loops[li].vertex_index].co)
                            if h:
                                k=S.nor(h,i)
                                if k.dot(p.normal)>.72:q=k
                        NL[li]=tuple(q)
                me.normals_split_custom_set(NL)
            else:
                for f in o.data.polygons:f.use_smooth=True
                o.modifiers.new('e','EDGE_SPLIT').split_angle=.8
            pv=.12 if alto else .14;of=-.012 if alto else .016
            for g in C.janelas:
                g2=arred(g,.035,3 if alto else 1);par(S,g2,'e',mt('vidro'),off=of,passo=pv,saia=0,rec=9)
                if alto:
                    for l in 'ed':
                        s=1 if l=='e' else -1;q=[S.raio((s*3,y,z),(-s,0,0)) for y,z in g2+g2[:1]];tube([tuple(h[0]) for h in q if h],.007,mt('preto'),res=1)
            for g,l in((C.pb,'f'),(C.vt,'t')):
                if not g:continue
                g2=arred(g,.05,3 if alto else 1);pele(S,g2,l,mt('vidro'),off=of,passo=pv,saia=0,rec=9)
                if alto:q=[S.raio((x,-5 if l=='f' else 5,z),(0,1 if l=='f' else -1,0)) for x,z in g2+g2[:1]];tube([tuple(h[0]) for h in q if h],.008,mt('preto'),res=1)
            detalhe(S,C,alto)
            for l,z,q in(('f',C.plz[0],-1),('t',C.plz[1],1)):
                h=S.raio((0,q*5,z),(0,-q,0));y=h[0].y+q*(.012+getattr(C,'plo',(0,0))[q>0]);box((-.2,y-.004,z-.065),(.2,y+.004,z+.065),mt('placa'))
                if alto:box((-.2,y-.0055,z+.04),(.2,y+.0055,z+.0655),mt('azul'));texto('ABC1D23',(0,y+q*.006,z-.05),.092,mt('preto'),q>0)
            if alto:
                for y in C.eixos:
                    R=C.r+C.folga+.003;m=17
                    for s in(1,-1):
                        v=[(s*x,y+math.cos(t)*R,C.r+.012+math.sin(t)*R) for x in(C.W/2-.215,C.W/2-.055) for t in np.linspace(-.35,math.pi+.35,m)];F=[(i,i+1,m+i+1,m+i) for i in range(m-1)];F+=[f[::-1] for f in F];F+=[tuple(range(m)),tuple(range(m-1,-1,-1))];mesh('caixa',v,F,mt('preto'))
                dentro(C)
                for y in C.eixos:tube([(-C.W/2+.2,y,C.r),(C.W/2-.2,y,C.r)],.035,mt('preto'))
                box((-C.W*.36,C.y0+.25,C.zb-.03),(C.W*.36,C.y1-.25,C.zb+.02),mt('preto'));tube([(C.W*.25,.3,C.zb),(C.W*.27,C.y1+.02,C.zb+.03)],.025,mt('disco'))
        nodes['carro' if alto else 'longe']=n.o
    e=Exp();e.node('carro',nodes['carro'],extra=dict(rodas=[[s*(C.W/2-C.lr/2-.035),C.r,y] for y in C.eixos for s in(1,-1)],comp=[C.y0,C.y1],larg=C.W,raio=C.r,olho=[C.olho[0],C.olho[2],-C.olho[1]],volante=[C.vol[0],C.vol[2],-C.vol[1]],alt=C.H))
    e.node('longe',nodes['longe']);e.node('roda',roda(C.r,C.lr,C.aro));e.node('rodaL',roda(C.r,C.lr,C.aro,True));e.node('volante',volante());e.save(nome)
# ---- pecas comuns
def portas(S,C,alto,L,fec=()):
    if not alto:return
    for d in L:risco(S,d)
    for y,z in fec:
        for s in(1,-1):
            h=S.raio((s*3,y,z),(-s,0,0));x=h[0].x;box((min(x-.012*s,x+.026*s),y-.085,z-.015),(max(x-.012*s,x+.026*s),y+.085,z+.018),mt(C.mac),bev=.008);box((min(x-.012*s,x+.004*s),y-.05,z-.03),(max(x-.012*s,x+.004*s),y+.05,z+.03),mt('preto'))
def espelhos(S,C,y,z,alto,cor='lataria',w=.17,hh=.12):
    for s in(1,-1):
        h=S.raio((s*3,y,z-.04),(-s,0,0));x=h[0].x
        box((min(x-.02*s,x+.06*s),y-.02,z-.03),(max(x-.02*s,x+.06*s),y+.03,z+.0),mt('preto'));box((min(x+s*.045,x+s*(.045+w)),y-.05,z-.03),(max(x+s*.045,x+s*(.045+w)),y+.05,z-.03+hh),mt(cor),bev=.028 if alto else 0,)
        if alto:a,b=x+s*.06,x+s*(.03+w);box((min(a,b),y+.05,z-.018),(max(a,b),y+.053,z-.042+hh),mt('refl'))
def farol(S,p,alto,redondos=(),lado='f'):
    par(S,p,lado,mt('preto'),off=.002,passo=.08,saia=.01)
    c=sum((V2(q) for q in p),Vector((0,0)))/len(p);q=[tuple(c+(V2(a)-c)*.93) for a in p];par(S,q,lado,mt('farol'),off=.007,passo=.06 if alto else .2)
    if alto:
        for x,z,r in redondos:
            for s in(1,-1):
                h=S.raio((s*x,-5,z),(0,1,0))
                if h:
                    R=Matrix.Translation(h[0]+h[1]*.0085)@h[1].to_track_quat('Z','Y').to_matrix().to_4x4();lathe([(r,0),(r*.86,.002),(r*.8,.0015),(r*.3,.0012),(r*.24,.004),(0,.005)][::-1],mt('refl'),20,R)
def grade(S,p,alto,n=4,lado='f',mat='preto',cr=None):
    pele(S,p,lado,mt('preto'),off=.003,passo=.12,saia=.01)
    if not alto:return
    z0=min(q[1] for q in p);z1=max(q[1] for q in p);P=[V2(q) for q in p]
    for i in range(1,n+1):
        z=z0+(z1-z0)*i/(n+1);xs=[]
        for a,b in zip(P,P[1:]+P[:1]):
            if (a.y>z)!=(b.y>z):xs.append(a.x+(b.x-a.x)*(z-a.y)/(b.y-a.y))
        if len(xs)>1:
            x=max(xs)*.985;q=[S.raio((t,-5 if lado=='f' else 5,z),(0,1 if lado=='f' else -1,0)) for t in np.linspace(-x,x,13)];tube([tuple(h[0]+h[1]*.005) for h in q if h],.006 if not cr else .011,mt(cr or 'plast'),res=1)
def simet(m):return m+[(-x,z) for x,z in m[::-1]]
def frisox(S,z,x,lado='f',mat='refl',r=.008,dz=0):
    s=-1 if lado=='f' else 1;q=[S.raio((t,5*s,z+dz*(t/x)**2),(0,-s,0)) for t in np.linspace(-x,x,17)];tube([tuple(h[0]+h[1]*.002) for h in q if h],r,mt(mat),res=1)
def arcos(S,C,mat='preto',r=.018,k=0):
    for y in C.eixos:
        for s in(1,-1):
            q=[]
            for t in np.linspace(-.15,math.pi+.15,19):
                R=C.r+C.folga+.004+k;h=S.raio((s*3,y+math.cos(t)*R,C.r+.012+math.sin(t)*R),(-s,0,0))
                if h and abs(h[0].x)>C.W*.35:q.append(tuple(h[0]))
            if len(q)>2:tube(q,r,mt(mat),res=1)
def limpadores(S,C,alto,y=None):
    if not alto:return
    z=min(q[1] for q in C.pb)
    for x0,x1 in((.55,.03),(-.02,-.52)):
        q=[]
        for t in np.linspace(0,1,7):
            h=S.raio((x0+(x1-x0)*t,-5,z+.022+.05*t),(0,1,0))
            if h:q.append(tuple(h[0]+h[1]*.012))
        tube(q,.006,mt('preto'),res=1)
