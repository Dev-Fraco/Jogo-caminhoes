import bpy,bmesh,math,random,numpy as np,os
from mathutils import Matrix,Vector,noise
from human import *
A=S+'/assets/';X=A+'tex/'
random.seed(4)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True);M.clear();MS.clear()
M={};MS={}
def link(o):bpy.context.scene.collection.objects.link(o);return o
def world_mat(key,tex,scale=1,tint=None,rough=1,bump=1,hole=None,stain=0,coord='pos'):
    """material com projecao em caixa por coordenada de mundo/objeto"""
    if key in M:return M[key]
    m=bpy.data.materials.new(key);m.use_nodes=True;n=m.node_tree.nodes;L=m.node_tree.links;b=n['Principled BSDF']
    if coord=='pos':g=n.new('ShaderNodeNewGeometry').outputs['Position']
    else:g=n.new('ShaderNodeTexCoord').outputs['Object']
    mp=n.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=(1/scale,)*3;L.new(g,mp.inputs[0])
    def T(s,cs):
        t=n.new('ShaderNodeTexImage');t.projection='BOX';t.projection_blend=.25;t.image=img(X+tex+s+'.jpg',cs);L.new(mp.outputs[0],t.inputs[0]);return t.outputs[0]
    c=T('_Diffuse','sRGB')
    def mix(a,b2,f,typ):
        x=n.new('ShaderNodeMix');x.data_type='RGBA';x.blend_type=typ;x.inputs[0].default_value=f if not hasattr(f,'links') else 0
        if hasattr(f,'links'):L.new(f,x.inputs[0])
        L.new(a,x.inputs[6])
        if isinstance(b2,tuple):x.inputs[7].default_value=(*b2,1)
        else:L.new(b2,x.inputs[7])
        return x.outputs[2]
    if tint and len(tint)==4: # pintura: usa so a luminancia
        h=n.new('ShaderNodeRGBToBW');L.new(c,h.inputs[0]);r=n.new('ShaderNodeMapRange');r.inputs[1].default_value=.1;r.inputs[2].default_value=.8;r.inputs[3].default_value=.72;r.inputs[4].default_value=1.12
        L.new(h.outputs[0],r.inputs[0]);co=n.new('ShaderNodeCombineColor');[L.new(r.outputs[0],co.inputs[i]) for i in range(3)];c=mix(co.outputs[0],tint[:3],1.,'MULTIPLY')
    elif tint:c=mix(c,tint,1.,'MULTIPLY')
    if stain: # encardido subindo do chao e escorrido
        sp=n.new('ShaderNodeSeparateXYZ');L.new(n.new('ShaderNodeNewGeometry').outputs['Position'],sp.inputs[0])
        no=n.new('ShaderNodeTexNoise');no.inputs['Scale'].default_value=1.7;no.inputs['Detail'].default_value=9;L.new(n.new('ShaderNodeNewGeometry').outputs['Position'],no.inputs[0])
        r=n.new('ShaderNodeMapRange');r.inputs[1].default_value=0;r.inputs[2].default_value=1.1;r.inputs[3].default_value=1;r.inputs[4].default_value=.12;L.new(sp.outputs[2],r.inputs[0])
        r2=n.new('ShaderNodeMapRange');r2.inputs[1].default_value=.42;r2.inputs[2].default_value=.7;L.new(no.outputs[0],r2.inputs[0])
        mu=n.new('ShaderNodeMath');mu.operation='MULTIPLY';L.new(r.outputs[0],mu.inputs[0]);L.new(r2.outputs[0],mu.inputs[1])
        m2=n.new('ShaderNodeMath');m2.operation='MULTIPLY';m2.inputs[1].default_value=stain;L.new(mu.outputs[0],m2.inputs[0]);c=mix(c,(.32,.2,.13),m2.outputs[0],'MIX')
    if coord=='obj':
        oi=n.new('ShaderNodeObjectInfo');hs=n.new('ShaderNodeHueSaturation');r=n.new('ShaderNodeMapRange');r.inputs[3].default_value=.72;r.inputs[4].default_value=1.18
        L.new(oi.outputs['Random'],r.inputs[0]);L.new(r.outputs[0],hs.inputs['Value']);L.new(c,hs.inputs['Color']);c=hs.outputs[0]
    L.new(c,b.inputs['Base Color'])
    if os.path.exists(X+tex+'_Rough.jpg') and rough==1:L.new(T('_Rough','Non-Color'),b.inputs['Roughness'])
    else:b.inputs['Roughness'].default_value=rough
    if bump:
        d='_Displacement' if os.path.exists(X+tex+'_Displacement.jpg') else '_Diffuse'
        bu=n.new('ShaderNodeBump');bu.inputs['Strength'].default_value=min(1,.7*bump);bu.inputs['Distance'].default_value=.02*scale*bump;L.new(T(d,'Non-Color'),bu.inputs['Height']);L.new(bu.outputs[0],b.inputs['Normal'])
    M[key]=m;return m
def flat(key,c,rough=.5,metal=0,alpha=1,trans=0):
    if key in M:return M[key]
    m=bpy.data.materials.new(key);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;b.inputs['Alpha'].default_value=alpha;b.inputs['Transmission Weight'].default_value=trans
    M[key]=m;return m
def worn(key,c,rough=.45,metal=0,wear=(.42,.34,.27),amt=.6,scale=14):
    if key in M:return M[key]
    m=flat(key,c,rough,metal);n=m.node_tree.nodes;L=m.node_tree.links;b=n['Principled BSDF']
    tc=n.new('ShaderNodeTexCoord');no=n.new('ShaderNodeTexNoise');no.inputs['Scale'].default_value=scale;no.inputs['Detail'].default_value=12;no.inputs['Roughness'].default_value=.7;L.new(tc.outputs['Object'],no.inputs[0])
    r=n.new('ShaderNodeMapRange');r.inputs[1].default_value=.5;r.inputs[2].default_value=.66;r.inputs[4].default_value=amt;L.new(no.outputs[0],r.inputs[0])
    x=n.new('ShaderNodeMix');x.data_type='RGBA';x.inputs[6].default_value=(*c,1);x.inputs[7].default_value=(*wear,1);L.new(r.outputs[0],x.inputs[0]);L.new(x.outputs[2],b.inputs['Base Color'])
    r3=n.new('ShaderNodeMapRange');r3.inputs[3].default_value=rough;r3.inputs[4].default_value=.9;L.new(r.outputs[0],r3.inputs[0]);L.new(r3.outputs[0],b.inputs['Roughness'])
    bu=n.new('ShaderNodeBump');bu.inputs['Strength'].default_value=.25;bu.inputs['Distance'].default_value=.004;L.new(r.outputs[0],bu.inputs['Height']);L.new(bu.outputs[0],b.inputs['Normal']);return m
