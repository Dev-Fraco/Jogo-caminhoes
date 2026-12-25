# robô observador: lê esqueletos 3D extraídos de vídeo, separa tomadas, mede confiança e acha gestos com a bola
import sys; sys.path.insert(0,'../build')
import numpy as np,json
SH={v[k][0]:v[k][2] for v in json.load(open('shards.json')).values() for k in range(len(v))}
# 0 pelve 1-3 dir 4-6 esq 7 coluna 8 torax 9 nariz 10 topo 11-13 esq 14-16 dir
B=[(0,1),(1,2),(2,3),(0,4),(4,5),(5,6),(0,7),(7,8),(8,9),(9,10),(8,11),(11,12),(12,13),(8,14),(14,15),(15,16)]
def lp(x,s):
    k=int(3*s)+1; w=np.exp(-.5*(np.arange(-k,k+1)/s)**2); w/=w.sum(); y=np.concatenate([np.repeat(x[:1],k,0),x,np.repeat(x[-1:],k,0)]); s0=y.shape; y=y.reshape(len(y),-1); return np.stack([np.convolve(y[:,i],w,'valid') for i in range(y.shape[1])],1).reshape((len(x),)+s0[1:])
def carrega(v):
    A=np.load(f'esq/{v}.npy').astype(float); r=(A-A[:,:1])*[1,-1,-1]; bl=np.stack([np.linalg.norm(r[:,a]-r[:,b],axis=1) for a,b in B],1)
    perna=(bl[:,1]+bl[:,2]+bl[:,4]+bl[:,5])/2; return r,bl,perna
def tomadas(v):
    r,bl,p=carrega(v); n=len(r); q=r/np.maximum(p,1)[:,None,None]; d=np.linalg.norm(np.diff(q,axis=0),axis=2).mean(1); corte=np.where(d>.14)[0]+1; e=[0,*corte,n]; T=[]
    for a,b in zip(e[:-1],e[1:]):
        if b-a<24: continue
        c=bl[a:b]/p[a:b,None]; T.append((a,b,float(c.std(0).mean()),float(np.median(p[a:b]))))
    return r,p,T
def gestos(v):
    r,p,T=tomadas(v); fps=SH[v]; G=[]
    for a,b,cf,esc in T:
        if esc<35: continue
        x=lp(r[a:b]/esc,1.0); up=np.array([0,1.,0]); lado=x[:,4]-x[:,1]; f=np.cross(lado,up); f/=np.maximum(np.linalg.norm(f,axis=1,keepdims=True),1e-6)
        for s,i,o in(('R',3,6),('L',6,3)):
            rel=x[:,i]-x[:,o]; vel=np.gradient(x[:,i],axis=0)*30; sp=np.linalg.norm(vel,axis=1); 
            for k in range(8,len(x)-8):
                if sp[k]==sp[max(0,k-7):k+8].max() and sp[k]>3.2: G.append(dict(v=v,t=(a+k)/fps,k=a+k,a=a,b=b,pe=s,vel=float(sp[k]),alt=float(rel[k,1]),conf=cf,esc=esc))
    return T,G
if __name__=='__main__':
    import glob,os
    for f in sorted(glob.glob('esq/*.npy')):
        v=f[4:-4]; T,G=gestos(v); r,p,_=tomadas(v); x=r/np.maximum(p,1)[:,None,None]; h=x[:,4]-x[:,1]; fr=np.cross(h,[0,1.,0]); kn=(x[:,2]+x[:,5]-x[:,3]-x[:,6]-x[:,1]-x[:,4]+x[:,3]*0)*.5
        jo=x[:,2]-(x[:,1]+x[:,3])/2+x[:,5]-(x[:,4]+x[:,6])/2; print(v,'tomadas',len(T),'seg',round(sum(b-a for a,b,_,_ in T)/30),'gestos',len(G),'joelho p/ frente',round(float(((jo*fr).sum(1)>0).mean()),2),'conf',round(float(np.median([t[2] for t in T])),3),'escala',[round(t[3]) for t in T][:12])
