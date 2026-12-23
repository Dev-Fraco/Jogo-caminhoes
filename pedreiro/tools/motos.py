"""Motos: CG 150, Fan 160, Bros 160. No 'carro' sem garfo dianteiro; 'guidao' (garfo, farol, paralama, painel, punhos) gira na mesa."""
from veiculo import *
def lam(sec,mat,at=None,tampa=True):
    """casca suave: lista de aneis [(x,y,z)...] (mesma quantidade)"""
    m=len(sec[0]);v=[p for r in sec for p in r];F=[(i*m+k,i*m+(k+1)%m,(i+1)*m+(k+1)%m,(i+1)*m+k) for i in range(len(sec)-1) for k in range(m)]
    if tampa:F+=[tuple(range(m-1,-1,-1)),tuple((len(sec)-1)*m+k for k in range(m))]
    o=mesh('lam',v,F,mat,True,at);bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(o.data);bm.free();o.modifiers.new('e','EDGE_SPLIT').split_angle=1.0;return o
def elip(y,z,hw,ha,hb,n=20,e=2.4,inc=0):
    """secao superelipse no plano xz em y; ha acima, hb abaixo"""
    R=[]
    for i in range(n):
        t=2*math.pi*i/n;c,s=math.cos(t),math.sin(t);x=abs(c)**(2/e)*(1 if c>0 else -1)*hw;q=abs(s)**(2/e)*(1 if s>0 else -1);dz=q*(ha if q>0 else hb);R.append((x,y+inc*dz,z+dz))
    return R
def lados(f):
    for s in(1,-1):f(s)
def chapa(pts,x0,x1,mat,bombeio=.0):
    """placa lateral curva: pts (y,z), de x0 (borda) a x1 (meio), nos dois lados"""
    c=sum((V2(p) for p in pts),Vector((0,0)))/len(pts)
    for s in(1,-1):
        R=[]
        for k,(e,x) in enumerate(((1,x0-.012),(1,x0),(.9,x0+(x1-x0)*.55),(.6,x0+(x1-x0)*.9),(.25,x1),(.02,x1))):R.append([(s*x,c.x+(p[0]-c.x)*e,c.y+(p[1]-c.y)*e) for p in pts])
        lam(R,mat)
def rodam(r,w,larga=False,raios=False,freio='disco',baixo=False):
    n=20 if baixo else 44;R=Matrix.Rotation(math.pi/2,4,'Y');A=mt('aroE');P=mt('pneu');a=w/2;ri=r-w*.78
    with New() as N:
        lathe([(ri,-a*.55),(ri+w*.2,-a*.95),(r-w*.18,-a*.92),(r-w*.03,-a*.5),(r,0),(r-w*.03,a*.5),(r-w*.18,a*.92),(ri+w*.2,a*.95),(ri,a*.55)],P,n,R)
        lathe([(ri+.004,-a*.62),(ri-.016,-a*.5),(ri-.02,0),(ri-.016,a*.5),(ri+.004,a*.62)],mt('refl') if raios else A,n,R)
        if not baixo and raios is False or not raios:
            for i in range(5 if not baixo else 3):
                t=i*2*math.pi/(5 if not baixo else 3)
                for d in(-.13,.13):tube([(0,math.sin(t+d*2.6)*.04,math.cos(t+d*2.6)*.04),(0,math.sin(t+d)*(ri-.012),math.cos(t+d)*(ri-.012))],.0125,A,res=1)
        elif not baixo:
            for i in range(32):
                t=i*2*math.pi/32;s=1 if i%2 else -1;tube([(s*.035,math.sin(t+.35*(1 if i%4<2 else -1))*.035,math.cos(t+.35*(1 if i%4<2 else -1))*.035),(0,math.sin(t)*(ri-.012),math.cos(t)*(ri-.012))],.0022,mt('refl'),res=0)
        if not baixo:
            for i in range(0,64):
                t=i*2*math.pi/64;M=Matrix.Rotation(t,4,'X');s=1 if i%2 else -1;h=.006 if larga else .0025;box((s*a*.12,-.011,r-.004),(s*a*.62,.011,r+h-.004),P,M@Matrix.Rotation(.3*s,4,'Z'))
            lathe([(0,-.05),(.045,-.05),(.03,-.03),(.03,.03),(.045,.05),(0,.05)],A,18,R)
            if freio=='disco':lathe([(.05,-.062),(.118,-.062),(.118,-.057),(.05,-.057)],mt('disco'),30,R)
            else:lathe([(0,-.055),(.075,-.055),(.082,-.02),(.082,.02),(0,.03)],mt('aro'),26,R)
    return N.o