def mortar():
    if 'massa' in M:return M['massa']
    m=world_mat('massa','grey_plaster_02',.45,(.19,.19,.183,1),.5,1.8);b=m.node_tree.nodes['Principled BSDF'];b.inputs['Specular IOR Level'].default_value=.45;return m
def plaster(c,key=None):return world_mat(key or 'pint%.2f%.2f%.2f'%c,'rough_plaster_03',1.6,(*c,1),.88,.7,stain=.75)
def mesh(name,v,f,mat,smooth=False,at=None):
    me=bpy.data.meshes.new(name);me.from_pydata(v,[],f);me.materials.append(mat);me.update()
    if smooth:me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    o=link(bpy.data.objects.new(name,me))
    if at is not None:o.matrix_world=at
    return o
def box(a,b,mat,at=None,bev=0):
    x0,y0,z0=[min(p,q) for p,q in zip(a,b)];x1,y1,z1=[max(p,q) for p,q in zip(a,b)]
    v=[(x,y,z) for z in(z0,z1) for x,y in((x0,y0),(x1,y0),(x1,y1),(x0,y1))]
    o=mesh('cx',v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,at=at)
    if bev:
        m=o.modifiers.new('b','BEVEL');m.width=bev;m.segments=2
    return o
def tube(pts,r,mat,at=None,cyc=False,smooth=False,res=5):
    c=bpy.data.curves.new('tubo','CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=res;c.use_fill_caps=True
    s=c.splines.new('NURBS' if smooth else 'POLY');s.points.add(len(pts)-1)
    for p,q in zip(s.points,pts):p.co=(*q,1)
    s.use_cyclic_u=cyc
    if smooth:s.use_endpoint_u=not cyc;s.order_u=3;s.resolution_u=8
    c.materials.append(mat);o=link(bpy.data.objects.new('tubo',c))
    for q in c.splines:q.use_smooth=True
    if at is not None:o.matrix_world=at
    return o
def lathe(prof,mat,seg=40,at=None,smooth=True):
    v=[];f=[]
    for r,z in prof:
        for i in range(seg):a=2*math.pi*i/seg;v.append((r*math.cos(a),r*math.sin(a),z))
    for j in range(len(prof)-1):
        for i in range(seg):k=(i+1)%seg;f.append((j*seg+i,j*seg+k,(j+1)*seg+k,(j+1)*seg+i))
    return mesh('torno',v,f,mat,smooth,at)
def inst(o,mat4):
    q=link(bpy.data.objects.new(o.name,o.data));q.matrix_world=mat4
    return q
# ---- tijolo baiano 9 furos 9x19x29
BL,BT,BH=.29,.09,.19
def brick_mesh(L=BL):
    k='tj%.3f'%L
    if k in MS:return MS[k]
    c=bpy.data.curves.new(k,'CURVE');c.dimensions='2D';c.fill_mode='BOTH';c.extrude=L/2-.0015;c.bevel_depth=.0015;c.bevel_resolution=1
    t,h=BT-.003,BH-.003;pts=[]
    # contorno com ranhuras nas faces
    def side(x,s):
        o=[];n=13;st=h/n
        for i in range(n):
            z=-h/2+i*st;d=.0022 if i%2 else 0
            o+=[(x-s*d,z+.0012),(x-s*d,z+st-.0012)]
        return o
    pts=side(t/2,1)+[(x,z) for x,z in reversed(side(-t/2,-1))]
    def sp(p):
        s=c.splines.new('POLY');s.points.add(len(p)-1);s.use_cyclic_u=True
        for a,b in zip(s.points,p):a.co=(*b,0,1)
    sp(pts);w,g=.0205,.047
    cols=(-.0265,0,.0265) if False else (-.0205,.0205)
    for x in cols:
        for i in range(3):
            z=(i-1)*.059;a,b,r=.0155,.0245,.004
            sp([(x-a+r,z-b),(x+a-r,z-b),(x+a,z-b+r),(x+a,z+b-r),(x+a-r,z+b),(x-a+r,z+b),(x-a,z+b-r),(x-a,z-b+r)])
    c.materials.append(world_mat('tijolo','clay_floor_001',.7,(2.0,1.15,.76),.93,.3,coord='obj'))
    o=link(bpy.data.objects.new(k,c));bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o)
    # perfil (x,y)=(espessura,altura), extrusao z=comprimento -> x=comp,y=esp,z=alt
    me.transform(Matrix(((0,0,1,0),(1,0,0,0),(0,1,0,0),(0,0,0,1))));MS[k]=me;return me
def brick(at,L=BL,jit=1):
    o=link(bpy.data.objects.new('tijolo',brick_mesh(L)))
    j=Matrix.Translation((random.gauss(0,.0008)*jit,random.gauss(0,.0012)*jit,0))@Matrix.Rotation(random.gauss(0,.004)*jit,4,'Z')@Matrix.Rotation(random.gauss(0,.003)*jit,4,'X')
    o.matrix_world=at@j;return o
J=.013
def squeeze(at,L,seed):
    """cordao irregular de massa na junta, eixo x"""
    n=max(4,int(L/.006));v=[];f=[];K=10
    for i in range(n+1):
        x=-L/2+L*i/n;q=noise.noise(Vector((x*25,seed,0)))+.6*noise.noise(Vector((x*90,seed,3)))
        r=.0065+.0035*q;off=.0015*noise.noise(Vector((x*40,seed,9)))
        for k in range(K):a=2*math.pi*k/K;v.append((x,r*1.0*math.cos(a),r*1.05*math.sin(a)+off))
    for i in range(n):
        for k in range(K):f.append((i*K+k,(i+1)*K+k,(i+1)*K+(k+1)%K,i*K+(k+1)%K))
    return mesh('junta',v,f,mortar(),True,at)
