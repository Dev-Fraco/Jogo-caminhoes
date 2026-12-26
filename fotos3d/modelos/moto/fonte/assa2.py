import bpy,sys,time,math;t0=time.time();D=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/'
bpy.ops.wm.open_mainfile(filepath=D+'pronta.blend');sc=bpy.context.scene;sc.render.engine='CYCLES';k=sys.argv[1];sz=int(sys.argv[2]);sc.cycles.samples=int(sys.argv[3]);sc.cycles.use_denoising=False
L=[o for o in sc.objects if o.type=='MESH'];im=bpy.data.images.new(k,sz,sz,alpha=False,float_buffer=False);im.colorspace_settings.name='sRGB' if k in('cor','luz') else 'Non-Color'
for m in {m for o in L for m in o.data.materials}:
    N=m.node_tree.nodes;K=m.node_tree.links;t=N.new('ShaderNodeTexImage');t.image=im;b=N['Principled BSDF'];out=next(n for n in N if n.type=='OUTPUT_MATERIAL')
    if k in('cor','rm','luz'):
        e=N.new('ShaderNodeEmission')
        def feed(name,sock):
            i=b.inputs[name]
            if i.is_linked:K.new(i.links[0].from_socket,sock)
            else:
                v=i.default_value
                sock.default_value=v if sock.type==i.type else (v,v,v,1)
        if k=='cor':feed('Base Color',e.inputs[0])
        elif k=='luz':feed('Emission Color',e.inputs[0]);e.inputs[1].default_value=b.inputs['Emission Strength'].default_value*2
        else:
            c=N.new('ShaderNodeCombineColor');c.inputs[0].default_value=1;feed('Roughness',c.inputs[1]);feed('Metallic',c.inputs[2]);K.new(c.outputs[0],e.inputs[0])
        K.new(e.outputs[0],out.inputs[0])
    N.active=t
bpy.ops.object.select_all(action='DESELECT');[o.select_set(True) for o in L];bpy.context.view_layer.objects.active=L[0]
sc.render.bake.margin=8;sc.world=bpy.data.worlds.new('w') if not sc.world else sc.world;sc.world.light_settings.distance=.35
bpy.ops.object.bake(type={'cor':'EMIT','rm':'EMIT','luz':'EMIT','rel':'NORMAL','som':'AO'}[k],use_clear=True,margin=8);im.filepath_raw=D+f'b_{k}.png';im.file_format='PNG';im.save();print(k,round(time.time()-t0,1))
