import numpy as np
def mul(a,b):
    ax,ay,az,aw=np.moveaxis(a,-1,0);bx,by,bz,bw=np.moveaxis(b,-1,0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz],-1)
def inv(a): return a*np.array([-1,-1,-1,1.])
def rot(q,v):
    q,v=np.broadcast_arrays(q,np.concatenate([v,np.zeros(v.shape[:-1]+(1,))],-1)); return mul(mul(q,v),inv(q))[...,:3]
def aa(ax,ang):
    ax=np.asarray(ax,float); ax=ax/np.linalg.norm(ax,axis=-1,keepdims=True); ang=np.asarray(ang,float)[...,None]/2
    return np.concatenate([ax*np.sin(ang),np.cos(ang)*np.ones(np.broadcast_shapes(ang.shape,ax.shape[:-1]+(1,)))],-1) if ax.ndim>1 or ang.ndim==1 else np.concatenate([np.broadcast_to(ax,ang.shape[:-1]+(3,))*np.sin(ang),np.cos(ang)],-1)
def norm(q): return q/np.linalg.norm(q,axis=-1,keepdims=True)
def between(a,b):
    a=a/np.linalg.norm(a,axis=-1,keepdims=True); b=b/np.linalg.norm(b,axis=-1,keepdims=True)
    return norm(np.concatenate(np.broadcast_arrays(np.cross(a,b)),-1).reshape(np.broadcast_shapes(a.shape,b.shape)) if 0 else np.concatenate([np.cross(a,b),1+(a*b).sum(-1,keepdims=True)],-1))
def slerp(a,b,t):
    d=(a*b).sum(-1,keepdims=True); b=np.where(d<0,-b,b); d=np.clip(abs(d),0,1); t=np.asarray(t)
    if t.ndim: t=t.reshape(t.shape+(1,)*(d.ndim-t.ndim))
    th=np.arccos(d); s=np.sin(th); k=s<1e-4; s=np.where(k,1,s)
    return norm(np.where(k,a*(1-t)+b*t,np.sin((1-t)*th)/s*a+np.sin(t*th)/s*b))
def yaw(q): # rumo (y) da frente +z
    f=rot(q,np.broadcast_to([0,0,1.],q.shape[:-1]+(3,))); return np.arctan2(f[...,0],f[...,2])
def cont(Q):
    for i in range(1,len(Q)): s=(Q[i]*Q[i-1]).sum(-1,keepdims=True); Q[i]=np.where(s<0,-Q[i],Q[i])
    return Q