def wall(p0,ang,length,courses,openings=(),z0=0,detail=False,step=None,L=BL):
    """parede de tijolo aparente; openings (x0,x1,z0,z1); step(c)->(xi,xf)"""
    B=Matrix.Translation((*p0,z0))@Matrix.Rotation(ang,4,'Z')
    for c in range(courses):
        a,b=(0,length) if not step else step(c)
        z=c*(BH+J)+J+BH/2;segs=[(a,b)]
        for o in openings:
            if o[2]<z<o[3]:
                ns=[]
                for s in segs:
                    if o[1]<=s[0] or o[0]>=s[1]:ns.append(s)
                    else:
                        if o[0]-s[0]>.03:ns.append((s[0],o[0]))
                        if s[1]-o[1]>.03:ns.append((o[1],s[1]))
                segs=ns
        for s in segs:
            x=s[0]-(0 if c%2==0 else (L+J)/2)
            while x<s[1]-.02:
                u=max(x,s[0]);w=min(x+L,s[1])
                if w-u>.04:
                    brick(B@Matrix.Translation(((u+w)/2,0,z)),round(w-u,3))
                    if w<s[1]-.01:box((w-.001,-BT/2+.004,z-BH/2),(w+J+.001,BT/2-.004,z+BH/2),mortar(),B)
                    if detail and w<s[1]-.01:
                        for sd in(-1,1):squeeze(B@Matrix.Translation((w+J/2,sd*(BT/2-.004),z))@Matrix.Rotation(math.pi/2,4,'Y'),BH,random.random()*99)
                x+=L+J
            box((s[0],-BT/2+.004,z-BH/2-J-.001),(s[1],BT/2-.004,z-BH/2+.001),mortar(),B)
            if detail:
                for sd in(-1,1):squeeze(B@Matrix.Translation(((s[0]+s[1])/2,sd*(BT/2-.004),z-BH/2-J/2)),s[1]-s[0],random.random()*99)
    return B
# ---- monte (areia, massa)
def heap(c,r,h,mat,seed=0,rough=.12,n=70,sq=1.0,at=None,peak=1.3,fine=.012):
    v=[];f=[]
    for i in range(n+1):
        for j in range(n+1):
            x,y=(i/n*2-1)*1.15,(j/n*2-1)*1.15;d=math.hypot(x,y)*(1+.25*noise.noise(Vector((x*1.3+seed,y*1.3,seed))))
            z=max(0,1-d)**(1/peak)*h if d<1 else -.012*h
            z+=(rough*h*noise.fractal(Vector((x*2.5,y*2.5,seed)),1,2,5)+fine*noise.noise(Vector((x*r*28,y*r*28,seed))))*(1 if d<1 else .3)
            v.append((x*r,y*r*sq,z))
    for i in range(n):
        for j in range(n):a=i*(n+1)+j;q=(a,a+n+1,a+n+2,a+1);f+=[q] if any(v[k][2]>.0 for k in q) else []
    return mesh('monte',v,f,mat,True,(at or Matrix())@Matrix.Translation(c))
def load(a):
    k='gl_'+a
    if k in MS:return MS[k]
    pre=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=A+f'{a}/{a}.gltf');bpy.context.view_layer.update()
    r={}
    for o in list(set(bpy.data.objects)-pre):
        if o.type=='MESH':
            me=o.data;mw=o.matrix_world.copy();me.transform(mw);r[o.name.split('.')[0]]=me
    for o in list(set(bpy.data.objects)-pre):bpy.data.objects.remove(o)
    MS[k]=r;return r
def put(a,at,only=None):
    r=[]
    for n,me in load(a).items():
        if only is None or only(n):o=link(bpy.data.objects.new(n,me));o.matrix_world=at;r.append(o)
    return r
