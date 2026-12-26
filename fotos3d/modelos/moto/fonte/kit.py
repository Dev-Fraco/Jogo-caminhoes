import bpy,bmesh,math,numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from scipy.interpolate import RBFInterpolator,CubicSpline
from shapely.geometry import Polygon,LineString,Point,MultiPolygon
from shapely.ops import unary_union
import shapely
K=316.;R=96/K
def P(x,y,w=0):return ((x-227)/K,(1172-y)/K,w/K)     # pixels da foto -> metros (frente, cima, direita)
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS={}
def mat(n,c,metal=0,rough=.5,emit=0,bump=None,decal=False,coat=0):MATS[n]=dict(c=c,metal=metal,rough=rough,emit=emit,bump=bump,decal=decal,coat=coat)
def getmat(n):
    m=bpy.data.materials.get(n)
    if not m:m=bpy.data.materials.new(n);m['nome']=n
    return m
OBJ=[]
def mesh(n,V,F,m,part,ang=35,mirror=False,sub=0,crease=None,bevel=0,seg=2,uv=None,closed=True,mats=None):
    """V em (frente, cima, direita). crease: lista de (i,j,peso)"""
    V=np.asarray(V,float);me=bpy.data.meshes.new(n);me.from_pydata([(v[0],-v[2],v[1]) for v in V],[],[list(map(int,f)) for f in F]);me.update();me.validate()
    b=bmesh.new();b.from_mesh(me);bmesh.ops.remove_doubles(b,verts=b.verts,dist=1e-6) if not crease and uv is None and not mats else None
    if closed:bmesh.ops.recalc_face_normals(b,faces=b.faces)
    if crease:
        b.verts.ensure_lookup_table();l=b.edges.layers.float.get('crease_edge') or b.edges.layers.float.new('crease_edge')
        for i,j,w in crease:
            e=b.edges.get((b.verts[i],b.verts[j]))
            if e:e[l]=w
    if uv is not None:
        u=b.loops.layers.uv.new('uvp');b.verts.ensure_lookup_table()
        for f,tr in zip(b.faces,F):
            for lp in f.loops:lp[u].uv=uv[lp.vert.index]
    b.to_mesh(me);b.free();o=bpy.data.objects.new(n,me);bpy.context.collection.objects.link(o);o['part']=part
    for x in (mats[0] if mats else [m]):me.materials.append(getmat(x))
    if mats:
        for p,i in zip(me.polygons,mats[1]):p.material_index=i
    for p in me.polygons:p.use_smooth=True
    if mirror:q=o.modifiers.new('m','MIRROR');q.use_axis=(False,True,False);q.merge_threshold=1e-5;q.use_clip=True
    if sub:q=o.modifiers.new('s','SUBSURF');q.levels=q.render_levels=sub
    if bevel:q=o.modifiers.new('b','BEVEL');q.width=bevel/K;q.segments=seg;q.limit_method='ANGLE';q.angle_limit=math.radians(40);q.harden_normals=False
    o['ang']=ang;OBJ.append(o);return o
def smoothpoly(pts,r=0):
    p=Polygon(pts).buffer(0)
    if p.geom_type=='MultiPolygon':p=max(p.geoms,key=lambda g:g.area)
    if r:p=p.buffer(-r,quad_segs=6).buffer(2*r,quad_segs=6).buffer(-r,quad_segs=6)
    if p.geom_type=='MultiPolygon':p=max(p.geoms,key=lambda g:g.area)
    return p
def ring(p,sp):
    c=np.array(p.coords)[:-1];o=[]
    for a,b in zip(c,np.roll(c,-1,0)):
        n=max(1,int(round(np.linalg.norm(b-a)/sp)));o+=[a+(b-a)*i/n for i in range(n)]
    o=np.array(o);k=[0]
    for i in range(1,len(o)):
        if np.linalg.norm(o[i]-o[k[-1]])>.15*min(sp,1.5):k.append(i)
    return o[k]
def side(x,y,h):return P(x,y,h)
def cdt(poly,rings,lines,pts):
    V=[];E=[]
    for r in rings:
        n=len(V);V+=list(map(tuple,r));E+=[(n+i,n+(i+1)%len(r)) for i in range(len(r))]
    for l in lines:
        if len(l)<2:continue
        n=len(V);V+=list(map(tuple,l));E+=[(n+i,n+i+1) for i in range(len(l)-1)]
    V+=list(map(tuple,pts));o=delaunay_2d_cdt([Vector(v) for v in V],E,[],0,1e-4);W=np.array([tuple(v) for v in o[0]]);T=np.array([list(f) for f in o[2]]);c=W[T].mean(1);ok=shapely.contains_xy(poly,c[:,0],c[:,1]);return W,T[ok]
