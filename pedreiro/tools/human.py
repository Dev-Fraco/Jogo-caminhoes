import bpy,numpy as np,json,os
from mathutils import Matrix,Vector
S=os.path.abspath('.'); D=S+'/mh/x/usr/share/makehuman/data/'
def npz(p): return np.load(p,allow_pickle=True)
T=None
def cv(a): a=np.asarray(a,float); return np.stack([a[...,0],-a[...,2],a[...,1]],-1)*.1
class Human:
    def __init__(s,dark=.55,muscle=.6,age='young',g='male'):
        global T
        T=T or npz(D+'targets.npz')
        b=npz(D+'3dobjs/base.npz'); s.b=b; c=b['coord'].astype(float).copy()
        def add(n,w):
            k='targets/macrodetails/'+n
            v=T[k+'.vector'].astype(float); 
            if T[k+'.vector'].dtype.kind=='i': v=v*1e-3
            c[T[k+'.index']]+=v*w
        add(f'african-{g}-young',.5);add(f'caucasian-{g}-young',.5)
        add(f'universal-{g}-young-averagemuscle-averageweight',1-muscle);add(f'universal-{g}-young-maxmuscle-averageweight',muscle)
        s.c=c; s.dark=dark
        sk=json.load(open(D+'rigs/default.mhskel')); J={k:c[v].mean(0) for k,v in sk['joints'].items()}
        s.par={k:v['parent'] for k,v in sk['bones'].items()}
        s.H={k:cv(J[v['head']]) for k,v in sk['bones'].items()}; s.T={k:cv(J[v['tail']]) for k,v in sk['bones'].items()}
        s.names=list(s.par); s.ix={n:i for i,n in enumerate(s.names)}
        W=np.zeros((len(c),len(s.names)))
        for k,l in json.load(open(D+'rigs/default_weights.mhw'))['weights'].items():
            for i,w in l: W[int(i),s.ix[k]]=w
        t=W.sum(1); W[t==0,s.ix['root']]=1; s.W=W/W.sum(1,keepdims=True)
        s.G={n:Matrix() for n in s.names}
        s.kids={n:[m for m in s.names if s.isdesc(m,n)] for n in s.names}
        s.zmin=cv(c)[ (s.group('body')) ][:,2].min()
        s.dele=np.zeros(len(c),bool)
    def group(s,n):
        g=s.fg(n); m=np.zeros(len(s.b['coord']),bool); m[s.b['fvert'][g].ravel()]=True; return m
    def fg(s,n):
        st=b''.join(s.b['fgstr'].tolist()) if s.b['fgstr'].dtype.itemsize==1 else b''
        idx=list(s.b['fgidx'])+[len(s.b['fgstr'])]
        arr=[x.decode() if x else '\0' for x in s.b['fgstr'].tolist()]
        nm=[''.join(arr[idx[i]:idx[i+1]]).strip('\0') for i in range(len(idx)-1)]
        return s.b['group']==nm.index(n)
    def isdesc(s,m,n):
        while m:
            if m==n:return True
            m=s.par[m]
        return False
    def h(s,n): return s.G[n]@Vector(s.H[n])
    def t(s,n): return s.G[n]@Vector(s.T[n])
    def rot(s,n,R,p=None):
        p=p or s.h(n); M=Matrix.Translation(p)@R.to_4x4()@Matrix.Translation(-p)
        for m in s.kids[n]: s.G[m]=M@s.G[m]
    def rx(s,n,axis,deg): s.rot(n,Matrix.Rotation(np.radians(deg),3,Vector(axis)))
    def ik(s,a,b,c,target,pole):
        target=Vector(target);A=s.h(a);la=(s.h(b)-A).length;lb=(s.h(c)-s.h(b)).length
        d=target-A;L=min(d.length,(la+lb)*.998);u=d.normalized()
        x=(la*la-lb*lb+L*L)/(2*L);y=max(la*la-x*x,0)**.5
        p=Vector(pole);p=(p-u*p.dot(u)).normalized();E=A+u*x+p*y
        s.rot(a,(s.h(b)-A).rotation_difference(E-A).to_matrix())
        s.rot(b,(s.h(c)-s.h(b)).rotation_difference(A+u*L-s.h(b)).to_matrix())
    def basis(s,sd):
        k=(s.h('finger2-1.'+sd)-s.h('finger5-1.'+sd)).normalized()
        f=(s.h('finger3-1.'+sd)-s.h('wrist.'+sd)); f=(f-k*f.dot(k)).normalized()
        return Matrix((k,f,k.cross(f))).transposed()
    def hand(s,sd,knuckle,fwd):
        """knuckle: direcao mindinho->indicador; fwd: punho->dedos"""
        f=Vector(fwd).normalized();k=Vector(knuckle);k=(k-f*k.dot(f)).normalized()
        Q=Matrix((k,f,k.cross(f))).transposed(); R=Q@s.basis(sd).inverted()
        # torcao distribuida no antebraco
        ax=(s.h('wrist.'+sd)-s.h('lowerarm01.'+sd)).normalized();q=R.to_quaternion()
        tw=2*np.arctan2(Vector((q.x,q.y,q.z)).dot(ax),q.w); tw=(tw+np.pi)%(2*np.pi)-np.pi
        s.rot('lowerarm01.'+sd,Matrix.Rotation(tw*.3,3,ax));s.rot('lowerarm02.'+sd,Matrix.Rotation(tw*.45,3,ax))
        s.rot('wrist.'+sd,Q@s.basis(sd).inverted())
    def curl(s,sd,a=(60,70,45),thumb=(20,25,30),only=None):
        sg=1 if sd=='R' else -1
        for f in only or (2,3,4,5):
            for j in (1,2,3):
                k=(s.h('finger2-1.'+sd)-s.h('finger5-1.'+sd)).normalized()
                s.rot(f'finger{f}-{j}.{sd}',Matrix.Rotation(np.radians(a[j-1]*sg),3,k))
        B=s.basis(sd);f=B.col[1]
        for j in(1,2,3): s.rot(f'finger1-{j}.{sd}',Matrix.Rotation(np.radians(thumb[j-1]*sg),3,-f if j==1 else (B.col[0]*.5-f*.8).normalized()))
    def grip(s,sd,off=.03):
        """centro do cilindro empunhado"""
        B=s.basis(sd);c=(s.h('finger2-1.'+sd)+s.h('finger5-1.'+sd))/2
        n=B.col[2]*(-1 if sd=='R' else 1)*s.palm(sd)
        return c+n*off+B.col[1]*.008
    def palm(s,sd): return s.PS
    PS=-1
    def deform(s,v,W):
        G=np.array([np.array(s.G[n]) for n in s.names]);v4=np.c_[v,np.ones(len(v))]
        return np.einsum('vb,bij,vj->vi',W,G,v4)[:,:3]
    def mesh(s,name,v,F,FU,UV,mat,sub=1):
        me=bpy.data.meshes.new(name);faces=[];lo=[]
        for f,u in zip(F,FU):
            n=3 if f[3]==f[0] else 4; faces.append([int(i) for i in f[:n]]); lo+= [UV[i] for i in u[:n]]
        me.from_pydata([tuple(x) for x in v],[],faces)
        l=me.uv_layers.new();l.data.foreach_set('uv',np.array(lo,np.float32).ravel())
        me.polygons.foreach_set('use_smooth',[True]*len(faces));me.materials.append(mat);me.validate()
        used=set(i for f in faces for i in f)
        import bmesh;bm=bmesh.new();bm.from_mesh(me);bmesh.ops.delete(bm,geom=[x for x in bm.verts if not x.link_faces],context='VERTS');bm.to_mesh(me)
        o=bpy.data.objects.new('hum_'+name[:9],me);bpy.context.scene.collection.objects.link(o)
        if sub:
            m=o.modifiers.new('s','SUBSURF');m.levels=m.render_levels=sub
        s.objs.append(o);return o
    def proxy(s,p,mat,sub=1,inflate=0):
        z=npz(D+p+'.npz');R=[];O=[];Wt=[];sc=[1,1,1];on=0;c=s.c
        for l in open(D+p+'.mhclo'):
            q=l.split()
            if not q or l[0]=='#':continue
            if q[0] in('x_scale','y_scale','z_scale'):
                i='xyz'.index(q[0][0]);sc[i]=abs(c[int(q[1])][i]-c[int(q[2])][i])/float(q[3])
            elif q[0]=='verts':on=1
            elif q[0]=='delete_verts':on=2
            elif on==1:
                if not q[0].isdigit():continue
                if len(q)==1:R.append([int(q[0])]*3);Wt.append([1,0,0]);O.append([0,0,0])
                else:R.append([int(i) for i in q[:3]]);Wt.append([float(i) for i in q[3:6]]);O.append([float(i) for i in q[6:9]] if len(q)>8 else[0,0,0])
            elif on==2:
                q2=l.replace('-',' - ').split();i=0
                while i<len(q2):
                    if not q2[i].isdigit():break
                    if i+2<len(q2) and q2[i+1]=='-':s.dele[int(q2[i]):int(q2[i+2])+1]=True;i+=3
                    else:s.dele[int(q2[i])]=True;i+=1
        R=np.array(R);Wt=np.array(Wt);v=np.einsum('vk,vkj->vj',Wt,c[R])+np.array(O)*sc
        W=np.einsum('vk,vkb->vb',Wt,s.W[R]);W=np.clip(W,0,None);W/=W.sum(1,keepdims=True)
        s.pend.append((p,v,W,z,mat,sub))
    pend=None
    def build(s,mats,clothes,body_sub=1,headless=False):
        s.objs=[];s.pend=[]
        for p,m in clothes:s.proxy(p,m)
        for p,v,W,z,m,sub in s.pend:
            s.mesh(p,s.deform(cv(v),W),z['fvert'],z['fuvs'],z['texco'],m,sub)
        g=s.fg('body');F=s.b['fvert'];keep=g&~s.dele[F].all(1)
        if headless:
            zz=cv(s.c)[:,2];keep&=~(zz[F]>s.H['neck01'][2]).any(1)
        s.mesh('corpo',s.deform(cv(s.c),s.W),F[keep],s.b['fuvs'][keep],s.b['texco'],mats['skin'],body_sub)
        return s.objs