TR=lambda x,y,z=0,rz=0,s=1:Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(rz),4,'Z')@Matrix.Scale(s,4)
# ---- carrinho de mao: origem no eixo da roda, frente = +Y? (roda em y=0, cabos em y=-1.35... +y para tras)
def barrow(at,full=True,tilt=0):
    """roda na frente (y=0), cabos para tras (+y). tilt levanta os cabos"""
    A0=at@Matrix.Translation((0,0,.18))@Matrix.Rotation(math.radians(tilt),4,'X')
    fr=worn('chassi',(.04,.045,.05),.4,.3,(.3,.13,.06),.7,20);tb=worn('cacamba',(.03,.12,.33),.38,.2,(.42,.41,.39),.95,7)
    rub=worn('pneu',(.02,.02,.02),.85,0,(.3,.16,.1),.8,16)
    # pneu
    R=Matrix.Rotation(math.pi/2,4,'Y');p=[]
    for i in range(17):a=2*math.pi*i/16;p.append((.14+.042*math.cos(a),.04*math.sin(a)))
    lathe(p,rub,48,A0@R)
    for i in range(36):
        a=2*math.pi*i/36;box((-.006,-.03,-.004),(.006,.03,.004),rub,A0@Matrix.Rotation(a,4,'X')@Matrix.Translation((0,0,.182))@Matrix.Rotation(math.radians(90+(25 if i%2 else -25)),4,'Z')@Matrix.Rotation(0,4,'X'))
    lathe([(.0,-.02),(.03,-.02),(.095,-.012),(.105,-.03),(.112,-.03),(.112,.03),(.105,.03),(.095,.012),(.03,.02),(0,.02)],worn('aro',(.55,.4,.05),.4,.2),32,A0@R)
    tube([(-.09,0,0),(.09,0,0)],.009,fr,A0)
    for s in(-1,1):
        tube([(s*.08,-.02,0),(s*.12,.12,.06),(s*.2,.45,.1),(s*.27,.95,.22),(s*.29,1.18,.32),(s*.29,1.42,.34)],.0165,fr,A0,smooth=True)
        tube([(s*.29,1.29,.335),(s*.29,1.425,.341)],.021,worn('punho',(.02,.02,.02),.7),A0)
        tube([(s*.25,.82,.2),(s*.27,.88,-.02),(s*.25,.9,-.165),(s*.22,.8,-.172)],.0135,fr,A0,smooth=True)
        tube([(s*.09,.02,.0),(s*.16,.13,.32)],.011,fr,A0)
    tube([(-.255,.88,.05),(.255,.88,.05)],.011,fr,A0)
    # cacamba: secoes retangulares arredondadas
    def ring(cx,cy,hx,hy,z,r,sl=0,n=8):
        o=[]
        for q,(sx,sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
            for i in range(n+1):
                a=math.pi/2*(q+i/n);y=cy+sy*(hy-r)+r*math.sin(a);o.append((cx+sx*(hx-r)+r*math.cos(a),y,z+sl*(y-cy)))
        return o
    prof=[(.47,.05,.10,.13,.02),(.47,.2,.24,.135,.09),(.47,.235,.28,.16,.11),(.46,.30,.38,.31,.13),(.455,.325,.415,.375,.14),(.455,.34,.43,.378,.15),(.455,.342,.432,.366,.15),(.455,.327,.417,.366,.14),(.46,.296,.375,.31,.13),(.47,.23,.275,.165,.11),(.47,.195,.235,.142,.09),(.47,.05,.10,.138,.02)]
    v=[];f=[]
    for cy,hx,hy,z,r in prof:v+=ring(0,cy,hx,hy,z,r)
    n=36
    for j in range(len(prof)-1):
        for i in range(n):f.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    f.append(tuple(range(n))[::-1]);f.append(tuple((len(prof)-1)*n+i for i in range(n)));mesh('cacamba',v,f,tb,True,A0)
    if full:
        N=80;v=[];f=[]
        for i in range(N+1):
            for j in range(N+1):
                x,y=i/N*2-1,j/N*2-1;q=max(abs(x),abs(y));d=math.hypot(x,y);k=(q/d if d>0 else 1);k=k**.8;X_,Y_=x*k,y*k;d=math.hypot(X_,Y_)
                z=.325+.075*max(0,1-d)**.7+.05*noise.fractal(Vector((x*2.2,y*2.2,4)),1,2,6)*(1-d*.6)+.006*noise.noise(Vector((x*22,y*24,1)))
                sup=.305;v.append((X_*sup,.46+Y_*.385,z))
        for i in range(N):
            for j in range(N):a=i*(N+1)+j;f.append((a,a+N+1,a+N+2,a+1))
        mesh('massa',v,f,mortar(),True,A0)
    return [A0@Vector((s*.29,1.36,.338)) for s in(1,-1)],A0
# ---- telhado colonial
def tile_mesh():
    if 'telha' in MS:return MS['telha']
    v=[];f=[];n=8;Lk=.46
    for t,(yy,s) in enumerate(((0,1.),(Lk,.8))):
        for rr in(.085,.073):
            for i in range(n+1):a=math.pi*i/n;v.append((rr*s*math.cos(a),yy,rr*s*math.sin(a)*.85))
    m=n+1
    for i in range(n):
        f+=[(i,i+1,2*m+i+1,2*m+i),(m+i+1,m+i,3*m+i,3*m+i+1),(i+1,i,m+i,m+i+1)]
    me=bpy.data.meshes.new('telha');me.from_pydata(v,[],f);me.materials.append(world_mat('telha','clay_floor_001',.9,(1.15,.52,.32),.9,.5,coord='obj'));me.polygons.foreach_set('use_smooth',[True]*len(f));MS['telha']=me;return me
def roof(at,w,run,pitch=28):
    """agua: beiral ao longo de x (0..w), sobe em +y"""
    me=tile_mesh();B=at@Matrix.Rotation(math.radians(pitch),4,'X');sl=run/math.cos(math.radians(pitch));box((0,0,-.05),(w,sl,-.02),world_mat('madeira','wood_planks_dirt',1),B)
    r=int(sl/.38)+1;c=int(w/.19)
    for i in range(c+1):
        for j in range(r):
            y=min(j*.38,sl-.44);t=B@Matrix.Translation((i*w/c+random.gauss(0,.004),y+random.gauss(0,.005),.05))@Matrix.Rotation(math.radians(3),4,'X')
            inst2(me,t)
            if i<c:inst2(me,B@Matrix.Translation(((i+.5)*w/c,y+.02,.045))@Matrix.Rotation(math.pi,4,'Y')@Matrix.Rotation(math.radians(-2),4,'X'))
def inst2(me,t):o=link(bpy.data.objects.new('i',me));o.matrix_world=t;return o
def ridge(at,w):
    for i in range(int(w/.38)+1):inst2(tile_mesh(),at@Matrix.Translation((min(i*.38,w-.44),0,0))@Matrix.Rotation(-math.pi/2,4,'Z')@Matrix.Scale(1.25,4))
def tank(x,y,z,r=.62,h=.85):
    b=flat('caixa',(.02,.14,.42),.45);lathe([(0,0),(r*.82,0),(r*.97,h*.8),(r*1.04,h*.82),(r*1.04,h*.88),(r*.8,h*.97),(r*.3,h*1.05),(0,h*1.05)],b,48,TR(x,y,z))
def window(at,w,h,bars=True,frame=None):
    fr=frame or flat('alum',(.75,.76,.77),.35,.7);g=flat('vidro',(.02,.03,.035),.04,0);g.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.8
    box((0,.03,0),(w,.05,h),g,at);t=.045
    for a,b in(((0,-.01,0),(w,.06,t)),((0,-.01,h-t),(w,.06,h)),((0,-.01,0),(t,.06,h)),((w-t,-.01,0),(w,.06,h)),((w/2-t/2,-.005,0),(w/2+t/2,.05,h))):box(a,b,fr,at)
    box((-.06,-.09,-.05),(w+.06,.05,0),world_mat('conc','grey_plaster_02',1.2),at)
    if bars:
        gm=flat('grade',(.82,.82,.8),.45,.1)
        for i in range(1,int(w/.12)):tube([(i*w/int(w/.12),-.05,0),(i*w/int(w/.12),-.05,h)],.006,gm,at,res=2)
        for q in(.1,.5,.9):tube([(0,-.05,h*q),(w,-.05,h*q)],.007,gm,at,res=2)
def door(at,w=.85,h=2.1,c=(.25,.11,.05)):
    m=worn('porta%.2f'%c[0],c,.45,0,tuple(q*.6 for q in c),.5,6);box((0,.0,0),(w,.04,h),m,at)
    for z in(.15,.8,1.45):
        box((.1,-.015,z),(w-.1,.0,z+.5),m,at,.012)
    tube([(w-.08,-.05,1.0),(w-.2,-.05,1.0)],.01,flat('alum',(.75,.76,.77),.35,.7),at)
def boxwall(at,w,h,t,mat,ops=()):
    """parede solida ao longo de x com vaos (x0,x1,z0,z1)"""
    xs=sorted({0,w,*[q for o in ops for q in o[:2]]});
    for a,b in zip(xs,xs[1:]):
        m=(a+b)/2;z=0
        for o in sorted([o for o in ops if o[0]<m<o[1]],key=lambda o:o[2]):
            if o[2]>z:box((a,0,z),(b,t,o[2]),mat,at)
            z=o[3]
        if z<h:box((a,0,z),(b,t,h),mat,at)
def gate(at,w,h=2.0,c=(.5,.5,.5),closed=False):
    m=worn('portao%.2f%.2f'%(c[0],c[2]),c,.4,.3,(.3,.14,.07),.35,9);t=.025
    for z in(.06,.9,h):tube([(0,0,z),(w,0,z)],t*.8,m,at,res=2)
    n=int(w/.11)
    if closed:
        for i in range(n):box((i*w/n+.004,-.012,.06),((i+1)*w/n-.004,.012,h),m,at)
    else:
        for i in range(n+1):tube([(i*w/n,0,.06),(i*w/n,0,h+.08)],.008,m,at,res=2)
        box((0,-.004,.06),(w,.004,.9),m,at)
def rebar(at,h=.6,b=True):
    m=world_mat('ferro','rust_coarse_01',.3,None,.9);
    for x in(-.055,.055):
        for y in(-.055,.055):tube([(x,y,0),(x+random.gauss(0,.02),y+random.gauss(0,.02),h*random.uniform(.85,1.1))],.0055,m,at,res=2)
    for i in range(int(h/.17)):tube([(-.062,-.062,.1+i*.17),(.062,-.062,.1+i*.17),(.062,.062,.1+i*.17),(-.062,.062,.1+i*.17)],.0032,m,at,cyc=True,res=1)
def scene(sun=(48,25),strength=.9,w=1600,h=900,sky_rot=0,samples=96):
    sc=bpy.context.scene;sc.render.engine='CYCLES';c=sc.cycles;c.samples=samples;c.use_adaptive_sampling=True;c.adaptive_threshold=.03;c.use_denoising=True;c.max_bounces=6;c.diffuse_bounces=3;c.glossy_bounces=3;c.transparent_max_bounces=12;c.use_fast_gi=False
    sc.render.resolution_x=w;sc.render.resolution_y=h;sc.render.use_persistent_data=False
    W=bpy.data.worlds.new('w');sc.world=W;W.use_nodes=True;n=W.node_tree.nodes;L=W.node_tree.links
    e=n.new('ShaderNodeTexEnvironment');e.image=img(A+'sky.hdr','Linear Rec.709');mp=n.new('ShaderNodeMapping');mp.inputs['Rotation'].default_value=(0,0,math.radians(sky_rot));tc=n.new('ShaderNodeTexCoord');L.new(tc.outputs['Generated'],mp.inputs[0]);L.new(mp.outputs[0],e.inputs[0]);L.new(e.outputs[0],n['Background'].inputs[0]);n['Background'].inputs[1].default_value=strength
    s=link(bpy.data.objects.new('sol',bpy.data.lights.new('sol','SUN')));s.data.energy=3.2;s.data.angle=.01;s.data.color=(1,.93,.82);s.rotation_euler=(math.radians(90-sun[0]),0,math.radians(sun[1]))
    sc.view_settings.view_transform='AgX'
    try:sc.view_settings.look='AgX - Medium High Contrast'
    except Exception as x:print(x)
    sc.view_settings.exposure=.15
def camera(p,t,lens=22,dof=None,f=8):
    c=link(bpy.data.objects.new('cam',bpy.data.cameras.new('cam')));c.location=p;c.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler();c.data.lens=lens;c.data.clip_start=.02;bpy.context.scene.camera=c
    if dof:c.data.dof.use_dof=True;c.data.dof.focus_distance=dof;c.data.dof.aperture_fstop=f
    return c
def render(name):
    import sys
    sc=bpy.context.scene
    if 'prev' in sys.argv:sc.cycles.samples=20;sc.render.resolution_percentage=50
    sc.render.threads_mode='FIXED';sc.render.threads=2
    sc.render.filepath=S+f'/out/{name}.png';bpy.ops.render.render(write_still=True)
def ground(x0,x1,y0,y1,mat,n=180,amp=.05,z=0,hole=None):
    v=[];f=[]
    for i in range(n+1):
        for j in range(n+1):
            x=x0+(x1-x0)*i/n;y=y0+(y1-y0)*j/n;v.append((x,y,z+amp*noise.fractal(Vector((x*.6,y*.6,2)),1,2,5)))
    for i in range(n):
        for j in range(n):a=i*(n+1)+j;f.append((a,a+n+1,a+n+2,a+1))
    return mesh('chao',v,f,mat,True)
def grass(area,n,seed=1,s=(.8,1.8)):
    R=random.Random(seed);g=load('grass_medium_01');k=[q for q in g if 'tiny' not in q]
    for _ in range(n):
        x,y=area(R);inst2(g[R.choice(k)],TR(x,y,0,R.uniform(0,360),R.uniform(*s))@Matrix.Translation(-Vector([sum(b[i] for b in [v.co for v in list(g[k[0]].vertices)[:1]])*0 for i in range(3)])))
def fixgrass():
    for q,me in load('grass_medium_01').items():
        c=sum((v.co for v in me.vertices),Vector())/len(me.vertices);me.transform(Matrix.Translation((-c.x,-c.y,0)))
def street(x0,x1,y0,y1,mat=None):
    ground(x0,x1,y0,y1,mat or world_mat('asfalto','worn_asphalt',3),60,.015,-.02)
def pole(x,y,rz=0):
    put('modular_electricity_poles',TR(x,y,0,rz)@Matrix.Scale(1.25,4)@Matrix.Translation((4.5,0,0)),lambda n:n.startswith('preset_02'))
def wires(ps,off=(-.5,-.2,.2,.5),z=(7.0,)):
    m=flat('fio',(.015,.015,.015),.6)
    for a,b in zip(ps,ps[1:]):
        for zz in z:
            for o in off:
                q=[]
                for i in range(13):t=i/12;q.append((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+o,zz-.45*4*t*(1-t)+random.gauss(0,.01)))
                tube(q,.011,m,smooth=True,res=1)
def helmet(h,c=(.85,.6,.03)):
    pre=set(bpy.data.objects)
    p=h.G['head'].copy();top=cv(h.c)[h.group('body')][:,2].max();hd=h.H['head']
    m=worn('capacete',c,.35,0,(.5,.42,.32),.45,12);at=p@Matrix.Translation((0,hd[1]-.035,top-.105))@Matrix.Rotation(math.radians(6),4,'X')@Matrix.Diagonal((.104,.128,.118,1))
    pr=[(math.cos(a)*1.0,math.sin(a)) for a in np.linspace(0,math.pi/2,14)];lathe([(1.13,-.04),(1.12,.0),(1.0,.04)]+pr[1:],m,48,at)
    v=[];f=[]
    for i in range(17):
        a=math.radians(-150+120*i/16);k=.42*math.sin(math.pi*i/16)**.6;v+=[(1.08*math.cos(a),1.08*math.sin(a),0),((1.08+k)*math.cos(a),(1.08+k)*math.sin(a),-.1*k)]
    for i in range(16):f.append((2*i,2*i+1,2*i+3,2*i+2))
    o=mesh('aba',v,f,m,True,at);q=o.modifiers.new('s','SOLIDIFY');q.thickness=.03
    bpy.context.view_layer.update();h.objs+=[o for o in bpy.data.objects if o not in pre]
CLO=lambda m:[('clothes/male_casualsuit04/male_casualsuit04',m['cloth']),('clothes/shoes05/shoes05',m['shoe']),('eyes/high-poly/high-poly',m['eye'])]
def trans(h,at):
    for o in h.objs:o.matrix_world=at@o.matrix_world
def servente_carrinho(at,shirt=(.75,.18,.12)):
    """at: base no chao; empurra o carrinho na direcao -Y"""
    h=Human(muscle=.55);m=outfit(shirt,.68);z=-h.zmin+.012
    h.rot('root',Matrix.Rotation(math.radians(9),3,'X'))
    for s in('L','R'):h.rx('upperleg01.'+s,(1,0,0),-9)
    h.rx('head',(1,0,0),-6)
    h.rx('upperleg01.L',(1,0,0),-24);h.rx('lowerleg01.L',(1,0,0),14);h.rx('foot.L',(1,0,0),2)
    h.rx('upperleg01.R',(1,0,0),14);h.rx('lowerleg01.R',(1,0,0),22);h.rx('foot.R',(1,0,0),12)
    Z=Matrix.Translation((0,0,z-.02));hn,_=barrow(at@Matrix.Translation((0,-1.55,0)),tilt=15)
    inv=(at@Z).inverted()
    for sd,p in zip('LR',hn):
        q=inv@p
        for _ in range(3):
            pass
        s=1 if sd=='L' else -1
        tgt=Vector(q)+Vector((s*.03,.075,.045))
        h.ik('upperarm01.'+sd,'lowerarm01.'+sd,'wrist.'+sd,tgt,(s*.35,1,0));h.hand(sd,(0,-1,-.25) if False else (0,-1,.27),(s*.12,.0,-1));
        d=Vector(q)-h.grip(sd,.026);h.ik('upperarm01.'+sd,'lowerarm01.'+sd,'wrist.'+sd,h.h('wrist.'+sd)+d,(s*.35,1,0));h.hand(sd,(0,-1,.27),(s*.12,0,-1))
        d=Vector(q)-h.grip(sd,.026);h.ik('upperarm01.'+sd,'lowerarm01.'+sd,'wrist.'+sd,h.h('wrist.'+sd)+d,(s*.35,1,0));h.hand(sd,(0,-1,.27),(s*.12,0,-1))
        h.curl(sd,(68,85,55),(25,30,35))
    h.build(m,CLO(m));helmet(h)
    trans(h,at@Z);return h
# ---- colher de pedreiro: punho centrado na origem, lamina para -Y, face p/ +Z
def trowel(at,load_=True):
    st=worn('aco',(.55,.56,.57),.28,.95,(.36,.35,.33),.75,30);wd=world_mat('cabo','wood_planks_dirt',.4,(1.2,.8,.5),.6,.4)
    lathe([(0,-.066),(.011,-.066),(.0165,-.055),(.0185,-.02),(.0165,.02),(.015,.05),(.011,.062),(0,.062)],wd,24,at@Matrix.Rotation(math.pi/2,4,'X'))
    tube([(0,-.055,0),(0,-.1,.0),(0,-.112,-.012),(0,-.12,-.045),(0,-.14,-.056)],.0058,st,at,smooth=True)
    out=[(0,0),(.035,.004),(.052,.018),(.058,.04),(.05,.085),(.034,.135),(.015,.175),(0,.186)]
    pts=out+[(-x,y) for x,y in reversed(out[1:-1])];n=len(pts);v=[(x,-.125-y,-.056) for x,y in pts]+[(x,-.125-y,-.0575) for x,y in pts]
    f=[tuple(range(n))[::-1],tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)];mesh('lamina',v,f,st,at=at)
    if load_:heap((0,-.205,-.056),.062,.034,mortar(),7,.3,44,1.15,at,1.1,.004)
