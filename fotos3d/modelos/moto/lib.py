import numpy as np, trimesh
from trimesh.visual.material import PBRMaterial
# x = para a frente, y = para cima, z = para a direita da moto. Metros. Eixo traseiro em x=0
def px(x,y): return ((x-227)/316,(1172-y)/316)
MAT={};HEX={}
def mat(n,c,metal=0,rough=.6,emit=None):
    HEX[n]=c;MAT[n]=PBRMaterial(name=n,baseColorFactor=[*[int(c[i:i+2],16) for i in (1,3,5)],255],metallicFactor=metal,roughnessFactor=rough,emissiveFactor=emit)
def srgb(c): return c
P={}
def add(part,m,V,F,smooth=None):
    P.setdefault(part,{}).setdefault(m,[]).append((np.asarray(V,float),np.asarray(F,int),smooth))
def both(part,m,V,F,smooth=None):
    V=np.asarray(V,float);F=np.asarray(F,int);add(part,m,V,F,smooth);W=V.copy();W[:,2]*=-1;add(part,m,W,F[:,::-1],smooth)
def grid(R,close_u=True,caps=True):
    R=np.asarray(R,float);n,k,_=R.shape;V=R.reshape(-1,3);F=[]
    for i in range(n-1):
        for j in range(k if close_u else k-1):
            a,b=i*k+j,i*k+(j+1)%k;F+=[[a,b,b+k],[a,b+k,a+k]]
    V=list(V)
    if caps:
        for i,s in((0,1),(n-1,-1)):
            c=len(V);V.append(R[i].mean(0))
            for j in range(k):
                a,b=i*k+j,i*k+(j+1)%k;F.append([c,b,a] if s>0 else [c,a,b])
    V=np.array(V);F=np.array(F);t=trimesh.Trimesh(V,F,process=False)
    if t.volume<0:F=F[:,::-1]
    return V,F
def loft(secs,k=16):
    """secs: (x, y_baixo, y_cima, meia_largura, expoente, desloc_largura_max -1..1)"""
    R=[]
    for s in secs:
        x,y0,y1,w,e=s[:5];b=s[5] if len(s)>5 else 0;r=[]
        for j in range(k):
            a=2*np.pi*j/k+np.pi/k;c,q=np.cos(a),np.sin(a);yy=np.sign(q)*abs(q)**(2/e);zz=np.sign(c)*abs(c)**(2/e)
            r.append([x,(y0+y1)/2+yy*(y1-y0)/2,zz*w*(1+b*yy)])
        R.append(r)
    return grid(R)
def tube(path,r,k=10):
    p=np.asarray(path,float);r=np.broadcast_to(r,len(p));T=np.gradient(p,axis=0);T/=np.linalg.norm(T,axis=1)[:,None];up=np.array([0,0,1.]) if abs(T[0][2])<.9 else np.array([1.,0,0]);R=[]
    for i in range(len(p)):
        a=np.cross(T[i],up);a/=np.linalg.norm(a);b=np.cross(T[i],a);R.append([p[i]+r[i]*(np.cos(q)*a+np.sin(q)*b) for q in 2*np.pi*np.arange(k)/k])
    return grid(R)
def curve(pts,n=12):
    from scipy.interpolate import CubicSpline
    p=np.asarray(pts,float);t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))];return CubicSpline(t,p)(np.linspace(0,t[-1],n))
def lathe(prof,k=40,c=(0,0),closed=True):
    """prof: (raio, z); gira em torno do eixo z"""
    R=[[[c[0]+r*np.cos(a),c[1]+r*np.sin(a),z] for a in 2*np.pi*np.arange(k)/k] for r,z in prof]
    if closed:R.append(R[0])
    return grid(R,caps=not closed)