def img(p,cs='sRGB'):
    i=bpy.data.images.load(p,check_existing=True);i.colorspace_settings.name=cs;return i
def texmat(name,diff,nor=None,rough=.8,tint=None,mix=None,alpha=False,sss=0,dirt=.0):
    m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree.nodes;L=m.node_tree.links;b=n['Principled BSDF']
    t=n.new('ShaderNodeTexImage');t.image=img(diff);c=t.outputs[0]
    def mixn(a,b2,f,typ='MIX'):
        x=n.new('ShaderNodeMix');x.data_type='RGBA';x.blend_type=typ;x.inputs[0].default_value=f
        L.new(a,x.inputs[6])
        if isinstance(b2,tuple):x.inputs[7].default_value=(*b2,1)
        else:L.new(b2,x.inputs[7])
        return x
    if mix:
        t2=n.new('ShaderNodeTexImage');t2.image=img(mix[0]);c=mixn(c,t2.outputs[0],mix[1]).outputs[2]
    if tint:c=mixn(c,tint,1,'MULTIPLY').outputs[2]
    if dirt:
        no=n.new('ShaderNodeTexNoise');no.inputs['Scale'].default_value=16;no.inputs['Detail'].default_value=8
        r=n.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.48;r.color_ramp.elements[1].position=.68
        tc=n.new('ShaderNodeTexCoord');L.new(tc.outputs['Object'],no.inputs[0]);L.new(no.outputs[0],r.inputs[0])
        x=mixn(c,(.42,.36,.3),dirt);mu=n.new('ShaderNodeMath');mu.operation='MULTIPLY';mu.inputs[1].default_value=dirt
        L.new(r.outputs[0],mu.inputs[0]);L.new(mu.outputs[0],x.inputs[0]);c=x.outputs[2]
    L.new(c,b.inputs['Base Color']);b.inputs['Roughness'].default_value=rough
    if alpha:L.new(t.outputs[1],b.inputs['Alpha'])
    if nor:
        t3=n.new('ShaderNodeTexImage');t3.image=img(nor,'Non-Color');k=n.new('ShaderNodeNormalMap');L.new(t3.outputs[0],k.inputs[1]);L.new(k.outputs[0],b.inputs['Normal'])
    if sss:
        b.inputs['Subsurface Weight'].default_value=sss;b.inputs['Subsurface Radius'].default_value=(1,.35,.2);b.inputs['Subsurface Scale'].default_value=.006
        no=n.new('ShaderNodeTexNoise');no.inputs['Scale'].default_value=420;tc=n.new('ShaderNodeTexCoord');L.new(tc.outputs['Object'],no.inputs[0])
        bu=n.new('ShaderNodeBump');bu.inputs['Strength'].default_value=.18;bu.inputs['Distance'].default_value=.001;L.new(no.outputs[0],bu.inputs['Height']);L.new(bu.outputs[0],b.inputs['Normal'])
    return m
