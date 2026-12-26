# materiais com grafismo, relevo fino e uvs de projecao
from kit import *
D=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/'
DEC={'tanque','aleta','rabeta'};GRADE={'tampa'}
def uvs():
    for o in OBJ:
        me=o.data;n=o.name.split('.')[0];u=me.uv_layers.new(name='proj') if 'proj' not in me.uv_layers else me.uv_layers['proj'];me.uv_layers.active=u
        for p in me.polygons:
            c=None
            for li in p.loop_indices:
                v=me.vertices[me.loops[li].vertex_index].co;x,y,z=v.x,v.z,-v.y;px,py,pw=227+x*K,1172-y*K,z*K
                if n=='pneu':
                    cx=664 if o['part']=='roda_dianteira' else 227;a=math.atan2(py-1076,px-cx)/(2*math.pi);c=a if c is None else c;a+=round(c-a);r=math.hypot(py-1076,px-cx);wt=17.5 if cx==664 else 22.5
                    s=0 if r<82 else .5+.5*pw/wt*.98;u.data[li].uv=(a*13,s)
                elif n in('facho','faixa'):u.data[li].uv=((pw+36)/72,1-(py-895)/65)
                else:u.data[li].uv=((px-80)/700,1-(py-770)/420)
def img(f,data=False):
    i=bpy.data.images.load(D+f,check_existing=True);i.colorspace_settings.name='Non-Color' if data else 'sRGB';return i
def build():
    for n,d in list(MATS.items()):
        for var in('','+g','+t'):
            m=getmat(n) if not var else (bpy.data.materials.get(n+var) or bpy.data.materials.new(n+var));m.use_nodes=True;N=m.node_tree.nodes;L=m.node_tree.links;b=N['Principled BSDF']
            I=b.inputs;I['Base Color'].default_value=(*d['c'],1);I['Metallic'].default_value=d['metal'];I['Roughness'].default_value=d['rough'];I['Coat Weight'].default_value=0;I['Emission Color'].default_value=(*d['c'],1);I['Emission Strength'].default_value=d['emit']
            def tx(f,data=False,ext='EXTEND'):
                t=N.new('ShaderNodeTexImage');t.image=img(f,data);t.extension=ext;u=N.new('ShaderNodeUVMap');u.uv_map='proj';L.new(u.outputs[0],t.inputs[0]);return t
            def bump(sock,st,dist):p=N.new('ShaderNodeBump');p.inputs['Strength'].default_value=st;p.inputs['Distance'].default_value=dist;L.new(sock,p.inputs['Height']);L.new(p.outputs[0],I['Normal'])
            def mixc(fac,A,Bv):
                q=N.new('ShaderNodeMix');q.data_type='RGBA';L.new(fac,q.inputs[0]);q.inputs[6].default_value=(*A,1) if not hasattr(A,'links') else (0,0,0,1)
                if hasattr(A,'links'):L.new(A,q.inputs[6])
                if hasattr(Bv,'links'):L.new(Bv,q.inputs[7])
                else:q.inputs[7].default_value=(*Bv,1)
                return q.outputs[2]
            if var=='+g':
                t=tx('grafismo.png',ext='CLIP');L.new(mixc(t.outputs[1],d['c'],t.outputs[0]),I['Base Color']);q=N.new('ShaderNodeMapRange');q.inputs[3].default_value=d['metal'];q.inputs[4].default_value=.05;L.new(t.outputs[1],q.inputs[0]);L.new(q.outputs[0],I['Metallic'])
            elif var=='+t':
                t=tx('relevo.png',True);bump(t.outputs[0],1,.005);r=N.new('ShaderNodeMapRange');r.inputs[1].default_value=.1;r.inputs[2].default_value=.45;L.new(t.outputs[0],r.inputs[0]);L.new(mixc(r.outputs[0],(.001,.001,.001),d['c']),I['Base Color'])
            elif n=='pneu':
                t=tx('pneu.png',True,'REPEAT');bump(t.outputs[0],1,.006);L.new(mixc(t.outputs[0],(.0015,.0015,.0015),d['c']),I['Base Color'])
            elif n=='lente':t=tx('farol.png');L.new(t.outputs[0],I['Base Color']);L.new(t.outputs[0],I['Emission Color']);I['Emission Strength'].default_value=.35
            elif n in('banco','fosco','preto'):
                t=N.new('ShaderNodeTexNoise');t.inputs['Scale'].default_value=420 if n!='banco' else 260;t.inputs['Detail'].default_value=2;bump(t.outputs[0],.22 if n=='banco' else .05,.0009)
    for o in OBJ:
        n=o.name.split('.')[0];suf='+g' if n in DEC else '+t' if n in GRADE else ''
        if suf:
            for i,m in enumerate(o.data.materials):o.data.materials[i]=bpy.data.materials[m.name+suf] if '+' not in m.name and not(n in DEC and m.name=='fosco') else m
uvs();build()
