import numpy as np,random,math
from PIL import Image,ImageDraw,ImageFilter
O='/home/user/Jogo-caminhoes/pedreiro/public/t/';R=np.random.default_rng(3);random.seed(3)
def noise(n,o=5,s=4):
    a=np.zeros((n,n));am=1;t=0
    for k in range(o):
        c=s*2**k
        if c>n:break
        g=R.random((c,c));g=np.pad(g,((0,1),(0,1)),'wrap');a+=am*np.asarray(Image.fromarray((g*255).astype('uint8')).resize((n+n//c,)*2,Image.BICUBIC).crop((0,0,n,n)),float)/255;t+=am;am*=.55
    a/=t;return (a-a.min())/(a.max()-a.min())
def nrm(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s;v=np.stack([-dx,dy,np.ones_like(h)],-1);v/=np.linalg.norm(v,axis=-1,keepdims=True);return Image.fromarray(((v*.5+.5)*255).astype('uint8'))
def sv(a,n,q=86):(a if isinstance(a,Image.Image) else Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))).save(O+n+'.jpg',quality=q)
# reboco e outros normalizados para receber cor
for n in('reboco','massa'):
    a=np.asarray(Image.open(O+n+'_d.jpg').convert('L'),float)/255;b=np.asarray(Image.fromarray((a*255).astype('uint8')).filter(ImageFilter.GaussianBlur(120)),float)/255
    a=.86+(a-b)*1.1;sv(np.repeat(a[...,None],3,2),n+'_d')
# parede de tijolo baiano: 1024px = 4 tijolos (1.212m) x 6 fiadas (1.218m)
N=1024;H=np.zeros((N,N));C=np.zeros((N,N,3));bw=N/4;bh=N/6;n1=noise(N,7,8);n2=noise(N,8,64)
C[:]=np.array([.50,.485,.45])*(.75+.5*n2[...,None])
H+=.15*n1
for r in range(6):
    for c in range(-1,5):
        x0=c*bw+(bw/2 if r%2 else 0)+6;y0=r*bh+6;x1=x0+bw-11;y1=y0+bh-11
        a,b=int(max(0,x0)),int(min(N,x1));y0,y1=int(y0),int(y1)
        if b<=a:continue
        random.seed(r*7+(c%4));k=random.uniform(.80,1.12);hue=random.uniform(-.04,.04)
        yy=np.arange(y0,y1);g=(np.abs(((yy-y0)/(y1-y0)*7)%1-.5)<.36).astype(float);col=np.array([.80+hue,.40+hue*.6,.22])*k
        C[y0:y1,a:b]=col*(.78+.4*n1[y0:y1,a:b,None])*(.9+.2*n2[y0:y1,a:b,None])*(.84+.16*g[:,None,None]);H[y0:y1,a:b]=.75+.25*g[:,None]+.06*n2[y0:y1,a:b]
sv(C,'tijolo_d');sv(nrm(np.asarray(Image.fromarray((H*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2)),float)/255,5),'tijolo_n')
# faces do bloco avulso: esquerda = lateral, direita = furos
S=512;im=np.zeros((S,2*S,3));h=np.full((S,2*S),.8);y=np.arange(S);g=(np.abs((y/S*7)%1-.5)<.36).astype(float)
im[:,:S]=np.array([.80,.40,.22])*(.84+.16*g[:,None,None]);h[:,:S]=.7+.3*g[:,None];im[:,S:]=[.80,.40,.22]
for i in range(2):
    for j in range(3):
        x0=S+int(S*(.10+i*.43));y0=int(S*(.07+j*.30));x1=x0+int(S*.36);y1=y0+int(S*.25);im[y0:y1,x0:x1]=[.13,.055,.03];h[y0:y1,x0:x1]=0
t=np.concatenate([noise(S,7,8),noise(S,7,8)],1);im*=(.75+.5*t[...,None]);sv(im,'bloco_d');sv(nrm(np.asarray(Image.fromarray((h*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2)),float)/255,4),'bloco_n')
# telha colonial: 1024 = 6 canais (1.2m) x 3 fiadas (1.2m)
x=(np.arange(N)/N*6)%1;y=(np.arange(N)/N*3)%1;prof=np.sqrt(np.clip(1-((x-.5)/.5)**2,0,1));prof=np.where(np.abs(x-.5)<.33,.35+.65*np.sqrt(np.clip(1-((x-.5)/.33)**2,0,1)),.3*np.abs((np.abs(x-.5)-.5))/.17)
H=prof[None,:]*.8+(y[:,None])*.2;C=np.zeros((N,N,3))
for i in range(6):
    for j in range(3):
        k=random.uniform(.78,1.12);C[j*N//3:(j+1)*N//3+1,int(i*N/6):int((i+1)*N/6)+1]=np.array([.72,.33,.19])*k
sh=np.where(prof[None,:]<.3,.42,.65+.4*prof[None,:])*(1-.45*np.exp(-((1-y[:,None])/.035)))
C*=sh[...,None]*(.68+.6*n1[...,None]);m=np.clip((noise(N,6,8)-.62)*3,0,.5)[...,None];C=C*(1-m)+np.array([.22,.2,.16])*m;sv(C,'telha_d');sv(nrm(H,9),'telha_n')
# folhagem (alfa)
def leaves(name,cols,L,n,narrow=.36):
    S=512;im=Image.new('RGBA',(S,S),(*cols[0],0));
    for i in range(n):
        t=i/n;r=S*.46*math.sqrt(random.random())*(1-.12*t);a=random.uniform(0,6.283);cx,cy=S/2+r*math.cos(a),S/2+r*math.sin(a);l=L*random.uniform(.7,1.2);an=a+random.uniform(-1,1)
        q=Image.new('RGBA',(int(l*2.4),)*2,(0,0,0,0));d=ImageDraw.Draw(q);c=random.choice(cols);k=.5+.65*t+random.uniform(-.1,.1);c=tuple(int(min(255,v*k)) for v in c);m=l*1.2
        p=[(m+l*u,m+l*narrow*math.sin((u+1)/2*math.pi)**.8*s) for s in(1,-1) for u in(np.linspace(-1,1,9) if s>0 else np.linspace(1,-1,9))];d.polygon(p,fill=(*c,255));d.line([(m-l,m),(m+l,m)],fill=tuple(int(min(255,v*1.25)) for v in c)+(255,),width=1)
        q=q.rotate(math.degrees(an),Image.BICUBIC);im.alpha_composite(q,(max(0,int(cx-m)),max(0,int(cy-m)))) if 0<=cx-m and 0<=cy-m and cx+m<S and cy+m<S else None
    im.save(O+name+'.png',optimize=True)
leaves('folha',[(74,104,40),(88,118,46),(60,92,38),(104,128,56)],27,620);leaves('ipe',[(238,190,30),(250,208,60),(226,168,20)],20,700,.6)
S=512;im=Image.new('RGBA',(S,S),(70,100,40,0));d=ImageDraw.Draw(im)
for i in range(150):
    u=i/150;y=S-8-u*(S-20);l=S*.44*math.sin(math.pi*(.12+.85*u))**.7
    for s in(-1,1):
        c=random.uniform(.7,1.15);d.polygon([(S/2,y),(S/2+s*l*.6,y-l*.32),(S/2+s*l,y-l*.45+l*.18),(S/2+s*l*.55,y-l*.22)],fill=(int(82*c),int(116*c),int(46*c),255))
d.line([(S/2,S),(S/2,10)],fill=(140,140,70,255),width=6);im.save(O+'palma.png',optimize=True)
# capim em tufo
im=Image.new('RGBA',(256,256),(90,110,45,0));d=ImageDraw.Draw(im)
for i in range(90):
    x=random.gauss(128,40);h=random.uniform(90,240);b=random.uniform(-50,50);c=random.uniform(.6,1.2);d.polygon([(x-3,256),(x+3,256),(x+b*.4+2,256-h*.6),(x+b,256-h)],fill=(int(104*c),int(118*c),int(50*c),255))
im.save(O+'capim.png',optimize=True)
# atlas de fachada 4x4
A=Image.new('RGBA',(2048,2048),(200,200,200,255));E=Image.new('RGB',(2048,2048));Q=Image.new('L',(2048,2048),190)
def cell(i):return (i%4)*512,(i//4)*512
def sub(i,f):
    a=Image.new('RGBA',(512,512),(200,200,200,255));e=Image.new('RGB',(512,512));q=Image.new('L',(512,512),190);f(a,ImageDraw.Draw(a),e,ImageDraw.Draw(e),ImageDraw.Draw(q));A.paste(a,cell(i));E.paste(e,cell(i));Q.paste(q,cell(i))
def grad(a,b,c0,c1):
    x0,y0,x1,y1=b
    for y in range(int(y0),int(y1)):
        t=(y-y0)/(y1-y0);ImageDraw.Draw(a).line([(x0,y),(x1,y)],fill=tuple(int(p+(r-p)*t) for p,r in zip(c0,c1)))
def win(fr,grade,lit=None,curt=False,n=2,vert=1):
    def f(a,d,e,ed,q):
        d.rectangle((0,0,512,512),fill=fr);w=512/n
        for i in range(n):
            for j in range(vert):
                hh=512/vert;b=(i*w+16,j*hh+16,(i+1)*w-16,(j+1)*hh-16);grad(a,b,(52,66,78),(24,30,36));q.rectangle(b,fill=22)
                if curt:
                    for k in range(14):
                        x=b[0]+k*(b[2]-b[0])/14;c=165+30*(k%2);d.rectangle((x,b[1],x+(b[2]-b[0])/14,b[3]),fill=(c,c-8,c-22))
                if lit:grad(e,b,lit,tuple(int(v*.6) for v in lit))
                d.rectangle(b,outline=tuple(int(v*.6) for v in fr[:3]),width=4)
        if grade:
            for x in range(20,512,44):d.line([(x,0),(x,512)],fill=(228,228,224),width=9);ed.line([(x,0),(x,512)],fill=(0,0,0),width=9)
            for y in(40,256,472):d.line([(0,y),(512,y)],fill=(236,236,230),width=9)
    return f
al=(206,208,210);sub(0,win(al,1));sub(1,win((188,190,192),0));sub(3,win((225,225,222),0,(255,205,130),True));sub(12,win(al,1,(255,190,110)))
def ven(a,d,e,ed,q):
    d.rectangle((0,0,512,512),fill=(38,66,120))
    for s in(0,256):
        d.rectangle((s+8,8,s+248,504),fill=(48,82,146),outline=(24,44,86),width=5)
        for y in range(34,480,20):d.rectangle((s+32,y,s+224,y+12),fill=(66,104,172));d.line([(s+32,y+14),(s+224,y+14)],fill=(20,36,74),width=4)
sub(2,ven)
def door(c,p=3):
    def f(a,d,e,ed,q):
        d.rectangle((0,0,512,512),fill=c)
        for i in range(400):y=random.random()*512;k=random.uniform(.88,1.1);x=random.random()*512;d.line([(x,y),(x+random.uniform(-3,3),y+140)],fill=tuple(int(min(255,v*k)) for v in c),width=3)
        for i in range(p):
            for x in(50,280):b=(x,40+i*155,x+182,165+i*155);d.rectangle(b,outline=tuple(int(v*.55) for v in c),width=7);d.rectangle((b[0]+9,b[1]+9,b[2]-3,b[3]-3),outline=tuple(int(min(255,v*1.25)) for v in c),width=4)
        d.rectangle((455,262,490,276),fill=(205,205,205));d.rectangle((0,0,511,511),outline=tuple(int(v*.5) for v in c),width=6)
    return f
sub(4,door((124,74,42)));sub(5,door((205,206,204)));sub(7,door((40,72,134)))
def gl(a,d,e,ed,q):
    d.rectangle((0,0,512,512),fill=(40,40,42))
    for s in(0,256):b=(s+14,14,s+242,498);grad(a,b,(70,88,98),(30,36,42));q.rectangle(b,fill=18);grad(e,b,(150,140,110),(80,70,50))
    d.rectangle((232,220,280,300),fill=(180,180,180))
sub(6,gl)
def slat(c,vert,st):
    def f(a,d,e,ed,q):
        for i in range(0,512,st):
            for k in range(st):
                t=k/st;m=.72+.38*math.sin(t*math.pi);r=(i+k,0,i+k,512) if vert else (0,i+k,512,i+k);d.line(r,fill=tuple(int(min(255,v*m)) for v in c))
        d.rectangle((0,0,511,511),outline=tuple(int(v*.5) for v in c),width=8)
    return f
sub(8,slat((196,198,200),1,32));sub(10,slat((168,172,176),0,26))
def bars(c,sheet):
    def f(a,d,e,ed,q):
        a.paste((c[0],c[1],c[2],0),(0,0,512,512))
        for x in range(8,512,36):d.rectangle((x,0,x+11,512),fill=(*c,255))
        for y in(6,250,494):d.rectangle((0,y,512,y+13),fill=(*c,255))
        if sheet:d.rectangle((0,262,512,505),fill=(*[int(v*.92) for v in c],255))
    return f
sub(9,bars((92,98,106),True));sub(14,bars((222,222,218),False))
def shelf(food):
    def f(a,d,e,ed,q):
        grad(a,(0,0,512,512),(120,112,98),(66,60,54));q.rectangle((0,0,512,512),fill=30);grad(e,(0,0,512,512),(210,185,140),(110,92,66));cols=[(196,48,40),(230,180,40),(40,110,170),(240,240,235),(60,140,70),(220,110,40)]
        if food:
            d.rectangle((0,300,512,512),fill=(222,218,208));d.rectangle((0,288,512,308),fill=(110,66,40));ed.rectangle((0,300,512,512),fill=(120,110,95))
            for i in range(5):b=(20+i*98,30,104+i*98,120);d.rectangle(b,fill=random.choice(cols));ed.rectangle(b,fill=(190,170,130));[d.line([(b[0]+8,y),(b[2]-8,y)],fill=(255,255,255),width=4) for y in range(45,115,16)]
            b=(40,205,300,290);d.rectangle(b,fill=(235,225,190),outline=(120,120,120),width=5);ed.rectangle(b,fill=(255,225,160))
            for i in range(14):d.ellipse((50+i%7*35,222+i//7*32,78+i%7*35,244+i//7*32),fill=(192,122,50))
            for x in(360,410,460):d.rectangle((x,170,x+26,290),fill=random.choice(cols))
        else:
            for y in range(70,500,105):
                d.rectangle((14,y+70,498,y+80),fill=(235,232,225));x=20
                while x<485:w=random.randint(14,34);h=random.randint(30,66);c=random.choice(cols);d.rectangle((x,y+70-h,x+w,y+70),fill=tuple(int(v*.85) for v in c));x+=w+4
        for x in(0,254,504):d.rectangle((x,0,x+8,512),fill=(60,62,64));ed.rectangle((x,0,x+8,512),fill=(0,0,0))
        d.rectangle((0,0,511,511),outline=(60,62,64),width=10)
    return f
sub(11,shelf(0));sub(13,shelf(1))
def show(a,d,e,ed,q):
    grad(a,(0,0,512,512),(120,140,152),(48,56,62));q.rectangle((0,0,512,512),fill=14);grad(e,(0,0,512,512),(190,190,180),(90,90,85));d.rectangle((0,0,511,511),outline=(40,42,44),width=8)
sub(15,show)
A.save(O+'fachada_d.png',optimize=True);E.resize((1024,1024)).save(O+'fachada_e.jpg',quality=82);Q.resize((1024,1024)).save(O+'fachada_r.jpg',quality=85)