def relief(n,out,base,m,part,ridges=(),pits=(),th=8,roll=(4,2.5),sp=4.5,r=1.2,holes=(),mirror=True,to=side,sgn=1,ang=38,smooth=0,back=None):
    """Painel esculpido: contorno da foto, largura por pontos de controle, vincos (linha,altura,raio) e rebaixos (poligono,fundo,borda)."""
    p=smoothpoly(out,r)
    for h in holes:p=p.difference(smoothpoly(h,min(r,1)))
    base=np.asarray(base,float);f=RBFInterpolator(base[:,:2],base[:,2],kernel='thin_plate_spline',smoothing=smooth,degree=1) if len(base)>3 else (lambda q:np.full(len(q),base[0,2]))
    rr,rh=roll;rings=[ring(p.exterior,sp)]+[ring(i,sp) for i in p.interiors];n0=[len(x) for x in rings];lines=[]
    for d in(rr*.3,rr):
        q=p.buffer(-d)
        for g in(q.geoms if hasattr(q,'geoms') else [q]):
            if g.is_empty:continue
            for e in [g.exterior,*g.interiors]:
                c=ring(e,sp);
                if len(c)>2:lines.append(np.vstack([c,c[:1]]))
    core=p.buffer(-rr*1.15)
    R_=[(LineString(l),h,q) for l,h,q in ridges]
    for l,h,q in R_:
        g=l.intersection(core)
        for s in(g.geoms if hasattr(g,'geoms') else [g]):
            if s.geom_type=='LineString' and s.length>sp:k=int(s.length/sp)+1;lines.append([s.interpolate(i/k,normalized=True).coords[0] for i in range(k+1)])
    Q=[(smoothpoly(a,.8),d,q) for a,d,q in pits]
    for a,d,q in Q:
        for s in(a,a.buffer(-q)):
            for g in(s.geoms if hasattr(s,'geoms') else [s]):
                g=g.intersection(core)
                if g.geom_type=='Polygon' and not g.is_empty:c=ring(g.exterior,sp);lines.append(np.vstack([c,c[:1]]))
    x0,y0,x1,y1=p.bounds;G=[(x0+(i+(j%2)*.5)*sp,y0+j*sp*.87) for j in range(int((y1-y0)/sp/.87)+2) for i in range(int((x1-x0)/sp)+2)]
    al=shapely.union_all([LineString(l) for l in lines if len(l)>1]) if lines else Point(1e6,1e6);G=[g for g in G if core.contains(Point(g)) and al.distance(Point(g))>sp*.45]
    V,T=cdt(p,rings,lines,G);pt=shapely.points(V);h=f(V);de=shapely.distance(p.boundary,pt);t=np.clip(1-de/rr,0,1);h=h-rh*(1-np.sqrt(np.clip(1-t*t,0,1)))
    for l,a,q in R_:h=h+a*np.clip(1-shapely.distance(l,pt)/q,0,1)
    for a,d,q in Q:h=h-d*np.clip(shapely.distance(a.boundary,pt)/q,0,1)*shapely.covers(a,pt)
    # costas: mesma borda, recuada
    bs=set();E={}
    for t_ in T:
        for i in range(3):a,b=t_[i],t_[(i+1)%3];E[(a,b)]=1
    be=[(a,b) for a,b in E if (b,a) not in E];idx=sorted({i for e in be for i in e});mp={i:len(V)+k for k,i in enumerate(idx)}
    VV=np.vstack([np.c_[V,h*sgn],np.c_[V[idx],(h[idx]-th)*sgn]]);F=[list(t_) for t_ in T]+[[b,a,mp[a],mp[b]] for a,b in be]
    bp=[]; # tampa de tras com triangulos so da borda
    V2,T2=cdt(p,[],[[V[a],V[b]] for a,b in be],[]);from scipy.spatial import cKDTree
    d,j=cKDTree(V[idx]).query(V2)
    if d.max()<.05:F+=[[len(V)+j[t_[2]],len(V)+j[t_[1]],len(V)+j[t_[0]]] for t_ in T2]
    return mesh(n,[to(*v) for v in VV],F,m,part,ang,mirror,mats=([m,back],[0]*len(T)+[1]*(len(F)-len(T))) if back else None)
def slab(n,out,w0,w1,m,part,holes=(),bevel=1,r=1,mirror=True,to=side,sp=3,ang=35,poly=None):
    p=poly if poly is not None else smoothpoly(out,r)
    for h in holes:p=p.difference(Polygon(h) if not hasattr(h,'area') else h)
    p=p.simplify(.08);rs=[ring(p.exterior,1e9)]+[ring(i,1e9) for i in p.interiors];V,T=cdt(p,rs,[],[]);N=len(V);E={(t[i],t[(i+1)%3]) for t in T for i in range(3)};be=[(a,b) for a,b in E if (b,a) not in E];w=lambda q,v:q(*v) if callable(q) else q
    VV=[(*v,w(w1,v)) for v in V]+[(*v,w(w0,v)) for v in V];F=[list(t) for t in T]+[[N+t[2],N+t[1],N+t[0]] for t in T]+[[b,a,a+N,b+N] for a,b in be]
    return mesh(n,[to(*v) for v in VV],F,m,part,ang,mirror,bevel=bevel)