def bed(x0,x1,at,w=.045,h=.017,seed=1):
    n=int((x1-x0)/.006);K=12;v=[];f=[]
    for i in range(n+1):
        x=x0+(x1-x0)*i/n;e=min(1,min(i,n-i)/6+.1);q=1+.35*noise.noise(Vector((x*22,seed,0)))
        for k in range(K+1):
            a=math.pi*k/K;y=-math.cos(a)*w*q;z=math.sin(a)**.6*h*e*(1+.5*noise.noise(Vector((x*45,y*45,seed)))+.25*noise.noise(Vector((x*130,y*130,seed))));v.append((x,y,z))
    for i in range(n):
        for k in range(K):a=i*(K+1)+k;f.append((a,a+K+1,a+K+2,a+1))
    return mesh('cama',v,f,mortar(),True,at)
def pile(at,nx=5,ny=3,nz=5):
    for k in range(nz):
        for i in range(nx):
            for j in range(ny):
                if k==nz-1 and random.random()<.45:continue
                brick(at@Matrix.Translation((i*.097,j*.3,.095+k*.192)) @Matrix.Rotation(math.pi/2,4,'Z'),jit=3)
# ---- casas (frente = -Y, origem no canto frontal esquerdo)
def gable(at,w,d,h,ov=.55,pitch=27,mat=None):
    r=d/2+ov;ph=math.tan(math.radians(pitch));z=h-ov*ph
    roof(at@Matrix.Translation((-ov,-ov,z)),w+2*ov,r,pitch);roof(at@Matrix.Translation((w+ov,d+ov,z))@Matrix.Rotation(math.pi,4,'Z'),w+2*ov,r,pitch)
    ridge(at@Matrix.Translation((-ov,d/2,h+d/2*ph+.06)),w+2*ov)
    for x in(0,w-.15):mesh('oitao',[(x+a,y,zz) for a in(0,.15) for y,zz in((0,h),(d,h),(d/2,h+d/2*ph-.05))],[(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],mat,at=at)
def shell(at,w,d,h,mat,ops,side=()):
    boxwall(at,w,h,.15,mat,ops);boxwall(at@TR(w,d,0,180),w,h,.15,mat)
    e_=.1495;D_=d-2*e_
    boxwall(at@TR(w,e_,0,90),D_,h,.15,mat,[(a-e_,b-e_,c,e) for a,b,c,e in side]);boxwall(at@TR(0,d-e_,0,-90),D_,h,.15,mat,[(d-b-e_,d-a-e_,c,e) for a,b,c,e in side])
    box((.15,.15,0),(w-.15,d-.15,.06),flat('piso',(.3,.2,.15),.4),at);box((.15,.15,h-.02),(w-.15,d-.15,h+.06),flat('forro',(.6,.6,.58),.8),at)
    for a,b,c,e in side:window(at@TR(w,a,c,90),b-a,e-c);window(at@TR(0,b,c,-90),b-a,e-c)
    dark=flat('escuro',(.03,.028,.025),1);box((.5,2,.06),(w-.5,2.05,h-.02),dark,at)
def popular(at,c=(.93,.72,.28),w=7,d=6.5,porch=True):
    m=plaster(c);h=2.75
    shell(at,w,d,h,m,[(1,2.5,1,2.15),(3.1,3.95,.0,2.1),(4.7,6.2,1,2.15)],[(2,3.4,1,2.1),(4.5,5.3,1.3,2.1)])
    window(at@TR(1,0,1),1.5,1.15);door(at@TR(3.1,.03,0));window(at@TR(4.7,0,1),1.5,1.15);gable(at,w,d,h,mat=m)
    box((0,-.012,0),(w,.0,.32),plaster((.42,.22,.16)),at);box((2.7,-1,0),(4.4,0,.1),world_mat('conc','grey_plaster_02',1.2),at)
def sobrado(at,c=(.36,.62,.72),w=6.5,d=8):
    m=plaster(c);con=world_mat('concreto','concrete_wall_008',2);h=2.8
    shell(at,w,d,h,m,[(.5,3.2,0,2.3),(3.9,4.75,0,2.1),(5.1,6.1,1.1,2.1)],[(3,4.2,1.1,2.1)])
    gate(at@TR(.5,.05,0),2.7,2.25,(.6,.62,.63),True);door(at@TR(3.9,.03,0),c=(.7,.7,.68));window(at@TR(5.1,0,1.1),1,1)
    box((-.15,-1.1,h),(w+.15,d+.15,h+.16),con,at);u=at@TR(0,0,h+.16)
    n=13;o=[(1.0,2.4,.9,2.05),(4.0,4.85,0,2.1)]
    B=u;
    for (px,py,a,L,op) in((0,.05,0,w,o),(w-.05,.05,90,d-.1,[(2,3.2,.9,2.05)]),(.05,.05,90,d-.1,[(2,3.2,.9,2.05)]),(0,d-.05,0,w,[])):
        wallm(u@TR(px,py,0,a),L,n,op)
    window(u@TR(1.0,.0,.9),1.4,1.15);door(u@TR(4.0,.03,0),c=(.12,.2,.3))
    for x in(0.0,w-.2):
        for y in(-.02,d-.18):box((x,y,0),(x+.2,y+.2,2.65),con,u)
    box((-.1,-.7,2.65),(w+.1,d+.1,2.8),con,u)
    for x in(.15,w-.15,w/2):
        for y in(.15,d-.15):rebar(u@TR(x,y,2.8),.75)
    gm=flat('grade',(.82,.82,.8),.45,.1)
    for z in(.5,1.0):tube([(-.1,-1.03,z),(w+.1,-1.03,z)],.018,gm,u,res=2)
    for i in range(int(w/.13)+1):tube([(-.05+i*.13,-1.03,0),(-.05+i*.13,-1.03,1.0)],.007,gm,u,res=1)
    box((w-2.2,d-2.4,2.8),(w-.6,d-.8,3.5),con,u);p=u@Vector((w-1.4,d-1.6,3.5));tank(*p)
def wallm(at,length,courses,ops):
    p=at.translation;a=at.to_euler().z;wall((p.x,p.y),a,length,courses,ops,p.z)
def colonial(at,c=(.94,.92,.86),w=9.5,d=7.5):
    m=plaster(c);h=2.9;bl=flat('azul',(.03,.13,.36),.5);wd=world_mat('madeira','wood_planks_dirt',1)
    a=at@TR(0,2.2,.25)
    box((-.3,-2.5,0),(w+.3,d+.2,.25),world_mat('ladrilho','red_brick_03',2.0,(1.1,.7,.55)),at@TR(0,2.2,0)@Matrix.Translation((0,0,0)))
    shell(a,w,d-2.2,h,m,[(1,2.2,.9,2.1),(3,4,0,2.15),(5.0,6.2,.9,2.1),(7.2,8.4,.9,2.1)],[(1.5,2.7,1,2.1)])
    for x in(1,5.0,7.2):
        window(a@TR(x,0,.9),1.2,1.2,False,bl)
        for s in(-.52,1.24):box((x+s,-.03,.88),(x+s+.48,0,2.12),bl,a)
    door(a@TR(3,.03,0),1,2.15,(.03,.13,.36));box((0,-.012,0),(w,0,.55),bl,a)
    gable(a,w,d-2.2,h,mat=m,pitch=26);roof(a@TR(-.5,-2.6,h-1.12),w+1,2.25,20)
    for i in range(6):box((i*(w-.15)/5,-2.2,0),(i*(w-.15)/5+.15,-2.05,h-.95),wd,a)
    box((-.2,-2.22,h-1.02),(w+.2,-2.03,h-.88),wd,a)
def moderna(at,c=(.93,.93,.91),w=10,d=9):
    m=plaster(c);g=plaster((.25,.26,.27));wd=world_mat('ripado','wood_planks_dirt',1.4,(1.25,.75,.45),.55);dk=flat('perfil',(.03,.03,.03),.35,.5)
    shell(at,6,d,3,m,[(.8,2.0,0,2.5),(2.8,5.4,.3,2.5)]);door(at@TR(.8,.03,0),1.2,2.5,(.3,.15,.06));window(at@TR(2.8,0,.3),2.6,2.2,False,dk)
    box((6,3,0),(w,d,3),g,at);gate(at@TR(6.2,2.98,0),3.5,2.6,(.16,.16,.17),True)
    box((-.2,-1.2,3),(w+.2,d,3.3),m,at);u=at@TR(1.6,-1.2,3.3)
    shell(u,w-1.4,6.5,3,m,[(.7,4.2,.1,2.5),(5.4,7.8,.9,2.4)],[(1.5,3,1,2.2)]);window(u@TR(.7,0,.1),3.5,2.4,False,dk);window(u@TR(5.4,0,.9),2.4,1.5,False,dk)
    for i in range(16):box((4.35+i*.06,-.05,0),(4.385+i*.06,.0,3.0),wd,u)
    box((-.12,-.35,3),(w-1.28,6.6,3.45),g,u)
    vg=flat('gc',(.5,.62,.62),.03,0,.25);box((.4,-.5,0),(4.4,-.485,.95),vg,u);box((.4,-.6,-.15),(4.4,0,0),m,u)
    box((9.6,-1.0,0),(9.8,-.8,3),m,at)
def muro(at,w,c=None,h=1.9,gx=2,gw=3.2,gc=(.3,.32,.35),closed=False):
    if c:boxwall(at,w,h,.14,plaster(c),[(gx,gx+gw,0,h+.1)]);box((0,-.03,h),(gx,.17,h+.05),world_mat('conc','grey_plaster_02',1.2),at);box((gx+gw,-.03,h),(w,.17,h+.05),world_mat('conc','grey_plaster_02',1.2),at)
    else:wallm(at@TR(0,.05),w,int(h/.203),[(gx,gx+gw,0,9)])
    gate(at@TR(gx,.05),gw,h,gc,closed)
def bags(at,n=4):
    for i in range(n):put('cement_bag',at@TR((i%2)*.5+random.uniform(-.02,.02),0,(i//2)*.165,random.uniform(-4,4)))
def masseira(at):
    b=flat('plast',(.03,.03,.033),.55)
    v=[];f=[];P=[(.55,.38,.0),(.66,.47,.26),(.69,.5,.26),(.69,.5,.245),(.64,.45,.25),(.53,.36,.02)]
    for x,y,z in P:v+=[(x,y,z),(-x,y,z),(-x,-y,z),(x,-y,z)]
    for j in range(5):
        for i in range(4):f.append((j*4+i,j*4+(i+1)%4,j*4+4+(i+1)%4,j*4+4+i))
    f+=[(3,2,1,0),(20,21,22,23)];mesh('cocho',v,f,b,at=at)
def palms(ps):pass
def tree(x,y,s=1.6,rz=0):put('island_tree_02',TR(x,y,0,rz,s))
def fpv(body_z,setup,look,lens=22,shirt=(.8,.8,.76)):
    """jogador na origem olhando -Y"""
    h=Human(muscle=.8);m=outfit(shirt,.6);z=-h.zmin
    setup(h,lambda p:Vector((p[0],p[1],p[2]-z-body_z)));h.build(m,CLO(m)[:2],2,True);trans(h,TR(0,0,z+body_z));return Matrix.Translation((0,0,z+body_z))
def arm(h,sd,grip,knu,fwd,curl,thumb=(20,25,30),off=.028,pole=None):
    s=1 if sd=='L' else -1;pole=pole or (s*.6,.5,-1);t=Vector(grip)-Vector(fwd).normalized()*.09
    for _ in range(4):
        h.ik('upperarm01.'+sd,'lowerarm01.'+sd,'wrist.'+sd,t,pole);h.hand(sd,knu,fwd);t=h.h('wrist.'+sd)+(Vector(grip)-h.grip(sd,off))
    h.curl(sd,curl,thumb)
