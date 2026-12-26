# junta as pecas, abre as uvs e assa cor, relevo, brilho, metal, sombra e luz
import time,os;t0=time.time()
from moto2 import *
from pintura import *
def say(*a):print(*a,round(time.time()-t0,1),flush=True)
sc=bpy.context.scene;sc.render.engine='CYCLES';dg=bpy.context.evaluated_depsgraph_get()
sel=lambda l,a=None:(bpy.ops.object.select_all(action='DESELECT'),[o.select_set(True) for o in l],setattr(bpy.context.view_layer.objects,'active',a or l[0]))
for o in OBJ:
    sel([o]);bpy.ops.object.convert(target='MESH');o.data.set_sharp_from_angle(angle=math.radians(o['ang']))
W={'tanque':3.4,'aleta':4.2,'rabeta':3.6,'facho':3.2,'faixa':3.2,'pneu':1.15,'tampa':1.8,'ladofarol':1.8,'paralama':1.5,'lateral':1.5,'saia':1.5,'placa_quadro':1.4,'viseira':1.4,'banco':1.3,'filete':1.3,'miolo':.3,'miolorabeta':.4,'miolofarol':.3,'fundobar':.3,'carter':.7,'aleta_m':.55,'corrente':.6,'colmeia':.4,'cilindro':.4,'mesa':.6,'viga':.7,'viga2':.6,'coletor':.7,'radnucleo':.3,'fundofarol':.6}
for o in OBJ:a=o.data.attributes.new('peso','FLOAT','FACE');v=W.get(o.name.split('.')[0],.85);a.data.foreach_set('value',[v]*len(o.data.polygons))
import json
NOMES=sorted({o.name.split('.')[0] for o in OBJ});json.dump(NOMES,open(D+'nomes.json','w'))
for o in OBJ:a=o.data.attributes.new('_PECA','FLOAT','POINT');a.data.foreach_set('value',[float(NOMES.index(o.name.split('.')[0]))]*len(o.data.vertices))
parts={}
for o in OBJ:parts.setdefault(o['part'],[]).append(o)
PV={'corpo':(0,0,0),'guidao':P(*at(30,-7)),'roda_dianteira':P(*FC),'balanca':P(404,1068),'roda_traseira':P(*RC)};PAR={'guidao':'corpo','roda_dianteira':'guidao','balanca':'corpo','roda_traseira':'balanca'}
J={}
for p,l in parts.items():
    sel(l);bpy.ops.object.join();o=bpy.context.view_layer.objects.active;o.name=p;J[p]=o;v=PV[p];sc.cursor.location=(v[0],-v[2],v[1]);bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
L=list(J.values());sel(L);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.quads_convert_to_tris();bpy.ops.object.mode_set(mode='OBJECT')
for o in L:u=o.data.uv_layers.new(name='atlas');o.data.uv_layers.active=u;u.active_render=True
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(75),island_margin=.0006,area_weight=.2,correct_aspect=True,scale_to_bounds=False);say('uv')
bpy.ops.uv.average_islands_scale();bpy.ops.object.mode_set(mode='OBJECT')
for o in L:
    me=o.data;n=len(me.loops);u=np.zeros(n*2);me.uv_layers['atlas'].data.foreach_get('uv',u);u=u.reshape(-1,2);w=np.zeros(len(me.polygons));me.attributes['peso'].data.foreach_get('value',w)
    u*=np.repeat(w,3)[:,None];me.uv_layers['atlas'].data.foreach_set('uv',u.ravel())
    # costas das pecas de carenagem ficam pequenas
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.pack_islands(margin=.0006,rotate=True,shape_method='CONCAVE');bpy.ops.object.mode_set(mode='OBJECT')
A=0
for o in L:
    me=o.data;u=np.zeros(len(me.loops)*2);me.uv_layers['atlas'].data.foreach_get('uv',u);u=u.reshape(-1,3,2);A+=np.abs(np.cross(u[:,1]-u[:,0],u[:,2]-u[:,0])).sum()/2
print('uso da textura',round(A,3));say('pack','triangulos',sum(len(o.data.polygons) for o in L))
bpy.ops.wm.save_as_mainfile(filepath=D+'pronta.blend')