def moto(nome,d):
    reset();no={};L=d['ent'];yf=-L/2-.02;yr=L/2-.02;rf,rr=d['rf'],d['rr'];bros=d['bros'];X=lambda n:mt(n)
    inc=math.radians(26.5 if not bros else 27.5);mesa=Vector((0,yf+math.tan(inc)*(d['zm']-rf)-.055,d['zm']))   # eixo da direcao
    for alto in(True,False):
        with New() as N:
            K=X('preto');A=X('aro');P=X('lataria');F=X('plast');zt=d['zt'];s0=d['sela']
            # quadro
            tube([(0,mesa.y+.02,mesa.z-.02),(0,mesa.y+.13,mesa.z-.09),(0,yr-.52,zt-.13),(0,yr-.40,.52),(0,yr-.42,.33)],.02,K,smooth=True,res=2)
            tube([(0,mesa.y+.035,mesa.z-.09),(0,mesa.y+.15,.55),(0,mesa.y+.20,.40)],.019,K,res=2);lathe([(.03,-.075),(.033,0),(.03,.075)],K,14,Matrix.Translation(mesa+Vector((0,.015,-.03)))@Matrix.Rotation(-inc,4,'X'))
            for s in(1,-1):
                tube([(s*.075,yr-.48,.60),(s*.105,yr-.15,s0-.12),(s*.10,yr+.22,s0-.02)],.012,K,res=1);tube([(s*.085,yr-.42,.36),(s*.105,yr,rr)],.018 if not bros else .02,X('plast'),res=2)
                if not d.get('mono'):
                    tube([(s*.125,yr-.02,rr+.04),(s*.12,yr-.10,s0-.13)],.010,X('refl'),res=2)
                    if alto:
                        q=[(s*.125+.026*math.cos(t),yr-.02-(.08)*t/50.3,rr+.08+(s0-.27-rr-.04)*t/50.3) for t in np.linspace(0,50.3,72)];q=[(p[0],p[1]+.026*math.sin(t),p[2]) for p,t in zip(q,np.linspace(0,50.3,72))];tube(q,.0045,X('refl'),res=0);tube([(s*.124,yr-.085,s0-.24),(s*.12,yr-.10,s0-.13)],.022,K,res=2)
                tube([(s*.09,yr-.48,.33),(s*.24,yr-.50,.32)],.012,X('disco'),res=1);tube([(s*.225,yr-.50,.32),(s*.29,yr-.50,.325)],.017,K,res=1);tube([(s*.12,yr-.18,.42),(s*.20,yr-.17,.43),(s*.26,yr-.17,.435)],.012,K,res=1)
            # motor: carter, cilindro aletado, cabecote
            ym=-.05;zm=.36 if not bros else .43
            lam([elip(ym+y,zm,w,h,h,18,3) for y,w,h in((-.19,.06,.05),(-.16,.105,.085),(-.05,.125,.105),(.10,.12,.105),(.19,.085,.075))],X('aro'))
            for s,r_ in((1,.085),(-1,.095)):
                M=Matrix.Translation((s*.115,ym+(.04 if s>0 else -.03),zm))@Matrix.Rotation(math.pi/2,4,'Y');lathe([(0,.035*s),(r_*.75,.033*s),(r_,.015*s),(r_*1.02,-.01*s)],X('aro' if d['clara'] else 'aroE'),26 if alto else 10,M)
            I=Matrix.Translation((0,ym-.10,zm+.07))@Matrix.Rotation(.26,4,'X')
            box((-.055,-.055,-.03),(.055,.055,.19),X('aroE'),I)
            if alto:
                for i in range(9):box((-.078,-.078,.0+i*.0185),(.078,.078,.0075+i*.0185),X('aroE' if not d['clara'] else 'aro'),I,bev=.004)
            box((-.07,-.075,.165),(.07,.075,.245),X('aro' if d['clara'] else 'aroE'),I,bev=.018 if alto else 0)
            for s in(1,-1):lathe([(0,.012*s),(.03,.01*s),(.036,0)],X('refl'),14,I@Matrix.Translation((s*.07,0,.2))@Matrix.Rotation(math.pi/2,4,'Y'))
            tube([(0,ym+.02,zm+.28),(0,ym+.14,zm+.26)],.028,K,res=2);box((-.075,ym+.12,zm+.14),(.075,ym+.30,zm+.34),K,bev=.02 if alto else 0)
            # escapamento (lado direito = -x)
            e=(-.13,yr-.30,rr-.02+(.04 if not bros else .16));tube([(-.0,ym-.20,zm+.22),(-.03,ym-.27,zm+.12),(-.10,ym-.23,zm-.13),(-.13,ym+.05,zm-.15),(-.14,e[1]-.05,e[2]-.03),(-.155,e[1],e[2])],.019,X('refl' if d['clara'] else 'aroE'),smooth=True,res=2)
            M=Matrix.Translation((-.165,e[1],e[2]))@Matrix.Rotation(-math.pi/2+(.14 if not bros else .30),4,'X');lathe([(0,0),(.028,0),(.046,.09),(.05,.13),(.05,.40),(.044,.43),(.02,.435),(.018,.40),(0,.40)],K,24 if alto else 10,M)
            if alto:
                E_=lathe([(.052,.10),(.057,.105),(.057,.33),(.052,.335)],X('refl'),24,M)
                box((-.215,yr-.18,.41) if not bros else (-.215,yr-.18,.5),(-.205,yr-.02,.45) if not bros else (-.205,yr-.02,.54),K,bev=.004) if 0 else None
                box((.10,yr-.42,rr-.055),(.122,yr+.05,rr+.06),F,bev=.02);lathe([(.03,-.004),(.075,-.004),(.075,.004),(.03,.004)],X('disco'),24,Matrix.Translation((.095,yr,rr))@Matrix.Rotation(math.pi/2,4,'Y'))
                tube([(.10,ym-.16,zm-.12),(.17,ym-.14,zm-.13),(.24,ym-.13,zm-.11)],.008,X('refl'),res=1);tube([(-.13,ym-.12,zm-.13),(-.22,ym-.13,zm-.12)],.009,X('refl'),res=1);tube([(.13,ym+.10,zm-.10),(.20,ym+.22,.09)],.012,K,res=1)
            # tanque
            yt=mesa.y+.075;lt=.46;q=d['tq'];lam([elip(yt+lt*t,zt-.09+dz,w*q[0],ha*q[1],hb,24 if alto else 10,2.5) for t,dz,w,ha,hb in((0,.03,.05,.05,.05),(.05,.02,.105,.10,.08),(.22,.01,.142,.135,.10),(.45,0,.150,.145,.105),(.68,-.015,.128,.115,.095),(.88,-.03,.09,.08,.075),(1,-.04,.05,.05,.05))],P)
            if alto:
                g=zt-.085+.143*q[1];lathe([(0,.016),(.03,.015),(.034,0)],X('refl'),20,Matrix.Translation((0,yt+lt*.36,g)));espe=X('refl')
            # abas do tanque
            if d['abas']=='fan':chapa([(yt-.05,zt-.02),(yt+.22,zt+.01),(yt+.30,zt-.10),(yt+.12,zt-.19),(yt-.02,zt-.17)],.125,.185,P);chapa([(yt+.02,zt-.16),(yt+.14,zt-.18),(yt+.13,zt-.27),(yt+.05,zt-.25)],.10,.135,F)
            if d['abas']=='bros':chapa([(yt-.13,zt+.0),(yt+.17,zt+.02),(yt+.30,zt-.08),(yt+.17,zt-.21),(yt+.02,zt-.25),(yt-.07,zt-.13)],.125,.21,P);chapa([(yt+.06,zt-.20),(yt+.20,zt-.19),(yt+.18,zt-.33),(yt+.11,zt-.35)],.10,.14,F)
            # banco
            y0=yt+lt*.86;y1=yr+.24;lam([elip(y0+(y1-y0)*t,s0-.035+dz,w,.035+a_,.04,20 if alto else 10,3) for t,dz,w,a_ in((0,.02,.045,.02),(.06,.01,.09,.018),(.28,-.008,.125,.012),(.48,-.0,.135,.012),(.56,.02,.13,.02),(.80,.03,.12,.02),(.96,.035,.095,.015),(1,.035,.05,0))],X('banco'))
            # laterais e rabeta
            chapa([(yr-.52,s0-.10),(yr-.20,s0-.09),(yr-.24,s0-.21),(yr-.40,s0-.30),(yr-.52,s0-.25)],.09,.145,P if d['latpint'] else F)
            zr=s0-.045;lam([elip(y0+.20+(yr+.40-y0-.20)*t,zr+dz,w,h,h*.9,16 if alto else 8,3) for t,dz,w,h in((0,-.05,.10,.035),(.3,-.045,.115,.05),(.62,-.0,.115,.052),(.85,.03,.10,.045),(1,.045,.07,.03))],P)
            yl=yr+.40;box((-.066,yl-.03,zr+.005),(.066,yl+.022,zr+.075),X('lant'),bev=.014 if alto else 0)
            if alto or 1:
                for s in(1,-1):tube([(s*.10,yr+.03,s0-.02),(s*.115,yr+.10,s0+.045),(s*.11,yr+.34,s0+.07)] if d['alca']=='preta' or bros else [(s*.13,y0+.42,s0-.03),(s*.14,yr+.12,s0+.03),(s*.10,yr+.40,s0+.05)],.013,X('aroE' if d['alca']=='preta' else 'refl'),smooth=True,res=2)
                tube([(-.11,yr+.34,s0+.07),(-.06,yr+.40,s0+.075),(.06,yr+.40,s0+.075),(.11,yr+.34,s0+.07)] if d['alca']=='preta' or bros else [(-.10,yr+.40,s0+.05),(.10,yr+.40,s0+.05)],.013,X('aroE' if d['alca']=='preta' else 'refl'),res=2)
            # paralama traseiro, placa, piscas
            pr=[(math.sin(t)*(rr+.045),math.cos(t)*(rr+.045)) for t in np.linspace(-.5,1.25,12)];v=[];
            for a_,b_ in pr:v+=[(-.072,yr+a_,rr+b_-.02),(0,yr+a_*1.02,rr+b_*1.02+.004),(.072,yr+a_,rr+b_-.02)]
            f=[(3*i+k,3*i+k+1,3*i+k+4,3*i+k+3) for i in range(11) for k in range(2)];mesh('pl',v,f+[q_[::-1] for q_ in f],K,False)
            yp=yr+.44;box((-.03,yr+.30,s0-.17),(.03,yp-.0,s0-.02),K);M=Matrix.Translation((0,yp,s0-.22))@Matrix.Rotation(-.25,4,'X');box((-.10,0,-.085),(.10,.006,.085),X('placa'),M)
            if alto:
                box((-.10,-.001,.055),(.10,.0075,.0855),X('azul'),M)
                for t_,z_ in(('ABC',-.015),('1D23',-.075)):o=texto(t_,(0,.008,z_),.075,K);o.data.transform(M)
            for s in(1,-1):tube([(s*.03,yp-.10,s0-.10),(s*.13,yp-.08,s0-.10)],.007,K,res=1);lathe([(0,-.03),(.02,-.026),(.028,0),(.02,.02),(0,.026)],X('pisca'),12,Matrix.Translation((s*.15,yp-.08,s0-.10))@Matrix.Rotation(math.pi/2,4,'X'))
        no['c' if alto else 'l']=N.o
        # conjunto da direcao
        with New() as N:
            dv=Vector((0,-math.sin(inc),-math.cos(inc)));pf=lambda t,x=0,f=0:tuple(mesa+dv*t+Vector((x,-f*math.cos(inc),f*math.sin(inc))))
            tf=(d['zm']-rf)/math.cos(inc);of=(Vector((0,yf,rf))-(mesa+dv*tf)).y;of=-of/math.cos(inc)
            for s in(1,-1):
                tube([pf(-.02,s*.085,of),pf(tf*.60,s*.085,of)],.0165,X('refl'),res=2);tube([pf(tf*.55,s*.085,of),pf(tf+.02,s*.085,of)],.024,X('aro' if d['clara'] else 'aroE'),res=2)
                if bros:tube([pf(.13,s*.085,of),pf(tf*.60,s*.085,of)],.027,K,res=1)
            for t in(0,.15):box((-.115,-.05-of*.5,-.014),(.115,.03,.014),X('aroE'),Matrix.Translation(mesa+dv*t)@Matrix.Rotation(-inc,4,'X'),bev=.006 if alto else 0)
            tube([(-.07,yf,rf),(.07,yf,rf)],.012,X('refl'),res=1)
            # guidao
            zg=mesa.z+.05;h=.09 if not bros else .13;tube([(-.36,mesa.y+.15,zg+h-.02),(-.22,mesa.y+.09,zg+h),(-.10,mesa.y+.0,zg+.01),(.10,mesa.y+.0,zg+.01),(.22,mesa.y+.09,zg+h),(.36,mesa.y+.15,zg+h-.02)],.011,X('refl' if d['clara'] else 'aroE'),res=2)
            for s in(1,-1):
                a_=Vector((s*.255,mesa.y+.105,zg+h-.005));b_=Vector((s*.375,mesa.y+.157,zg+h-.022));tube([tuple(a_),tuple(b_)],.0165,X('preto'),res=2);box((s*.215-.025,mesa.y+.07,zg+h-.022),(s*.215+.025,mesa.y+.115,zg+h+.024),F,bev=.006 if alto else 0)
                tube([(s*.215,mesa.y+.06,zg+h),(s*.28,mesa.y+.055,zg+h-.004),(s*.38,mesa.y+.09,zg+h-.02)],.0055,X('refl'),res=1)
                tube([(s*.20,mesa.y+.08,zg+h),(s*.23,mesa.y+.05,zg+h+.10),(s*.26,mesa.y+.05,zg+h+.15)],.005,K,res=1);lathe([(0,.016),(.045,.012),(.055,-.004),(.05,-.012),(0,-.0125)],K,20,Matrix.Translation((s*.275,mesa.y+.055,zg+h+.18))@Matrix.Rotation(math.pi/2,4,'X')@Matrix.Diagonal((1.15,.85,1,1)));lathe([(0,-.0135),(.047,-.0135)],X('refl'),20,Matrix.Translation((s*.275,mesa.y+.055,zg+h+.18))@Matrix.Rotation(math.pi/2,4,'X')@Matrix.Diagonal((1.15,.85,1,1)))
                if alto:tube([(s*.21,mesa.y+.05,zg+h),(s*.13,mesa.y-.08,zg+.03),(s*.05,mesa.y+.01,mesa.z-.12)],.005,K,smooth=True,res=1)
                yp_=mesa.y-.13;zp_=mesa.z-.015;tube([(s*.08,yp_+.04,zp_),(s*.16,yp_+.02,zp_)],.007,K,res=1);lathe([(0,-.026),(.02,-.02),(.028,0),(.02,.026),(0,.03)],X('pisca'),12,Matrix.Translation((s*.18,yp_+.02,zp_))@Matrix.Rotation(math.pi/2,4,'X'))
            # farol e carenagem
            yh=mesa.y-.145;zh=mesa.z-.045
            if d['farol']=='redondo':
                M=Matrix.Translation((0,yh,zh))@Matrix.Rotation(math.pi/2,4,'X');lathe([(0,-.10),(.05,-.085),(.078,-.03),(.088,.0),(.088,.012)],P if 0 else K,30 if alto else 12,M);lathe([(.088,.0),(.09,.016),(.08,.022)],X('refl'),30 if alto else 12,M);lathe([(.081,.018),(.05,.032),(0,.036)],X('farol'),30 if alto else 12,M)
            else:
                b=bros;w=.105 if not b else .115;lam([elip(yh+y,zh+z,w*k,ha,hb,20 if alto else 10,2.7,.25) for y,z,k,ha,hb in((.09,.03,.75,.10,.06),(.03,.02,1.0,.12 if not b else .13,.09),(-.02,.0,.97,.10 if not b else .11,.092),(-.045,-.01,.86,.075,.08))],P)
                lam([elip(yh+y,zh-.012,w*k,.052*k2,.062*k2,20 if alto else 10,2.7,.25) for y,k,k2 in((-.035,.80,1.0),(-.052,.78,.97),(-.063,.60,.75),(-.067,.2,.25))],X('farol'))
                lam([elip(yh+y,zh+z,.075*k,.05,.03,16 if alto else 8,3,.5) for y,z,k in((.03,.12,1),(-.0,.125,.95),(-.02,.12,.7))],K)
            # painel
            box((-.075,mesa.y-.10,mesa.z+.045),(.075,mesa.y-.035,mesa.z+.10),K,Matrix.Identity(4),bev=.016 if alto else 0)
            Mp=Matrix.Translation((0,mesa.y-.058,mesa.z+.105))@Matrix.Rotation(-.62,4,'X')
            if d['dig']:box((-.07,-.035,-.01),(.07,.035,.006),X('tela'),Mp,bev=.004);box((-.05,-.02,.0065),(.02,.018,.0072),X('claro'),Mp)
            else:
                for s in(1,-1):lathe([(.043,-.03),(.045,.004),(.04,.008),(.038,.002),(0,.002)],K,24,Mp@Matrix.Translation((s*.047,0,0)));lathe([(.037,.003),(0,.003)][::-1],X('claro'),24,Mp@Matrix.Translation((s*.047,0,0)));box((-.0015,-.004,.0035),(.0015,.03,.005),X('lant'),Mp@Matrix.Translation((s*.047,0,0))@Matrix.Rotation(.7,4,'Z'))
            # paralama dianteiro
            Rf=rf+(.03 if not bros else .13);z_=(-.95,1.15) if not bros else (-.75,.95);v=[];n=14 if alto else 8;wm=.062 if not bros else .075
            for t in np.linspace(*z_,n):
                k=1 if not bros else (1-.5*max(0,abs(t-.1)-.35));dz=0 if not bros else -.03*abs(t);
                for x,q_ in((-1,-.03),(-.8,0),(0,.014),(.8,0),(1,-.03)):v.append((x*wm*k,yf+math.sin(t)*(Rf+q_)*(1 if not bros else 1.05),rf+math.cos(t)*(Rf+q_)+dz))
            f=[(5*i+k,5*i+k+1,5*i+k+6,5*i+k+5) for i in range(n-1) for k in range(4)];o=mesh('pd',v,f,P,True);o2=mesh('pd2',[(p[0],p[1],p[2]-.002) for p in v],[q_[::-1] for q_ in f],P,True)
            if alto:box((-.095,yf+.05,rf+.05),(-.05,yf+.13,rf+.13),X('aroE'),bev=.012)
        no['gc' if alto else 'gl']=N.o
    H=.9;e=Exp();ax=[0,round(math.cos(inc),4),round(-math.sin(inc),4)]
    ex=dict(rodas=[[0,rf,yf],[0,rr,yr]],comp=[yf-rf,yr+rr],larg=.76,raio=rr,raioF=rf,moto=1,olho=[0,d['sela']+.70,-(yr-.40)],mesa=[0,mesa.z,-mesa.y],eixo=ax,alt=1.1,selaY=d['sela'],selaZ=-(yr-.36),punho=[.31,mesa.z+.05+(.09 if not bros else .13)-.01,-(mesa.y+.13)],pedal=[.25,.335,-(yr-.50)],desc=[.115,s0:=d['sela'],0][0:0])
    e.node('carro',no['c'],extra=ex);e.node('longe',no['l']);e.node('guidao',no['gc']);e.node('guidaoL',no['gl'])
    e.node('roda',rodam(rf,d['wf'],bros,d['raios'],d['fd']));e.node('rodaL',rodam(rf,d['wf'],bros,False,'',True));e.node('rodaT',rodam(rr,d['wr'],bros,d['raios'],d['ft']));e.node('rodaTL',rodam(rr,d['wr'],bros,False,'',True));e.save(nome)
B=dict(ent=1.315,rf=.30,rr=.305,wf=.082,wr=.096,zm=.86,zt=.86,sela=.79,bros=False,raios=False,fd='disco',ft='tambor',clara=False,abas='fan',latpint=True,alca='preta',farol='car',dig=True,tq=(1,1))
def fan160():moto('fan160',dict(B))
def cg150():moto('cg150',dict(B,raios=True,fd='tambor',clara=True,abas='',alca='cromada',farol='redondo',dig=False,tq=(1.05,1.05),latpint=True))
def bros160():moto('bros160',dict(B,ent=1.356,rf=.345,rr=.325,wf=.092,wr=.112,zm=.98,zt=.965,sela=.865,bros=True,raios=True,abas='bros',ft='disco',mono=True))
if __name__=='__main__':
    for k in sys.argv[1:]:globals()[k]()
