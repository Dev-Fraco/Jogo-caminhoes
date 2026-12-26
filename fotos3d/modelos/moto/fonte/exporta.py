import bpy,sys,math,json,struct,io,os
from PIL import Image,ImageFilter
import numpy as np
D=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/';tris=int(sys.argv[1]);nome=sys.argv[2];tam=int(sys.argv[3])
c=np.asarray(Image.open(D+'b_cor.png').convert('RGB')).astype(float)/255;ao=np.asarray(Image.open(D+'b_som.png').convert('L').filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(1)).resize((4096,4096),2)).astype(float)/255
lin=np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)*(.42+.58*ao[...,None]);c=np.where(lin<=.0031308,lin*12.92,1.055*np.clip(lin,0,1)**(1/2.4)-.055)
Image.fromarray((c*255+.5).astype('uint8')).resize((tam,tam),1).save(D+'t_cor.jpg',quality=90,subsampling=0);Image.open(D+'b_rel.png').convert('RGB').resize((tam,tam),1).save(D+'t_rel.jpg',quality=90,subsampling=0);Image.fromarray((ao*255).astype('uint8')).convert('RGB').resize((tam//2,tam//2),1).save(D+'t_som.jpg',quality=82)
bpy.ops.wm.open_mainfile(filepath=D+'pronta.blend');L=[o for o in bpy.context.scene.objects if o.type=='MESH']
G={'pintura':(.25,.34,'azul azul+g vermelho mola'),'plastico':(0,.5,'preto preto+g preto+t fosco fosco+g fosco+t ferro aro placa reservatorio visor banco'),'metal':(.9,.27,'ouro cromo prata aluminio disco corrente espelho refletor'),'borracha':(0,.82,'pneu'),'luzes':(0,.2,'lente lanterna pisca')}
KEEP=lambda x:(x,) if min(abs(x-y) for y in(3.4,4.2,3.6,3.2,1.3))<.01 else ()
ims={k:bpy.data.images.load(D+f't_{k}.jpg') for k in('cor','rel')};ims['rel'].colorspace_settings.name='Non-Color';NM={}
for g,(me,ro,ns) in G.items():
    m=bpy.data.materials.new(g);m.use_nodes=True;m.use_backface_culling=True;N=m.node_tree.nodes;K=m.node_tree.links;b=N['Principled BSDF'];b.inputs['Metallic'].default_value=me;b.inputs['Roughness'].default_value=ro
    t=N.new('ShaderNodeTexImage');t.image=ims['cor'];K.new(t.outputs[0],b.inputs['Base Color']);r=N.new('ShaderNodeTexImage');r.image=ims['rel'];q=N.new('ShaderNodeNormalMap');q.uv_map='atlas';K.new(r.outputs[0],q.inputs[1]);K.new(q.outputs[0],b.inputs['Normal']) if g!='pintura' else (N.remove(r),N.remove(q))
    for n in ns.split():NM[n]=m
tot=sum(len(o.data.polygons) for o in L)
for o in L:
    me=o.data;im=[NM[m.name] for m in me.materials];un=list(dict.fromkeys(im));ix=[un.index(im[p.material_index]) for p in me.polygons];me.materials.clear();[me.materials.append(m) for m in un];[setattr(p,'material_index',i) for p,i in zip(me.polygons,ix)]
    for u in [u.name for u in me.uv_layers if u.name!='atlas']:me.uv_layers.remove(me.uv_layers[u])
    for a in [a.name for a in me.attributes if a.name in('peso',) and tris>=tot]:pass
    if tris<tot:
        vg=o.vertex_groups.new(name='g');a=me.attributes['peso'].data;keep={v for p in me.polygons if a[p.index].value in KEEP(a[p.index].value) for v in p.vertices};vg.add([v.index for v in me.vertices if v.index not in keep],1,'REPLACE');vg.add(list(keep),.02,'REPLACE')
        q=o.modifiers.new('d','DECIMATE');q.ratio=tris/tot;q.use_collapse_triangulate=True;q.vertex_group='g';q.vertex_group_factor=1
bpy.context.view_layer.update();O={o.name:o for o in L}
for f,p in(('guidao','corpo'),('roda_dianteira','guidao'),('balanca','corpo'),('roda_traseira','balanca')):w=O[f].matrix_world.copy();O[f].parent=O[p];O[f].matrix_parent_inverse=O[p].matrix_world.inverted();bpy.context.view_layer.update()
for o in L:mw=o.matrix_world.copy();o.matrix_parent_inverse.identity();o.matrix_world=mw;bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=D+nome,export_format='GLB',export_apply=True,export_image_format='AUTO',export_tangents=False,export_yup=True,export_attributes=True)
d=open(D+nome,'rb').read();n=struct.unpack('<I',d[12:16])[0];j=json.loads(d[20:20+n]);print(nome,len(d)//1024,'KB',[(x['name'],[round(v,3) for v in x.get('translation',[0,0,0])]) for x in j['nodes']],'tri',sum(j['accessors'][p['indices']]['count']//3 for m in j['meshes'] for p in m['primitives']),[m['name'] for m in j['materials']],len(j['images']))
