"""Textura de gramado: lâminas desenhadas uma a uma (cor + normal), sem emenda."""
import numpy as np
from PIL import Image,ImageDraw
O='../assets/'; S=1024; r=np.random.default_rng(7)
col=Image.new('RGB',(S,S),(22,30,10)); nor=Image.new('RGB',(S,S),(128,128,255)); a=ImageDraw.Draw(col); b=ImageDraw.Draw(nor)
N=26000
for i in range(N):
    z=i/N; x,y=r.random(2)*S; an=r.random()*6.283; L=(22+34*r.random()); w=2.2+2.2*r.random(); bend=(r.random()-.5)*.9
    pts=[]; px,py=x,y
    for k in range(4): pts.append((px,py)); px+=np.cos(an+bend*k/3)*L/3; py+=np.sin(an+bend*k/3)*L/3
    dry=r.random()<.035; g=.32+.68*z; base=np.array([150,140,72]) if dry else np.array([70+26*r.random(),116+26*r.random(),34+14*r.random()])
    tilt=(r.random()-.5)*1.1
    for k in range(3):
        c=tuple(int(v) for v in np.clip(base*g*(.72+.2*k),0,255)); (x0,y0),(x1,y1)=pts[k],pts[k+1]; d=np.array([y1-y0,x0-x1]); d=d/np.linalg.norm(d)
        n=np.array([d[0]*tilt+np.cos(an)*.35,-(d[1]*tilt+np.sin(an)*.35),1]); n/=np.linalg.norm(n); nc=tuple(int(v) for v in n*127+128)
        w0,w1=w*(1-k*.27),w*(1-(k+1)*.27); P=np.array([(x0+d[0]*w0/2,y0+d[1]*w0/2),(x1+d[0]*w1/2,y1+d[1]*w1/2),(x1-d[0]*w1/2,y1-d[1]*w1/2),(x0-d[0]*w0/2,y0-d[1]*w0/2)])
        for ox in(0,-S,S):
            for oy in(0,-S,S):
                Q=P+[ox,oy]
                if Q[:,0].max()<0 or Q[:,0].min()>S or Q[:,1].max()<0 or Q[:,1].min()>S: continue
                q=[tuple(v) for v in Q]; a.polygon(q,fill=c); b.polygon(q,fill=nc)
col.save(O+'grama.webp',quality=82); nor.save(O+'grama_n.webp',quality=84); col.resize((500,500)).save('../g.png'); print(np.asarray(col).mean((0,1)))
