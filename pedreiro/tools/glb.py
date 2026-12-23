import json,struct,numpy as np,io
from PIL import Image
class GLB:
    def __init__(s):s.b=b'';s.j=dict(asset=dict(version='2.0',generator='mestre'),scene=0,scenes=[dict(nodes=[])],nodes=[],meshes=[],materials=[],textures=[],images=[],samplers=[{}],accessors=[],bufferViews=[],buffers=[])
    def view(s,d,t=None):
        s.b+=b'\0'*(-len(s.b)%4);v=dict(buffer=0,byteOffset=len(s.b),byteLength=len(d));
        if t:v['target']=t
        s.b+=d;s.j['bufferViews'].append(v);return len(s.j['bufferViews'])-1
    def acc(s,a,ty,t=None,norm=False):
        ct={'float32':5126,'uint16':5123,'uint32':5125,'uint8':5121}[str(a.dtype)];d=dict(bufferView=s.view(a.tobytes(),t),componentType=ct,count=len(a),type=ty)
        if norm:d['normalized']=True
        if ty=='VEC3':d['min']=a.min(0).tolist();d['max']=a.max(0).tolist()
        elif ty=='SCALAR':pass
        s.j['accessors'].append(d);return len(s.j['accessors'])-1
    def tex(s,im,size=512,png=False,q=86):
        im=im.resize((size,size),Image.LANCZOS) if size else im;f=io.BytesIO();im.convert('RGBA' if png else 'RGB').save(f,'PNG' if png else 'JPEG',quality=q)
        s.j['images'].append(dict(bufferView=s.view(f.getvalue()),mimeType='image/png' if png else 'image/jpeg'));s.j['textures'].append(dict(source=len(s.j['images'])-1,sampler=0));return len(s.j['textures'])-1
    def mat(s,name,tex=None,col=(1,1,1,1),rough=.8,metal=0,alpha=None,double=False):
        p=dict(baseColorFactor=list(col),roughnessFactor=rough,metallicFactor=metal)
        if tex is not None:p['baseColorTexture']=dict(index=tex)
        m=dict(name=name,pbrMetallicRoughness=p,doubleSided=double)
        if alpha:m.update(alphaMode='MASK',alphaCutoff=alpha)
        s.j['materials'].append(m);return len(s.j['materials'])-1
    def save(s,p):
        s.j={k:v for k,v in s.j.items() if v!=[]};s.b+=b'\0'*(-len(s.b)%4);s.j['buffers']=[dict(byteLength=len(s.b))]
        j=json.dumps(s.j,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
        open(p,'wb').write(struct.pack('<III',0x46546C67,2,28+len(j)+len(s.b))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(s.b),0x004E4942)+s.b)
def tris(me):
    """malha blender -> vertices unicos por (v,uv,normal)"""
    me.calc_loop_triangles();n=len(me.loops);vi=np.empty(n,int);me.loops.foreach_get('vertex_index',vi)
    co=np.empty(len(me.vertices)*3,np.float32);me.vertices.foreach_get('co',co);co=co.reshape(-1,3)
    nr=np.empty(n*3,np.float32);me.corner_normals.foreach_get('vector',nr);nr=nr.reshape(-1,3)
    uv=np.zeros((n,2),np.float32)
    if me.uv_layers:me.uv_layers[0].data.foreach_get('uv',uv.reshape(-1)) if False else None
    if me.uv_layers:
        t=np.empty(n*2,np.float32);me.uv_layers[0].data.foreach_get('uv',t);uv=t.reshape(-1,2).copy();uv[:,1]=1-uv[:,1]
    lt=np.empty(len(me.loop_triangles)*3,int);me.loop_triangles.foreach_get('loops',lt)
    key=np.c_[vi,np.round(uv*4096),np.round(nr*60)].astype(int);_,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.ravel()
    sw=lambda a:np.stack([a[:,0],a[:,2],-a[:,1]],1).astype(np.float32)
    return sw(co[vi[ix]]),sw(nr[ix]),uv[ix],inv[lt].reshape(-1,3),vi[ix]
