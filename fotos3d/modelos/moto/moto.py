from lib import *
q=lambda *a:[px(*p) for p in a]
mat('azul','#1d2940',.25,.38);mat('preto','#16181c',.1,.6);mat('borracha','#0e0f11',0,.92);mat('fosco','#24272c',.05,.75);mat('banco','#1b1c1f',0,.95);mat('vermelho','#c8102e',.1,.45);mat('dourado','#c99a2e',.75,.32);mat('prata','#c3c7cc',.7,.35);mat('cinza','#6c7178',.4,.5);mat('disco','#a9adb3',.8,.35);mat('farol','#eef4fb',.1,.12,[.35,.38,.42]);mat('lanterna','#e0263a',0,.3,[.35,.02,.04]);mat('espelho','#dfe6ee',.9,.08);mat('pisca','#e58a2a',0,.35);mat('branco','#eceff2',0,.5)
RW=px(227,1076);R=RW[1];FW=(px(664,1076)[0],R)
def wheel(part,c,w,disc_r,sides):
    r=R;h=w/2
    # pneu: perfil redondo de verdade
    pr=[(r-.075,-h*.72),(r-.055,-h*.95),(r-.03,-h),(r-.012,-h*.78),(r-.002,-h*.4),(r,0),(r-.002,h*.4),(r-.012,h*.78),(r-.03,h),(r-.055,h*.95),(r-.075,h*.72)]
    V,F=lathe(pr,48,c);add(part,'borracha',V,F,50)
    # sulcos do pneu
    ri=r-.074;k=h*.74
    V,F=lathe([(ri+.004,-k),(ri+.004,k),(ri-.016,k),(ri-.026,k*.55),(ri-.026,-k*.55),(ri-.016,-k)],48,c);add(part,'preto',V,F,30)
    for s in(-1,1):
        z=s*(k+.0015);V,F=lathe([(ri+.001,z),(ri-.006,z),(ri-.006,z-s*.004),(ri+.001,z-s*.004)],48,c);add(part,'vermelho',V,F,30)
    V,F=lathe([(.045,-h*.62),(.045,h*.62),(.012,h*.7),(.012,-h*.7)],20,c);add(part,'preto',V,F,30)
    for i in range(5):
        for d in(-.16,.16):
            a=2*np.pi*i/5+.31;b=a+d;p0=np.array([c[0]+.038*np.cos(a),c[1]+.038*np.sin(a)]);p1=np.array([c[0]+(ri-.018)*np.cos(b),c[1]+(ri-.018)*np.sin(b)]);t=(p1-p0)/np.linalg.norm(p1-p0);n=np.array([-t[1],t[0]])
            V=[];
            for p,wd,th in((p0,.013,.022),(p1,.009,.016)):
                for e,f in((-1,-1),(1,-1),(1,1),(-1,1)):V.append([*(p+n*wd*e),th*f])
            F=[[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];tt=trimesh.Trimesh(V,F,process=False)
            if np.dot(np.cross(np.array(V[1])-V[0],np.array(V[5])-V[0]),np.array([0,0,-1]))<0:F=[f[::-1] for f in F]
            add(part,'preto',V,F,30)
    for s in sides:
        z=s*(h*.62+.012);V,F=lathe([(disc_r,z-.0025),(disc_r,z+.0025),(disc_r-.034,z+.0025),(disc_r-.034,z-.0025)],40,c);add(part,'disco',V,F,30)
        V,F=lathe([(.05,z-.004),(.05,z+.004),(.012,z+.004),(.012,z-.004)],20,c);add(part,'fosco',V,F,30)
        for i in range(5):
            a=2*np.pi*i/5;m=(disc_r-.034+.045)/2;v,f=box((c[0]+m*np.cos(a),c[1]+m*np.sin(a),z),(disc_r-.034-.03,.012,.006),0);v=np.asarray(v)-[c[0]+m*np.cos(a),c[1]+m*np.sin(a),z];ca,sa=np.cos(a),np.sin(a);v=np.c_[v[:,0]*ca-v[:,1]*sa,v[:,0]*sa+v[:,1]*ca,v[:,2]]+[c[0]+m*ca,c[1]+m*sa,z];add(part,'fosco',v,f,30)
wheel('roda_traseira',RW,.145,.105,(1,));wheel('roda_dianteira',FW,.108,.135,(1,-1))
V,F=lathe([(.085,-.075),(.085,-.069),(.06,-.069),(.06,-.075)],30,RW);add('roda_traseira','cinza',V,F,30)
C='corpo';G='guidao'
def sec(x,yt,yb,w,e=2.6,b=0):X,T=px(x,yt);return (X,px(x,yb)[1],T,w,e,b)
# tanque
V,F=loft([sec(400,918,950,.085,2.4),sec(408,905,962,.115,2.5,-.1),sec(425,889,968,.14,2.5,-.12),sec(450,871,965,.16,2.6,-.12),sec(478,862,958,.168,2.6,-.1),sec(505,865,955,.165,2.6,-.08),sec(535,874,955,.15,2.6,-.05),sec(560,886,950,.125,2.6),sec(578,900,940,.09,2.5)],24);add(C,'azul',V,F,45)
V,F=loft([(px(462,0)[0],px(0,866)[1],px(0,858)[1],.04,2.2),(px(490,0)[0],px(0,868)[1],px(0,857.5)[1],.045,2.2)],16);add(C,'preto',V,F,40)
# faixa vermelha em cima do tanque
for s in(1,):
    pass
# banco piloto e garupa
V,F=loft([sec(296,911,936,.085,3.2),sec(312,919,948,.10,3.2),sec(335,925,957,.118,3.2),sec(362,928,960,.128,3.2),sec(388,926,956,.115,3.2),sec(406,922,950,.09,3)],20);add(C,'banco',V,F,40)
V,F=loft([sec(272,879,905,.075,3.2),sec(284,880,912,.085,3.2),sec(297,896,915,.085,3.2),sec(301,908,916,.08,3)],20);add(C,'banco',V,F,40)
# rabeta
V,F=loft([sec(180,877,888,.035,3),sec(196,874,900,.062,3),sec(225,874,912,.085,3.2),sec(255,875,920,.098,3.2),sec(280,878,928,.102,3.2),sec(300,912,942,.10,3.2)],20);add(C,'azul',V,F,40)
V,F=loft([sec(206,872.5,876,.05,3),sec(240,872,877,.072,3),sec(272,874,880,.072,3)],16);add(C,'vermelho',V,F,40)
V,F=loft([(px(176,0)[0],px(0,900)[1],px(0,884)[1],.045,3),(px(188,0)[0],px(0,902)[1],px(0,886)[1],.058,3)],16);add(C,'lanterna',V,F,40)
both(C,'preto',*tube(curve([(*px(262,905),.10),(*px(225,888),.098),(*px(192,872),.075)],8),.009,8))
# laterais azuis descendo para o quadro
both(C,'azul',*plate(q((232,905),(300,914),(330,952),(362,1000),(352,1002),(305,962),(262,930)),.085,.118,.012))
both(C,'preto',*plate(q((205,905),(262,931),(305,963),(330,985),(312,985),(262,952),(225,925)),.05,.092,.01))
# quadro e tampa lateral
both(C,'fosco',*plate(q((338,958),(400,950),(455,948),(470,975),(440,1010),(400,1028),(372,1008)),.03,.112,.012))
both(C,'azul',*plate(q((372,951),(408,945),(452,962),(438,980),(410,975)),.10,.135,.012))
both(C,'preto',*plate(q((362,978),(420,980),(396,1012)),.105,.118,.006))
V,F=loft([(px(345,0)[0],*[px(0,y)[1] for y in(1000,950)],.05,3),(px(400,0)[0],*[px(0,y)[1] for y in(1030,945)],.06,3),(px(470,0)[0],*[px(0,y)[1] for y in(1000,940)],.07,3),(px(560,0)[0],*[px(0,y)[1] for y in(985,900)],.05,3)],16);add(C,'preto',V,F,40)
# aletas laterais (azul, preto, cinza, vermelho)
curv=lambda x,y:.018-.075*np.clip((x-px(535,0)[0])/(px(660,0)[0]-px(535,0)[0]),0,1)**1.3
both(C,'azul',*plate(q((492,896),(520,912),(560,968),(552,975),(500,958),(478,930)),.12,.165,.014,curv))
both(C,'preto',*plate(q((510,902),(545,905),(572,926),(588,906),(612,930),(659,974),(600,979),(562,968)),.10,.178,.01,curv))
both(C,'cinza',*plate(q((524,914),(548,914),(572,932),(596,925),(640,960),(606,961)),.17,.183,.003,curv))
both(C,'vermelho',*plate(q((520,911),(528,911),(608,960),(644,960),(646,964),(604,964)),.12,.186,.002,curv))
both(C,'vermelho',*plate(q((572,900),(580,898),(592,926),(574,935),(560,929),(576,927),(582,922)),.155,.186,.002,curv))
both(C,'vermelho',*plate(q((494,873),(500,872),(556,896),(560,906),(552,902)),.075,.137,.003))
both(C,'preto',*plate(q((548,965),(590,980),(613,995),(560,1004),(535,1000)),.05,.125,.012))
# radiador
V,F=box((px(566,0)[0],px(0,1000)[1],0),(.03,.14,.22),.2);add(C,'cinza',V,F,30)
# motor
E='corpo';cy=np.array(px(478,1052))
V,F=loft([(px(425,0)[0],px(0,1090)[1],px(0,1015)[1],.10,3.2),(px(450,0)[0],px(0,1095)[1],px(0,1008)[1],.125,3.4),(px(500,0)[0],px(0,1094)[1],px(0,1018)[1],.125,3.4),(px(524,0)[0],px(0,1085)[1],px(0,1035)[1],.09,3)],20);add(C,'fosco',V,F,35)
for s in(1,-1):
    for (x,y),r,d in((px(462,1052),.066,.15),(px(498,1062),.038,.148)):
        V,F=lathe([(.0001,0),(r,0),(r,s*(d-.012)),(r-.012,s*d),(.0001,s*d)],28,(x,y),closed=False);add(C,'preto',V,F,35);V,F=lathe([(.0001,s*d),(r*.45,s*d),(r*.45,s*(d+.006)),(.0001,s*(d+.006))],20,(x,y),closed=False);add(C,'fosco',V,F,35)
a=-.22;ax=np.array([np.sin(-a)*.35,1.]);ax/=np.linalg.norm(ax);b0=np.array(px(502,1040))
for i in range(11):
    p=b0+ax*(.012+i*.0125);V,F=box((p[0],p[1],0),(.15 if i<9 else .135,.0065,.19),-.2);add(C,'prata',V,F,30)
p=b0+ax*.06;V,F=box((p[0],p[1],0),(.115,.15,.15),-.2);add(C,'cinza',V,F,30);p=b0+ax*.17;V,F=box((p[0],p[1],0),(.12,.05,.15),-.2);add(C,'prata',V,F,30)
# protetor inferior
both(C,'preto',*plate(q((400,1096),(425,1090),(520,1090),(528,1078),(545,1119),(410,1115)),.02,.118,.012))
# escape
add(C,'preto',*tube(curve([(*px(535,1010),.03),(*px(545,1040),.05),(*px(535,1075),.07),(*px(500,1100),.09),(*px(420,1106),.11),(*px(385,1103),.13)],18),.021,12))
V,F=loft([(px(405,0)[0],px(0,1116)[1],px(0,1098)[1],.03,3),(px(360,0)[0],px(0,1114)[1],px(0,1078)[1],.045,3),(px(300,0)[0],px(0,1098)[1],px(0,1052)[1],.05,3.2),(px(272,0)[0],px(0,1080)[1],px(0,1045)[1],.05,3.2)],16);V=V+[0,0,.155];add(C,'preto',V,F,40)
V,F=loft([(px(297,0)[0],px(0,1078)[1],px(0,1040)[1],.055,3.4),(px(270,0)[0],px(0,1077)[1],px(0,1033)[1],.058,3.4),(px(248,0)[0],px(0,1073)[1],px(0,1050)[1],.048,3.4)],16);V=V+[0,0,.16];add(C,'prata',V,F,40)
# suportes prateados
both(C,'prata',*plate(q((388,1025),(436,1018),(426,1060),(436,1098),(405,1098),(380,1085),(392,1066),(352,1043),(358,1038),(378,1040),(400,1052)),.118,.142,.006))
both(C,'prata',*plate(q((310,1028),(330,998),(338,998),(356,1010),(356,1018),(334,1026),(318,1032)),.10,.115,.004))
both(C,'cinza',*tube([(*px(312,1040),.105),(*px(290,1012),.15)],.009,8));both(C,'preto',*tube([(*px(393,1090),.13),(*px(393,1090),.21)],.012,8))
# balanca
SW='balanca'
both(SW,'preto',*plate(q((405,1050),(408,1075),(330,1088),(218,1088),(208,1076),(220,1064),(330,1055)),.085,.112,.01));V,F=box((px(335,0)[0],px(0,1070)[1],0),(.12,.05,.18));add(SW,'preto',V,F,30)
V,F=lathe([(.018,-.125),(.018,.125),(.004,.125),(.004,-.125)],14,RW);add(SW,'prata',V,F,30)
add(C,'vermelho',*tube([(*px(352,1012),0),(*px(372,1062),0)],.022,12));add(C,'cinza',*tube([(*px(345,995),0),(*px(377,1075),0)],.012,8))
# paralama traseiro, placa e piscas
add(C,'preto',*tube(curve([(*px(222,908),0),(*px(180,922),0),(*px(140,932),0)],8),[.03,.028,.026,.024,.022,.02,.02,.02],10))
def turned(v,c,a):v=np.asarray(v)-[*c,0];ca,sa=np.cos(a),np.sin(a);return np.c_[v[:,0]*ca-v[:,1]*sa,v[:,0]*sa+v[:,1]*ca,v[:,2]]+[*c,0]
pc=px(122,976);V,F=box((*pc,0),(.012,.19,.19));add(C,'preto',turned(V,pc,-.55),F,30);V,F=box((pc[0]-.0075,pc[1],0),(.003,.15,.165));add(C,'branco',turned(V,pc,-.55),F,30)
pc=px(140,942);V,F=box((*pc,0),(.05,.03,.07));add(C,'lanterna',V,F,30)
both(C,'preto',*tube([(*px(145,935),.01),(*px(142,937),.10)],.008,8));both(C,'pisca',*loft([(px(150,0)[0],px(0,942)[1],px(0,932)[1],.022,2.5),(px(132,0)[0],px(0,943)[1],px(0,931)[1],.024,2.5)],12)) if 0 else None
for s in(1,-1):
    V,F=loft([(px(151,0)[0],px(0,942)[1],px(0,932)[1],.024,2.5),(px(134,0)[0],px(0,942)[1],px(0,931)[1],.026,2.5)],12);add(C,'pisca',V+[0,0,s*.12],F,40)
# ---- dianteira, gira com o guidao
u=np.array(px(664,1076))-np.array(px(588,885));u/=np.linalg.norm(u);t0=np.array(px(588,885));L=np.linalg.norm(np.array(px(664,1076))-t0);at=lambda d:t0+u*d
for s in(1,-1):
    z=s*.093
    add(G,'dourado',*tube([(*at(-.02),z),(*at(L*.70),z)],.0255,14));add(G,'prata',*tube([(*at(L*.68),z),(*at(L*.90),z)],.02,14));add(G,'preto',*tube([(*at(L*.86),z),(*at(L+.02),z)],.029,14))
    c=at(L*.93)+np.array([-.075,-.0]);V,F=box((*c,s*.068),(.06,.085,.035),.35);add(G,'preto',V,F,30)
for d in(0,.17):
    c=at(d);V,F=box((*c,0),(.06,.03,.25),-.38);add(G,'preto',V,F,30)
add(G,'prata',*tube([(*FW,-.12),(*FW,.12)],.011,10))
# paralama dianteiro
def fender():
    R_=[]
    for a in np.radians(np.linspace(28,172,16)):
        r=R+.022;R_.append([[FW[0]+(r+h)*np.cos(a),FW[1]+(r+h)*np.sin(a),z] for z,h in((-.068,-.03),(-.05,.004),(0,.016),(.05,.004),(.068,-.03),(.06,-.032),(.045,-.004),(0,.008),(-.045,-.004),(-.06,-.032))])
    return grid(R_)
V,F=fender();add(G,'azul',V,F,50)
both(G,'azul',*plate(q((625,990),(690,1000),(682,1050),(672,1055),(650,1030)),.062,.078,.005))
# farol e carenagem
V,F=loft([(px(588,0)[0],px(0,925)[1],px(0,880)[1],.07,2.8),(px(610,0)[0],px(0,938)[1],px(0,880)[1],.105,2.8,.1),(px(635,0)[0],px(0,950)[1],px(0,893)[1],.10,2.8,.15),(px(648,0)[0],px(0,955)[1],px(0,905)[1],.07,2.8,.2)],20);add(G,'azul',V,F,45)
both(G,'farol',*(lambda V,F:(V,F))(*loft([(px(640,0)[0],px(0,948)[1],px(0,915)[1],.028,2.6),(px(658,0)[0],px(0,949)[1],px(0,918)[1],.03,2.6),(px(667,0)[0],px(0,947)[1],px(0,930)[1],.018,2.4)],14))) if 0 else None
def frente(m,poly,x0,x1,b=.004):
    # painel no plano da frente (z,y), acompanhando a inclinacao do bico
    V,F=plate([(z,px(0,y)[1]) for z,y in poly],0,1,b);n=len(V);y=V[:,1];top,bot=px(0,905)[1],px(0,958)[1];sl=np.interp(y,[bot,top],[px(668,0)[0],px(645,0)[0]]);k=(V[:,2]>.5)
    W=np.c_[sl-abs(V[:,0])*.42+np.where(k,x1,x0),y,V[:,0]];t=trimesh.Trimesh(W,F,process=False);F=F[:,::-1] if t.volume<0 else F;add(G,m,W,F,30)
for s in(1,-1):
    frente('preto',[(s*z,y) for z,y in((.0,924),(.075,908),(.098,912),(.082,934),(.035,953),(.0,957))],-.05,.0)
    frente('farol',[(s*z,y) for z,y in((.012,927),(.072,913),(.086,916),(.072,931),(.034,944),(.012,944))],-.01,.006)
    frente('cinza',[(s*z,y) for z,y in((.006,925),(.074,909.5),(.074,911.5),(.006,927.5))],-.01,.009,.001)
V,F=loft([(px(600,0)[0],px(0,885)[1],px(0,858)[1],.055,3),(px(618,0)[0],px(0,892)[1],px(0,872)[1],.075,3),(px(640,0)[0],px(0,908)[1],px(0,890)[1],.06,3),(px(653,0)[0],px(0,912)[1],px(0,904)[1],.035,3)],16);add(G,'preto',V,F,40)
V,F=box((*px(601,862),0),(.02,.075,.12),.5);add(G,'fosco',V,F,30)
for s in(1,-1):
    add(G,'preto',*tube([(*px(620,915),s*.09),(*px(622,913),s*.16)],.008,8));V,F=loft([(px(610,0)[0],px(0,918)[1],px(0,909)[1],.03,2.5),(px(630,0)[0],px(0,918)[1],px(0,908)[1],.028,2.5)],12);add(G,'pisca',V+[0,0,s*.175],F,40)
# guidao, manoplas, manetes, espelhos
bar=curve([(*px(578,872),0),(*px(577,860),.07),(*px(566,846),.17),(*px(552,843),.27),(*px(538,842),.37)],14);both(G,'preto',*tube(bar,.011,10));both(G,'borracha',*tube(bar[-5:],.018,12))
both(G,'fosco',*box((*px(560,845),.235),(.05,.035,.05)));both(G,'cinza',*tube(curve([(*px(570,847),.23),(*px(576,851),.29),(*px(562,849),.37)],8),.006,8))
both(G,'preto',*tube(curve([(*px(566,840),.215),(*px(570,820),.26),(*px(572,808),.30)],8),.007,8))
for s in(1,-1):
    c=np.array([*px(572,797),s*.325]);A=2*np.pi*np.arange(16)/16;ro=lambda k,dx:[[c[0]+dx,c[1]+.045*k*np.sign(np.sin(a))*abs(np.sin(a))**.75,c[2]+s*(.075*k*np.sign(np.cos(a))*abs(np.cos(a))**.75)] for a in A]
    V,F=grid([ro(1,-.008),ro(1.03,.004),ro(.8,.026),ro(.4,.034)]);add(G,'preto',V,F,45);V,F=grid([ro(.9,-.0105),ro(.9,-.0075)]);add(G,'espelho',V,F,30)
pv={'corpo':(0,0,0),'guidao':(*at(.05),0),'roda_dianteira':(*FW,0),'balanca':(*px(398,1062),0),'roda_traseira':(*RW,0)}
export('moto-jogo.glb',pv,{'guidao':'corpo','roda_dianteira':'guidao','balanca':'corpo','roda_traseira':'balanca'})