def outfit(shirt=(.9,.9,.85),dark=.5):
    from PIL import Image,ImageDraw
    P=D+'clothes/male_casualsuit04/male_casualsuit04_';out=S+f'/assets/shirt_{int(shirt[0]*99)}_{int(shirt[1]*99)}.png'
    if not os.path.exists(out):
        a=np.asarray(Image.open(P+'diffuse.png').convert('RGB')).astype(float)/255;H=a.shape[0];top=int(H*.395)
        g=a[:top].copy();lum=g[...,2];ref=.58
        orange=(g[...,0]>g[...,2]);grey=np.abs(g[...,0]-g[...,2])<.12
        lum=np.where(orange|grey,ref,lum);n=.9+.35*(lum-ref)
        a[:top]=np.clip(n[...,None]*np.array(shirt),0,1);Image.fromarray((a*255).astype('uint8')).save(out)
    sk=D+'skins/textures/'
    return dict(skin=texmat('skin',sk+'young_lightskinned_male_diffuse2.png',mix=(sk+'young_darkskinned_male_diffuse.png',dark),rough=.5,sss=.12),
      cloth=texmat('roupa',out,P+'normal.png',.95,dirt=.16),shoe=texmat('bota',D+'clothes/shoes05/shoes05_diffuse.png',rough=.8,dirt=.6),
      eye=texmat('olho',D+[ 'eyes/materials/brown_eye.png','eyes/materials/brown.png'][0] if os.path.exists(D+'eyes/materials/brown_eye.png') else sk+'young_darkskinned_male_diffuse.png',rough=.1))