def plate(poly,z0,z1,bevel=.006,curve_z=None):
    """painel: poligono (x,y) com espessura entre z0 e z1 e quina chanfrada. curve_z(x,y) soma na largura"""
    from shapely.geometry import Polygon
    g=Polygon(poly).buffer(0);
    if g.area<=0: raise ValueError
    pts=np.array(poly,float);a=np.sum(pts[:,0]*np.roll(pts[:,1],-1)-np.roll(pts[:,0],-1)*pts[:,1])
    if a<0:pts=pts[::-1]
    n=len(pts);d1=pts-np.roll(pts,1,0);d2=np.roll(pts,-1,0)-pts;nn=lambda d:np.c_[-d[:,1],d[:,0]]/np.linalg.norm(d,axis=1)[:,None];m=nn(d1)+nn(d2);m/=np.maximum(np.linalg.norm(m,axis=1)[:,None],1e-9);m/=np.clip((m*nn(d1)).sum(1),.45,1)[:,None]
    ins=pts+m*bevel;cz=curve_z or (lambda x,y:0)
    rings=[[(x,y,z0+cz(x,y)) for x,y in pts],[(x,y,z1-bevel+cz(x,y)) for x,y in pts],[(x,y,z1+cz(x,y)) for x,y in ins]]
    V=[p for r in rings for p in r];F=[]
    for i in range(2):
        for j in range(n):
            a,b=i*n+j,i*n+(j+1)%n;F+=[[a,b,b+n],[a,b+n,a+n]]
    import mapbox_earcut as ec
    T=ec.triangulate_float64(ins,np.array([n],np.uint32)).reshape(-1,3);F+=[[2*n+t[0],2*n+t[1],2*n+t[2]] for t in T];F+=[[t[2],t[1],t[0]] for t in T]
    V=np.array(V);F=np.array(F);t=trimesh.Trimesh(V,F,process=False)
    if t.volume<0:F=F[:,::-1]
    return V,F
def box(c,s,rot=0):
    b=trimesh.creation.box(s);b.apply_transform(trimesh.transformations.rotation_matrix(rot,[0,0,1]));b.apply_translation(c);return b.vertices,b.faces
def shade(V,F,deg):
    """normais: suaves entre faces parecidas, quina viva acima de deg"""
    V=np.asarray(V);t=trimesh.Trimesh(V,F,process=False);t.merge_vertices(digits_vertex=6);t.update_faces(t.nondegenerate_faces());V,F=t.vertices,t.faces;N=t.face_normals;A=t.area_faces;c=np.cos(np.radians(deg));by=[[] for _ in V]
    for f,(a,b,d) in enumerate(F):by[a].append(f);by[b].append(f);by[d].append(f)
    OV,ON,OF,key=[],[],[],{}
    for f,tri in enumerate(F):
        o=[]
        for v in tri:
            n=sum(N[g]*A[g] for g in by[v] if N[g]@N[f]>=c);n=n/(np.linalg.norm(n)+1e-12);k=(v,*np.round(n,3));
            if k not in key:key[k]=len(OV);OV.append(V[v]);ON.append(n)
            o.append(key[k])
        OF.append(o)
    return np.array(OV),np.array(ON),np.array(OF)
def export(path,pivots,parent):
    s=trimesh.Scene();tot=0
    for part,ms in P.items():
        pv=np.array(pivots.get(part,(0,0,0)),float);par=parent.get(part);T=np.eye(4);T[:3,3]=pv-np.array(pivots.get(par,(0,0,0)) if par else (0,0,0));
        s.graph.update(frame_from=par or 'world',frame_to=part,matrix=T)
        for m,L in ms.items():
            vs,ns,fs,o=[],[],[],0
            for V,F,d in L:
                v,n,f=shade(V,F,35 if d is None else d);vs.append(v);ns.append(n);fs.append(f+o);o+=len(v)
            v=np.vstack(vs)-pv;f=np.vstack(fs);t=trimesh.Trimesh(v,f,vertex_normals=np.vstack(ns),process=False);t.visual=trimesh.visual.TextureVisuals(material=MAT[m]);tot+=len(f)
            s.add_geometry(t,geom_name=f'{part}_{m}',node_name=f'{part}_{m}',parent_node_name=part)
    b=s.export(file_type='glb',include_normals=True);import json,struct
    n=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+n]);rest=b[20+n:]
    for m in j['materials']:  # o glTF guarda a cor em escala linear
        h=HEX[m['name']];m['pbrMetallicRoughness']['baseColorFactor']=[*[(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4) for v in (int(h[i:i+2],16)/255 for i in(1,3,5))],1];m['doubleSided']=False
    t=json.dumps(j,separators=(',',':')).encode();t+=b' '*(-len(t)%4);open(path,'wb').write(struct.pack('<4sII',b'glTF',2,20+len(t)+len(rest))+struct.pack('<I4s',len(t),b'JSON')+t+rest);print('triangulos',tot,'pecas',list(P))