def gridf(nr,k,closeu=True,cap=True):
    F=[]
    for i in range(nr-1):
        for j in range(k if closeu else k-1):a,b=i*k+j,i*k+(j+1)%k;F.append([a,b,b+k,a+k])
    if cap:F+=[list(range(k))[::-1],[(nr-1)*k+j for j in range(k)]]
    return F
def curve(pts,n):
    p=np.asarray(pts,float);t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))];return CubicSpline(t,p)(np.linspace(0,t[-1],n))
def tube(n,path,r,m,part,k=10,mirror=False,ang=50,smooth=0,uvs=False,flat=1):
    """path em pixels (x,y,w), r em pixels"""
    p=curve(path,smooth) if smooth else np.asarray(path,float);r=np.interp(np.linspace(0,1,len(p)),np.linspace(0,1,len(np.atleast_1d(r))),np.atleast_1d(r));T=np.gradient(p,axis=0);T/=np.linalg.norm(T,axis=1)[:,None];a=np.cross(T[0],[0,0,1]);a=np.cross(T[0],[1,0,0]) if np.linalg.norm(a)<.2 else a;V=[]
    for i in range(len(p)):
        a=a-T[i]*(a@T[i]);a/=np.linalg.norm(a);b=np.cross(T[i],a)
        V+=[P(*(p[i]+r[i]*(math.cos(q)*a*flat+math.sin(q)*b))) for q in 2*np.pi*np.arange(k)/k]
    return mesh(n,V,gridf(len(p),k),m,part,ang,mirror)
def lathe(n,c,prof,m,part,k=32,closed=False,ang=30,mirror=False,ax=(0,0,1),uv=False,mats=None):
    """prof: (raio, ao longo do eixo) em pixels; c em pixels"""
    ax=np.array([ax[0],-ax[1],ax[2]],float);ax/=np.linalg.norm(ax);a=np.cross(ax,[0,1,0]);a=np.cross(ax,[1,0,0]) if np.linalg.norm(a)<.2 else a;a/=np.linalg.norm(a);b=np.cross(ax,a);c0=np.array(P(*c));V=[]
    for r,z in prof:V+=[c0+(ax*z+r*(math.cos(q)*a+math.sin(q)*b))/K for q in 2*np.pi*np.arange(k)/k]
    F=gridf(len(prof),k,cap=not closed)
    if closed:F+=[[(len(prof)-1)*k+j,(len(prof)-1)*k+(j+1)%k,(j+1)%k,j] for j in range(k)]
    if mats:mm=(mats[0],[mats[1][i] for i in range(len(prof)-1) for _ in range(k)]+[mats[1][-1]]*(k if closed else 2))
    return mesh(n,V,F,m,part,ang,mirror,mats=mm if mats else None)
def loft(n,secs,m,part,k=20,mirror=False,ang=45,ax=0):
    """secs: (x, y_cima, y_baixo, meia largura, expoente[, centro w])"""
    V=[]
    for s in secs:
        x,y1,y0,w,e=s[:5];z=s[5] if len(s)>5 else 0
        for j in range(k):
            a=2*np.pi*(j+.5)/k;c,q=math.cos(a),math.sin(a);V.append(P(x,(y0+y1)/2-math.copysign(abs(q)**(2/e),q)*(y0-y1)/2,z+math.copysign(abs(c)**(2/e),c)*w))
    return mesh(n,V,gridf(len(secs),k),m,part,ang,mirror)
def cage(n,rows,mats,m,part,creases,sub=2,th=0,ang=36):
    """Malha de controle: rows[l][c]=(x,y,w) ou None. Espelhada; w=0 fica no centro. mats: material por faixa."""
    V=[];I={}
    for l,r in enumerate(rows):
        for c,v in enumerate(r):
            if v is not None:I[l,c]=len(V);V.append(P(*v))
    F=[];M=[];names=sorted(set(mats));nc=max(len(r) for r in rows)
    for l in range(len(rows)-1):
        for c in range(nc-1):
            q=[I.get(k) for k in((l,c),(l,c+1),(l+1,c+1),(l+1,c))]
            if None not in q:F.append(q[::-1]);M.append(names.index(mats[l]))
    C=[]
    for key,w in creases.items():
        kind,i=key[:2]
        for a in range(key[2] if len(key)>2 else 0,40):
            e=((i,a),(i,a+1)) if kind=='l' else ((a,i),(a+1,i))
            if e[0] in I and e[1] in I:C.append((I[e[0]],I[e[1]],w))
    o=mesh(n,V,F,m,part,ang,True,sub,C,closed=False,mats=(names,M))
    return o
def bolt(x,y,w,m,part,r=2,h=1.4,sgn=1,mirror=False):
    lathe('bolt',(x,y,w),[(r*1.25,0),(r*1.25,sgn*h*.35),(r*.95,sgn*h*.45),(r*.95,sgn*h),(r*.75,sgn*h*1.15),(r*.45,sgn*h*1.15),(r*.4,sgn*h*.6)],m,part,k=10,mirror=mirror,ang=25)
def capsule(lines,holes=()):
    g=unary_union([LineString(l).buffer(b) for l,b in lines]+[]);return g.difference(unary_union([Point(p).buffer(r) for p,r in holes])) if holes else g
