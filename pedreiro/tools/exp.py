import sys;sys.path.insert(0,'scripts')
from lib import *;from glb import *
OUT='/home/user/Jogo-caminhoes/pedreiro/public/m/'
class Exp:
    def __init__(s):s.G=GLB();s.m={};s.tri=0
    def mat(s,m,**k):
        n=m.name.split('.')[0]
        if n not in s.m:
            b=m.node_tree.nodes['Principled BSDF'];c=b.inputs['Base Color'].default_value
            if m.name in COL:c=COL[m.name]
            s.m[n]=s.G.mat(n,None,(*[float(q) for q in c[:3]],1),float(b.inputs['Roughness'].default_value),float(b.inputs['Metallic'].default_value))
        return s.m[n]
    def node(s,name,objs,pre=None,extra=None,uvs=1.0,keepuv=False):
        """junta objetos num no, um primitivo por material"""
        dg=bpy.context.evaluated_depsgraph_get();acc={}
        for o in objs:
            ev=o.evaluated_get(dg);me=bpy.data.meshes.new_from_object(ev,depsgraph=dg);me.transform((pre or Matrix())@o.matrix_world)
            mi=np.empty(len(me.polygons),int);me.polygons.foreach_get('material_index',mi);me.calc_loop_triangles();tp=np.empty(len(me.loop_triangles),int);me.loop_triangles.foreach_get('polygon_index',tp)
            P,N,U,I,_=tris(me)
            if not keepuv:
                a=np.abs(N).argmax(1);U=np.where((a==0)[:,None],P[:,[2,1]],np.where((a==1)[:,None],P[:,[0,2]],P[:,[0,1]]))*uvs
            for k in set(mi):
                J=I[mi[tp]==k]
                if not len(J):continue
                u,inv=np.unique(J,return_inverse=True);n=s.mat(me.materials[k]);L=acc.setdefault(n,[[],[],[],[],0])
                L[0].append(P[u]);L[1].append(N[u]);L[2].append(U[u].astype(np.float32));L[3].append(inv.reshape(-1,3)+L[4]);L[4]+=len(u)
        pr=[]
        for n,L in acc.items():
            P,N,U,I=[np.concatenate(x) for x in L[:4]];s.tri+=len(I);t=np.uint16 if L[4]<65536 else np.uint32
            pr.append(dict(attributes=dict(POSITION=s.G.acc(P.astype(np.float32),'VEC3',34962),NORMAL=s.G.acc(N.astype(np.float32),'VEC3',34962),TEXCOORD_0=s.G.acc(U,'VEC2',34962)),indices=s.G.acc(I.astype(t).ravel(),'SCALAR',34963),material=n))
        s.G.j['meshes'].append(dict(name=name,primitives=pr));d=dict(name=name,mesh=len(s.G.j['meshes'])-1)
        if extra:d['extras']=extra
        s.G.j['nodes'].append(d);s.G.j['scenes'][0]['nodes'].append(len(s.G.j['nodes'])-1)
    def save(s,n):s.G.save(OUT+n+'.glb');print('OK',n,s.tri,'tri',len(s.G.b)//1024,'KB')
COL={}
class New:
    def __enter__(s):s.p=set(bpy.data.objects);return s
    def __exit__(s,*a):bpy.context.view_layer.update();s.o=[o for o in bpy.data.objects if o not in s.p]
